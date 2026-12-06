import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { Probe } from "../src/lib/schema.ts";

const checked = new Map<string, boolean>();

/** Refuse anything that isn't a public HTTPS host. URLs come from user input or from pages the agent read. */
export async function assertPublicHttps(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("only https URLs are probed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("private host");
  if (checked.get(host)) return url;
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  for (const { address } of addresses) {
    if (
      /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(address) ||
      /^(::1$|fc|fd|fe80|::ffff:(10|127|192\.168|169\.254)\.)/i.test(address)
    ) {
      throw new Error("private address");
    }
  }
  checked.set(host, true);
  return url;
}

/**
 * One GET, no redirects followed, short timeout. Reports what a developer would see:
 * status, where it redirects, and the start of the body.
 */
export async function probeUrl(raw: string, name = "Probe"): Promise<Probe & { excerpt: string }> {
  const ranAt = new Date().toISOString();
  try {
    const url = await assertPublicHttps(raw);
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "user-agent": "PathfinderProbe/1.0" } });
    const location = res.headers.get("location");
    const type = res.headers.get("content-type") ?? "";
    const body = res.status >= 300 && res.status < 400 ? "" : (await res.text()).slice(0, 1500);
    const observation = [
      `HTTP ${res.status}`,
      location ? `redirects to ${location.slice(0, 160)}` : null,
      type ? type.split(";")[0] : null,
    ].filter(Boolean).join(" · ");
    return { name, target: url.toString(), ok: res.status < 500, observation, ranAt, excerpt: body };
  } catch (err) {
    return { name, target: raw, ok: false, observation: `Not reached: ${(err as Error).message}`, ranAt, excerpt: "" };
  }
}

/** Turn a raw probe response into a sentence a developer can use. */
export async function describeProbe(name: string, url: string, observation: string, excerpt: string): Promise<string> {
  const location = observation.match(/redirects to (\S+)/)?.[1] ?? "";
  const authError = location.match(/authError=([^&]+)/)?.[1];
  if (authError) {
    const text = Buffer.from(decodeURIComponent(authError), "base64").toString("latin1").replace(/[^\x20-\x7e]+/g, " | ").replace(/^[ |]+|[ |]+$/g, "");
    return `Rejected before sign-in: ${text}`;
  }
  if (url.includes("/.well-known/")) {
    const doc = parseJson(excerpt) ?? (await fetch(url).then((r) => r.json()).catch(() => null));
    if (!doc?.authorization_endpoint) return "No discovery document here";
    const pkce = doc.code_challenge_methods_supported?.join(", ") ?? "not listed";
    const dcr = doc.registration_endpoint ? "; apps can register themselves (dynamic client registration)" : "";
    return `Discovery document found. Authorize endpoint ${doc.authorization_endpoint}; PKCE methods: ${pkce}; client auth: ${(doc.token_endpoint_auth_methods_supported ?? []).join(", ") || "not listed"}${dcr}`;
  }
  const json = parseJson(excerpt);
  if (json?.error) return `Rejected before sign-in: ${[json.error, json.error_description ?? json.message].filter(Boolean).join(": ").slice(0, 160)}`;
  const plain = excerpt.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const clientError = plain.match(/[^.]{0,60}(invalid[_ ]client|unknown client|client[_ ]id[^.]{0,40}(invalid|not found|unknown|does not exist|is not valid)|(application|app|client) (was )?not found)[^.]{0,60}/i);
  if (clientError) return `Rejected before sign-in: "${clientError[0].trim().slice(0, 160)}"`;
  if (/console|dashboard/i.test(name) && /login|signin|ServiceLogin/i.test(location)) return "Needs a signed-in account before you can create anything";
  if (/login|signin|ServiceLogin/i.test(location)) return "Sends you to sign in first; the app ID is only checked after sign-in";
  if (location) return `Redirects to ${location.split("?")[0]}${location.includes("intent=developer") ? " (the standard sign-up, flagged as a developer)" : ""}`;
  if (/Sign in to your account/.test(excerpt) || /<title>[^<]*(sign in|log in)/i.test(excerpt)) return "Shows the sign-in page; the app ID is only checked after sign-in";
  if (/console|dashboard/i.test(name)) return "Public page loads; creating an app needs sign-in";
  return "Page loads, but it renders in the browser, so the outcome isn't readable without one";
}

function parseJson(text: string): Record<string, any> | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
