import type { Path } from "../lib/schema.ts";
import { effort, wait } from "../lib/format.ts";

/** Widths on a log scale of hours, so a 30-minute setup and a 6-week wait both stay visible. */
const weight = (hours: number) => Math.max(Math.log10(1 + Math.max(hours, 0)), 0.2);

type Segment = { kind: "effort" | "wait" | "blocked"; hours: number; label: string };

function segmentsFor(path: Path, provider: string): { segments: Segment[]; firstAfter: number } {
  const first = path.firstConnection;
  const prod = path.production;
  const closed = path.gate === "closed";
  const segments: Segment[] = [{ kind: "effort", hours: first.effortHours.max, label: `${effort(first.effortHours)} setup` }];
  if (first.waitDays.max > 0) segments.push({ kind: "wait", hours: first.waitDays.max * 24, label: `${wait(first.waitDays)} wait` });
  const firstAfter = segments.length;
  const extraEffort = Math.max(prod.effortHours.max - first.effortHours.max, 0);
  if (extraEffort > 0) segments.push({ kind: "effort", hours: extraEffort, label: "review prep" });
  const extraWait = Math.max(prod.waitDays.max - first.waitDays.max, 0);
  if (closed) segments.push({ kind: "blocked", hours: 24 * 60, label: "no route for new apps" });
  else if (extraWait > 0) segments.push({ kind: "wait", hours: extraWait * 24, label: `waiting on ${provider}` });
  return { segments, firstAfter };
}

/**
 * The route from nothing to "any customer can connect".
 * Solid green = your hands-on time. Dashed yellow = waiting on the provider.
 */
export function RouteStrip({ path, provider }: { path: Path; provider: string }) {
  const { segments, firstAfter } = segmentsFor(path, provider);
  const closed = path.gate === "closed";
  const first = path.firstConnection;
  const prod = path.production;

  return (
    <figure className="rounded-xl border border-rule bg-paper p-5 sm:p-7">
      <figcaption className="sr-only">
        First user: {effort(first.effortHours)} of your time, {wait(first.waitDays)} waiting. Any customer:{" "}
        {closed ? "not available to new apps" : `${effort(prod.effortHours)} of your time, ${wait(prod.waitDays)} waiting`}.
      </figcaption>
      <div className="hidden items-start pt-7 sm:flex" aria-hidden>
        <Station label="Start" />
        {segments.map((s, i) => (
          <div key={i} className="contents">
            <div style={{ flexGrow: weight(s.hours), flexBasis: 0 }} className="min-w-10 px-1.5 pt-[5px]">
              <div className={`draw track-${s.kind}`} style={{ animationDelay: `${i * 160}ms` }} />
              <div
                className={`mt-2.5 truncate text-center font-mono text-[12px] ${
                  s.kind === "effort" ? "text-go" : s.kind === "wait" ? "text-wait" : "text-stop"
                }`}
              >
                {s.label}
              </div>
            </div>
            {i + 1 === firstAfter && i + 1 < segments.length && <Station label="First user" strong />}
          </div>
        ))}
        <Station label={firstAfter === segments.length && !closed ? "Everyone" : "Any customer"} strong blocked={closed} end />
      </div>

      <VerticalRoute segments={segments} firstAfter={firstAfter} closed={closed} />

      <div className="mt-6 grid gap-5 border-t border-rule pt-5 sm:grid-cols-2">
        <Milestone title="Your first user connects" summary={first.summary} effortText={effort(first.effortHours)} waitText={wait(first.waitDays)} />
        <Milestone
          title={closed ? "Any customer: not available" : "Any customer can connect"}
          summary={prod.summary}
          effortText={closed ? "—" : effort(prod.effortHours)}
          waitText={closed ? "—" : wait(prod.waitDays)}
        />
      </div>
    </figure>
  );
}

/** Phones: the same route, top to bottom. */
function VerticalRoute({ segments, firstAfter, closed }: { segments: Segment[]; firstAfter: number; closed: boolean }) {
  const dot = (label: string, blocked = false) => (
    <li className="flex items-center gap-3">
      <span className={`block size-4 shrink-0 rounded-full border-[3.5px] bg-paper ${blocked ? "border-stop" : "border-ink"}`} />
      <span className={`text-[14px] font-extrabold ${blocked ? "text-stop" : ""}`}>{label}</span>
    </li>
  );
  return (
    <ol className="sm:hidden" aria-hidden>
      {dot("Start")}
      {segments.map((s, i) => (
        <div key={i} className="contents">
          <li className="flex items-center gap-3 py-1">
            <span className="flex w-4 shrink-0 justify-center">
              <span
                className={`block h-9 w-[6px] rounded-full ${
                  s.kind === "effort" ? "bg-go" : s.kind === "wait" ? "bg-[repeating-linear-gradient(180deg,var(--color-sign)_0_8px,transparent_8px_13px)]" : "bg-[repeating-linear-gradient(135deg,var(--color-stop)_0_4px,var(--color-stop-soft)_4px_8px)]"
                }`}
              />
            </span>
            <span className={`font-mono text-[12.5px] ${s.kind === "effort" ? "text-go" : s.kind === "wait" ? "text-wait" : "text-stop"}`}>{s.label}</span>
          </li>
          {i + 1 === firstAfter && i + 1 < segments.length && dot("First user")}
        </div>
      ))}
      {dot(firstAfter === segments.length && !closed ? "Everyone" : "Any customer", closed)}
    </ol>
  );
}

function Station({ label, strong, blocked, end }: { label: string; strong?: boolean; blocked?: boolean; end?: boolean }) {
  return (
    <div className="relative flex w-0 shrink-0 justify-center">
      <span
        className={`relative z-10 block shrink-0 rounded-full border-[3.5px] bg-paper ${strong ? "size-[18px]" : "size-3.5 mt-0.5"} ${
          blocked ? "border-stop" : "border-ink"
        }`}
      />
      <span
        className={`absolute -top-7 whitespace-nowrap text-[13px] font-extrabold ${blocked ? "text-stop" : "text-ink"} ${
          end ? "right-0 translate-x-2" : label === "Start" ? "left-0 -translate-x-1" : ""
        }`}
      >
        {label}
      </span>
    </div>
  );
}

function Milestone({ title, summary, effortText, waitText }: { title: string; summary: string; effortText: string; waitText: string }) {
  return (
    <div>
      <div className="text-[16px] font-extrabold">{title}</div>
      <dl className="mt-1 flex flex-wrap gap-x-6 font-mono text-[13.5px]">
        <div><dt className="inline text-slate">your time </dt><dd className="inline font-semibold text-go">{effortText}</dd></div>
        <div><dt className="inline text-slate">waiting </dt><dd className="inline font-semibold text-wait">{waitText}</dd></div>
      </dl>
      <p className="mt-1.5 text-[15px] text-slate">{summary}</p>
    </div>
  );
}

/** A compact version for list rows: proportions only, no labels. */
export function MiniRoute({ path }: { path: Path }) {
  const { segments, firstAfter } = segmentsFor(path, "");
  return (
    <div className="flex items-center gap-[3px]" aria-hidden>
      <span className="size-2 shrink-0 rounded-full border-2 border-ink" />
      {segments.map((s, i) => (
        <div key={i} className="contents">
          <div style={{ flexGrow: weight(s.hours), flexBasis: 0 }} className={`min-w-2 !h-[5px] track-${s.kind}`} />
          {i + 1 === firstAfter && <span className="size-2 shrink-0 rounded-full border-2 border-ink bg-paper" />}
        </div>
      ))}
      <span className={`size-2.5 shrink-0 rounded-full border-2 ${path.gate === "closed" ? "border-stop" : "border-ink"} bg-paper`} />
    </div>
  );
}
