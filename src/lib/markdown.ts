import type { Guide, Path } from "./schema.ts";
import { effort, wait } from "./format.ts";
import { GATE_LABEL, difficulty } from "./score.ts";

const OWNER = { agent: "Agent", assist: "Agent drafts, you submit", you: "You" } as const;

/** A paste-able version of the guide for tickets and docs. Citations become [n] links to the source list. */
export function guideToMarkdown(guide: Guide, path: Path, pageUrl: string): string {
  const n = (id: string) => guide.claims.findIndex((c) => c.id === id) + 1;
  const cite = (ids: string[]) => (ids.length ? " " + ids.map((id) => `[${n(id)}]`).join("") : "");
  const applies = (paths: string[]) => paths.length === 0 || paths.includes(path.id);
  const d = difficulty(path);
  const out: string[] = [];

  out.push(`# ${guide.name}: getting your OAuth app approved`, "");
  out.push(`**Path:** ${path.label} — ${path.useCase}`);
  out.push(`**Verdict:** ${path.verdict}`);
  out.push(`**Difficulty:** ${d.label} (${d.reasons.join(", ")}) · **Gate:** ${GATE_LABEL[path.gate]}`);
  out.push(
    `**First user connected:** ${effort(path.firstConnection.effortHours)} of your time, ${wait(path.firstConnection.waitDays)} waiting`,
    `**Any customer can connect:** ${effort(path.production.effortHours)} of your time, ${wait(path.production.waitDays)} waiting`,
  );
  if (path.startFirst) out.push(`**Start first:** ${path.startFirst}`);
  if (path.costNote) out.push(`**Cost:** ${path.costNote}`);
  out.push("", `Source: ${pageUrl}`, "");

  out.push("## Steps", "");
  guide.steps.filter((s) => applies(s.paths)).forEach((s, i) => {
    out.push(`${i + 1}. [ ] **${s.title}** — ${OWNER[s.owner]} · ${effort(s.effortHours)}${s.waitDays.max > 0 ? ` · wait ${wait(s.waitDays)}` : ""}${cite(s.claimIds)}`);
    out.push(`   ${s.detail}`);
  });

  const limits = guide.limits.filter((l) => applies(l.paths));
  if (limits.length) {
    out.push("", "## Limits before approval", "");
    limits.forEach((l) => out.push(`- **${l.title}.** ${l.detail}${cite(l.claimIds)}`));
  }
  if (guide.customerGates.length) {
    out.push("", "## What your customer's admin controls", "");
    guide.customerGates.forEach((l) => out.push(`- **${l.title}.** ${l.detail}${cite(l.claimIds)}`));
  }
  if (guide.blockers.length) {
    out.push("", "## If you get stuck", "");
    guide.blockers.forEach((b) => out.push(`- **${b.symptom}** — ${b.cause} Fix: ${b.fix}${cite(b.claimIds)}`));
  }
  if (guide.uncertainties.length) {
    out.push("", "## Not verified", "");
    guide.uncertainties.forEach((u) => out.push(`- ${u.question} (${u.why})`));
  }
  out.push("", "## Evidence", "");
  guide.claims.forEach((c, i) => {
    const src = guide.sources.find((s) => s.id === c.sourceId);
    out.push(`${i + 1}. ${c.text} — _${c.level}_${src ? ` · ${src.url}` : ""}${c.quote ? `\n   > ${c.quote}` : ""}`);
  });
  return out.join("\n") + "\n";
}
