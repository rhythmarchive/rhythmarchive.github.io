import type { StoryLocale } from "./story-detail";
import type { CompactResource } from "./story-payload";

type StoryTextBlock = StoryLocale["blocks"][number];
type StoryPage = { page: number; blocks: StoryTextBlock[] };
type StorySegment =
  | { kind: "text"; text: string; pageStart: number; pageEnd: number }
  | { kind: "visual"; resource?: CompactResource; assetPath?: string; page: number };

function pagesForText(locale: StoryLocale): StoryPage[] {
  const grouped = new Map<number, StoryTextBlock[]>();
  for (const block of locale.blocks) {
    const blocks = grouped.get(block.page) ?? [];
    blocks.push(block);
    grouped.set(block.page, blocks);
  }
  return [...grouped.entries()].sort(([left], [right]) => left - right).map(([page, blocks]) => ({ page, blocks }));
}

export function buildStorySegments(locale: StoryLocale, resourceForAsset: (path?: string) => CompactResource | undefined): StorySegment[] {
  const segments: StorySegment[] = [];
  const pages = pagesForText(locale);
  let textParts: string[] = [];
  let textStart = 0;
  let textEnd = 0;
  const flushText = (): void => {
    const text = textParts.join("\n\n").replace(/\n{3,}/gu, "\n\n").trim();
    if (text) segments.push({ kind: "text", text, pageStart: textStart, pageEnd: textEnd });
    textParts = [];
    textStart = 0;
    textEnd = 0;
  };
  for (const page of pages) {
    for (const block of page.blocks) {
      const text = block.text?.trim();
      if (text) {
        if (textParts.length === 0) textStart = page.page;
        textEnd = page.page;
        textParts.push(text);
      }
      if (block.kind === "display-event") {
        flushText();
        const resource = resourceForAsset(block.assetPath);
        if (resource) {
          segments.push(block.assetPath
            ? { kind: "visual", resource, assetPath: block.assetPath, page: page.page }
            : { kind: "visual", resource, page: page.page });
        }
      }
    }
    if (textParts.join("\n\n").length >= 1100) flushText();
  }
  flushText();
  return segments;
}
