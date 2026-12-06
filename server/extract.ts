import type { Page } from "./web.ts";

/**
 * Turns doc pages into findings: sentences that answer one of the nine questions, kept word for word.
 * Rules are plain patterns, so every finding is a real quote, and the rule that matched says what it means.
 */

export type Sentence = { text: string; url: string; title: string; heading: string; position: number };

export type Finding = {
  id: string;
  question: number; // 1-9, CHECKLIST order
  key: RuleKey;
  label: string; // what the sentence tells you, in a few words
  sentence: Sentence;
};

const LISTING_ONLY = /\b(optional(ly)?|if you (want|wish|would like|'d like)|to be (listed|featured)|to appear in|to list your app|featured|directory|gallery|app store)\b/i;

type Rule = {
  key: string;
  question: number;
  weight: number;
  label: string;
  all: RegExp[];
  /** Pulls a short fact out of the sentence to put next to the label, e.g. "5–10 business days". */
  detail?: RegExp;
};

const RULES = [
  { key: "closed", question: 4, weight: 9, label: "Not accepting new apps", all: [/\b((no longer|not (currently )?|stopped|paused) accept\w* new (apps|applications|integrations|registrations|developers|partners|submissions)|closed to new (apps|developers|registrations)|not accepting (applications|registrations|submissions))\b/i] },
  { key: "partner", question: 4, weight: 6, label: "Access by application", all: [/\b(apply for (api |developer |partner )?access|request (api|developer|partner) access|request access to (the|our) (api|platform)|access (is )?(granted|available|given) (by|on|upon) (application|request|invitation)|approved partners only|by invitation only|invite.only|(partner|partnership) (program|programme) (is )?required|contact (us|sales|our team|your account (manager|executive)) to (get|request|enable|obtain) (api )?access)\b/i] },
  { key: "duration", question: 4, weight: 7, label: "Review time", all: [/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s*(?:[-–]|to)\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s*(?:business |working )?(?:days|weeks)\b|\b(?:up to|within|about|around|approximately|typically|usually)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s*(?:business |working )?(?:days|weeks)\b/i, /\b(review|approv|verif|certif|publish|submission|respond)\w*/i], detail: /\b(?:up to |within |about |around |approximately |typically |usually )?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s*(?:(?:[-–]|to)\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s*)?(?:business |working )?(?:days|weeks)\b/i },
  { key: "submit", question: 4, weight: 5, label: "Review before publishing", all: [/\b(submit\w*|submission)\b/i, /\b(review|approval|publish\w*|marketplace|listing|app store|directory)\b/i] },
  { key: "mustreview", question: 4, weight: 5, label: "Approval required", all: [/\b((apps?|applications?|integrations?|connectors?|it) (must|need to|needs to|has to|have to|are required to|is required to|will need to) (be |first be |go through |pass |undergo |get )?(an? )?(reviewed|review|approved|approval|verified|verification|certified|certification|published|vetted)|(must|need to|needs to|required to) (be |get |go through |pass |undergo )(an? )?(app |security )?(reviewed|review|approved|approval|verified|certified|certification)|(requires?|required) (an? )?(app |security |marketplace )?(review|approval|verification|certification))\b/i, /^(?![\s\S]*\b(email|phone|signature|commit)\b)/i] },
  { key: "noreview", question: 4, weight: 6, label: "No review needed", all: [/\b(no|without|doesn.t require|does not require|don.t need|not required|no need for)\b.{0,20}\b(app )?(review|approval)\b/i, /\b(apps?|integrations?|oauth|publish\w*|listing|install\w*)\b/i] },
  { key: "security", question: 4, weight: 4, label: "Security review", all: [/\b(security (review|assessment|questionnaire|audit)|penetration test|pen test|CASA|SOC ?2)\b/i] },
  { key: "verify", question: 4, weight: 3, label: "Verification", all: [/\b(verify|verification|verified)\b.{0,40}\b(domain|business|company|identity|publisher|developer|organi[sz]ation)\b/i] },
  { key: "cost", question: 4, weight: 4, label: "Cost", all: [/(\$\s?\d[\d,]*|\b\d[\d,]* (usd|dollars)\b)/i, /\b(fee|cost|pay|charge|price|listing|review|assessment)\w*/i], detail: /\$\s?\d[\d,]*(\.\d+)?|\b\d[\d,]* (usd|dollars)\b/i },
  { key: "cap", question: 3, weight: 7, label: "User cap before approval", all: [/\b(up to|maximum of|capacity of|limited to|max(imum)?|no more than|only|a total of|linked|connected|reach(es|ed)?|more than|over|beyond|after|first|exceeds?)\s+\d[\d,]*\s+(?:[A-Z][\w-]*\s+)?(users|accounts|connections|installs|installations|organi[sz]ations|tenants|workspaces|testers|test users|stores|merchants|teams|companies|people|servers|guilds|sites|members|seats|athletes|customers|clients|subscribers)\b/, /\b(review|approv|verif|production|development|limit|cap|publish|unverified|test|frozen|blocked|until)\w*/i], detail: /\b\d[\d,]*\s+(?:[A-Z][\w-]*\s+)?(users|accounts|connections|installs|installations|organi[sz]ations|tenants|workspaces|testers|test users|stores|merchants|teams|companies|people|servers|guilds|sites|members|seats|athletes|customers|clients|subscribers)\b/ },
  { key: "prepublish", question: 3, weight: 5, label: "Before approval", all: [/\b(unpublished|unlisted|private|draft|development|beta|test(ing)?|non.?public|unverified|uncertified|unapproved|unreviewed)\b.{0,25}\b(apps?|integrations?|mode|status|version|stage)\b/i, /\b(only|limit\w*|up to|cannot|can.t|restricted|not (be )?available|maximum|just)\b/i] },
  { key: "rate", question: 3, weight: 3, label: "Rate limits", all: [/\b(rate.?limit\w*|requests? (per|every|\/)|calls? per|per (second|minute|hour|day))\b/i], detail: /\b\d[\d,]*\s*(api )?(requests?|calls?)\s*(per|a|every|\/)\s*(\d+\s*)?(second|minute|hour|day|s|min)s?\b/i },
  { key: "expiry", question: 3, weight: 3, label: "Token lifetime", all: [/\b(access|refresh)?\s*tokens?\b.{0,80}\b(expire\w*|valid for|lifetime|lasts?|good for)\b/i], detail: /\b(\d+|one|an?)\s*(seconds?|minutes?|hours?|days?|months?|years?)\b/i },
  { key: "oauth", question: 1, weight: 3, label: "Uses OAuth 2.0", all: [/\bOAuth ?2(\.0)?\b/i, /\b(apps?|integrations?|third.party|authori[sz]\w*|users?|access|account)\b/i] },
  { key: "pkce", question: 1, weight: 3, label: "PKCE", all: [/\bPKCE\b|code_challenge/i] },
  { key: "refresh", question: 1, weight: 2, label: "Refresh tokens", all: [/\brefresh tokens?\b/i, /\b(expire\w*|rotat\w*|single.use|valid|lifetime|revoke\w*|new refresh)\b/i] },
  { key: "mcp", question: 1, weight: 3, label: "Hosted MCP server", all: [/\bMCP\b/, /\b(mcp server|mcp endpoint|protected resource|remote mcp|connect\w* (to|with) (the )?\w+ mcp)\b/i, /^(?![\s\S]*docs search)/i] },
  { key: "alternative", question: 1, weight: 1, label: "Other ways to connect", all: [/\b(personal access tokens?|api keys?|server.to.server|client credentials|service accounts?|mcp server)\b/i, /\b(instead|alternative|own account|internal|your (own )?(account|workspace|org)|only)\b/i] },
  { key: "create", question: 2, weight: 4, label: "Where you create the app", all: [/\b(create|register|build|make)\b.{0,25}\b(an? |your |new )?(oauth |public |private )?(apps?|applications?|integrations?|oauth clients?|clients?)\b/i, /\b(console|dashboard|portal|developer|marketplace|settings|account|page|workspace|partner|admin|oauth|on behalf of|tab|menu)\b/i] },
  { key: "navigate", question: 2, weight: 3, label: "Where you create the app", all: [/\b(go to|open|navigate to|visit|head to|select|click)\b/i, /\b(create|build|new|add)\b.{0,20}\b(apps?|applications?|integrations?|oauth apps?|clients?)\b|\b(developers?|developer (portal|console|dashboard|settings)|created apps|my apps|app management)\b/i] },
  { key: "secret", question: 2, weight: 3, label: "Copy credentials right away", all: [/\b(cannot|can.t|won.t|unable to|only (once|one time)|not be able to|never)\b.{0,50}\b(view|see|shown?|retrieve|display\w*|access)\b/i, /\b(secret|client id|key)\b/i] },
  { key: "account", question: 2, weight: 3, label: "Account you need", all: [/\b(developer|partner|sandbox|test|demo|free|trial|dev) (accounts?|orgs?|organi[sz]ations?|stores?|workspaces?|tenants?|portal|sites?|environment)\b|\b(sign up|log in|register)\b.{0,30}\baccount\b/i, /\b(need|require\w*|sign up|log in|create|use|must|free|get)\b/i] },
  { key: "sandbox", question: 3, weight: 4, label: "Sandbox before production", all: [/\bsandbox\b/i, /\b(production|real (users|customers|data)|live|development|testing)\b/i] },
  { key: "scopes", question: 5, weight: 4, label: "Scopes", all: [/\bscopes?\b/i, /\b(sensitive|restricted|granular|admin|minimum|least|only (the|request)|request only|necessary|justif\w*|additional|elevated|approval|review|explain|reason)\b/i] },
  { key: "change", question: 6, weight: 4, label: "Recent change", all: [/\b(deprecat\w*|sunset\w*|no longer|will be (removed|required|retired|discontinued|enforced)|starting (on|in|from)|effective|beginning|as of|is being replaced|end of life|retir\w*)\b/i, /\b20(25|26|27)\b/], detail: /\b(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(?:\d{1,2},?\s+)?20\d\d|20\d\d-\d\d(?:-\d\d)?|20(?:25|26|27))\b/ },
  { key: "reject", question: 7, weight: 5, label: "Why apps get rejected", all: [/\b(reject\w*|declin\w*|denied|not (be )?approved|fail\w* (review|to meet)|common (issues|reasons|mistakes))\b/i, /\b(apps?|review|submission|listing|integration)\w*/i] },
  { key: "admin", question: 8, weight: 4, label: "Your customer's admin decides", all: [/\badmin(istrator)?s?\b/i, /\b(approv\w*|consent\w*|allow\w*|install\w*|pre-?approv\w*|restrict\w*|block\w*|authori[sz]\w*|manag\w*)\b/i, /\b(apps?|integrations?|oauth|third.party|connect\w*)\b/i, /^(?![\s\S]*notification)/i] },
  { key: "ongoing", question: 9, weight: 6, label: "After approval", all: [/\b(annual(ly)?|every (year|\d+ months|twelve months)|re-?review\w*|re-?verif\w*|re-?submit\w*|re-?certif\w*|re-?authori[sz]\w*|periodic\w*|ongoing (review|monitoring|compliance)|recertif\w*|(new|additional|chang\w*) scopes?.{0,60}(review|resubmi\w*|approv\w*)|scopes? chang\w*.{0,60}(review|resubmi\w*|approv\w*))\b/i] },
] as const satisfies readonly Rule[];

export type RuleKey = (typeof RULES)[number]["key"];

/** Which questions a page was picked to answer. Matching pages get a head start. */
const BUCKET_QUESTIONS: Record<string, number[]> = {
  oauth: [1, 2, 3, 5], review: [4, 7, 9], scopes: [5], limits: [3], admin: [8], create: [2], changes: [6],
};

export function sentencesOf(page: Page): Sentence[] {
  const out: Sentence[] = [];
  let heading = page.title;
  let position = 0;
  for (const line of page.text.split("\n")) {
    if (line.startsWith("# ")) {
      heading = line.slice(2).trim();
      continue;
    }
    for (const raw of line.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)) {
      const text = raw.trim();
      position++;
      if (text.length < 35 || text.length > 340 || text.endsWith("?") || text.split(/\s+/).length < 6) continue;
      if (!/\b(the|a|an|to|is|are|be|can|must|will|you|your|this|that|for|of|with|we|our)\b/i.test(text)) continue; // menus and breadcrumbs
      if (/^[^A-Za-z0-9"“(]/.test(text) || /^(const|let|var|import|return|curl|GET|POST)\b/.test(text)) continue; // code comments and snippets
      if ((text.match(/[{}<>=;|]/g) ?? []).length > 3) continue; // code, not prose
      out.push({ text, url: page.url, title: page.title, heading, position });
    }
  }
  return out;
}

/** The best rule for a sentence, if any. Optional listing reviews don't count as a gate. */
function classify(text: string): Rule | null {
  let best: Rule | null = null;
  for (const rule of RULES as readonly Rule[]) {
    if (!rule.all.every((re) => re.test(text))) continue;
    if ((rule.key === "submit" || rule.key === "mustreview") && LISTING_ONLY.test(text)) continue;
    if (!best || rule.weight > best.weight) best = rule;
  }
  return best;
}

/** Keeps the strongest few findings per rule and per question, across every page read so far. */
export class FindingBook {
  readonly findings: Finding[] = [];
  private seen = new Set<string>();

  /** Adds this page's findings and returns the new ones (for streaming). */
  add(page: Page, bucket: string | null): Finding[] {
    const favoured = new Set(bucket ? BUCKET_QUESTIONS[bucket] ?? [] : []);
    const candidates = sentencesOf(page)
      .map((sentence) => ({ sentence, rule: classify(sentence.text) }))
      .filter((c): c is { sentence: Sentence; rule: Rule } => c.rule !== null)
      .map((c) => ({
        ...c,
        score:
          c.rule.weight * 10 +
          (favoured.has(c.rule.question) ? 8 : 0) -
          Math.abs(c.sentence.text.length - 150) / 25 -
          c.sentence.position / 40,
      }))
      .sort((a, b) => b.score - a.score);

    const added: Finding[] = [];
    for (const { sentence, rule } of candidates) {
      const fingerprint = sentence.text.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 80);
      if (this.seen.has(fingerprint)) continue;
      const sameRule = this.findings.filter((f) => f.key === rule.key).length;
      const sameQuestion = this.findings.filter((f) => f.question === rule.question).length;
      const samePageRule = this.findings.filter((f) => f.key === rule.key && f.sentence.url === sentence.url).length;
      if (sameRule >= 2 || sameQuestion >= 4 || samePageRule >= 1) continue;
      this.seen.add(fingerprint);
      const detail = rule.detail ? sentence.text.match(rule.detail)?.[0] : undefined;
      const finding: Finding = {
        id: `c${this.findings.length + 1}`,
        question: rule.question,
        key: rule.key as RuleKey,
        label: detail ? `${rule.label}: ${detail}` : rule.label,
        sentence,
      };
      this.findings.push(finding);
      added.push(finding);
    }
    return added;
  }

  byKey(...keys: RuleKey[]): Finding[] {
    return this.findings.filter((f) => keys.includes(f.key));
  }

  byQuestion(q: number): Finding[] {
    return this.findings.filter((f) => f.question === q);
  }
}

/** "5–10 business days" → {min: 7, max: 14} calendar days. */
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const num = (t: string) => WORDS[t.toLowerCase()] ?? Number(t);

export function parseDuration(text: string): { min: number; max: number } | null {
  const n = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)";
  const m = text.match(new RegExp(`(?:(up to|within)\\s+)?${n}\\s*(?:(?:[-–]|to)\\s*${n}\\s*)?(business |working )?(days|weeks)`, "i"));
  if (!m) return null;
  const unit = m[5].toLowerCase() === "weeks" ? 7 : m[4] ? 1.4 : 1;
  const a = num(m[2]) * unit;
  const b = m[3] ? num(m[3]) * unit : a;
  return { min: Math.round(m[1] ? b / 3 : a), max: Math.round(b) };
}
