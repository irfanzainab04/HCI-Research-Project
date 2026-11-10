// Pure helpers for the assistant, kept separate so they are easy to test.

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function boundingBox(points: { x: number; y: number }[]): Box {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

export function boxesIntersect(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** How much of `a` (0 to 1) lies inside `b`. An empty box scores 0. */
export function overlapShare(a: Box, b: Box): number {
  const area = (a.right - a.left) * (a.bottom - a.top);
  if (area <= 0) return 0;
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? (width * height) / area : 0;
}

export type AnswerPart ={ text: string; elementId?: string };

/** Splits an answer so element titles can be shown as hoverable chips. Longest titles win. */
export function splitAnswer(answer: string, titles: { title: string; elementId: string }[]): AnswerPart[] {
  if (titles.length === 0) return [{ text: answer }];
  const sorted = [...titles].sort((a, b) => b.title.length - a.title.length);
  const escaped = sorted.map((t) => t.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(${escaped.join("|")})`, "gi");
  return answer
    .split(pattern)
    .filter((text) => text !== "")
    .map((text) => {
      const match = sorted.find((t) => t.title.toLowerCase() === text.toLowerCase());
      return match ? { text, elementId: match.elementId } : { text };
    });
}

/** Space is push-to-talk unless the participant is typing or choosing a value. */
export function isTypingTarget(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (element as HTMLElement).isContentEditable === true;
}
