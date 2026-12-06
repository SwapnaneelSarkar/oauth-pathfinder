import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CHECKLIST, type Claim, type Guide, type Probe } from "../lib/schema.ts";
import { LIBRARY } from "../lib/guides.ts";
import { hostOf } from "../lib/format.ts";
import { LEVEL_LABEL } from "../components/ui.tsx";

/** What /api/generate streams. */
type InvestigationEvent =
  | { type: "status"; text: string; stage: number }
  | { type: "provider"; name: string; domain: string; docsUrl?: string }
  | { type: "search"; query: string }
  | { type: "read"; url: string; title?: string }
  | { type: "probe"; probe: Probe }
  | { type: "finding"; question: number; claim: Claim; url: string | null }
  | { type: "check"; claimId: string; result: string }
  | { type: "saved"; id: string; guide: Guide }
  | { type: "unavailable"; message: string }
  | { type: "error"; message: string };

type Row =
  | { kind: "status"; at: number; text: string }
  | { kind: "search"; at: number; text: string }
  | { kind: "read"; at: number; text: string; url: string }
  | { kind: "probe"; at: number; text: string; ok: boolean; observation: string }
  | { kind: "finding"; at: number; claim: Claim; url: string | null };

type Phase = "running" | "done" | "failed";

const STAGES = ["Find the docs", "Read and quote", "Test sign-in", "Write the guide"];

/** The finished guide is kept in this tab too, so its link works even before storage catches up. */
export const guideCacheKey = (id: string) => `pathfinder:guide:${id}`;

export function Investigate() {
  const [params] = useSearchParams();
  const query = params.get("q") ?? "";
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[]>([]);
  const [answered, setAnswered] = useState<number[]>(Array(9).fill(0));
  const [phase, setPhase] = useState<Phase>("running");
  const [stage, setStage] = useState(1);
  const [provider, setProvider] = useState<{ name: string; domain: string; docsUrl?: string } | null>(null);
  const [message, setMessage] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const start = useRef(Date.now());
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!query) return;
    start.current = Date.now();
    setRows([]); setAnswered(Array(9).fill(0)); setPhase("running"); setStage(1); setProvider(null); setMessage("");
    let timer = 0;

    const source = new EventSource(`/api/generate?q=${encodeURIComponent(query)}`);
    source.onmessage = (m) => {
      const e = JSON.parse(m.data) as InvestigationEvent;
      const at = Date.now() - start.current;
      switch (e.type) {
        case "status":
          setStage(e.stage);
          return setRows((r) => [...r, { kind: "status", at, text: e.text }]);
        case "provider": return setProvider(e);
        case "search": return setRows((r) => [...r, { kind: "search", at, text: e.query }]);
        case "read": return setRows((r) => [...r, { kind: "read", at, text: e.title || hostOf(e.url), url: e.url }]);
        case "probe": return setRows((r) => [...r, { kind: "probe", at, text: e.probe.target, ok: e.probe.ok, observation: e.probe.observation }]);
        case "finding":
          setAnswered((a) => a.map((n, i) => (i === e.question - 1 ? n + 1 : n)));
          return setRows((r) => [...r, { kind: "finding", at, claim: e.claim, url: e.url }]);
        case "check": return;
        case "saved":
          source.close();
          try { sessionStorage.setItem(guideCacheKey(e.id), JSON.stringify(e.guide)); } catch { /* storage unavailable */ }
          setStage(5);
          setPhase("done");
          timer = window.setTimeout(() => navigate(`/g/${e.id}`), 1200);
          return;
        case "unavailable":
        case "error":
          source.close();
          setPhase("failed");
          setMessage(e.message);
      }
    };
    source.onerror = () => {
      source.close();
      setPhase((p) => (p === "running" ? "failed" : p));
      setMessage((m) => m || "The connection to the investigation dropped.");
    };
    return () => {
      source.close();
      clearTimeout(timer);
    };
  }, [query, navigate, attempt]);

  useEffect(() => {
    if (phase !== "running") return;
    const t = setInterval(() => setElapsed(Date.now() - start.current), 500);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [rows.length]);

  const findings = rows.filter((r) => r.kind === "finding").length;
  const reads = rows.filter((r) => r.kind === "read").length;
  const probes = rows.filter((r) => r.kind === "probe").length;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-[14px] text-slate">
        <Link to="/" className="font-semibold hover:text-ink">Guides</Link> <span aria-hidden>›</span> Investigation
      </nav>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[14px] font-bold text-slate">{phase === "done" ? "Investigated" : "Investigating"}</div>
          <h1 className="text-[42px] font-extrabold sm:text-[56px]">{provider?.name ?? (query || "Nothing to investigate")}</h1>
          {provider && (
            <p className="mt-1 text-[15px] text-slate">
              <span className="font-mono text-[14px] text-ink">{provider.domain}</span>
              {provider.docsUrl && <> · docs at <a href={provider.docsUrl} target="_blank" rel="noreferrer" className="font-mono text-[14px] text-ink underline decoration-rule hover:decoration-ink">{hostOf(provider.docsUrl)}</a></>}
              {phase === "running" && <> · <Link to="/" className="font-semibold underline decoration-rule hover:decoration-ink">Wrong app? Search with its website</Link></>}
            </p>
          )}
        </div>
        {phase === "running" && (
          <Link to="/" className="rounded-lg border border-rule bg-paper px-4 py-2 text-[14px] font-bold hover:border-ink">Stop</Link>
        )}
      </div>

      {phase !== "failed" && (
        <>
          <ol className="mt-6 grid max-w-3xl grid-cols-4 gap-2" aria-label="Progress">
            {STAGES.map((label, i) => {
              const state = stage > i + 1 ? "done" : stage === i + 1 ? "now" : "later";
              return (
                <li key={label} aria-current={state === "now" ? "step" : undefined}>
                  <div className={`h-2 rounded-full ${state === "done" ? "bg-go" : state === "now" ? "track-wait" : "bg-rule"}`} />
                  <div className={`mt-2 text-[13.5px] font-bold ${state === "later" ? "text-slate" : "text-ink"}`}>{label}</div>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 font-mono text-[13px] text-slate" aria-live="polite">
            {phase === "running" && (
              <span className="inline-flex items-center gap-2">
                <span className="inline-block size-2 animate-pulse rounded-full bg-go" />
                {Math.round(elapsed / 1000)}s · usually under 30s
              </span>
            )}
            <span>{reads} pages read</span>
            <span>{findings} quotes kept</span>
            {probes > 0 && <span>{probes} requests sent</span>}
          </div>
        </>
      )}

      {phase === "failed" && (
        <div className="mt-6 max-w-3xl rounded-xl border border-rule bg-paper px-5 py-4 text-[15.5px]">
          <p className="text-[17px] font-extrabold">{message}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setAttempt((a) => a + 1)} className="rounded-lg bg-ink px-4 py-1.5 text-[14px] font-bold text-paper hover:bg-go">
              Try again
            </button>
            <span className="px-1 text-[14px] text-slate">or open a ready guide:</span>
            {LIBRARY.map((g) => (
              <Link key={g.slug} to={`/guides/${g.slug}`} className="rounded-lg border border-rule bg-paper px-3 py-1.5 text-[14px] font-bold hover:border-ink">
                {g.name}
              </Link>
            ))}
          </div>
        </div>
      )}

      {(phase !== "failed" || reads > 0) && (
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <section aria-label="Investigation log" className="min-h-72 rounded-xl border border-rule bg-paper">
            <div className="border-b border-rule px-5 py-3 text-[12px] font-extrabold uppercase tracking-[0.12em] text-slate">What the agent is doing</div>
            {rows.length === 0 && phase === "running" && <p className="px-5 py-4 text-slate">Starting…</p>}
            <ul className="divide-y divide-rule/70 px-2 sm:px-3">
              {rows.map((row, i) => (
                <li key={i} className="rise grid grid-cols-[3.4rem_4.4rem_minmax(0,1fr)] gap-3 px-2 py-3 text-[14.5px]">
                  <span className="font-mono text-[12px] text-slate">{(row.at / 1000).toFixed(1)}s</span>
                  <Verb row={row} />
                  <RowBody row={row} />
                </li>
              ))}
            </ul>
            {phase === "done" && <p className="border-t border-rule px-5 py-4 font-extrabold text-go">Guide ready. Opening it now…</p>}
            <div ref={logEnd} />
          </section>

          <aside className="self-start lg:sticky lg:top-6">
            <h2 className="border-b-2 border-ink pb-2 text-[17px] font-extrabold">The nine questions</h2>
            <p className="mt-2 text-[14px] text-slate">Every guide answers these, or says it couldn't.</p>
            <ol className="mt-4 space-y-3">
              {CHECKLIST.map((q, i) => (
                <li key={q} className="flex gap-3 text-[14.5px]">
                  <span className={`mt-1 inline-flex size-4 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold ${answered[i] > 0 ? "border-go bg-go text-paper" : "border-rule"}`} aria-hidden>
                    {answered[i] > 0 ? "✓" : ""}
                  </span>
                  <span className={answered[i] > 0 ? "" : "text-slate"}>
                    {q}
                    {answered[i] > 0 && <span className="ml-1.5 font-mono text-[12px] text-go">{answered[i]} found</span>}
                  </span>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      )}
    </div>
  );
}

function Verb({ row }: { row: Row }) {
  const map = { status: ["", "text-slate"], search: ["look up", "text-slate"], read: ["read", "text-slate"], probe: ["request", "text-ink"], finding: ["quote", "text-go"] } as const;
  const [label, tone] = map[row.kind];
  return <span className={`font-mono text-[12px] uppercase ${tone}`}>{label}</span>;
}

function RowBody({ row }: { row: Row }) {
  if (row.kind === "status") return <span className="font-semibold">{row.text}</span>;
  if (row.kind === "search") return <span className="font-mono text-[13px]">{row.text}</span>;
  if (row.kind === "read")
    return (
      <a href={row.url} target="_blank" rel="noreferrer" className="truncate hover:underline">
        {row.text} <span className="font-mono text-[12px] text-slate">{hostOf(row.url)}</span>
      </a>
    );
  if (row.kind === "probe")
    return (
      <span className="min-w-0">
        <span className="block truncate font-mono text-[12px]">{row.text}</span>
        <span className={`font-mono text-[12px] ${row.ok ? "text-go" : "text-slate"}`}>{row.observation}</span>
      </span>
    );
  return (
    <span className="min-w-0">
      <span className="font-semibold">{row.claim.text}</span>
      {row.claim.quote && <span className="mt-1 block border-l-[3px] border-sign pl-3 text-[14px] text-slate">“{row.claim.quote}”</span>}
      <span className="mt-1 block font-mono text-[11px] uppercase tracking-wide text-slate">
        {LEVEL_LABEL[row.claim.level]}
        {row.url && <> · {hostOf(row.url)}</>}
      </span>
    </span>
  );
}
