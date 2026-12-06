import { describe, expect, it } from "vitest";
import { FindingBook, parseDuration } from "./extract.ts";
import { rootDomain } from "./web.ts";
import type { Page } from "./web.ts";

const page = (text: string): Page => ({ url: "https://developers.example.com/docs/apps", status: 200, type: "text", title: "Apps", text, links: [], raw: text });

describe("finding rules", () => {
  it("reads review, caps and admin control from real-style doc sentences", () => {
    const book = new FindingBook();
    book.add(
      page(
        [
          "Review time may take up to 5 business days.",
          "Once your app has linked 50 Dropbox users, you will have two weeks to apply for and receive production status approval.",
          "App users are installed and managed by workspace admins.",
          "Every OAuth app must use Proof Key for Code Exchange (PKCE) with the S256 method.",
        ].join("\n"),
      ),
      null,
    );
    expect(book.findings.map((f) => f.label).sort()).toEqual([
      "PKCE",
      "Review time: up to 5 business days",
      "User cap before approval: 50 Dropbox users",
      "Your customer's admin decides",
    ]);
  });

  it("keeps quotes word for word", () => {
    const sentence = "Every OAuth app must use Proof Key for Code Exchange (PKCE) with the S256 method.";
    const book = new FindingBook();
    book.add(page(sentence), null);
    expect(book.findings[0].sentence.text).toBe(sentence);
  });

  it("doesn't treat an optional directory listing or a declined consent screen as a gate", () => {
    const book = new FindingBook();
    book.add(
      page(
        [
          "To make your agent available to other workspaces, submit your agent to the integration directory.",
          "Requesting more scope than required may result in end users not accepting your OAuth request.",
        ].join("\n"),
      ),
      null,
    );
    expect(book.byKey("submit", "mustreview", "closed")).toEqual([]);
  });

  it("skips menus, breadcrumbs and code", () => {
    const book = new FindingBook();
    book.add(page(["scheduled-events invitees webhooks rate-limits", "// Refresh token is invalid, expired, or already used."].join("\n")), null);
    expect(book.findings).toEqual([]);
  });
});

describe("parseDuration", () => {
  it("turns stated review times into calendar days", () => {
    expect(parseDuration("Review time may take up to 5 business days.")).toEqual({ min: 2, max: 7 });
    expect(parseDuration("Reviews take 3-5 weeks")).toEqual({ min: 21, max: 35 });
    expect(parseDuration("no time given")).toBeNull();
  });
});

describe("rootDomain", () => {
  it("finds the company domain behind docs hosts", () => {
    expect(rootDomain("developers.zoom.us")).toBe("zoom.us");
    expect(rootDomain("quickbooks.intuit.com")).toBe("intuit.com");
    expect(rootDomain("www.xero.co.uk")).toBe("xero.co.uk");
  });
});
