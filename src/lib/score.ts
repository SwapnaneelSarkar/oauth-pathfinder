import type { Gate, Path } from "./schema.ts";

export const GATE_LABEL: Record<Gate, string> = {
  self_serve: "No review",
  limited_until_review: "Limited until review",
  review_before_launch: "Review before launch",
  partner_only: "Partner access only",
  closed: "Closed to new apps",
  unknown: "Review not confirmed",
};

export const GATE_TONE: Record<Gate, "track" | "hold" | "stop"> = {
  self_serve: "track",
  limited_until_review: "hold",
  review_before_launch: "hold",
  partner_only: "stop",
  closed: "stop",
  unknown: "hold",
};

const BASE: Record<Gate, number> = { self_serve: 1, limited_until_review: 2, review_before_launch: 3, partner_only: 4, closed: 5, unknown: 0 };
const LABELS = ["", "Easy", "Moderate", "Involved", "Hard", "Effectively closed"];

/** Difficulty comes from facts in the guide, not from the model's opinion. */
export function difficulty(path: Path): { level: number; label: string; reasons: string[] } {
  if (path.gate === "unknown") return { level: 0, label: "Unclear", reasons: ["the docs we read didn't say whether apps are reviewed"] };
  const reasons = [GATE_LABEL[path.gate]];
  let level = BASE[path.gate];
  if (path.gate !== "closed") {
    if (path.production.waitDays.max > 14) { level++; reasons.push(`up to ${Math.round(path.production.waitDays.max / 7)} weeks of waiting`); }
    if (path.costUsd && path.costUsd.max > 0) { level++; reasons.push("a paid step"); }
    if (path.prerequisites.length >= 3) reasons.push(`${path.prerequisites.length} prerequisites`);
  }
  level = Math.min(level, path.gate === "closed" ? 5 : 4);
  return { level, label: LABELS[level], reasons };
}
