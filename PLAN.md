# OAuth Pathfinder — Plan

Working name. A guide library and live agent that tell developers building AI agents how hard it is to get their own OAuth app ready for an app, how long it will take, what can block it, and who does each step.

Status: plan · 4 Dec 2026 · role: APM, Integrations take-home (6–8 h budget)

> **Change, 6 Dec 2026: the live agent no longer uses a model.** §5 below describes the original design, a Claude loop with web search. The prototype ships a keyless agent instead (see README, "How the live agent works"). It finds the developer docs, reads them through their `llms.txt` index or sitemap, keeps matching sentences word for word, probes the sign-in endpoints, and composes the guide with code.
> Why: the brief says no paid accounts are needed, and the panel has to be able to run it. Quotes are exact by construction, and the same docs always give the same guide.
> What it costs: no synthesis or forum research in live guides, and keyword rules can misfile a quote. So live guides are labelled drafts and show every quote. A model pass can be added on top later without changing the evidence pipeline.

---

## 0. TL;DR

- **The problem.** Creating an OAuth app takes 10 minutes. The hard part is the unknown gate between "works for me" and "works for every customer": review, verification, install caps, degraded rate limits, security assessments, admin consent. Developers can't see that gate in advance.
- **The insight.** Difficulty is not a property of the app. It depends on the app, what the agent does (its scopes), and who uses it. Time comes in two forms, your effort and the wait for review, so a useful guide shows both.
- **The product.** A guide per app with a verdict, two clocks, a path selector, steps marked with who owns them (agent or you), and evidence on every claim. An agent investigates any app live in about 90 seconds and produces the same guide with a shareable link.
- **The judgment.** LLM memory is out of date on exactly these policies (4 of the 7 examples below changed in 2025–26). So the agent must research live, back each claim with a quote, and say what it could not verify.
- **The deliverables.** This plan, a deck, and a working prototype: 6 curated guides plus live generation, deployed with a repo and README.

---

## 1. Understanding the problem

### 1.1 Mental model

```
Provider (Google, Slack…)
   └── Provider OAuth app      ← registered ONCE by the developer: client ID/secret,
        │                         redirect URIs, scopes, branding, review status
        └── Developer's integration (their agent / product)
              └── Connections   ← ONE PER END USER: tokens issued through that app
```

- One registration gates every end-user connection. If the app is capped, unverified or rate-limited, every user is affected.
- A **managed OAuth app** (from a platform such as Composio) lets developers skip registration. Composio lists 139 toolkits with managed OAuth and 548 where you must bring your own app. Managed apps come with trade-offs:
  - their brand appears on the consent screen
  - rate limits are shared with other customers
  - scopes are fixed
  - enterprise buyers may object

  So a managed app is a **ramp, not a destination**. Most serious launches need the developer's own app.

### 1.2 Who and what job

- **Primary user:** a developer or agent builder with a working prototype (often on a managed app or a personal test app) who now asks: *"Can I launch this with my own OAuth app, and when?"*
- **Secondary user:** a PM or founder who needs to plan a launch date around the approval wait, and a teammate who picks up the task from a shared link.
- **Job to be done:** *"In two minutes, tell me how hard this is, how long it takes, what could block me, and exactly what to do next, and let me hand it to someone else."*

### 1.3 Pains today

1. Scattered docs, with requirements buried across console pages, policy pages and changelogs.
2. You can't tell whether it will take an hour or weeks of waiting until you're already in it.
3. Gates are conditional (scopes, number of users, distribution type) and rarely stated up front.
4. Some blockers sit on the customer's side (admin consent, app allowlisting) and only appear at the first enterprise sale.
5. Tutorials and LLM answers are stale. Policies changed a lot in 2025–26.

---

## 2. What the research found

Every developer platform has a gate between creating an app and production. Sorting the gates by type is the most useful framing.

| Gate type | Example (sourced, Dec 2026) | What it means for an agent builder |
|---|---|---|
| **Instant / self-serve** | GitHub OAuth or GitHub App | About 15 minutes and done |
| **Works, degraded until review** | Slack: since 29 May 2025, commercially distributed non-Marketplace apps get `conversations.history` and `conversations.replies` at 1 request per minute and 15 messages per request | Agent works in testing, falls over in production |
| **Capped until listed** | HubSpot: marketplace-distribution apps are capped at 25 installs until Marketplace approval, and listing requires 3 active, unaffiliated installs | You need design partners before you can list |
| **Depends on scopes** | Google: non-sensitive scopes are light. Sensitive scopes need verification. Restricted scopes (e.g. reading Gmail) need a CASA security assessment, re-done every 12 months. Testing mode caps users and expires tokens | Same app: a day or several months, depending on what the agent does |
| **Gate on the customer's side** | Microsoft Entra: users can't consent to multitenant apps from unverified publishers (apps registered after Nov 2020), so you need publisher verification, and many Graph scopes need tenant admin consent | The blocker is your customer's IT admin |
| **Platform shift** | Salesforce Spring '26: creating new Connected Apps is disabled by default, and you use External Client Apps instead | Most tutorials (and LLM memory) are wrong |
| **Effectively closed** | Spotify: since 15 May 2025, extended quota is only for organisations (about 250k MAU). Development mode was tightened further in Feb 2026 | Honest answer: you probably can't ship this |

### Insights that drive the product

1. **Difficulty depends on the use case and the audience, not the app.** "Google = Hard" is wrong. Gmail send-only and Gmail read are different paths.
2. **There are two clocks and two milestones.** The clocks are your effort (hours) and the wait (calendar time). The milestones are your first working connection and unrestricted production. The most valuable advice is often to start the slowest item on day one.
3. **Recent changes are where answers go wrong.** 4 of the 7 examples changed in 2025–26. So the agent runs a separate "recent changes" search, and every claim carries a quote and a date.
4. **The agent can't do every step.** Logins, identity and business verification, payments, legal agreements and recording demo videos need a human. The agent is most useful when it does the research and prepares the human steps (drafts, checklists, test instructions).
5. **Some gates sit with the customer.** Enterprise admin consent and Workspace app controls belong in every guide.

---

## 3. Product decisions

| Decision | Choice | Why |
|---|---|---|
| Unit of guidance | App × use case × audience (a "path") | Insight 1. One rating per app misleads |
| Time model | Two clocks (effort, wait) × two milestones | Insight 2. Lets people plan launch dates |
| Evidence | Every claim is labelled **Tested / Official / Community / Inferred**, with a source, a verbatim quote and a date. Quotes are machine-checked | Insight 3. Shows how sure we are, not just a confident answer |
| Agent vs human | Every step has an owner: 🤖 agent / 🤝 agent drafts, you submit / 👤 only you | Insight 4. Answers "where do I take over?" |
| Difficulty score | Computed by code from extracted facts, not the LLM's opinion | Consistent across guides, explainable ("Hard because…") |
| Which apps get curated guides first | Bring-your-own apps × gate severity × demand | Most time saved where there's no shortcut |
| Live generation | The same pipeline as the library, with a fixed research checklist | Consistent guides, one codebase |
| Sharing | Permalink + copy as Markdown + `.json` / `.md` endpoints | Humans paste it into tickets; coding agents can read it |

**Non-goals (stated on purpose):**
- running real OAuth handshakes
- storing anyone's credentials
- completing provider approvals
- accounts or teams
- covering all 100 apps in the prototype

---

## 4. The experience

### 4.1 Screens

1. **Home.** A search box ("App name or website") and a library grid. Each card shows the gate type, both clocks and the verification tier (✅ setup-tested · 📄 source-checked · 🤖 agent draft).
2. **Live investigation.** Stages (Resolve → Probe → Research → Verify → Compose). A stream of searches, pages read and probe results. Evidence cards appear as the agent finds them, and the view turns into the finished guide.
3. **Guide.** The page that matters, laid out in §4.2.
4. **Methodology.** Evidence levels, the scoring rubric, the verification audit and limitations.

### 4.2 Guide anatomy (top to bottom)

1. **Verdict:** one sentence, e.g. *"First connection in ~20 min. Going public with Gmail read access means a paid security assessment and roughly 6–12 weeks."* Gate badge, difficulty with "why", confidence meter.
2. **Path selector:** use case (scopes) × audience (just us / design partners / public). Everything below updates.
3. **Two-clock timeline:** effort bars vs wait bars, for first connection vs production. Includes a "start this first" callout.
4. **Steps checklist:** phase (register → configure → test → review → launch → maintain), owner chip, effort, wait, links, evidence chips (hover to see the quote and source).
5. **Limits before approval:** user caps, install caps, token expiry, rate limits.
6. **Customer-side gates:** admin consent, allowlisting.
7. **Blockers and fixes:** common rejection reasons, what to do, where to get help.
8. **Handoff kit:** agent-drafted scope justification, reviewer test instructions, demo-video shot list, privacy-policy checklist. Each has a copy button.
9. **What we tested:** probe log (and setup-attempt notes for curated guides).
10. **What's uncertain:** questions we couldn't answer from evidence.
11. **Sources:** with retrieval dates. Copy as Markdown, share link, "last verified" date.

---

## 5. Agent design

### 5.1 Pipeline

```
input (name or URL)
 1 RESOLVE   Claude + web_search  → canonical app, domain, dev-docs URL, OAuth supported?
             (API-key only → short honest guide; ambiguous → pick + note; in library → offer cached)
 2 PROBE     plain code, parallel → OAuth/OIDC discovery metadata (RFC 8414 / OIDC),
             MCP server discovery (RFC 9728 → does the auth server support CIMD/DCR?),
             authorize endpoint with dummy client, developer-console URL behind login?
 3 RESEARCH  Claude Opus 5.5 loop: web_search + web_fetch + record_finding(claim, url, quote, level)
             answers the 9-question checklist; each finding streams to the UI
 4 VERIFY    code: quote found in fetched page? → keep "official", else downgrade; links alive?
 5 COMPOSE   submit_guide (strict JSON schema) → code computes difficulty + clocks
 6 STORE     curated = JSON in repo · generated = Upstash Redis (local JSON file in dev)
```

### 5.2 Research checklist (the agent answers each or marks it unknown)

1. OAuth support and flows (authorization code, PKCE), and any alternatives (API key, PAT).
2. Where to register, and what account is needed (free developer account, paid plan, partner programme, business verification).
3. What works before any review: test-user caps, install caps, sandbox, token expiry, rate limits.
4. Review or verification: what triggers it, what it requires, fees, official and reported duration.
5. Scope sensitivity tiers for common agent use cases.
6. **Changes in the last 18 months** (always a separate search).
7. Common rejection reasons and fixes, plus support channels.
8. **Customer-side gates** (admin consent, Workspace app access control, per-org install).
9. Ongoing obligations (annual reassessment, re-review on scope change).

Unanswered questions go to "What's uncertain". Coverage (answered with official evidence ÷ 9) drives the confidence meter.

### 5.3 Evidence model

| Level | Meaning | How we get it |
|---|---|---|
| Tested | We observed it | A probe response, or a setup attempt (curated guides) |
| Official | The provider's own docs say so, and the quote was verified on the page | web_fetch, then a deterministic quote match |
| Community | A forum, blog or third-party integrator reports it | Labelled as such; used for real-world wait times |
| Inferred | The agent's judgment, with no direct source | Allowed, but flagged and never shown as fact |

### 5.4 Claude API choices (checked against current docs)

- `claude-opus-5-5`, effort `medium`. Server tools `web_search_20260209` and `web_fetch_20260209`, with `max_uses` caps (about 8 searches and 12 fetches) to target 60–120 s per run.
- web_fetch only opens URLs already present in the conversation, so the agent searches first.
- Opus 5.5 rejects forced `tool_choice`. The run ends with a `strict: true` `submit_guide` tool plus a prompt instruction to call it.
- API citations can't be combined with structured output. Evidence therefore comes from our own `record_finding` quotes, which also makes verification deterministic.
- A manual `messages.stream()` loop, so each search, fetch and finding becomes an SSE event. Handle `pause_turn` and `refusal`.

### 5.5 Safety and cost

- Probes are driven by user input, so guard against SSRF: HTTPS only, resolve the host and block private or link-local IPs, 5 s timeout.
- Fetched pages are untrusted data and never treated as instructions.
- Rate-limit `/api/generate` per IP and cap daily spend.
- No credentials in the repo (`.env.example` only).
- Measure actual cost per guide in the first runs and report it in the README.

---

## 6. Prototype scope

**In**
- 6 curated guides, one per gate type: **GitHub, Slack, Google Workspace, HubSpot, Microsoft 365, Spotify**. Salesforce is a stretch goal.
- Live generation, end to end: resolve → 2 probes (discovery and MCP) → research → verify → compose, streamed to the UI.
- Guide page with verdict, two clocks, path selector, owner chips, evidence chips, limits, blockers, handoff kit, uncertainties, sources, copy as Markdown and share link.
- Methodology page and the verification audit.

**Out (roadmap)**
- batch generation of all 100 apps
- community "did this match?" reports (UI stub only)
- weekly staleness re-checks
- browser-automated setup attempts in the live flow
- accounts

**Stack.** Vite + React + TypeScript + Tailwind. Vercel functions under `/api`; a Vite dev middleware runs the same handler locally. Zod schemas are shared by the UI and `submit_guide`. Storage is Upstash Redis (optional).

---

## 7. Verification plan (evidence for the "sound judgment" criterion)

1. Generate the 6 curated guides with the same agent pipeline.
2. **Audit about 30 claims** (5 per guide, chosen across checklist questions 3, 4, 6 and 8, where errors cost the most). Check each against the primary source and mark it **confirmed / corrected / unverifiable**.
3. **Real setup attempts** with free accounts: GitHub OAuth app, and a Google Cloud consent screen in Testing mode (capture the unverified-app screen and the verification checklist). Slack and HubSpot developer accounts if time allows. I do the logins myself; screenshots contain no secrets.
4. Record each correction as *"the agent said X; the source or attempt showed Y"*, update the guides, and publish `VERIFICATION.md` plus a summary table on the Methodology page.
5. Expected learning to test: agent errors cluster on recent policy changes. That would validate the separate recent-changes search.

---

## 8. Success metrics (if this shipped inside an integrations platform)

- **North star:** time from "started own OAuth app" to "first production connection on own app".
- **Adoption:** % of customers who move from the managed app to their own app before launch; guide views → started setup.
- **Quality:** "did this match your experience?" rate; claim accuracy in monthly sampled audits; % of claims at Official or Tested level.
- **Support:** OAuth-setup tickets per 100 new integrations.
- **Live agent:** generation success rate, p50/p95 latency, cost per guide, % of guides with fewer than 3 unknowns.

---

## 9. Roadmap to 100 apps and beyond

1. **Pick the 100:** Composio bring-your-own list ∪ the most used managed apps (white-label demand), ranked by demand × gate severity.
2. **Generate in bulk:** Message Batches API (50% cost) → automatic quote verification → human review of the 25 hardest apps.
3. **Keep it fresh:** a weekly re-run of checklist question 6 (recent changes) per app. A change in an answer flags the guide for review.
4. **Close the loop:** "Report your approval wait" and "did this match?" turn developer experience into Community and Tested evidence.
5. **Act for the developer:** prefilled app-registration values (redirect URIs and scopes for the platform), a scope-justification writer, and a submission-readiness checker.

---

## 10. Risks and open questions

| Risk | Mitigation |
|---|---|
| Live demo is slow or fails | Tool caps, staged streaming, a partial guide saved on timeout, cached library hits with a "re-investigate live" option |
| Hallucinated or stale claims | Quote verification, evidence levels, the recent-changes search, an explicit uncertainty section |
| Wait times are noisy | Show ranges with sources, never a single number. Separate official from reported |
| App doesn't support OAuth | Say so clearly and point to the alternative (API key) |
| Prompt injection from fetched pages | Treat page content as data only; tools have no side effects beyond our own storage |

Open questions:
- How long reviews really take. Providers publish ceilings and developer reports vary widely; only completed approvals would settle it.
- How long customer admins take to approve an app once it's verified.

---

## 11. Deck outline (10–12 slides)

1. Title: from "works with the managed app" to "approved and live"
2. The developer's problem: mental model (provider app → integration → connections)
3. What I learned: gate types with real examples
4. Three insights: difficulty is per path · two clocks · stale answers
5. Who it's for, the job to be done, scope and non-goals
6. The experience: guide anatomy (screenshots)
7. How the agent works: pipeline; tested vs cited
8. Evidence model and quote verification
9. Verification results: audit table and corrections (filled in after the prototype)
10. Live demo (link)
11. Metrics and the roadmap to 100
12. Limitations and what I'd do next

---

## 12. Build order

| # | Step | Output |
|---|---|---|
| 1 | Scaffold: Vite + React + TS + Tailwind, `/api` handler + dev middleware, zod `Guide` schema, `score.ts` | Running shell |
| 2 | Agent: `probes.ts` (SSRF-guarded), `research.ts` (streaming loop), `verify.ts`, `cli.ts` | `npm run gen <app>` writes JSON |
| 3 | Test the CLI on 3 apps; tune the prompt and caps | Stable runs, measured cost and latency |
| 4 | UI: home, live investigation (SSE), guide page, methodology | Clickable prototype |
| 5 | Curated guides: generate 6 → audit 30 claims → 1–2 setup attempts → corrections | `data/guides/*.json`, `VERIFICATION.md` |
| 6 | Harden: 10 unfamiliar inputs (incl. API-key-only, obscure, misspelled, URL) | Demo-safe |
| 7 | Deploy to Vercel, write the README (setup, decisions, limitations, results) | Live link + repo |
| 8 | Finish the deck with screenshots and audit results | Deck |

## 13. Demo script (5 min)

1. Home: "Here are 6 apps, each a different kind of gate."
2. Google guide: flip the path from send-only to read inbox and watch the clock jump to a security assessment. Hover a claim to see its quote and source.
3. Spotify: "the honest answer is you probably can't ship this, and here is why."
4. Live: the panel names an app and watches searches, probes and evidence stream in, then the finished guide. Open "What's uncertain".
5. Methodology: audit results, including what the agent got wrong and how verification caught it.

---

## Sources (research so far)

- Composio managed OAuth directory: https://docs.composio.dev/toolkits/managed-auth
- Composio managed vs own app: https://docs.composio.dev/docs/custom-app-vs-managed-app
- Google restricted scope verification: https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification
- Google verification FAQ: https://support.google.com/cloud/answer/13463817
- Slack non-Marketplace rate limits: https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps
- HubSpot install limits: https://developers.hubspot.com/changelog/new-marketplace-distribution-app-install-limits
- Notion public connections: https://developers.notion.com/guides/get-started/public-connections
- Microsoft publisher verification: https://learn.microsoft.com/en-ca/entra/identity-platform/publisher-verification-overview
- Salesforce Spring '26 highlights: https://www.salesforce.com/blog/spring-26-release-architect-highlights/
- Spotify extended access criteria: https://developer.spotify.com/blog/2025-04-15-updating-the-criteria-for-web-api-extended-access
- MCP client registration (CIMD / DCR): https://modelcontextprotocol.io/specification/latest/basic/authorization/client-registration
