import type { IncomingMessage, ServerResponse } from "node:http";
import { loadGuide } from "../server/store.ts";

/** GET /api/guide?id=… → a generated guide (curated ones ship with the app). */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const id = new URL(req.url ?? "", "http://x").searchParams.get("id") ?? "";
  const guide = await loadGuide(id);
  res.writeHead(guide ? 200 : 404, { "content-type": "application/json", "cache-control": "public, max-age=60" });
  res.end(JSON.stringify(guide ?? { error: "No guide with that id." }));
}
