import { fetchPage, pool, rootDomain, siteName, UA, type Link, type Page } from "./web.ts";

/** Step 1 and 2 of an investigation: which company is this, and where are its developer docs? */

export type Provider = { name: string; domain: string; home: string; description: string | null };

const SOFTWARE = /software|\bapp\b|application|platform|saas|crm|web ?site|online|internet|cloud|messag|social (network|media)|payment|fintech|developer|e-?commerce|video ?conferenc|collaborat|productivity|project management|scheduling|accounting software|storage|email|chat|analytics|design tool|service provider|technology company|tech company/i;

/**
 * Name or URL → candidate providers, best first. Names are ambiguous ("Box", "Intercom"), so the agent
 * tries each candidate until one has developer docs.
 */
export async function resolveProviders(query: string): Promise<Provider[]> {
  const q = query.trim();
  const asUrl = /^https?:\/\//i.test(q) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(q);
  if (asUrl) {
    const url = new URL(/^https?:/i.test(q) ? q : `https://${q}`);
    const domain = rootDomain(url.hostname);
    const page = (await fetchPage(`https://${url.hostname}`)) ?? (await fetchPage(`https://www.${domain}`));
    const name = page ? nameFrom(page, domain) : capitalise(domain.split(".")[0]);
    return [{ name, domain, home: url.pathname.length > 1 ? url.toString() : page?.url ?? `https://${domain}`, description: null }];
  }

  const [wiki, guess] = await Promise.all([wikidata(q), guessDomain(q)]);
  const candidates: Provider[] = [
    ...wiki.map((w) => ({ name: displayName(q), domain: w.domain, home: w.site, description: w.description })),
    ...(guess ? [{ name: displayName(q), domain: rootDomain(new URL(guess.url).hostname), home: guess.url, description: null }] : []),
  ];
  const seen = new Set<string>();
  return candidates.filter((c) => (seen.has(c.domain) ? false : (seen.add(c.domain), true))).slice(0, 3);
}

/** Wikidata items named exactly like the query, described as software, with an official website. */
async function wikidata(name: string): Promise<{ domain: string; site: string; description: string }[]> {
  const api = "https://www.wikidata.org/w/api.php?format=json&origin=*";
  const get = async (params: string) => {
    const res = await fetch(`${api}&${params}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(7000) });
    return res.ok ? res.json() : null;
  };
  const squash = (t: string) => t.toLowerCase().replace(/\b(inc|ltd|limited|corp|corporation|llc|gmbh|plc|software|technologies|labs|hq|app)\b|[^a-z0-9]/g, "");
  try {
    const search = await get(`action=wbsearchentities&type=item&language=en&limit=10&search=${encodeURIComponent(name)}`);
    const hits: { id: string; label?: string; description?: string }[] = search?.search ?? [];
    const candidates = hits.filter((h) => h.description && SOFTWARE.test(h.description) && squash(h.label ?? "") === squash(name));
    if (candidates.length === 0) return [];
    const entities = await get(`action=wbgetentities&props=claims&ids=${candidates.map((c) => c.id).join("|")}`);
    return candidates.flatMap((c) => {
      const site: string | undefined = entities?.entities?.[c.id]?.claims?.P856?.[0]?.mainsnak?.datavalue?.value;
      return site ? [{ domain: rootDomain(new URL(site).hostname), site, description: c.description! }] : [];
    });
  } catch {
    return []; // Wikidata is a shortcut, not a dependency.
  }
}

/** "Linear" → tries linear.com, linear.app, … and keeps the first whose page title names the app. */
async function guessDomain(name: string): Promise<Page | null> {
  const slug = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!slug) return null;
  const hosts = [`${slug}.com`, `${slug}.app`, `${slug}.io`, `${slug}.so`, `${slug}.co`, `${slug}.ai`, `${slug}hq.com`, `get${slug}.com`];
  const pages = await pool(hosts, 8, (h) => fetchPage(`https://${h}`, 7000));
  const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
  return pages.find((p) => p && p.status === 200 && squash(`${siteName(p.raw) ?? ""} ${p.title} ${p.text.slice(0, 600)}`).includes(slug)) ?? null;
}

function nameFrom(page: Page, domain: string): string {
  const raw = siteName(page.raw) ?? page.title.split(/\s[|\-–—:·]\s/)[0];
  return raw && raw.length <= 30 ? raw.trim() : capitalise(domain.split(".")[0]);
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const displayName = (q: string) => (q === q.toLowerCase() ? capitalise(q) : q);

const LOGIN = /log ?in|sign ?in|sso|saml|okta|auth0|oauth\/authorize|accounts\./i;
const MISSING = /not found|404|page doesn.t exist|error/i;

export type Docs = {
  home: Page;
  /** Which URLs count as developer docs: the whole docs host, or the docs path on the main site. */
  inScope: (url: string) => boolean;
  index: Link[];
  indexKind: "llms.txt" | "sitemap" | "links";
};

/** developers.x.com and shopify.dev are docs hosts; x.com/developers is a docs path on the main site. */
function scopeFor(home: Page): (url: string) => boolean {
  const h = new URL(home.url);
  const firstSegment = h.pathname.split("/")[1] ?? "";
  const dedicated = /^(developers?|docs|dev|api|build|platform)\./.test(h.hostname) || h.hostname.endsWith(".dev") || !firstSegment;
  const base = `/${firstSegment}`;
  return (url: string) => {
    try {
      const u = new URL(url);
      if (u.hostname !== h.hostname) return false;
      return dedicated || u.pathname === base || u.pathname.startsWith(`${base}/`) || u.pathname.startsWith(`${base}.`);
    } catch {
      return false;
    }
  };
}

/**
 * Developer docs usually live at one of a handful of addresses. Then find an index of the docs:
 * llms.txt (a machine-readable list of pages, often with clean Markdown copies), else the sitemap,
 * else the links on the docs home page.
 */
export async function findDocs(provider: Provider, onRead: (page: Page) => void): Promise<Docs | null> {
  const homepage = await fetchPage(provider.home);
  // The company's domain and the one its homepage lands on (discordapp.com → discord.com).
  const roots = [...new Set([provider.domain, ...(homepage ? [rootDomain(new URL(homepage.url).hostname)] : [])])];
  const at = (r: string) => [`https://developers.${r}`, `https://developer.${r}`, `https://docs.${r}`, `https://${r}/developers`, `https://www.${r}/developers`, `https://dev.${r}`];
  const candidates = [...(provider.home !== `https://${provider.domain}` && /\/./.test(new URL(provider.home).pathname) ? [provider.home] : []), ...roots.flatMap(at)];
  for (const link of homepage?.links ?? []) {
    if (/^(developers?|api|docs|documentation|developer platform|developer docs|api docs|build)$/i.test(link.text)) candidates.push(link.url);
  }
  const first = await pool([...new Set(candidates)], 6, (u) => fetchPage(u, 8000));

  // Docs that moved to their own host (docs.dropboxapi.com, docs.discord.com), linked from the pages above.
  const label = provider.domain.split(".")[0];
  const moved = [...new Set([homepage, ...first].flatMap((p) => p?.links ?? []).map((l) => new URL(l.url).hostname))]
    .filter((h) => /^(docs|developers?|dev)\./.test(h) && rootDomain(h).split(".")[0].includes(label))
    .map((h) => `https://${h}/`)
    .filter((u) => !candidates.some((c) => c.startsWith(u.slice(0, -1))))
    .slice(0, 3);
  const pages = [...first, ...(await pool(moved, 3, (u) => fetchPage(u, 8000)))];

  const seen = new Set<string>();
  const usable = pages
    .filter((p): p is Page => !!p && p.status === 200 && !LOGIN.test(p.url) && !LOGIN.test(p.title) && !MISSING.test(p.title))
    .filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)))
    .map((p) => ({
      page: p,
      score:
        (/developer|api|docs|documentation|platform/i.test(p.title) ? 2 : 0) +
        (/oauth/i.test(p.text) ? 2 : 0) +
        (/^(developers?|docs|dev)\./.test(new URL(p.url).hostname) || new URL(p.url).hostname.endsWith(".dev") ? 1 : 0),
    }))
    .filter((u) => u.score > 0)
    .sort((a, b) => b.score - a.score);
  if (usable.length === 0) return null;

  for (const { page } of usable.slice(0, 4)) {
    const inScope = scopeFor(page);
    const links = await llmsIndex(page, inScope);
    if (links.length >= 5) {
      onRead(page);
      return { home: page, inScope, index: [...links, ...page.links.filter((l) => inScope(l.url))], indexKind: "llms.txt" };
    }
  }
  const home = usable[0].page;
  const inScope = scopeFor(home);
  onRead(home);
  const fromSitemap = (await sitemapLinks(home)).filter((l) => inScope(l.url));
  if (fromSitemap.length >= 10) return { home, inScope, index: [...home.links.filter((l) => inScope(l.url)), ...fromSitemap], indexKind: "sitemap" };
  return { home, inScope, index: home.links.filter((l) => inScope(l.url)), indexKind: "links" };
}

async function llmsIndex(page: Page, inScope: (url: string) => boolean): Promise<Link[]> {
  const origin = new URL(page.url).origin;
  const section = `${origin}/${new URL(page.url).pathname.split("/")[1] ?? ""}`.replace(/\/$/, "");
  for (const url of [...new Set([`${section}/llms.txt`, `${origin}/llms.txt`])]) {
    const index = await fetchPage(url, 8000);
    if (!index || index.status !== 200 || index.type !== "text") continue;
    let links = index.links;
    // Some sites publish an index of indexes: follow the most relevant two.
    const nested = links.filter((l) => /llms[-\w]*\.txt$/.test(l.url));
    if (nested.length >= links.length / 2) {
      const title = (l: Link) => l.text.split(" — ")[0];
      const relevant = nested.filter((l) => /auth|security|connect|appexchange|integrat|platform|\bapps?\b|api$/i.test(title(l))).slice(0, 2);
      const subs = await Promise.all(relevant.map((l) => fetchPage(l.url, 8000)));
      links = subs.flatMap((s) => (s && s.type === "text" ? s.links : []));
      if (links.length >= 5) return links;
      continue;
    }
    const scoped = links.filter((l) => inScope(l.url));
    if (scoped.length >= 5) return scoped;
  }
  return [];
}

/** Sitemap URLs, with the path words standing in for link text. */
async function sitemapLinks(home: Page): Promise<Link[]> {
  const origin = new URL(home.url).origin;
  const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
  const root = await fetchPage(`${origin}/sitemap.xml`, 8000);
  if (!root || root.status !== 200) return [];
  let urls = locs(root.raw);
  if (/<sitemapindex/i.test(root.raw)) {
    const children = urls.filter((u) => !/blog|news|\/(ja|de|fr|es|pt|ko|zh)[-_/.]/i.test(u)).sort((a, b) => Number(/doc|develop|api|en/i.test(b)) - Number(/doc|develop|api|en/i.test(a))).slice(0, 3);
    const xmls = await Promise.all(children.map((u) => fetchPage(u, 8000)));
    urls = xmls.flatMap((x) => (x ? locs(x.raw) : []));
  }
  return urls.slice(0, 8000).map((url) => ({ url, text: decodeURIComponent(new URL(url).pathname).replace(/[-_/]+/g, " ").trim() }));
}

/** What each page might answer. A page can fall in several buckets. */
export const BUCKETS = {
  oauth: /oauth|authori[sz]ation|authenticat|\bauth\b|access token/i,
  review: /review|publish|submission|submit|approv|verif|distribut|marketplace|listing|go live|launch|production/i,
  scopes: /scope|permission/i,
  limits: /rate.?limit|limits|quota|beta|private app|development mode|test users|pricing|plans|tiers|connections/i,
  admin: /admin|install|consent|allowlist|whitelist/i,
  create: /creat\w* (an? |your )?(oauth |public |new )?(app|application|integration|client)|regist|getting started|quick ?start|build (an? )?(app|integration)/i,
  changes: /changelog|release notes|what.s new|deprecat|migrat/i,
} as const;
type Bucket = keyof typeof BUCKETS;
const QUOTA: Record<Bucket, number> = { oauth: 3, review: 4, scopes: 2, limits: 1, admin: 1, create: 1, changes: 1 };

const NOISE = /\/(ja|de|fr|es|pt|ko|zh|it|nl|ru|tr|pl)(-[a-z]+)?\/|\/api-?reference\/|\/reference\/|\/api-docs\/[^/]+\/[^/]+\/|\/docs\/api\/|\/(objects|enums|input-objects|connections|mutations|queries|unions|interfaces|scalars|endpoints)\/|\/blog\/|\/sdk\/|changelog\/\d|\.(png|jpg|svg|pdf|zip)$/i;

/** Pick the pages most likely to answer the nine questions, a few per topic. */
export function pickPages(links: Link[], inScope: (url: string) => boolean, already: Set<string>, max = 12): { link: Link; bucket: Bucket }[] {
  const scored = links
    .filter((l) => inScope(l.url) && !NOISE.test(l.url) && !already.has(l.url))
    .map((l) => {
      const hay = `${l.text} ${new URL(l.url).pathname.replace(/[-_/]/g, " ")}`;
      const buckets = (Object.keys(BUCKETS) as Bucket[]).filter((b) => BUCKETS[b].test(hay));
      let score = buckets.length * 2 - Math.max(new URL(l.url).pathname.split("/").length - 6, 0);
      if (/oauth/i.test(hay)) score += 4;
      if (/app review|review process|submit\w* (your )?app|publish\w* (your )?app|app submission|rejection/i.test(hay)) score += 4;
      if (/^(get|list|post|put|patch|delete|create|update|revoke|introspect) [a-z]/i.test(l.text) && !/app|oauth/i.test(l.text.split(" — ")[0])) score -= 6; // endpoint reference pages
      return { link: l, buckets, score };
    })
    .filter((s) => s.buckets.length > 0 && s.score > 0)
    .sort((a, b) => b.score - a.score);

  const picked: { link: Link; bucket: Bucket }[] = [];
  const used = new Set<string>();
  for (const bucket of Object.keys(QUOTA) as Bucket[]) {
    for (const s of scored.filter((s) => s.buckets.includes(bucket)).slice(0, QUOTA[bucket] + 2)) {
      if (picked.filter((p) => p.bucket === bucket).length >= QUOTA[bucket]) break;
      if (used.has(s.link.url)) continue;
      used.add(s.link.url);
      picked.push({ link: s.link, bucket });
    }
  }
  return picked.slice(0, max);
}
