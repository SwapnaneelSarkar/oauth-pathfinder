import type { Claim, Guide, Probe } from "../src/lib/schema.ts";
import { composeGuide, type ProbeFinding } from "./compose.ts";
import { findDocs, pickPages, resolveProviders, type Docs, type Provider } from "./discover.ts";
import { FindingBook, type Finding } from "./extract.ts";
import { describeProbe, probeUrl } from "./probe.ts";
import { fetchPage, limiter, pool, rootDomain, type Link, type Page } from "./web.ts";

/**
 * The live investigation. It decides what to read from what it finds: resolve the app to a company,
 * find its developer docs, read the pages most likely to answer the nine questions, follow links
 * from those pages, then send harmless requests to the sign-in endpoints it discovered.
 * No model and no API key: every finding is a sentence copied from a provider page.
 */

export type AgentEvent =
  | { type: "status"; text: string; stage: 1 | 2 | 3 | 4 }
  | { type: "provider"; name: string; domain: string; docsUrl?: string }
  | { type: "search"; query: string }
  | { type: "read"; url: string; title?: string }
  | { type: "probe"; probe: Probe }
  | { type: "finding"; question: number; claim: Claim; url: string | null }
  | { type: "check"; claimId: string; result: "quote_found" | "quote_not_found" | "not_checked" }
  | { type: "error"; message: string };

export class InvestigationError extends Error {}

const MAX_PAGES = 16;

/** The same page as HTML and as page.md counts once. */
const canonical = (url: string) => url.replace(/[?#].*$/, "").replace(/\.md$/, "").replace(/\/$/, "");

export async function investigate(query: string, emit: (e: AgentEvent) => void): Promise<Guide> {
  const startedAt = Date.now();

  emit({ type: "status", text: `Looking up ${query}`, stage: 1 });
  emit({ type: "search", query: /\./.test(query) ? query : `${query} official website` });
  const candidates = await resolveProviders(query);
  if (candidates.length === 0) throw new InvestigationError(`We couldn't find a website for “${query}”. Try its web address instead, like example.com.`);

  let provider: Provider = candidates[0];
  let docs: Docs | null = null;
  for (const candidate of candidates) {
    provider = candidate;
    emit({ type: "provider", name: provider.name, domain: provider.domain });
    emit({ type: "status", text: `Finding developer docs on ${provider.domain}`, stage: 1 });
    docs = await findDocs(provider, (page) => emit({ type: "read", url: page.url, title: page.title || "Developer docs" }));
    if (docs) break;
  }
  if (!docs) throw new InvestigationError(`We couldn't find public developer docs for ${provider.name} at the usual addresses. If you know where they are, paste that link instead.`);
  emit({ type: "provider", name: provider.name, domain: provider.domain, docsUrl: docs.home.url });
  if (docs.indexKind !== "links") emit({ type: "read", url: indexUrl(docs), title: docs.indexKind === "llms.txt" ? "Docs index (llms.txt)" : "Docs sitemap" });

  emit({ type: "status", text: "Reading the pages most likely to answer the nine questions", stage: 2 });
  const book = new FindingBook();
  const read = new Set<string>([canonical(docs.home.url)]);
  const pages: Page[] = [docs.home];
  const record = (page: Page, bucket: string | null) => {
    for (const f of book.add(page, bucket)) emitFinding(f, emit);
  };
  record(docs.home, null);

  // Fetch in parallel, but record in priority order, so the same docs always give the same guide.
  const readBatch = async (picks: { link: Link; bucket: string }[]) => {
    const todo = picks.filter(({ link }) => !read.has(canonical(link.url))).slice(0, Math.max(MAX_PAGES - read.size, 0));
    todo.forEach(({ link }) => read.add(canonical(link.url)));
    const slot = limiter(5);
    const fetched = todo.map(({ link }) => slot(() => readDocPage(link.url)));
    for (const [i, { link, bucket }] of todo.entries()) {
      const page = await fetched[i];
      if (!page) continue;
      const landed = canonical(page.url);
      if (landed !== canonical(link.url) && read.has(landed)) continue; // redirected to a page we already have
      read.add(landed);
      pages.push(page);
      emit({ type: "read", url: page.url, title: page.title || link.text.split(" — ")[0] });
      record(page, bucket);
    }
  };

  const fresh = (links: Link[]) => links.filter((l) => !read.has(canonical(l.url)));
  let picks = pickPages(fresh(docs.index), docs.inScope, read, 11);

  // Some docs homes are marketing hubs; the real docs sit one click deeper ("Documentation", "Guides").
  if (picks.length < 5) {
    const hubs = [...new Map(fresh(docs.index)
      .filter((l) => /\b(documentation|docs|developer guides?|guides|reference|getting started)\b/i.test(l.text.split(" — ")[0]))
      .map((l) => [canonical(l.url), l] as const)).values()].slice(0, 2);
    const extra: Link[] = [];
    for (const hub of hubs) {
      read.add(canonical(hub.url));
      const page = await readDocPage(hub.url);
      if (!page) continue;
      read.add(canonical(page.url));
      pages.push(page);
      emit({ type: "read", url: page.url, title: page.title || hub.text });
      record(page, null);
      extra.push(...page.links.filter((l) => docs.inScope(l.url)));
    }
    picks = pickPages(fresh([...docs.index, ...extra]), docs.inScope, read, 11);
  }
  await readBatch(picks);

  // Second hop: links found on the pages just read, for questions still open.
  const open = [3, 4, 5, 7, 8].filter((q) => book.byQuestion(q).length === 0);
  if (open.length && read.size < MAX_PAGES) {
    emit({ type: "status", text: "Following links from those pages for the questions still open", stage: 2 });
    const links = pages.flatMap((p) => p.links).filter((l) => docs.inScope(l.url));
    await readBatch(pickPages(fresh(links), docs.inScope, read, MAX_PAGES - read.size));
  }

  emit({ type: "status", text: "Sending test requests to the sign-in endpoints", stage: 3 });
  const probes = await probeEndpoints(provider, docs, pages);
  for (const p of probes) emit({ type: "probe", probe: p.probe });

  emit({ type: "status", text: "Writing the guide", stage: 4 });
  return composeGuide({ provider, docsUrl: docs.home.url, book, probes, pagesRead: pages.length, startedAt });
}

function emitFinding(f: Finding, emit: (e: AgentEvent) => void) {
  const claim: Claim = { id: f.id, text: f.label, level: "official", sourceId: null, quote: f.sentence.text, check: "quote_found" };
  emit({ type: "finding", question: f.question, claim, url: f.sentence.url });
  emit({ type: "check", claimId: f.id, result: "quote_found" });
}

function indexUrl(docs: Docs): string {
  const origin = new URL(docs.home.url).origin;
  return docs.indexKind === "llms.txt" ? `${origin}/llms.txt` : `${origin}/sitemap.xml`;
}

/** Docs pages that render in the browser come back nearly empty; many docs sites also serve page.md. */
async function readDocPage(url: string): Promise<Page | null> {
  const page = await fetchPage(url);
  if (page && page.status === 200 && page.text.length >= 600) return page;
  if (/\.md$/.test(url)) return page && page.status === 200 ? page : null;
  const md = await fetchPage(`${url.replace(/\/$/, "")}.md`);
  if (md && md.status === 200 && md.type === "text" && md.text.length >= 300) return md;
  return page && page.status === 200 && page.text.length > 0 ? page : null;
}

const CALLBACK = encodeURIComponent("https://example.com/callback");

/**
 * What a developer would see on day one: is there a discovery document, and what does the authorize
 * endpoint do with an app ID it has never seen? Only results that tell you something are kept.
 */
async function probeEndpoints(provider: Provider, docs: Docs, pages: Page[]): Promise<ProbeFinding[]> {
  const roots = [...new Set([provider.domain, rootDomain(new URL(docs.home.url).hostname)])];
  const text = pages.map((p) => p.text).join("\n");

  // Authorize endpoints named in the docs, on the provider's own domains.
  const named = [...text.matchAll(/https:\/\/[a-z0-9.-]+(?:\/[\w.-]+)*\/(?:authorize|authorization|auth)\b/gi)]
    .map((m) => m[0])
    .filter((u) => roots.includes(rootDomain(new URL(u).hostname)));
  const hosts = [...new Set([...roots.flatMap((d) => [d, `auth.${d}`, `login.${d}`, `accounts.${d}`, `oauth.${d}`, `api.${d}`]), ...named.map((u) => new URL(u).hostname)])];

  const discovery = await pool(
    hosts.flatMap((h) => [`https://${h}/.well-known/openid-configuration`, `https://${h}/.well-known/oauth-authorization-server`]),
    8,
    async (url) => {
      const page = await fetchPage(url, 6000);
      if (!page || page.status !== 200) return null;
      try {
        const doc = JSON.parse(page.raw);
        return doc?.authorization_endpoint ? { url, doc, ranAt: new Date().toISOString() } : null;
      } catch {
        return null;
      }
    },
  );

  const out: ProbeFinding[] = [];
  const found = discovery.find((d) => d !== null);
  if (found) {
    const { url, doc, ranAt } = found;
    const observation = `HTTP 200 · ${await describeProbe("Discovery document", url, "HTTP 200", JSON.stringify(doc))}`;
    out.push({
      probe: { name: "OAuth discovery document", target: url, ok: true, observation, ranAt },
      claim: `${provider.name} publishes an OAuth discovery document${doc.code_challenge_methods_supported?.includes("S256") ? " and lists PKCE (S256)" : ""}${doc.registration_endpoint ? ", including a registration endpoint, so a client can register itself" : ""}.`,
    });
  } else {
    out.push({
      probe: { name: "OAuth discovery document", target: `https://${provider.domain}/.well-known/openid-configuration`, ok: false, observation: `Not found on ${hosts.length} likely hosts · endpoints have to come from the docs`, ranAt: new Date().toISOString() },
      claim: `No OAuth discovery document at the usual addresses for ${provider.domain}; the endpoints have to be copied from the docs.`,
    });
  }

  const authorize = (found?.doc.authorization_endpoint as string | undefined) ?? named.sort((a, b) => Number(/oauth/i.test(b)) - Number(/oauth/i.test(a)))[0];
  if (authorize) {
    const target = `${authorize}?client_id=pathfinder-probe&response_type=code&redirect_uri=${CALLBACK}&state=probe`;
    const res = await probeUrl(target, "Authorize endpoint with a made-up client ID");
    if (!res.observation.startsWith("Not reached")) {
      const meaning = await describeProbe(res.name, target, res.observation, res.excerpt);
      out.push({
        probe: { name: res.name, target, ok: res.ok, observation: `${res.observation.split(" · ")[0]} · ${meaning}`, ranAt: res.ranAt },
        claim: /^Rejected/.test(meaning)
          ? `${provider.name}'s authorize endpoint rejects an unknown app ID before anyone signs in.`
          : /sign in/i.test(meaning)
            ? `${provider.name}'s authorize endpoint sends people to sign in before it checks the app ID.`
            : `${provider.name}'s authorize endpoint responds at ${new URL(authorize).host}.`,
      });
    }
  }
  return out;
}
