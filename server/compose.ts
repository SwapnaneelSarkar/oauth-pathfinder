import { CHECKLIST, type Blocker, type Claim, type Gate, type Guide, type Handoff, type Note, type Path, type Probe, type Range, type Source, type Step } from "../src/lib/schema.ts";
import { effort as fmtEffort, wait as fmtWait } from "../src/lib/format.ts";
import type { Provider } from "./discover.ts";
import { parseDuration, type Finding, type FindingBook } from "./extract.ts";

/**
 * Findings → a guide. The gate and the times are decided by these rules, not by a model, so the same
 * evidence always gives the same answer, and every estimate is labelled as one.
 */

export type ProbeFinding = { probe: Probe; claim: string };

type Input = {
  provider: Provider;
  docsUrl: string;
  book: FindingBook;
  probes: ProbeFinding[];
  pagesRead: number;
  startedAt: number;
};

const r = (min: number, max: number): Range => ({ min, max });

/** Hands-on hours and waiting days when the docs don't say. Labelled "Our estimate" wherever they show. */
const DEFAULTS: Record<Gate, { first: [Range, Range]; prod: [Range, Range]; note: string }> = {
  self_serve: { first: [r(0.5, 2), r(0, 0)], prod: [r(0.5, 2), r(0, 0)], note: "Self-serve OAuth apps usually take an hour or two to register, configure and test." },
  limited_until_review: { first: [r(1, 2), r(0, 0)], prod: [r(6, 16), r(7, 42)], note: "Apps that work in a limited mode first typically need a day or two of review prep, then one to six weeks of review." },
  review_before_launch: { first: [r(1, 2), r(0, 0)], prod: [r(6, 16), r(5, 30)], note: "Reviewed apps typically need a day or two of prep (listing, privacy policy, test account, demo) and one to four weeks of review." },
  partner_only: { first: [r(2, 6), r(14, 90)], prod: [r(4, 16), r(14, 90)], note: "Access granted by application usually takes weeks, and timing is at the provider's discretion." },
  closed: { first: [r(0, 0), r(0, 0)], prod: [r(0, 0), r(0, 0)], note: "No route for new apps was found." },
  unknown: { first: [r(1, 3), r(0, 0)], prod: [r(1, 16), r(0, 30)], note: "We couldn't tell from the docs whether there's a review, so this range is wide." },
};

export function composeGuide({ provider, docsUrl, book, probes, pagesRead, startedAt }: Input): Guide {
  const name = provider.name;
  const today = new Date().toISOString().slice(0, 10);

  // Sources: one per page that gave us a finding.
  const sources: Source[] = [];
  const sourceFor = (url: string) => {
    let s = sources.find((x) => x.url === url);
    if (!s) {
      const f = book.findings.find((x) => x.sentence.url === url);
      s = { id: `s${sources.length + 1}`, url, title: f?.sentence.title || new URL(url).pathname, publisher: "provider", retrievedAt: today };
      sources.push(s);
    }
    return s.id;
  };
  const claims: Claim[] = book.findings.map((f) => ({
    id: f.id,
    text: f.label,
    level: "official",
    sourceId: sourceFor(f.sentence.url),
    quote: f.sentence.text,
    check: "quote_found", // copied from the page text by code, never retyped
  }));
  const addClaim = (text: string, level: Claim["level"]): string => {
    const id = `c${claims.length + 1}`;
    claims.push({ id, text, level, sourceId: null, quote: null, check: "not_checked" });
    return id;
  };
  const ids = (fs: Finding[]) => fs.map((f) => f.id);

  // Probe results are things we observed ourselves.
  const probeClaims = probes.map((p) => addClaim(p.claim, "tested"));

  // ── Gate ──────────────────────────────────────────────────────────────
  const closed = book.byKey("closed");
  const partner = book.byKey("partner");
  const review = book.byKey("submit", "mustreview", "duration", "security");
  const caps = book.byKey("cap");
  const noReview = book.byKey("noreview");
  const oauth = book.byKey("oauth", "pkce", "refresh");
  const oauthSeen = oauth.length > 0 || probes.some((p) => /discovery document found|rejected before sign-in|sign in first/i.test(p.probe.observation));

  let gate: Gate;
  let gateBasis: Finding[];
  if (closed.length) [gate, gateBasis] = ["closed", closed];
  else if (partner.length && review.length === 0 && book.byKey("create").length === 0) [gate, gateBasis] = ["partner_only", partner];
  else if (review.length && caps.length) [gate, gateBasis] = ["limited_until_review", [...caps, ...review].slice(0, 3)];
  else if (review.length) [gate, gateBasis] = ["review_before_launch", review.slice(0, 3)];
  // "No review" needs either the docs saying so, or enough reading that silence means something.
  else if (noReview.length || (oauthSeen && pagesRead >= 5 && book.byQuestion(1).length + book.byQuestion(2).length >= 3)) [gate, gateBasis] = ["self_serve", noReview];
  else [gate, gateBasis] = ["unknown", []];

  const gateClaims = ids(gateBasis);
  if (gate === "self_serve" && noReview.length === 0) {
    gateClaims.push(addClaim(`No app review is mentioned on the ${pagesRead} ${name} developer pages we read. That suggests, but doesn't prove, there isn't one.`, "inferred"));
  }

  // ── Times ─────────────────────────────────────────────────────────────
  const d = DEFAULTS[gate];
  const estimate = addClaim(d.note, "inferred");
  const stated = book.byKey("duration").map((f) => ({ f, range: parseDuration(f.sentence.text) })).find((x) => x.range);
  const prodWait = stated?.range && gate !== "self_serve" ? stated.range : d.prod[1];
  const waitClaims = stated && gate !== "self_serve" ? [stated.f.id] : [estimate];

  const first = { effortHours: d.first[0], waitDays: d.first[1] };
  const prod = { effortHours: d.prod[0], waitDays: prodWait };
  const firstSummary =
    gate === "partner_only" ? `Apply for access, then build once ${name} approves it.`
    : gate === "closed" ? `${name} isn't accepting new apps.`
    : gate === "unknown" ? `Register an app and connect your own account, if ${name} offers OAuth apps.`
    : `Register an app and connect your own ${name} account.`;
  const prodSummary = {
    self_serve: `Any ${name} user can connect once your app is set up.`,
    limited_until_review: `The app works for a limited number of users until ${name} approves it.`,
    review_before_launch: `Other ${name} accounts can connect after ${name} reviews and approves the app.`,
    partner_only: `Customers can connect once your access is granted.`,
    closed: `No route for new apps.`,
    unknown: `Not confirmed: the docs we read didn't say whether ${name} reviews apps before other accounts can connect.`,
  }[gate];

  const path: Path = {
    id: "customers",
    label: "Your customers' accounts",
    useCase: `Let other people and companies connect their ${name} accounts to your agent.`,
    scopes: [],
    gate,
    verdict: verdict(gate, name, first.effortHours, prod.waitDays),
    firstConnection: { ...first, summary: firstSummary, claimIds: [estimate] },
    production: { ...prod, summary: prodSummary, claimIds: [...new Set([...waitClaims, ...gateClaims])] },
    costUsd: null,
    costNote: book.byKey("cost")[0]?.sentence.text ?? null,
    prerequisites: [...new Set(book.byKey("account", "verify").map((f) => f.label.replace(/^Verification$/, "Verification (see the docs)")))],
    startFirst: gate === "review_before_launch" || gate === "limited_until_review" ? `Start ${name}'s review as soon as your app works for your own account. It's the longest wait.` : gate === "partner_only" ? `Apply for access first. Nothing else can start until ${name} says yes.` : null,
    claimIds: gateClaims,
  };

  // ── Steps ─────────────────────────────────────────────────────────────
  const firstSentence = (fs: Finding[], fallback: string) => fs[0]?.sentence.text ?? fallback;
  const reviewed = gate === "review_before_launch" || gate === "limited_until_review";
  const steps: Step[] = [
    step("prepare", "Decide what your agent needs", "agent", "The agent reads the scope list and proposes the smallest set for your use case.",
      firstSentence(book.byKey("scopes"), `List the actions your agent takes in ${name}, then find the matching scopes in the docs.`), [0.25, 1], [0, 0], ids(book.byKey("scopes")), [{ label: `${name} developer docs`, url: docsUrl }]),
    ...(gate === "partner_only"
      ? [step("register", "Apply for access", "assist", "The agent drafts the application; you submit it and answer follow-ups.", firstSentence(partner, `${name} grants access on request.`), [1, 3], [14, 90], ids(partner))]
      : []),
    step("register", "Create the app", "you", "Needs your login, so only you can do it. The agent can tell you what to enter in each field.",
      firstSentence(book.byKey("create"), `Sign in to ${name}'s developer area and create a new app or OAuth client.`), [0.25, 0.5], [0, 0], ids(book.byKey("create", "account"))),
    step("configure", "Set the redirect URL and scopes", "assist", "The agent prepares the values; you paste them into the console.",
      firstSentence(book.byKey("pkce", "oauth"), "Add your callback URL exactly as your code sends it, and request only the scopes you chose."), [0.25, 1], [0, 0], [...ids(book.byKey("oauth", "pkce", "refresh")), ...probeClaims]),
    step("test", "Connect your own account", "assist", "You click through the consent screen; the agent checks tokens, refresh and errors.",
      firstSentence(book.byKey("expiry", "prepublish", "rate"), "Run the full sign-in, token exchange and refresh with your own account before anyone else."), [0.5, 1], [0, 0], ids(book.byKey("expiry", "prepublish", "rate"))),
    ...(reviewed
      ? [
          step("review", "Prepare what the review asks for", "assist", "The agent drafts the listing, scope reasons and reviewer instructions; you add screenshots, a privacy policy and a test account.",
            firstSentence(book.byKey("reject", "security", "verify"), "Expect to provide a description, privacy policy, support contact and a test account for the reviewer."), [4, 12], [0, 0], ids(book.byKey("reject", "security", "verify", "cost"))),
          step("review", `Submit for review and wait`, "you", "Only you can submit and answer the reviewer.",
            firstSentence(book.byKey("submit", "duration", "mustreview"), `Submit the app to ${name} and answer reviewer questions quickly.`), [0.5, 2], [prod.waitDays.min, prod.waitDays.max], ids(book.byKey("submit", "duration", "mustreview"))),
        ]
      : []),
    step("launch", "Let customers connect", "you", "Your customers' admins may need to approve the app first; the agent can draft the note you send them.",
      firstSentence(book.byKey("admin"), "Share your connect link. Watch for consent errors from customers whose admins restrict third-party apps."), [0.25, 1], [0, 0], ids(book.byKey("admin"))),
    step("maintain", "Keep it working", "agent", "The agent watches the docs and changelog for changes that affect your app.",
      firstSentence(book.byKey("ongoing", "change"), "Re-check the docs when you add scopes. New scopes can mean a new review."), [0.25, 0.5], [0, 0], ids(book.byKey("ongoing", "change"))),
  ];
  steps.forEach((s, i) => (s.id = `step${i + 1}`));

  // ── Notes, blockers, handoffs ─────────────────────────────────────────
  const note = (f: Finding): Note => ({ title: f.label, detail: f.sentence.text, claimIds: [f.id], paths: [] });
  const limits = book.byKey("cap", "prepublish", "rate", "expiry").slice(0, 4).map(note);
  const customerGates = book.byKey("admin").map(note);
  const blockers: Blocker[] = [
    ...book.byKey("reject").map((f) => ({ symptom: "The review sends the app back", cause: f.sentence.text, fix: "Fix it before you submit; reviewers check this.", claimIds: [f.id] })),
    ...book.byKey("admin").slice(0, 1).map((f) => ({ symptom: "A customer can't connect", cause: f.sentence.text, fix: "Ask their admin to approve or allow your app, then retry.", claimIds: [f.id] })),
    {
      symptom: "redirect_uri mismatch on the consent screen",
      cause: "The callback URL your code sends differs from the one registered, often by a trailing slash, http vs https, or localhost vs a real domain.",
      fix: "Register the exact URL your code sends, character for character.",
      claimIds: [addClaim("Redirect URLs must match exactly; this is part of the OAuth 2.0 standard (RFC 6749) and providers enforce it.", "inferred")],
    },
  ];
  const handoffs: Handoff[] = reviewed
    ? [
        { id: "h1", kind: "reviewer_instructions", title: "Instructions for the reviewer", content: `How to test {{APP_NAME}}:\n1. Go to {{APP_URL}} and sign in with the test account: {{TEST_EMAIL}} / {{TEST_PASSWORD}}.\n2. Click "Connect ${name}" and approve the consent screen.\n3. Ask the agent: "{{EXAMPLE_REQUEST}}". It reads {{WHAT_IT_READS}} from ${name} and {{WHAT_IT_DOES}}.\n4. To disconnect, open Settings → Connections → ${name} → Remove.\n\nWe request only these scopes: {{SCOPES}}. Each one maps to a feature above.` },
        { id: "h2", kind: "scope_justification", title: "Why we need each scope", content: `{{SCOPE}}: {{APP_NAME}} uses this to {{FEATURE}} when the user asks it to. We don't store {{DATA}} beyond {{RETENTION}}, and users can disconnect at any time.\n\n(Repeat for each scope. Reviewers reject vague reasons like "needed for the app to work".)` },
      ]
    : [{ id: "h1", kind: "other", title: `Note to a customer's ${name} admin`, content: `Hi {{ADMIN_NAME}},\n\nOur team wants to connect {{APP_NAME}} to ${name}. It asks for: {{SCOPES}}, so it can {{WHAT_IT_DOES}}. If third-party apps need approval in your ${name} settings, could you approve {{APP_NAME}}? Thanks!` }];

  const recentChanges = book.byKey("change").map((f) => ({ date: f.label.split(": ")[1] ?? "", summary: f.sentence.text, claimIds: [f.id] }));

  // ── What we know and don't ────────────────────────────────────────────
  const checklist = CHECKLIST.map((question, i) => {
    const n = book.byQuestion(i + 1).length + (i === 0 ? probes.length : 0);
    return { question, status: n >= 2 ? ("answered" as const) : n === 1 ? ("partial" as const) : ("unknown" as const) };
  });
  const uncertainties: Guide["uncertainties"] = checklist
    .filter((c) => c.status === "unknown")
    .map((c) => ({ question: c.question, why: `None of the ${pagesRead} pages we read answered this.` }));
  if (gate !== "self_serve" && !stated) uncertainties.push({ question: "How long review takes", why: `${name}'s docs we read don't give a review time; the wait shown is our estimate.` });
  uncertainties.push({ question: "Whether the reading is right", why: "Each finding is matched to a question by keyword rules. The quotes are exact, but a person hasn't checked that each one means what its label says." });

  const alternatives = [...new Set(book.byKey("alternative").map((f) => f.sentence.text.match(/personal access tokens?|api keys?|server.to.server|client credentials|service accounts?|mcp server/i)?.[0]?.toLowerCase()).filter(Boolean) as string[])];
  const flows = [
    ...(book.byKey("oauth").length || oauthSeen ? ["Authorization code"] : []),
    ...(book.byKey("pkce").length ? ["PKCE"] : []),
    ...(book.byKey("refresh").length ? ["Refresh tokens"] : []),
  ];

  return {
    slug: `${provider.domain.replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36).slice(-5)}`,
    name,
    domain: provider.domain,
    category: provider.description ?? "",
    summary: `What it takes to let your users connect ${name} to your agent, built from ${pagesRead} ${pagesRead === 1 ? "page" : "pages"} of ${name}'s developer docs${probes.length ? ` and ${probes.length} ${probes.length === 1 ? "request" : "requests"} to its sign-in endpoints` : ""}.`,
    oauth: { supported: oauthSeen, flows, alternatives, docsUrl, consoleUrl: null, claimIds: [...ids(oauth).slice(0, 3), ...probeClaims] },
    paths: [path],
    defaultPathId: path.id,
    steps,
    limits,
    customerGates,
    blockers,
    handoffs,
    recentChanges,
    probes: probes.map((p) => p.probe),
    attempts: [],
    uncertainties,
    checklist,
    claims,
    sources,
    meta: { tier: "agent_draft", generator: "live", generatedAt: new Date().toISOString(), verifiedAt: null, model: null, durationMs: Date.now() - startedAt, corrections: [] },
  };
}

function verdict(gate: Gate, name: string, effort: Range, wait: Range): string {
  switch (gate) {
    case "self_serve": return `Self-serve: about ${fmtEffort(effort)} to set up, and we found no app review in ${name}'s docs.`;
    case "limited_until_review": return `Works for a few users right away; ${name}'s review lifts the cap, ${fmtWait(wait)}.`;
    case "review_before_launch": return `Your own account works the same day; other accounts wait for ${name}'s review, ${fmtWait(wait)}.`;
    case "partner_only": return `${name} grants API access by application, so expect weeks before anything works.`;
    case "closed": return `${name} isn't accepting new apps right now.`;
    case "unknown": return `We couldn't confirm from ${name}'s public docs how OAuth apps get approved.`;
  }
}

function step(
  phase: Step["phase"], title: string, owner: Step["owner"], ownerNote: string, detail: string,
  effort: [number, number], wait: [number, number], claimIds: string[], links: Step["links"] = [],
): Step {
  return { id: "", phase, title, detail, owner, ownerNote, effortHours: r(...effort), waitDays: r(...wait), links, claimIds, paths: [] };
}
