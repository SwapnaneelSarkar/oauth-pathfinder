import { Guide } from "./schema.ts";

/** Curated guides live in data/guides as JSON and ship with the app. */
const files = import.meta.glob("../../data/guides/*.json", { eager: true, import: "default" });

export const LIBRARY: Guide[] = Object.values(files)
  .map((raw) => Guide.safeParse(raw))
  .filter((r) => r.success)
  .map((r) => r.data)
  .sort((a, b) => a.name.localeCompare(b.name));

export function findInLibrary(query: string): Guide | undefined {
  const q = query.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  if (!q) return undefined;
  return LIBRARY.find(
    (g) =>
      g.slug === q ||
      g.name.toLowerCase() === q ||
      g.domain === q ||
      g.name.toLowerCase().split(/\s+/)[0] === q.split(/[\s.]/)[0],
  );
}
