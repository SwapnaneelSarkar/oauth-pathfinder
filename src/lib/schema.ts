import { z } from "zod";

/**
 * The guide format. One schema serves three jobs: curated JSON files in
 * data/guides, guides the live agent writes, and the UI's types.
 */

export const EvidenceLevel = z.enum(["tested", "official", "community", "inferred"]);
export type EvidenceLevel = z.infer<typeof EvidenceLevel>;

/** Who does a step: the agent alone, the agent drafts and you submit, or only you. */
export const Owner = z.enum(["agent", "assist", "you"]);
export type Owner = z.infer<typeof Owner>;

/**
 * What stands between "works for me" and "works for every customer".
 * Ordered from least to most restrictive.
 */
export const Gate = z.enum([
  "self_serve", // anyone can use it right away, no review
  "limited_until_review", // works, but capped / degraded / warned until a review passes
  "review_before_launch", // external users can't connect until a review or verification passes
  "partner_only", // needs a partner programme, contract, or paid tier
  "closed", // effectively unavailable to new apps
  "unknown", // the public docs didn't settle it (live drafts only)
]);
export type Gate = z.infer<typeof Gate>;

export const Range = z.object({
  min: z.number(),
  max: z.number(),
});
export type Range = z.infer<typeof Range>;

export const Source = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  publisher: z.enum(["provider", "third_party", "community"]),
  retrievedAt: z.string(), // ISO date
});
export type Source = z.infer<typeof Source>;

export const Claim = z.object({
  id: z.string(),
  text: z.string(),
  level: EvidenceLevel,
  sourceId: z.string().nullable(),
  quote: z.string().nullable(), // verbatim from the source
  /** Set by the verifier, never by the writer. */
  check: z.enum(["quote_found", "quote_not_found", "not_checked"]).optional(),
});
export type Claim = z.infer<typeof Claim>;

/** One of the two milestones: first working connection, or unrestricted production. */
export const Milestone = z.object({
  effortHours: Range,
  waitDays: Range,
  summary: z.string(),
  claimIds: z.array(z.string()),
});
export type Milestone = z.infer<typeof Milestone>;

/** A path is what the agent needs to do (its scopes) — the unit difficulty belongs to. */
export const Path = z.object({
  id: z.string(),
  label: z.string(), // "Read Gmail"
  useCase: z.string(), // "Triage and summarise a user's inbox"
  scopes: z.array(z.string()),
  gate: Gate,
  verdict: z.string(), // one sentence, plain words
  firstConnection: Milestone,
  production: Milestone,
  costUsd: Range.nullable(), // money you must pay to get through review, if any
  costNote: z.string().nullable(),
  prerequisites: z.array(z.string()), // "Verified domain", "Microsoft Partner ID" ...
  startFirst: z.string().nullable(), // the long pole: what to kick off on day one
  claimIds: z.array(z.string()),
});
export type Path = z.infer<typeof Path>;

export const Phase = z.enum(["prepare", "register", "configure", "test", "review", "launch", "maintain"]);
export type Phase = z.infer<typeof Phase>;

export const Step = z.object({
  id: z.string(),
  phase: Phase,
  title: z.string(),
  detail: z.string(),
  owner: Owner,
  ownerNote: z.string(), // what the agent does vs. what you do
  effortHours: Range,
  waitDays: Range,
  links: z.array(z.object({ label: z.string(), url: z.string() })),
  claimIds: z.array(z.string()),
  paths: z.array(z.string()), // path ids; empty = applies to all paths
});
export type Step = z.infer<typeof Step>;

export const Note = z.object({
  title: z.string(),
  detail: z.string(),
  claimIds: z.array(z.string()),
  paths: z.array(z.string()),
});
export type Note = z.infer<typeof Note>;

export const Blocker = z.object({
  symptom: z.string(),
  cause: z.string(),
  fix: z.string(),
  claimIds: z.array(z.string()),
});
export type Blocker = z.infer<typeof Blocker>;

export const Handoff = z.object({
  id: z.string(),
  kind: z.enum(["scope_justification", "reviewer_instructions", "demo_video", "privacy_policy", "checklist", "other"]),
  title: z.string(),
  content: z.string(),
});
export type Handoff = z.infer<typeof Handoff>;

export const Probe = z.object({
  name: z.string(),
  target: z.string(),
  ok: z.boolean(),
  observation: z.string(),
  ranAt: z.string(),
});
export type Probe = z.infer<typeof Probe>;

export const Attempt = z.object({
  date: z.string(),
  what: z.string(),
  result: z.string(),
  minutes: z.number().nullable(),
  claimIds: z.array(z.string()),
});
export type Attempt = z.infer<typeof Attempt>;

export const ChecklistItem = z.object({
  question: z.string(),
  status: z.enum(["answered", "partial", "unknown"]),
});
export type ChecklistItem = z.infer<typeof ChecklistItem>;

export const Correction = z.object({
  was: z.string(),
  now: z.string(),
  how: z.string(), // what caught it: source check, setup attempt...
});
export type Correction = z.infer<typeof Correction>;

export const Guide = z.object({
  slug: z.string(),
  name: z.string(),
  domain: z.string(),
  category: z.string(),
  summary: z.string(),
  oauth: z.object({
    supported: z.boolean(),
    flows: z.array(z.string()),
    alternatives: z.array(z.string()),
    docsUrl: z.string().nullable(),
    consoleUrl: z.string().nullable(),
    claimIds: z.array(z.string()),
  }),
  paths: z.array(Path),
  defaultPathId: z.string(),
  steps: z.array(Step),
  limits: z.array(Note), // what's restricted before approval
  customerGates: z.array(Note), // what your customer's admin controls
  blockers: z.array(Blocker),
  handoffs: z.array(Handoff),
  recentChanges: z.array(z.object({ date: z.string(), summary: z.string(), claimIds: z.array(z.string()) })),
  probes: z.array(Probe),
  attempts: z.array(Attempt),
  uncertainties: z.array(z.object({ question: z.string(), why: z.string() })),
  checklist: z.array(ChecklistItem),
  claims: z.array(Claim),
  sources: z.array(Source),
  meta: z.object({
    tier: z.enum(["tested", "source_checked", "agent_draft"]),
    generator: z.enum(["curated", "live"]),
    generatedAt: z.string(),
    verifiedAt: z.string().nullable(),
    model: z.string().nullable(),
    durationMs: z.number().nullable(),
    corrections: z.array(Correction),
  }),
});
export type Guide = z.infer<typeof Guide>;

/** The nine questions every guide must answer (or mark unknown). */
export const CHECKLIST = [
  "Does it support OAuth for third-party apps, and with which flows?",
  "Where do you register an app, and what account do you need?",
  "What works before any review (user caps, install caps, token expiry, rate limits)?",
  "What review or verification exists, what triggers it, what does it need, and how long does it take?",
  "Which scopes are sensitive for common agent use cases?",
  "What changed in the last 18 months?",
  "What gets apps rejected, and how do you fix it?",
  "What does the customer's admin control (admin consent, app allowlisting)?",
  "What ongoing obligations exist (re-verification, re-review on scope changes)?",
] as const;
