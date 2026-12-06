import type { Range } from "./schema.ts";

function span(lo: number, hi: number, unit: string, one?: string): string {
  const u = hi === 1 && one ? one : unit;
  if (lo === hi) return `${hi} ${u}`;
  if (lo <= 0) return `up to ${hi} ${u}`;
  return `${lo}–${hi} ${u}`;
}

/** Hands-on time: "20 min", "1–3 h" */
export function effort(r: Range): string {
  if (r.max <= 0) return "none";
  if (r.max < 1) return span(Math.round(r.min * 60), Math.round(r.max * 60), "min");
  if (r.min > 0 && r.min < 1) return `${Math.round(r.min * 60)} min–${Math.round(r.max * 2) / 2} h`;
  return span(Math.round(r.min * 2) / 2, Math.round(r.max * 2) / 2, "h");
}

/** Waiting on others: "none", "same day", "3–10 days", "2–6 wk", "3–6 mo" */
export function wait(r: Range): string {
  if (r.max <= 0) return "none";
  if (r.max < 1) return "same day";
  if (r.max >= 90) return span(Math.round(r.min / 30), Math.round(r.max / 30), "mo");
  if (r.max >= 21) return span(Math.round(r.min / 7), Math.round(r.max / 7), "wk");
  return span(Math.round(r.min), Math.round(r.max), "days", "day");
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
