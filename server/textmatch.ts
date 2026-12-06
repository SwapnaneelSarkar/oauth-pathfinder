/** Deterministic quote checking: is this quote really on that page? */

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–",
  rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', hellip: "…",
};

export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’‚′`]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[​-‍﻿]/g, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** True if every fragment of the quote (split on ellipses) appears in order. */
export function quoteInText(quote: string, pageText: string): boolean {
  const page = normalize(pageText);
  const parts = quote
    .split(/\.\.\.|…|\[\.\.\.\]/)
    .map((p) => normalize(p).replace(/^[\s"'.,;:]+|[\s"'.,;:]+$/g, ""))
    .filter((p) => p.length > 0);
  if (parts.length === 0) return false;
  let from = 0;
  for (const part of parts) {
    const at = page.indexOf(part, from);
    if (at === -1) return false;
    from = at + part.length;
  }
  return true;
}

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export async function fetchPageText(url: string, timeoutMs = 15000): Promise<{ ok: boolean; status: number; text: string }> {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8" },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await res.text();
    const type = res.headers.get("content-type") ?? "";
    return { ok: res.ok, status: res.status, text: type.includes("html") ? htmlToText(body) : body };
  } catch {
    return { ok: false, status: 0, text: "" };
  }
}
