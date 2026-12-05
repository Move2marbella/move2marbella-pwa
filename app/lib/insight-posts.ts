import posts from "../../content/insight-posts.json";
import type { Locale } from "../i18n/translations";

export type InsightCopy = { title: string; category: string; body: string };
export type InsightPost = {
  id: string;
  slug: string;
  image: string;
  publishedAt: string;
  updatedAt: string;
  versions: Partial<Record<Locale, InsightCopy>>;
};

export const insightPosts: InsightPost[] = posts;

export function formatInsightBody(body: string) {
  const blocks: { kind: "paragraph" | "ul" | "ol"; lines: string[] }[] = [];
  let reset = true;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      reset = true;
      continue;
    }
    const bullet = /^[•*-]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    const kind = bullet ? "ul" : numbered ? "ol" : "paragraph";
    const value = bullet?.[1] ?? numbered?.[1] ?? line;
    const previous = blocks.at(-1);
    if (previous?.kind === kind && (!reset || kind !== "paragraph")) previous.lines.push(value);
    else blocks.push({ kind, lines: [value] });
    reset = false;
  }
  return blocks;
}

export function insightExcerpt(body: string) {
  const first = formatInsightBody(body)[0]?.lines.join(" ") ?? "";
  return first.length > 240 ? first.slice(0, 237).trimEnd() + "..." : first;
}
