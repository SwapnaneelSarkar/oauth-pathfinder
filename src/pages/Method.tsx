import { Link } from "react-router-dom";
import { LIBRARY } from "../lib/guides.ts";
import { LEVEL_LABEL, Section } from "../components/ui.tsx";

const LEVELS = [
  ["tested", "We saw it ourselves: a request we sent to the provider, or a setup attempt with a real account."],
  ["official", "The provider's own documentation says so. The quote is copied from the page."],
  ["community", "A forum post, blog or integrator reports it. Used mainly for real review times and rejection reasons."],
  ["inferred", "Our estimate, with no direct source, such as hands-on hours. Shown in amber."],
] as const;

export function Method() {
  const rows = LIBRARY.map((g) => {
    const quoted = g.claims.filter((c) => c.quote);
    return {
      g,
      claims: g.claims.length,
      official: g.claims.filter((c) => c.level === "official" || c.level === "tested").length,
      found: quoted.filter((c) => c.check === "quote_found").length,
      quoted: quoted.length,
      unknown: g.checklist.filter((c) => c.status !== "answered").length,
    };
  });

  return (
    <div className="mx-auto max-w-4xl px-4 pb-24 pt-12 sm:px-6">
      <h1 className="text-[40px] font-extrabold sm:text-[52px]">How we check guides</h1>
      <p className="mt-4 text-[19px] text-slate">
        Provider rules on OAuth apps changed a lot in 2025 and 2026, and older tutorials and AI answers often miss
        the changes. So a guide only states what we can point to, and says plainly what we couldn't confirm.
      </p>

      <div className="mt-12 space-y-14">
        <Section title="Four kinds of evidence">
          <dl className="space-y-4">
            {LEVELS.map(([level, text]) => (
              <div key={level} className="grid gap-1 sm:grid-cols-[11rem_1fr]">
                <dt className="font-bold">{LEVEL_LABEL[level]}</dt>
                <dd className="text-slate">{text}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title="How a guide is made">
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <h3 className="text-[17px] font-extrabold">Library guides</h3>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-[16px]">
                <li>Research agents read the provider's developer docs, changelog and forums, and answer nine fixed questions with the exact words from each page.</li>
                <li>Code re-opens every cited page and checks the quote is really there.</li>
                <li>We send a few harmless requests to the provider, and for GitHub and Google we ran the setup with a free account.</li>
                <li>A person reads every guide before it's published.</li>
              </ol>
            </div>
            <div>
              <h3 className="text-[17px] font-extrabold">Live guides, for any app</h3>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-[16px]">
                <li>The agent finds the company and its developer docs, using the docs' own index (llms.txt or sitemap) when the site publishes one.</li>
                <li>It reads the pages most likely to answer the nine questions, and follows their links for questions still open.</li>
                <li>Fixed rules keep the sentences that answer a question, word for word, so a quote can't be invented.</li>
                <li>It sends the same harmless requests: the discovery document, and the sign-in endpoint with a made-up app ID.</li>
                <li>Difficulty comes from the facts. When the docs don't settle whether there's a review, the guide says so instead of guessing.</li>
              </ol>
            </div>
          </div>
        </Section>

        <Section title="Library check results">
          <div className="overflow-x-auto rounded-lg border border-rule bg-paper">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-rule text-[12px] uppercase tracking-[0.08em] text-slate">
                <tr>
                  <th className="px-4 py-2.5">Guide</th>
                  <th className="px-4 py-2.5">Claims</th>
                  <th className="px-4 py-2.5">From provider or tested</th>
                  <th className="px-4 py-2.5">Quotes found on page</th>
                  <th className="px-4 py-2.5">Questions not fully answered</th>
                  <th className="px-4 py-2.5">Corrections</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {rows.map((r) => (
                  <tr key={r.g.slug} className="border-b border-rule last:border-b-0">
                    <td className="px-4 py-2.5 font-sans font-semibold"><Link to={`/guides/${r.g.slug}`} className="underline">{r.g.name}</Link></td>
                    <td className="px-4 py-2.5">{r.claims}</td>
                    <td className="px-4 py-2.5">{r.official}</td>
                    <td className="px-4 py-2.5">{r.found}/{r.quoted}</td>
                    <td className="px-4 py-2.5">{r.unknown}</td>
                    <td className="px-4 py-2.5">{r.g.meta.corrections.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Known limits">
          <ul className="list-disc space-y-2 pl-5 text-[16px]">
            <li>Review times are ranges from official pages and developer reports, not promises. We didn't complete any provider approvals.</li>
            <li>A live investigation can't log in. Its "tested" evidence is limited to the requests it sends.</li>
            <li>A quote found on a page proves the words are there, not that the claim reads them correctly. Library guides get a person's review for that; live guides are labelled as drafts, because a rule can file a quote under the wrong question.</li>
            <li>Docs that only render in a browser, or sit behind a login, give a live investigation little to read. The guide then says what it couldn't confirm.</li>
            <li>Guides go stale. Each one shows the date it was generated and checked.</li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
