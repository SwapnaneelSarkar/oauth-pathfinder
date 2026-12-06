# Pathfinder

**How long until your users can connect?** A developer building an AI agent needs their own OAuth app for each provider their users connect, and often the provider's approval. Pathfinder tells them how hard that is, how long it takes (their hands-on time vs. waiting on the provider), what can block them, and which steps an agent can do for them. Each guide can be shared as a link or copied as Markdown.

- **Library:** six guides, one per kind of gate (GitHub, Slack, Google Workspace, HubSpot, Microsoft 365, Spotify).
- **Live investigation:** type any app name or website. An agent finds the provider's developer docs, reads them, tests its sign-in endpoints and writes the same kind of guide in under a minute, streaming what it reads and finds. It needs no API key and no model.
- **Evidence:** every claim is a footnote with the exact quote and the page it came from. Code re-opens the page and checks the quote is really there.

Live: [oauth-pathfinder-sage.vercel.app](https://oauth-pathfinder-sage.vercel.app) · Deck: [deck/Pathfinder.pptx](deck/Pathfinder.pptx) · Plan and reasoning: [PLAN.md](PLAN.md)

## Run it

```bash
npm install
npm run dev        # http://localhost:4320
```

No keys or accounts are needed. Everything, including live investigations, works out of the box.

| Command | What it does |
|---|---|
| `npm run dev` | App and API together (the Vercel functions in `api/` run inside Vite) |
| `npm run investigate -- "Calendly"` | Run a live investigation in the terminal and print every page, quote and request |
| `npm test` | Unit tests for the finding rules and quote matching |
| `npm run validate` | Check library guides against the schema and their internal references |
| `npm run verify` | Re-fetch every cited page and mark each quote found or not found |
| `npm run probe` | Send the day-one requests (discovery document, authorize endpoint with a made-up client ID, console) and store the responses as tested evidence |

Deploy: `vercel` (Vite preset). Optionally add Upstash Redis (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) so live guides keep their shareable link across servers. Without it, a link that has expired offers to run the investigation again.

## Key decisions

1. **Difficulty belongs to a path, not an app.** Sending email and reading email are different gates at Google: a day versus a security assessment. Each guide has 2–3 paths ("what will your agent do?"), and the times and steps change with the path.
2. **Two clocks.** Your hands-on hours and calendar time spent waiting are shown separately, for two milestones: your first user connected, and any customer able to connect. The route strip makes the waiting visible, and "Start this first" names the long pole.
3. **Who does each step.** Every step says *Agent*, *Agent drafts, you submit* or *You*. Handoff drafts (scope justifications, reviewer instructions, demo-video shot lists) cover the part of the human steps an agent can prepare.
4. **Evidence over confidence.** Provider rules changed a lot in 2025–26, and AI answers are wrong exactly there. The research agents behind the library had to quote what they read, and code checks each quote against the page. Each guide ends with what wasn't verified.
5. **Facts in, score out.** Code computes the difficulty label from the gate type, the wait and any fee, so it's consistent and explainable across guides.
6. **The live agent reads; it doesn't write.** It copies sentences from the provider's own pages and never paraphrases them, so it can't invent a quote, and it runs with no model or API key. A rule can still file a quote under the wrong question, so live guides are labelled as drafts and show the quote next to every claim. A model could later write the summary on top of the same evidence.
7. **Say "not confirmed" instead of guessing.** "No review" needs evidence: either the docs say so, or the agent read enough pages that silence means something. Otherwise the guide says *Review not confirmed*.

## How the live agent works

`server/agent.ts` is one investigation, streamed to the browser over Server-Sent Events. It decides what to read from what it finds:

1. **Which company?** A website is used as given. A name is looked up on Wikidata (exact name, described as software, with an official website), plus common domain guesses (`linear.app`). Ambiguous names get several candidates, tried in order until one has developer docs. "Box" isn't Box Office Mojo.
2. **Where are the docs?** It tries `developers.`, `developer.`, `docs.` and `/developers`, and follows docs that moved to their own host (`docs.discord.com`, `docs.dropboxapi.com`). Then it looks for an index of the docs: `llms.txt` (now common on developer sites, often with clean Markdown copies of each page), else the sitemap, else the page's links.
3. **What to read?** Up to 16 pages chosen by topic: OAuth, review and publishing, scopes, limits, admin control, changes. A marketing hub gets one extra click to the real docs. Pages for questions still open get a second hop. Pages are fetched in parallel but recorded in a fixed order, so the same docs give the same guide.
4. **What do they say?** `server/extract.ts` splits pages into sentences and keeps those that match a rule for one of the nine questions, such as a stated review time, a user cap before approval, an admin who must approve, or a rejection reason. Each is kept word for word with its page.
5. **What does the provider actually do?** `probeEndpoints` looks for an OAuth discovery document on the likely hosts and calls the authorize endpoint with a made-up app ID. That shows whether the provider supports PKCE, whether apps can register themselves (dynamic client registration), and whether unknown apps are rejected before sign-in.
6. **The guide.** `server/compose.ts` turns findings into the same schema as library guides. Code decides the gate, the times (stated review times when the docs give one, labelled estimates otherwise), the steps with owners, the drafts, and the list of what couldn't be confirmed.

Every fetch goes through a public-HTTPS guard (`server/probe.ts`), checked again on every redirect hop.

## What was verified

**Sources.** The six library guides contain 549 claims drawn from 207 pages. The 519 claims that quote a page were checked by code, which re-fetched the page and looked for the exact words: **519 of 519 found**. Another 18 claims are our own estimates (mostly hands-on hours) and are labelled that way.

**Requests to the providers** (`npm run probe`). There are 14 day-one requests across the six providers. Three findings:

- **Google** rejects a made-up client before sign-in, with `invalid_client: The OAuth client was not found`. GitHub, Microsoft and Spotify send you to sign in first.
- **HubSpot's** developer sign-up now redirects to the standard sign-up. That backs up the research finding that developer accounts were merged in 2026.
- **Slack's** discovery document covers only "Sign in with Slack", not the app-install endpoint.

**Setup attempts** with free accounts, using throwaway apps that were deleted afterwards.

GitHub (2026-12-04), confirming the guide:

- An OAuth app was usable within a minute, with no review.
- New apps get expiring user tokens by default.
- An organisation that restricts OAuth apps shows up on the consent screen with a "Request" button.

GitHub, not in the guide before the attempt:

- The consent screen tells users a new app is "Not owned or operated by GitHub", "Created less than a day ago" and has "Fewer than 10 GitHub users".

Google (2026-12-06), confirming the guide:

- The console files `gmail.readonly` as restricted, `calendar.readonly` as sensitive and `openid` as non-sensitive.
- Testing mode needs no verification but caps the app at 100 users "counted over the entire lifetime of the app".
- Test users see "Google hasn't verified this app".
- Client secrets are shown once.
- Client creation now has a "Use this client for an AI-powered agent" flag for clients that use Google MCP tools.

Google, not in the guide before the attempt:

- Before branding is set up, Google's account picker shows your redirect domain ("to continue to example.com") instead of your app's name.

**The live agent** (`npm run investigate`, 6 Dec 2026). It was run on 16 apps outside the library: Calendly, Zoom, Xero, Linear, Notion, Asana, Dropbox, Shopify, Discord, Box, Figma, Intercom, Airtable, Strava, Pipedrive and Salesforce.

- All 16 resolved to the right company and developer docs, in 5–21 seconds each.
- 14 read 6–10 pages and reached a gate.
- Salesforce and Pipedrive render their docs in the browser, so the agent read only one or two pages and said *Review not confirmed*.
- Testing changed the rules:
  - Wikidata matched "Box" to Box Office Mojo and "Intercom" to a film distributor. Names now need an exact match, and the agent tries the next candidate.
  - A Dropbox sentence about users "not accepting your OAuth request" was read as Dropbox closing to new apps. That rule now needs "new apps".
  - Too little reading had produced "no review" verdicts. Those now need evidence.

**Live agent compared with the library.** On the library's own providers:

- HubSpot matched the hand-checked gate: limited until review.
- Slack found the review but called it a hard gate, when unreviewed Slack apps are throttled rather than blocked.
- GitHub first came out as "review before launch". "You must verify your email address before you can authorize an OAuth app" had been read as an app review. After the fix it says *Review not confirmed*: cautious, not wrong.
- Spotify's docs render in the browser, so it found too little to decide.

This is why live guides are labelled drafts and the library is reviewed by hand.

**Corrections.** The research recorded 24 claims that are widely repeated but no longer true. Examples:

- Slack's method page still says Tier 3, and that is wrong for unlisted commercial apps.
- Spotify's development-mode cap fell from 25 users to 5.
- New GitHub OAuth apps now get expiring tokens, although GitHub's own comparison page still says they don't expire.
- Microsoft's default consent policy now blocks users from approving mail and file scopes.

The setup attempts didn't contradict any guide claim.

**Not verified.** The guides list these under "Not verified":

- Real review durations: providers publish ceilings, and forum reports vary widely.
- Several costs, such as the price of Google's higher CASA assessment level and of Microsoft 365 Certification.
- How long customer admins take to approve an app.

## Limitations

- Review times are ranges from official docs and developer reports. No approvals were completed.
- Live investigations can't log in, so their only tested evidence is the requests they send.
- Live guides use keyword rules. The quotes are exact, but a rule can misfile one (a scope-review sentence read as an app review), and listing reviews that are optional are hard to tell from required ones. That's why each claim shows its quote.
- Docs that only render in a browser, or sit behind a login, give the live agent little to read. The guide then says *Review not confirmed* rather than guess.
- A found quote proves the words exist on the page, not that the claim interprets them correctly. Library guides got a human read; live guides are labelled as agent drafts.
- Pages that render only in the browser can make a real quote look missing.
- Guides go stale. Each one shows when it was generated and checked.
