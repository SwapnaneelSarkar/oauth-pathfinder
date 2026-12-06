import { gunzipSync } from "node:zlib";
import { assertPublicHttps } from "./probe.ts";
import { htmlToText } from "./textmatch.ts";

/** How the agent fetches and reads public pages. Every URL goes through the public-HTTPS guard first. */

export const UA = "Mozilla/5.0 (compatible; PathfinderResearch/1.0; +https://github.com/SwapnaneelSarkar/oauth-pathfinder)";

export type Link = { text: string; url: string };
export type Page = {
  url: string; // final URL after redirects
  status: number;
  type: "html" | "text";
  title: string;
  /** Readable text: paragraphs and list items on their own lines, headings prefixed with "# ". */
  text: string;
  links: Link[];
  raw: string;
};

export async function fetchPage(raw: string, timeoutMs = 9000): Promise<Page | null> {
  try {
    const signal = AbortSignal.timeout(timeoutMs);
    let url = await assertPublicHttps(raw);
    let res: Response;
    // Follow redirects by hand so every hop passes the public-HTTPS check.
    for (let hop = 0; ; hop++) {
      res = await fetch(url, {
        headers: { "user-agent": UA, accept: "text/html,*/*;q=0.8" },
        redirect: "manual",
        signal,
      });
      const location = res.headers.get("location");
      if (res.status < 300 || res.status >= 400 || !location) break;
      if (hop === 5) return null;
      url = await assertPublicHttps(new URL(location, url).toString());
    }
    const contentType = res.headers.get("content-type") ?? "";
    const gz = /gzip/.test(contentType) || url.pathname.endsWith(".gz");
    if (!gz && !/html|text|markdown|json|xml/.test(contentType)) return null;
    const body = (gz ? gunzipSync(Buffer.from(await res.arrayBuffer())).toString("utf8") : await res.text()).slice(0, 3_000_000);
    const finalUrl = url.toString();
    if (/html/.test(contentType) || /^\s*<(!doctype|html)/i.test(body)) {
      return { url: finalUrl, status: res.status, type: "html", title: titleOf(body), text: readableHtml(body), links: htmlLinks(body, finalUrl), raw: body };
    }
    return { url: finalUrl, status: res.status, type: "text", title: body.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? "", text: readableMarkdown(body), links: markdownLinks(body, finalUrl), raw: body };
  } catch {
    return null;
  }
}

function titleOf(html: string): string {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1];
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  return htmlToText(og ?? title ?? "").replace(/\s+/g, " ").trim();
}

export function siteName(html: string): string | null {
  const og = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i)?.[1];
  return og ? htmlToText(og).trim() : null;
}

/** Main content only, when the page marks it; block elements become line breaks so sentences don't run together. */
function readableHtml(html: string): string {
  const main = html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html;
  const blocks = main
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|button)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<h[1-6][^>]*>/gi, "\n# ")
    .replace(/<\/(p|li|h[1-6]|div|tr|td|th|section|article|blockquote|pre|dd|dt)>|<br\s*\/?>/gi, "\n");
  return htmlToText(blocks)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function readableMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s*(?:[-*+]|\d+\.)\s+/, "")
        .replace(/^\s*>\s?/, "")
        .replace(/^:::.*$/, "")
        .replace(/^\s*\|.*\|\s*$/, "") // tables read badly as sentences
        .replace(/^(#{1,6})\s+/, "# ")
        .replace(/\*\*|__|`/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}

function absolute(href: string, base: string): string | null {
  try {
    const u = new URL(href, base);
    if (u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

function htmlLinks(html: string, base: string): Link[] {
  const out: Link[] = [];
  for (const m of html.matchAll(/<a\s[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = absolute(m[1].replace(/&amp;/g, "&"), base);
    const text = htmlToText(m[2]).replace(/\s+/g, " ").trim();
    if (url && text) out.push({ url, text: text.slice(0, 120) });
  }
  return out;
}

/** llms.txt style: "- [Title](url): description". */
export function markdownLinks(md: string, base: string): Link[] {
  const out: Link[] = [];
  for (const m of md.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)(?::\s*([^\n]*))?/g)) {
    const url = absolute(m[2], base);
    if (url) out.push({ url, text: `${m[1]}${m[3] ? ` — ${m[3]}` : ""}`.slice(0, 200) });
  }
  return out;
}

/** "developers.zoom.us" → "zoom.us"; "quickbooks.intuit.com" → "intuit.com"; keeps "xero.co.uk". */
export function rootDomain(hostname: string): string {
  const labels = hostname.toLowerCase().replace(/\.$/, "").split(".");
  const twoPart = /^(co|com|org|net|gov|ac)\.[a-z]{2}$/.test(labels.slice(-2).join("."));
  return labels.slice(twoPart ? -3 : -2).join(".");
}

/** Runs tasks with at most `limit` in flight. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    }),
  );
  return results;
}

/** Wraps async work so at most `n` run at once; callers still get their own promise back. */
export function limiter(n: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= n) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}
