/**
 * Send the same harmless requests a developer would hit on day one, and store what came back
 * as "tested" evidence on each library guide. Usage: tsx scripts/probe.ts [slug...]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Guide } from "../src/lib/schema.ts";
import { describeProbe, probeUrl } from "../server/probe.ts";

const CB = encodeURIComponent("https://example.com/callback");
const PROBES: Record<string, [string, string][]> = {
  github: [
    ["Authorize endpoint with a made-up client ID", "https://github.com/login/oauth/authorize?client_id=pathfinder-probe&scope=repo"],
    ["Register a new OAuth app (console)", "https://github.com/settings/applications/new"],
  ],
  slack: [
    ["OpenID discovery document", "https://slack.com/.well-known/openid-configuration"],
    ["Authorize endpoint with a made-up client ID", "https://slack.com/oauth/v2/authorize?client_id=pathfinder-probe&scope=chat:write"],
    ["Create an app (console)", "https://api.slack.com/apps"],
  ],
  google: [
    ["OpenID discovery document", "https://accounts.google.com/.well-known/openid-configuration"],
    ["Authorize endpoint with a made-up client ID", `https://accounts.google.com/o/oauth2/v2/auth?client_id=pathfinder-probe&response_type=code&scope=openid&redirect_uri=${CB}`],
    ["Google Auth Platform (console)", "https://console.cloud.google.com/auth/overview"],
  ],
  hubspot: [
    ["Authorize endpoint with a made-up client ID", `https://app.hubspot.com/oauth/authorize?client_id=pathfinder-probe&scope=oauth&redirect_uri=${CB}`],
    ["Developer account sign-up", "https://app.hubspot.com/signup-hubspot/developers"],
  ],
  microsoft: [
    ["OpenID discovery document (multitenant)", "https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration"],
    ["Authorize endpoint with a made-up client ID", `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=00000000-0000-0000-0000-000000000000&response_type=code&scope=openid&redirect_uri=${CB}`],
  ],
  spotify: [
    ["Authorize endpoint with a made-up client ID", `https://accounts.spotify.com/authorize?client_id=pathfinder-probe&response_type=code&redirect_uri=${CB}`],
    ["Developer dashboard (console)", "https://developer.spotify.com/dashboard"],
  ],
};

const slugs = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PROBES);
for (const slug of slugs) {
  const file = new URL(`../data/guides/${slug}.json`, import.meta.url);
  const guide = Guide.parse(JSON.parse(readFileSync(file, "utf8")));
  guide.probes = [];
  for (const [name, url] of PROBES[slug] ?? []) {
    const { excerpt, ...probe } = await probeUrl(url, name);
    const status = probe.observation.split(" · ")[0];
    probe.observation = `${status} · ${await describeProbe(name, url, probe.observation, excerpt)}`;
    guide.probes.push(probe);
    console.log(`${slug}: ${name}\n   ${probe.observation}`);
  }
  guide.meta.verifiedAt ??= new Date().toISOString().slice(0, 10);
  writeFileSync(file, JSON.stringify(guide, null, 2) + "\n");
}
