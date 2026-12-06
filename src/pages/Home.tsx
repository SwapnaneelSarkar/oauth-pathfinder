import { useId, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Guide } from "../lib/schema.ts";
import { LIBRARY, findInLibrary } from "../lib/guides.ts";
import { difficulty } from "../lib/score.ts";
import { effort, wait } from "../lib/format.ts";
import { DifficultyMeter, GatePlate } from "../components/ui.tsx";
import { MiniRoute } from "../components/RouteStrip.tsx";

const TRY_LIVE = ["Zoom", "Calendly", "Xero", "Linear"];
const TIER_SHORT = { tested: "Setup tested", source_checked: "Sources checked", agent_draft: "Agent draft" };

const defaultPath = (g: Guide) => g.paths.find((p) => p.id === g.defaultPathId) ?? g.paths[0];

export function Home() {
  const navigate = useNavigate();
  const showcase = LIBRARY.find((g) => g.slug === "google") ?? LIBRARY[0];

  function go(text: string) {
    const q = text.trim();
    if (!q) return;
    const hit = findInLibrary(q);
    navigate(hit ? `/guides/${hit.slug}` : `/investigate?q=${encodeURIComponent(q)}`);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 sm:px-6">
      <section className="grid items-center gap-12 pb-16 pt-12 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <div>
          <h1 className="text-[42px] font-extrabold sm:text-[62px]">How long until your users can connect?</h1>
          <p className="mt-5 max-w-xl text-[19px] leading-relaxed text-slate">
            Before your agent can work in someone's Gmail, Slack or HubSpot, you need your own OAuth app, and often
            the provider's approval. See your hands-on time, the wait, and what can stop you.
          </p>
          <Search onGo={go} />
          <p className="mt-3 text-[14.5px] text-slate">
            Not in the library? An agent reads its developer docs live, in under a minute. Try{" "}
            {TRY_LIVE.map((t, i) => (
              <span key={t}>
                <button type="button" onClick={() => go(t)} className="font-bold text-ink underline decoration-rule decoration-2 hover:decoration-go">
                  {t}
                </button>
                {i < TRY_LIVE.length - 1 ? ", " : "."}
              </span>
            ))}
          </p>
        </div>
        {showcase && <DistanceSign guide={showcase} />}
      </section>

      <section aria-labelledby="library">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b-2 border-ink pb-2">
          <h2 id="library" className="text-[22px] font-extrabold">
            Guides <span className="font-mono text-[15px] font-normal text-slate">{LIBRARY.length}</span>
          </h2>
          <Legend />
        </div>

        {LIBRARY.length === 0 && <p className="py-10 text-slate">Guides are being researched. Check back shortly.</p>}

        <ul className="divide-y divide-rule overflow-hidden rounded-xl border border-rule bg-paper">
          {LIBRARY.map((g) => {
            const path = defaultPath(g);
            const d = difficulty(path);
            const closed = path.gate === "closed";
            return (
              <li key={g.slug}>
                <Link
                  to={`/guides/${g.slug}`}
                  className="group grid gap-x-6 gap-y-3 px-5 py-5 transition-colors hover:bg-ground/70 sm:px-6 md:grid-cols-[13rem_minmax(0,1fr)_11rem] md:items-center"
                >
                  <div>
                    <div className="text-[20px] font-extrabold group-hover:text-go">{g.name}</div>
                    <div className="text-[14px] text-slate">{path.label}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <GatePlate gate={path.gate} />
                      <span className="text-[14px]"><DifficultyMeter level={d.level} label={d.label} /></span>
                    </div>
                    <MiniRoute path={path} />
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 font-mono text-[13px] leading-snug md:grid-cols-1">
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-slate">First user</dt>
                      <dd>
                        <span className="text-go">{effort(path.firstConnection.effortHours)}</span>
                        {path.firstConnection.waitDays.max > 0 && <span className="text-wait"> + {wait(path.firstConnection.waitDays)}</span>}
                      </dd>
                    </div>
                    <div className="md:mt-1.5">
                      <dt className="text-[11px] uppercase tracking-wide text-slate">Any customer</dt>
                      <dd className={closed ? "text-stop" : "text-wait"}>{closed ? "not available" : wait(path.production.waitDays) === "none" ? "same day" : wait(path.production.waitDays)}</dd>
                    </div>
                  </dl>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[13.5px] text-slate">
          Times are for the path most agents need. Each guide lets you switch paths.{" "}
          {LIBRARY.length > 0 && <>{TIER_SHORT[LIBRARY[0].meta.tier]} for every library guide. </>}
          <Link to="/method" className="font-semibold underline">How we check</Link>
        </p>
      </section>

      <section className="mt-20 grid gap-10 md:grid-cols-3">
        <Explainer title="One app, every connection">
          You register an OAuth app once with each provider. Every user who connects goes through it, so its limits
          are your limits.
        </Explainer>
        <Explainer title="It depends on what your agent does">
          Sending email and reading email are different requests to Google: one day versus a security assessment.
          Each guide lets you pick.
        </Explainer>
        <Explainer title="Every claim has a source">
          Small numbers next to a claim open the exact quote and the page it came from. Yellow ones are estimates or
          quotes we couldn't find.
        </Explainer>
      </section>
    </div>
  );
}

/** Search with suggestions from the library; anything else goes to a live investigation. */
function Search({ onGo }: { onGo: (q: string) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits = LIBRARY.filter((g) => g.name.toLowerCase().includes(q) || g.domain.includes(q) || g.slug.startsWith(q)).map((g) => ({
      key: g.slug,
      label: g.name,
      hint: "Open guide",
      value: g.slug,
    }));
    const exact = hits.some((h) => h.label.toLowerCase() === q);
    return exact ? hits : [...hits, { key: "__live", label: query.trim(), hint: "Investigate live", value: query.trim() }];
  }, [query]);

  const choose = (i: number) => {
    const option = options[i];
    if (option) onGo(option.value);
    else onGo(query);
  };

  return (
    <form
      role="search"
      className="relative mt-8 max-w-xl"
      onSubmit={(e) => {
        e.preventDefault();
        choose(open ? active : -1);
      }}
    >
      <label htmlFor="app-search" className="mb-2 block text-[14px] font-bold">
        Which app will your agent connect to?
      </label>
      <div className="flex gap-2">
        <input
          id="app-search"
          role="combobox"
          aria-expanded={open && options.length > 0}
          aria-controls={listId}
          aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
          aria-autocomplete="list"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, options.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="e.g. Gmail, hubspot.com, Notion"
          autoComplete="off"
          className="h-14 min-w-0 flex-1 rounded-lg border-2 border-ink bg-paper px-4 text-[18px] shadow-[0_2px_0_var(--color-ink)] placeholder:text-slate/70"
        />
        <button type="submit" className="h-14 shrink-0 rounded-lg bg-go px-6 text-[17px] font-extrabold text-paper shadow-[0_2px_0_var(--color-go-dark)] hover:bg-go-dark">
          Go
        </button>
      </div>
      {open && options.length > 0 && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-lg border border-rule bg-paper shadow-[0_12px_40px_rgba(15,27,36,0.14)] sm:right-[4.5rem]">
          {options.map((o, i) => (
            <li
              key={o.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); choose(i); }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center justify-between gap-4 px-4 py-3 text-[16px] ${i === active ? "bg-go-soft" : ""}`}
            >
              <span className="font-bold">{o.key === "__live" ? `“${o.label}”` : o.label}</span>
              <span className={`text-[13px] font-semibold ${o.key === "__live" ? "text-wait" : "text-go"}`}>{o.hint} →</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

/** The thesis, as a highway distance sign: destinations on the left, how far on the right. */
function DistanceSign({ guide }: { guide: Guide }) {
  const path = defaultPath(guide);
  const closed = path.gate === "closed";
  const rows: [string, string][] = [
    ["First user", effort(path.firstConnection.effortHours)],
    ["Any customer", closed ? "closed" : wait(path.production.waitDays)],
  ];
  return (
    <Link to={`/guides/${guide.slug}`} className="group block" aria-label={`${guide.name}, ${path.label}: open the guide`}>
      <div className="rounded-2xl bg-go p-2.5 shadow-[0_22px_44px_-20px_rgba(7,85,63,0.75)] transition-transform duration-200 group-hover:-translate-y-0.5">
        <div className="rounded-xl border-[2.5px] border-white/90 px-6 py-5 text-white">
          <div className="text-[22px] font-extrabold leading-tight">{guide.name}</div>
          <div className="mt-0.5 text-[14px] font-semibold text-white/80">{path.label}</div>
          <dl className="mt-5 space-y-2.5">
            {rows.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-6 border-t border-white/25 pt-2.5">
                <dt className="text-[19px] font-bold">{label}</dt>
                <dd className="whitespace-nowrap text-[24px] font-extrabold leading-none">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <p className="mt-3 flex items-center justify-center gap-2 text-[14.5px] font-bold text-slate group-hover:text-go">
        {path.gate === "self_serve" ? "No review needed." : "Most of that is waiting for review."} Open the guide
        <svg width="18" height="10" viewBox="0 0 22 12" aria-hidden><path d="M1 6h17M13 1l5 5-5 5" stroke="currentColor" strokeWidth="2.5" fill="none" /></svg>
      </p>
    </Link>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-slate" aria-hidden>
      <span className="flex items-center gap-2"><span className="track-effort inline-block !h-[5px] w-6" /> your time</span>
      <span className="flex items-center gap-2"><span className="track-wait inline-block !h-[5px] w-6" /> waiting on the provider</span>
    </div>
  );
}

function Explainer({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-3 h-1.5 w-10 rounded-full bg-sign" aria-hidden />
      <h3 className="text-[18px] font-extrabold">{title}</h3>
      <p className="mt-1.5 text-[15.5px] text-slate">{children}</p>
    </div>
  );
}
