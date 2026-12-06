import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Claim, Gate, Guide, Owner } from "../lib/schema.ts";
import { GATE_LABEL } from "../lib/score.ts";
import { hostOf } from "../lib/format.ts";

export const GuideContext = createContext<Guide | null>(null);

export const LEVEL_LABEL: Record<Claim["level"], string> = {
  tested: "Tested by us",
  official: "Provider docs",
  community: "Community report",
  inferred: "Our estimate",
};

const GATE_PLATE: Record<Gate, string> = {
  self_serve: "plate-go",
  limited_until_review: "plate-sign",
  review_before_launch: "plate-sign",
  partner_only: "plate-white",
  closed: "plate-stop",
  unknown: "plate-white",
};

/** The gate, shown as a road-sign plate: green = open, yellow = wait for review, red = stop. */
export function GatePlate({ gate, className = "" }: { gate: Gate; className?: string }) {
  return <span className={`plate ${GATE_PLATE[gate]} ${className}`}>{GATE_LABEL[gate]}</span>;
}

/** Five ticks, filled up to the level. */
export function DifficultyMeter({ level, label }: { level: number; label: string }) {
  const tone = level >= 5 ? "bg-stop" : level >= 3 ? "bg-wait" : "bg-go";
  const aria = level === 0 ? `Difficulty: ${label}` : `Difficulty: ${label}, ${level} of 5`;
  return (
    <span className="inline-flex items-center gap-2" aria-label={aria}>
      <span className="flex gap-[3px]" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={`h-3 w-[7px] rounded-[2px] ${i <= level ? tone : "bg-rule"}`} />
        ))}
      </span>
      <span className="font-bold">{label}</span>
    </span>
  );
}

const OWNER_LABEL: Record<Owner, string> = { agent: "Agent does it", assist: "Agent drafts, you submit", you: "Only you" };

export function OwnerTag({ owner }: { owner: Owner }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold ${
        owner === "you" ? "bg-ink text-paper" : owner === "assist" ? "bg-go-soft text-go-dark ring-1 ring-go/40 ring-inset" : "bg-go-soft text-go-dark"
      }`}
    >
      <span aria-hidden className={`inline-block size-2 rounded-full ${owner === "you" ? "bg-sign" : owner === "assist" ? "border-2 border-go" : "bg-go"}`} />
      {OWNER_LABEL[owner]}
    </span>
  );
}

/** Footnote-style citation. Click a number to see the claim, its exact quote and its source. Long runs collapse to "+n". */
export function Cite({ ids }: { ids: string[] }) {
  const guide = useContext(GuideContext);
  const [expanded, setExpanded] = useState(false);
  if (!guide || ids.length === 0) return null;
  const notes = ids
    .map((id) => ({ id, index: guide.claims.findIndex((c) => c.id === id) }))
    .filter((n) => n.index !== -1);
  const shown = expanded ? notes : notes.slice(0, 2);
  const hidden = notes.length - shown.length;
  return (
    <span className="whitespace-nowrap">
      {shown.map(({ id, index }) => (
        <Footnote key={id} n={index + 1} claim={guide.claims[index]} guide={guide} />
      ))}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label={`Show ${hidden} more sources`}
          className="ml-0.5 rounded px-[3px] align-super font-mono text-[11px] font-semibold leading-none text-slate hover:text-ink"
        >
          +{hidden}
        </button>
      )}
    </span>
  );
}

function Footnote({ n, claim, guide }: { n: number; claim: Claim; guide: Guide }) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const source = guide.sources.find((s) => s.id === claim.sourceId);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const flagged = claim.check === "quote_not_found" || claim.level === "inferred";
  return (
    <span ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          const box = ref.current?.getBoundingClientRect();
          setAlignRight(!!box && box.left > window.innerWidth / 2);
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        aria-label={`Source ${n}: ${LEVEL_LABEL[claim.level]}`}
        className={`ml-0.5 rounded px-[3px] align-super font-mono text-[11px] font-semibold leading-none ${
          flagged ? "bg-wait-soft text-wait" : "bg-go-soft text-go-dark"
        } hover:ring-1 hover:ring-current`}
      >
        {n}
      </button>
      {open && (
        <span
          role="dialog"
          aria-label={`Source ${n}`}
          className={`rise absolute top-7 z-40 block w-[min(24rem,86vw)] rounded-lg border border-rule bg-paper p-4 text-left text-[14.5px] font-normal normal-case leading-snug tracking-normal text-ink shadow-[0_12px_40px_rgba(15,27,36,0.16)] ${
            alignRight ? "right-0" : "left-0"
          }`}
        >
          <span className="mb-2 flex items-center justify-between gap-3 text-[12px] font-bold uppercase tracking-[0.08em] text-slate">
            <span>{LEVEL_LABEL[claim.level]}</span>
            <CheckLabel claim={claim} />
          </span>
          <span className="block font-semibold">{claim.text}</span>
          {claim.quote && <span className="mt-2 block border-l-[3px] border-sign pl-3 text-slate">“{claim.quote}”</span>}
          {source && (
            <a href={source.url} target="_blank" rel="noreferrer" className="mt-3 block truncate text-[13.5px] font-semibold text-go underline">
              {source.title || hostOf(source.url)} ↗
            </a>
          )}
        </span>
      )}
    </span>
  );
}

export function CheckLabel({ claim }: { claim: Claim }) {
  if (claim.check === "quote_found") return <span className="normal-case tracking-normal text-go">✓ quote on page</span>;
  if (claim.check === "quote_not_found") return <span className="normal-case tracking-normal text-wait">quote not found</span>;
  return null;
}

export function Section({ id, title, aside, children }: { id?: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-32">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b-2 border-ink pb-2">
        <h2 className="text-[22px] font-extrabold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function CopyButton({
  text,
  label,
  done = "Copied",
  variant = "quiet",
}: {
  text: string | (() => string);
  label: string;
  done?: string;
  variant?: "quiet" | "solid";
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(typeof text === "function" ? text() : text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
      className={`rounded-md px-3 py-1.5 text-[14px] font-bold transition-colors ${
        variant === "solid" ? "bg-ink text-paper hover:bg-go" : "border border-rule bg-paper hover:border-ink"
      }`}
    >
      <span aria-live="polite">{copied ? done : label}</span>
    </button>
  );
}
