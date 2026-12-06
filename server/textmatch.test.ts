import { describe, expect, it } from "vitest";
import { htmlToText, quoteInText } from "./textmatch.ts";
import { effort, wait } from "../src/lib/format.ts";

describe("quoteInText", () => {
  const page = htmlToText(
    `<p>Apps that request restricted scopes must undergo a <b>security&nbsp;assessment</b> every 12 months.</p><script>var x = "ignored";</script>`,
  );
  it("finds a quote across tags, entities and case", () => {
    expect(quoteInText("must undergo a Security Assessment every 12 months", page)).toBe(true);
  });
  it("accepts curly quotes and ellipses between exact fragments", () => {
    expect(quoteInText("Apps that request restricted scopes … every 12 months.", page)).toBe(true);
  });
  it("rejects paraphrases and script content", () => {
    expect(quoteInText("must pass a security review yearly", page)).toBe(false);
    expect(quoteInText("ignored", page)).toBe(false);
  });
});

describe("time formatting", () => {
  it("formats effort and waits in plain units", () => {
    expect(effort({ min: 0.25, max: 0.5 })).toBe("15–30 min");
    expect(effort({ min: 2, max: 6 })).toBe("2–6 h");
    expect(wait({ min: 0, max: 0 })).toBe("none");
    expect(wait({ min: 3, max: 10 })).toBe("3–10 days");
    expect(wait({ min: 14, max: 42 })).toBe("2–6 wk");
  });
});
