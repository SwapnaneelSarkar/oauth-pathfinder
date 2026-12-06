import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { CHECKLIST, type Guide, type Phase, type Step } from "../lib/schema.ts";
import { LIBRARY } from "../lib/guides.ts";
import { difficulty } from "../lib/score.ts";
import { effort, hostOf, wait } from "../lib/format.ts";
import { guideToMarkdown } from "../lib/markdown.ts";
import { RouteStrip } from "../components/RouteStrip.tsx";
import { Cite, CheckLabel, CopyButton, DifficultyMeter, GatePlate, GuideContext, LEVEL_LABEL, OwnerTag, Section } from "../components/ui.tsx";
import { guideCacheKey } from "./Investigate.tsx";

const PHASE_LABEL: Record<Phase, string> = {
  prepare: "Prepare",
  register: "Register",
  configure: "Configure",
  test: "Test",
  review: "Review",
  launch: "Launch",
  maintain: "Keep it running",
};

const TIER_LABEL = {
  tested: "Setup tested, sources checked",
  source_checked: "Sources checked",
  agent_draft: "Agent draft, not reviewed",
};

const SECTIONS = [
  ["steps", "Steps"],
  ["before-approval", "Before approval"],
  ["stuck", "If you get stuck"],
  ["drafts", "Drafts"],
  ["checked", "What we checked"],
  ["evidence", "Sources"],
] as const;

/** /guides/:slug (library) */
export function LibraryGuide() {
  const { slug } = useParams();
  const guide = LIBRARY.find((g) => g.slug === slug);
  return guide ? <GuideView guide={guide} /> : <Missing />;
}

/** /g/:id (written by the live agent) */
export function GeneratedGuide() {
  const { id = "" } = useParams();
  const [state, setState] = useState<{ guide?: Guide; missing?: boolean }>(() => {
    try {
      const cached = sessionStorage.getItem(guideCacheKey(id));
      return cached ? { guide: JSON.parse(cached) } : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    if (state.guide?.slug === id) return;
    fetch(`/api/guide?id=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((guide: Guide) => setState({ guide }))
      .catch(() => setState({ missing: true }));
  }, [id, state.guide?.slug]);
  if (state.missing) return <Missing rerun={id.replace(/-[a-z0-9]{5}$/, "").replace(/-/g, ".")} />;
  if (!state.guide) return <p className="py-28 text-center text-slate">Loading the guide…</p>;
  return <GuideView guide={state.guide} />;
}

function Missing({ rerun }: { rerun?: string }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-28 text-center">
      <h1 className="text-[36px] font-extrabold">{rerun ? "This guide has expired" : "No guide at this link"}</h1>
      <p className="mt-2 text-slate">
        {rerun ? `Live guides are kept for a while, then dropped. Running the investigation again takes under a minute and picks up any changes to the docs.` : "Check the link, or look the app up again."}
      </p>
      {rerun ? (
        <Link to={`/investigate?q=${encodeURIComponent(rerun)}`} className="mt-6 inline-block rounded-lg bg-ink px-5 py-2.5 font-bold text-paper hover:bg-go">Investigate {rerun} again</Link>
      ) : (
        <Link to="/" className="mt-6 inline-block rounded-lg bg-ink px-5 py-2.5 font-bold text-paper hover:bg-go">Look up an app</Link>
      )}
    </div>
  );
}

/** Ticked steps, kept in this browser only. */
function useDone(slug: string) {
  const key = `pathfinder:${slug}:done`;
  const [done, setDone] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; }
  });
  const toggle = (id: string) =>
    setDone((d) => {
      const next = d.includes(id) ? d.filter((x) => x !== id) : [...d, id];
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  return [done, toggle] as const;
}

function GuideView({ guide }: { guide: Guide }) {
  const [params, setParams] = useSearchParams();
  const path = guide.paths.find((p) => p.id === params.get("path")) ?? guide.paths.find((p) => p.id === guide.defaultPathId) ?? guide.paths[0];
  const applies = (paths: string[]) => paths.length === 0 || paths.includes(path.id);
  const steps = guide.steps.filter((s) => applies(s.paths));
  const limits = guide.limits.filter((l) => applies(l.paths));
  const gates = guide.customerGates.filter((g) => applies(g.paths));
  const d = difficulty(path);
  const [done, toggle] = useDone(guide.slug);
  const nextStep = steps.find((s) => !done.includes(s.id));
  const doneCount = steps.filter((s) => done.includes(s.id)).length;
  const quotes = useMemo(() => {
    const quoted = guide.claims.filter((c) => c.quote);
    return { total: quoted.length, found: quoted.filter((c) => c.check === "quote_found").length };
  }, [guide]);
  const provider = guide.name.split(" ")[0];

  const selectPath = (id: string) => setParams((p) => { p.set("path", id); return p; }, { replace: true });

  useEffect(() => { document.title = `${guide.name}: OAuth app approval · Pathfinder`; }, [guide.name]);

  return (
    <GuideContext.Provider value={guide}>
      <article className="pb-28">
        <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
          <nav aria-label="Breadcrumb" className="text-[14px] text-slate">
            <Link to="/" className="font-semibold hover:text-ink">Guides</Link> <span aria-hidden>›</span> {guide.name}
          </nav>

          <header className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-slate">
                {guide.category && <><span className="first-letter:uppercase">{guide.category}</span><span aria-hidden>·</span></>}
                <span className="font-mono">{guide.domain}</span>
              </div>
              <h1 className="mt-1 text-[44px] font-extrabold sm:text-[58px]">{guide.name}</h1>
              <p className="mt-4 max-w-3xl text-[22px] font-semibold leading-snug sm:text-[25px]">
                {path.verdict}
                <Cite ids={path.claimIds.slice(0, 2)} />
              </p>
              <p className="mt-4 max-w-3xl text-[16.5px] text-slate">{guide.summary}</p>
            </div>

            <aside aria-label="At a glance" className="self-start rounded-xl border border-rule bg-paper p-5">
              <div className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-slate">At a glance</div>
              <dl className="mt-3 space-y-3 text-[15px]">
                <Row label="Gate"><GatePlate gate={path.gate} /></Row>
                <Row label="Difficulty"><DifficultyMeter level={d.level} label={d.label} /></Row>
                <Row label="First user">
                  <span className="font-mono text-[14px]"><span className="text-go">{effort(path.firstConnection.effortHours)}</span>{path.firstConnection.waitDays.max > 0 && <span className="text-wait"> + {wait(path.firstConnection.waitDays)}</span>}</span>
                </Row>
                <Row label="Any customer">
                  <span className="font-mono text-[14px]">
                    {path.gate === "closed" ? <span className="text-stop">not available</span> : <><span className="text-go">{effort(path.production.effortHours)}</span> <span className="text-wait">+ {wait(path.production.waitDays)}</span></>}
                  </span>
                </Row>
                <Row label="Evidence">
                  <span className="text-[14px]">
                    {guide.meta.generator === "live"
                      ? `${quotes.total} quotes copied word for word from ${guide.sources.length} pages`
                      : `${quotes.found}/${quotes.total} quotes found on their pages`}
                  </span>
                </Row>
              </dl>
              <p className="mt-3 border-t border-rule pt-3 text-[13px] text-slate">
                Why {d.label.toLowerCase()}: {d.reasons.join(", ")}. {TIER_LABEL[guide.meta.tier]}, {(guide.meta.verifiedAt ?? guide.meta.generatedAt).slice(0, 10)}.
              </p>
            </aside>
          </header>

          <div className="mt-5 flex gap-2 sm:hidden">
            <CopyButton label="Copy as Markdown" text={() => guideToMarkdown(guide, path, window.location.href)} />
            <CopyButton label="Copy link" variant="solid" text={() => window.location.href} done="Link copied" />
          </div>

          {guide.meta.tier === "agent_draft" && (
            <p className="mt-6 max-w-3xl rounded-lg border-l-4 border-sign bg-wait-soft px-4 py-3 text-[15px]">
              Our agent wrote this guide{guide.meta.durationMs ? ` in ${Math.round(guide.meta.durationMs / 1000)} seconds` : ""} from {guide.name}'s public developer docs, and nobody has reviewed it yet.
              Each quote is copied word for word from the page it links to. Keyword rules decided what each quote answers, so read the quote before you rely on it.
              Yellow numbers are our estimates.
            </p>
          )}
          {!guide.oauth.supported && guide.meta.tier === "agent_draft" && (
            <p className="mt-6 max-w-3xl rounded-lg border-l-4 border-stop bg-stop-soft px-4 py-3 text-[15px]">
              We didn't find OAuth app docs for {guide.name} on the pages we read. It may use API keys only, or keep its OAuth docs behind a login.
            </p>
          )}
          {!guide.oauth.supported && guide.meta.tier !== "agent_draft" && (
            <p className="mt-6 max-w-3xl rounded-lg border-l-4 border-stop bg-stop-soft px-4 py-3 text-[15px]">
              {guide.name} doesn't offer OAuth to third-party apps.
              {guide.oauth.alternatives.length > 0 && <> Use {guide.oauth.alternatives.join(" or ")} instead.</>}
              <Cite ids={guide.oauth.claimIds} />
            </p>
          )}
        </div>

        {/* Pinned bar: switch path and jump around without scrolling back up. */}
        <div className="sticky top-0 z-20 mt-8 border-y border-rule bg-ground/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 pt-2.5 sm:px-6">
            <span id="path-label" className="hidden shrink-0 text-[13px] font-bold text-slate md:block">Your agent will</span>
            <PathTabs guide={guide} selected={path.id} onSelect={selectPath} />
          </div>
          <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 pb-2 pt-1.5 sm:px-6">
            <nav aria-label="On this page" className="no-scrollbar flex min-w-0 gap-5 overflow-x-auto text-[13.5px] font-semibold text-slate">
              {SECTIONS.map(([id, label]) => (
                <a key={id} href={`#${id}`} className="shrink-0 py-1 hover:text-ink">{id === "before-approval" && path.gate === "self_serve" ? "Limits" : label}</a>
              ))}
            </nav>
            <div className="ml-auto hidden shrink-0 gap-2 sm:flex">
              <CopyButton label="Copy as Markdown" text={() => guideToMarkdown(guide, path, window.location.href)} />
              <CopyButton label="Copy link" variant="solid" text={() => window.location.href} done="Link copied" />
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="mt-6 text-[15.5px] text-slate">
            <span className="font-bold text-ink">{path.label}:</span> {path.useCase}
            {path.scopes.length > 0 && <span className="mt-1 block break-all font-mono text-[12.5px]">Scopes: {path.scopes.join("  ")}</span>}
          </p>

          <div className="mt-5">
            <RouteStrip path={path} provider={provider} />
          </div>

          {(path.startFirst || path.prerequisites.length > 0 || path.costNote) && (
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              {path.startFirst && (
                <Callout tone="sign" title="Start this first">{path.startFirst}</Callout>
              )}
              {path.prerequisites.length > 0 && (
                <Callout title="You'll need">
                  <ul className="list-disc space-y-0.5 pl-5">{path.prerequisites.map((p, i) => <li key={i}>{p}</li>)}</ul>
                </Callout>
              )}
              {path.costNote && <Callout title="Cost">{path.costNote}</Callout>}
            </div>
          )}

          <div className="mt-16 grid gap-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Section
              id="steps"
              title="Steps"
              aside={<span className="font-mono text-[13px] text-slate">{doneCount} of {steps.length} done</span>}
            >
              <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-rule" aria-hidden>
                <div className="h-full rounded-full bg-go transition-all" style={{ width: `${steps.length ? (doneCount / steps.length) * 100 : 0}%` }} />
              </div>
              <ol>
                {steps.map((s, i) => (
                  <StepItem
                    key={s.id}
                    step={s}
                    index={i}
                    showPhase={i === 0 || steps[i - 1].phase !== s.phase}
                    done={done.includes(s.id)}
                    isNext={nextStep?.id === s.id}
                    onToggle={() => toggle(s.id)}
                  />
                ))}
              </ol>
              <p className="mt-4 text-[13px] text-slate">Ticks are saved in this browser only.</p>
            </Section>

            <div className="space-y-12" id="before-approval">
              {limits.length > 0 && (
                <SideList title={path.gate === "self_serve" ? "Limits to know" : "Until you're approved"} items={limits} />
              )}
              {gates.length > 0 && <SideList title="Your customer's admin" items={gates} />}
              {guide.recentChanges.length > 0 && (
                <div>
                  <h2 className="border-b-2 border-ink pb-2 text-[17px] font-extrabold">Recent changes</h2>
                  <ul className="mt-3 space-y-3 text-[15px]">
                    {guide.recentChanges.map((r) => (
                      <li key={r.summary}>
                        <span className="font-mono text-[12.5px] font-semibold text-wait">{r.date}</span>
                        <span className="block">{r.summary}<Cite ids={r.claimIds} /></span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="mt-20 space-y-20">
            {guide.blockers.length > 0 && (
              <Section id="stuck" title="If you get stuck">
                <div className="grid gap-4 md:grid-cols-2">
                  {guide.blockers.map((b) => (
                    <div key={b.symptom + b.claimIds.join()} className="rounded-xl border border-rule bg-paper p-5">
                      <div className="text-[16.5px] font-extrabold">{b.symptom}<Cite ids={b.claimIds} /></div>
                      <p className="mt-1.5 text-[15px] text-slate">{b.cause}</p>
                      <p className="mt-3 border-t border-rule pt-3 text-[15px]"><span className="font-bold text-go">Fix </span>{b.fix}</p>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {guide.handoffs.length > 0 && (
              <Section id="drafts" title="Drafts you can use" aside={<span className="text-[14px] text-slate">Prepared by the agent. Replace the {"{{placeholders}}"} and paste.</span>}>
                <div className="grid gap-4 md:grid-cols-2">
                  {guide.handoffs.map((h) => (
                    <div key={h.id} className="flex flex-col overflow-hidden rounded-xl border border-rule bg-paper">
                      <div className="flex items-center justify-between gap-3 border-b border-rule px-5 py-3">
                        <span className="font-extrabold">{h.title}</span>
                        <CopyButton label="Copy" text={h.content} />
                      </div>
                      <pre className="max-h-80 overflow-auto whitespace-pre-wrap px-5 py-4 font-mono text-[12.5px] leading-relaxed text-ink/90">{h.content}</pre>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            <Section id="checked" title="What we checked">
              <div className="grid gap-10 md:grid-cols-2">
                <div>
                  <h3 className="text-[16px] font-extrabold">Requests we sent</h3>
                  <p className="text-[14px] text-slate">What a developer would hit on day one.</p>
                  {guide.probes.length === 0 && <p className="mt-3 text-[15px] text-slate">None for this guide yet.</p>}
                  <ul className="mt-3 space-y-3">
                    {guide.probes.map((p) => (
                      <li key={p.target + p.ranAt} className="rounded-lg border border-rule bg-paper px-4 py-3 text-[14px]">
                        <div className="font-bold">{p.name}</div>
                        <div className="truncate font-mono text-[12px] text-slate" title={p.target}>{p.target}</div>
                        <div className={`mt-1 font-mono text-[12.5px] ${p.ok ? "text-go" : "text-stop"}`}>{p.observation}</div>
                      </li>
                    ))}
                  </ul>
                  {guide.attempts.length > 0 && (
                    <>
                      <h3 className="mt-8 text-[16px] font-extrabold">Setup attempts</h3>
                      <ul className="mt-3 space-y-3 text-[15px]">
                        {guide.attempts.map((a) => (
                          <li key={a.date + a.what}>
                            <span className="font-mono text-[12.5px] text-slate">{a.date}{a.minutes ? ` · took ${a.minutes} min` : ""}</span>
                            <span className="block"><span className="font-bold">{a.what}.</span> {a.result}<Cite ids={a.claimIds} /></span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
                {(guide.meta.generator !== "live" || guide.meta.corrections.length > 0) && <div>
                  <h3 className="text-[16px] font-extrabold">What older advice gets wrong</h3>
                  <p className="text-[14px] text-slate">Claims we found repeated elsewhere that no longer hold.</p>
                  {guide.meta.corrections.length === 0 ? (
                    <p className="mt-3 text-[15px] text-slate">None recorded.</p>
                  ) : (
                    <ul className="mt-3 space-y-4 text-[15px]">
                      {guide.meta.corrections.map((c) => (
                        <li key={c.was}>
                          <span className="block text-slate line-through decoration-stop/70">{c.was}</span>
                          <span className="block font-semibold">{c.now}</span>
                          <span className="block text-[13px] text-slate">{c.how}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>}
              </div>

              <div className="mt-12 grid gap-10 md:grid-cols-2">
                <div>
                  <h3 className="text-[16px] font-extrabold">Not verified</h3>
                  <ul className="mt-3 space-y-3 text-[15px]">
                    {guide.uncertainties.map((u) => (
                      <li key={u.question + u.why}><span className="font-semibold">{u.question}</span> <span className="text-slate">{u.why}</span></li>
                    ))}
                    {guide.uncertainties.length === 0 && <li className="text-slate">Nothing flagged.</li>}
                  </ul>
                </div>
                <div>
                  <h3 className="text-[16px] font-extrabold">The nine questions</h3>
                  <ol className="mt-3 space-y-2 text-[14.5px]">
                    {CHECKLIST.map((q, i) => {
                      const status = guide.checklist[i]?.status ?? "unknown";
                      return (
                        <li key={q} className="flex gap-3">
                          <span className={`mt-0.5 w-[4.5rem] shrink-0 text-center font-mono text-[11px] font-semibold uppercase leading-5 ${status === "answered" ? "rounded bg-go-soft text-go-dark" : status === "partial" ? "rounded bg-wait-soft text-wait" : "rounded bg-stop-soft text-stop"}`}>
                            {status}
                          </span>
                          <span className="text-slate">{q}</span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            </Section>

            <Section id="evidence" title="Sources" aside={<span className="font-mono text-[13px] text-slate">{guide.claims.length} claims · {guide.sources.length} pages</span>}>
              <Evidence guide={guide} />
              <p className="mt-8 text-[13.5px] text-slate">
                Generated {guide.meta.generatedAt.slice(0, 10)}
                {guide.meta.verifiedAt && <> · checked {guide.meta.verifiedAt.slice(0, 10)}</>}
                {guide.meta.model && <> · {guide.meta.model}</>} · <Link to="/method" className="font-semibold underline">How we check guides</Link>
              </p>
            </Section>
          </div>
        </div>
      </article>
    </GuideContext.Provider>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-slate">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/** Path tabs with arrow-key support. */
function PathTabs({ guide, selected, onSelect }: { guide: Guide; selected: string; onSelect: (id: string) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="tablist" aria-labelledby="path-label" className="no-scrollbar flex min-w-0 gap-1.5 overflow-x-auto">
      {guide.paths.map((p, i) => (
        <button
          key={p.id}
          ref={(el) => { refs.current[i] = el; }}
          role="tab"
          aria-selected={p.id === selected}
          tabIndex={p.id === selected ? 0 : -1}
          onClick={() => onSelect(p.id)}
          onKeyDown={(e) => {
            const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (!delta) return;
            const next = (i + delta + guide.paths.length) % guide.paths.length;
            onSelect(guide.paths[next].id);
            refs.current[next]?.focus();
          }}
          className={`shrink-0 rounded-lg px-3.5 py-2 text-[14.5px] font-bold transition-colors ${
            p.id === selected ? "bg-ink text-paper" : "text-ink hover:bg-paper"
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

function StepItem({ step, index, showPhase, done, isNext, onToggle }: { step: Step; index: number; showPhase: boolean; done: boolean; isNext: boolean; onToggle: () => void }) {
  const id = `step-${step.id}`;
  return (
    <li className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4">
      {showPhase && (
        <div className="col-span-2 pb-2 pt-6 text-[12px] font-extrabold uppercase tracking-[0.14em] text-slate first:pt-0">{PHASE_LABEL[step.phase]}</div>
      )}
      <div className="flex flex-col items-center">
        <input
          id={id}
          type="checkbox"
          checked={done}
          onChange={onToggle}
          className="mt-1 size-6 shrink-0 cursor-pointer accent-go"
          aria-describedby={`${id}-meta`}
        />
        <span className="mt-1 w-[2px] flex-1 bg-rule" aria-hidden />
      </div>
      <div className={`mb-3 rounded-xl border px-5 py-4 transition-colors ${isNext ? "border-ink bg-paper shadow-[0_2px_0_var(--color-ink)]" : "border-transparent"} ${done ? "opacity-60" : ""}`}>
        {isNext && <div className="mb-1 text-[12px] font-extrabold uppercase tracking-[0.12em] text-go">Next up</div>}
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <label htmlFor={id} className={`cursor-pointer text-[17.5px] font-extrabold leading-snug ${done ? "line-through decoration-2" : ""}`}>
            <span className="sr-only">Step {index + 1}: </span>{step.title}
          </label>
          <span id={`${id}-meta`} className="font-mono text-[12.5px]">
            <span className="text-go">{effort(step.effortHours)}</span>
            {step.waitDays.max > 0 && <span className="text-wait"> · wait {wait(step.waitDays)}</span>}
          </span>
        </div>
        <div className="mt-2"><OwnerTag owner={step.owner} /></div>
        <p className="mt-2.5 text-[15.5px]">{step.detail}<Cite ids={step.claimIds} /></p>
        <p className="mt-1.5 text-[14.5px] text-slate">{step.ownerNote}</p>
        {step.links.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[14px] font-semibold">
            {step.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="text-go underline">{l.label} ↗</a>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

function SideList({ title, items }: { title: string; items: { title: string; detail: string; claimIds: string[] }[] }) {
  return (
    <div>
      <h2 className="border-b-2 border-ink pb-2 text-[17px] font-extrabold">{title}</h2>
      <ul className="mt-3 space-y-3.5 text-[15px]">
        {items.map((l) => (
          <li key={l.title + l.claimIds.join()}>
            <span className="font-bold">{l.title}.</span> {l.detail}<Cite ids={l.claimIds} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Callout({ title, tone, children }: { title: string; tone?: "sign"; children: React.ReactNode }) {
  return (
    <div className={`rounded-xl px-5 py-4 text-[15px] ${tone === "sign" ? "border-2 border-sign bg-wait-soft" : "border border-rule bg-paper"}`}>
      <div className={`text-[12px] font-extrabold uppercase tracking-[0.12em] ${tone === "sign" ? "text-wait" : "text-slate"}`}>{title}</div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

/** Sources grouped by page, each claim numbered as in the footnotes. */
function Evidence({ guide }: { guide: Guide }) {
  const [showAll, setShowAll] = useState(false);
  const groups = guide.sources.map((s) => ({
    source: s,
    claims: guide.claims.map((c, i) => ({ c, n: i + 1 })).filter(({ c }) => c.sourceId === s.id),
  }));
  const unsourced = guide.claims.map((c, i) => ({ c, n: i + 1 })).filter(({ c }) => !c.sourceId);
  const visible = showAll ? groups : groups.slice(0, 6);
  return (
    <div>
      <ul className="grid gap-4 md:grid-cols-2">
        {visible.map(({ source, claims }) => (
          <li key={source.id} className="rounded-xl border border-rule bg-paper p-4">
            <a href={source.url} target="_blank" rel="noreferrer" className="font-bold text-go underline">{source.title || hostOf(source.url)} ↗</a>
            <div className="font-mono text-[12px] text-slate">{hostOf(source.url)} · {source.publisher === "provider" ? "provider" : "community"} · read {source.retrievedAt}</div>
            <ul className="mt-2.5 space-y-1.5 text-[14px]">
              {claims.map(({ c, n }) => (
                <li key={c.id} className="flex gap-2">
                  <span className="w-6 shrink-0 text-right font-mono text-[12px] text-slate">{n}</span>
                  <span>{c.text} <span className="text-[12.5px]"><CheckLabel claim={c} /></span></span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {groups.length > 6 && (
        <button type="button" onClick={() => setShowAll((s) => !s)} className="mt-4 rounded-lg border border-rule bg-paper px-4 py-2 text-[14px] font-bold hover:border-ink">
          {showAll ? "Show fewer pages" : `Show all ${groups.length} pages`}
        </button>
      )}
      {unsourced.length > 0 && (
        <div className="mt-6">
          <h3 className="text-[15px] font-extrabold">{LEVEL_LABEL.inferred}s</h3>
          <ul className="mt-2 space-y-1.5 text-[14px]">
            {unsourced.map(({ c, n }) => (
              <li key={c.id} className="flex gap-2">
                <span className="w-6 shrink-0 text-right font-mono text-[12px] text-slate">{n}</span>
                <span>{c.text} <span className="text-[12.5px] text-slate">({LEVEL_LABEL[c.level].toLowerCase()})</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
