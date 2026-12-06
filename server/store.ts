import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Redis } from "@upstash/redis";
import type { Guide } from "../src/lib/schema.ts";

/** Generated guides: Upstash Redis when configured, otherwise JSON files (local dev). */
const redis = process.env.UPSTASH_REDIS_REST_URL ? Redis.fromEnv() : null;
const DIR = process.env.VERCEL ? "/tmp/pathfinder" : ".data/generated";

export async function saveGuide(guide: Guide): Promise<void> {
  if (redis) {
    await redis.set(`guide:${guide.slug}`, JSON.stringify(guide));
    return;
  }
  await mkdir(DIR, { recursive: true });
  await writeFile(`${DIR}/${guide.slug}.json`, JSON.stringify(guide, null, 2));
}

export async function loadGuide(id: string): Promise<Guide | null> {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  if (redis) {
    const raw = await redis.get<string | Guide>(`guide:${id}`);
    return raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : null;
  }
  try {
    return JSON.parse(await readFile(`${DIR}/${id}.json`, "utf8"));
  } catch {
    return null;
  }
}

/** Counts today's live runs; returns false once the daily limit is reached. Without Redis there is no limit. */
export async function takeDailySlot(): Promise<boolean> {
  if (!redis) return true;
  const key = `runs:${new Date().toISOString().slice(0, 10)}`;
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, 60 * 60 * 26);
  return count <= Number(process.env.DAILY_LIMIT ?? 200);
}
