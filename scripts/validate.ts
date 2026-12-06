/** Validate guide JSON against the schema and check internal references. Usage: tsx scripts/validate.ts [slug...] */
import { readFileSync, readdirSync } from "node:fs";
import { Guide } from "../src/lib/schema.ts";

const dir = new URL("../data/guides/", import.meta.url);
const slugs = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));

let failed = false;
for (const slug of slugs) {
  const raw = JSON.parse(readFileSync(new URL(`${slug}.json`, dir), "utf8"));
  const parsed = Guide.safeParse(raw);
  if (!parsed.success) {
    failed = true;
    console.log(`✗ ${slug}: schema errors`);
    for (const issue of parsed.error.issues.slice(0, 25)) console.log(`   ${issue.path.join(".")}: ${issue.message}`);
    continue;
  }
  const g = parsed.data;
  const problems: string[] = [];
  const claimIds = new Set(g.claims.map((c) => c.id));
  const sourceIds = new Set(g.sources.map((s) => s.id));
  const pathIds = new Set(g.paths.map((p) => p.id));
  const refs = (where: string, ids: string[]) =>
    ids.forEach((id) => !claimIds.has(id) && problems.push(`${where} → unknown claim ${id}`));
  if (!pathIds.has(g.defaultPathId)) problems.push(`defaultPathId ${g.defaultPathId} not in paths`);
  refs("oauth", g.oauth.claimIds);
  g.paths.forEach((p) => {
    refs(`path ${p.id}`, p.claimIds);
    refs(`path ${p.id}.firstConnection`, p.firstConnection.claimIds);
    refs(`path ${p.id}.production`, p.production.claimIds);
  });
  g.steps.forEach((s) => {
    refs(`step ${s.id}`, s.claimIds);
    s.paths.forEach((p) => !pathIds.has(p) && problems.push(`step ${s.id} → unknown path ${p}`));
  });
  [...g.limits, ...g.customerGates].forEach((n) => {
    refs(`note "${n.title}"`, n.claimIds);
    n.paths.forEach((p) => !pathIds.has(p) && problems.push(`note "${n.title}" → unknown path ${p}`));
  });
  g.blockers.forEach((b, i) => refs(`blocker ${i}`, b.claimIds));
  g.recentChanges.forEach((r, i) => refs(`recentChange ${i}`, r.claimIds));
  g.claims.forEach((c) => {
    if (c.sourceId && !sourceIds.has(c.sourceId)) problems.push(`claim ${c.id} → unknown source ${c.sourceId}`);
    if ((c.level === "official" || c.level === "community") && (!c.sourceId || !c.quote))
      problems.push(`claim ${c.id} is ${c.level} but has no source/quote`);
  });
  if (g.checklist.length !== 9) problems.push(`checklist has ${g.checklist.length} items, expected 9`);
  if (problems.length) {
    failed = true;
    console.log(`✗ ${slug}: ${problems.length} reference problems`);
    problems.slice(0, 30).forEach((p) => console.log(`   ${p}`));
  } else {
    console.log(`✓ ${slug}: ${g.claims.length} claims, ${g.sources.length} sources, ${g.paths.length} paths, ${g.steps.length} steps`);
  }
}
process.exit(failed ? 1 : 0);
