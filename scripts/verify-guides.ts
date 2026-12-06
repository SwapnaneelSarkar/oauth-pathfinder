/**
 * Re-fetch every source and check each claim's quote is really on the page.
 * Writes claim.check back into the guide file. Usage: tsx scripts/verify-guides.ts [slug...] [--dry]
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { Guide } from "../src/lib/schema.ts";
import { fetchPageText, quoteInText } from "../server/textmatch.ts";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const dir = new URL("../data/guides/", import.meta.url);
const slugs = args.filter((a) => !a.startsWith("--")).length
  ? args.filter((a) => !a.startsWith("--"))
  : readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));

for (const slug of slugs) {
  const file = new URL(`${slug}.json`, dir);
  const guide = Guide.parse(JSON.parse(readFileSync(file, "utf8")));
  const pages = new Map<string, Awaited<ReturnType<typeof fetchPageText>>>();
  await Promise.all(
    guide.sources.map(async (s) => pages.set(s.id, await fetchPageText(s.url))),
  );
  let found = 0, missing = 0, unchecked = 0;
  for (const claim of guide.claims) {
    if (!claim.quote || !claim.sourceId) { claim.check = "not_checked"; unchecked++; continue; }
    const page = pages.get(claim.sourceId);
    const ok = !!page?.text && quoteInText(claim.quote, page.text);
    claim.check = ok ? "quote_found" : "quote_not_found";
    if (ok) found++;
    else {
      missing++;
      const src = guide.sources.find((s) => s.id === claim.sourceId);
      console.log(`  ✗ ${slug}/${claim.id} [HTTP ${page?.status}] ${src?.url}\n      "${claim.quote.slice(0, 140)}"`);
    }
  }
  console.log(`${slug}: ${found} quotes found, ${missing} not found, ${unchecked} without quotes`);
  if (!dry) writeFileSync(file, JSON.stringify(guide, null, 2) + "\n");
}
