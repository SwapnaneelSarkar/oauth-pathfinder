import type { IncomingMessage, ServerResponse } from "node:http";
import { investigate, InvestigationError, type AgentEvent } from "../server/agent.ts";
import { saveGuide, takeDailySlot } from "../server/store.ts";
import type { Guide } from "../src/lib/schema.ts";

/** GET /api/generate?q=zoom → Server-Sent Events while the agent investigates, ending with the finished guide. */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const q = new URL(req.url ?? "", "http://x").searchParams.get("q")?.trim().slice(0, 120) ?? "";
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
  });
  const send = (event: AgentEvent | { type: "unavailable"; message: string } | { type: "saved"; id: string; guide: Guide }) =>
    res.write(`data: ${JSON.stringify(event)}\n\n`);

  if (!q) {
    send({ type: "error", message: "Type an app name or website." });
    return res.end();
  }
  if (!(await takeDailySlot())) {
    send({ type: "unavailable", message: "We've reached today's limit for new investigations. Try again tomorrow." });
    return res.end();
  }

  const heartbeat = setInterval(() => res.write(": keep-alive\n\n"), 15000);
  try {
    const guide = await investigate(q, send);
    await saveGuide(guide).catch(() => undefined); // the browser keeps its own copy, so a failed save isn't fatal
    send({ type: "saved", id: guide.slug, guide });
  } catch (err) {
    send({ type: "error", message: err instanceof InvestigationError ? err.message : "The investigation stopped unexpectedly. Try again in a moment." });
    if (!(err instanceof InvestigationError)) console.error(err);
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}
