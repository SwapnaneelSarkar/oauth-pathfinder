/**
 * Run a live investigation from the terminal and print what it found.
 * Usage: npx tsx scripts/investigate.ts "Calendly" [--save]
 */
import { investigate } from "../server/agent.ts";
import { saveGuide } from "../server/store.ts";
import { difficulty } from "../src/lib/score.ts";
import { effort, wait } from "../src/lib/format.ts";

const [query, flag] = process.argv.slice(2);
if (!query) throw new Error('Usage: tsx scripts/investigate.ts "App name or website"');
const guide = await investigate(query, (e) => {
  if (e.type === "status") console.log(`\n== ${e.text}`);
  if (e.type === "provider") console.log(`   ${e.name} · ${e.domain}${e.docsUrl ? ` · docs ${e.docsUrl}` : ""}`);
  if (e.type === "read") console.log(`   read   ${e.title?.slice(0, 50)} ${e.url}`);
  if (e.type === "probe") console.log(`   probe  ${e.probe.target}\n          ${e.probe.observation}`);
  if (e.type === "finding") console.log(`   Q${e.question} ${e.claim.text}\n          “${e.claim.quote}”`);
});
const path = guide.paths[0];
const d = difficulty(path);
console.log(`\n${guide.name}: ${path.gate} · ${d.label} · first user ${effort(path.firstConnection.effortHours)} + ${wait(path.firstConnection.waitDays)} · any customer ${wait(path.production.waitDays)}`);
console.log(path.verdict);
console.log(`${guide.claims.length} claims, ${guide.sources.length} sources, ${Math.round((guide.meta.durationMs ?? 0) / 1000)}s`);
console.log(guide.checklist.map((c, i) => `Q${i + 1}:${c.status}`).join("  "));
if (flag === "--save") { await saveGuide(guide); console.log(`saved /g/${guide.slug}`); }
