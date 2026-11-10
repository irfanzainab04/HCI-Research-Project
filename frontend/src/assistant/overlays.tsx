import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { partBox } from "../dashboard/chartRegistry";
import { type Box, boundingBox, boxesIntersect, overlapShare } from "./text";

const PART_SHARE = 0.6; // a lasso mostly inside one axis or legend selects just that part

const elementBox = (e: Element): Box => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};

const findElement = (id: string) => document.querySelector(`.dashboard [data-element-id="${CSS.escape(id)}"]`);

export function elementsInBox(box: Box): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".dashboard [data-element-id]"))
    .filter((e) => boxesIntersect(box, elementBox(e)))
    .map((e) => e.dataset.elementId!);
}

/** Narrows a selection of one chart to "chartId:part" when the lasso sits mostly on that part. */
export function refineToPart(ids: string[], box: Box, partsOf: (elementId: string) => string[]): string[] {
  if (ids.length !== 1) return ids;
  for (const part of partsOf(ids[0])) {
    const area = partBox(ids[0], part);
    if (area && overlapShare(box, area) >= PART_SHARE) return [`${ids[0]}:${part}`];
  }
  return ids;
}

/** Page rectangle for an element, or for one part of a chart ("chartId:part"). */
function targetBox(id: string): Box | null {
  const [elementId, part] = id.split(":");
  const element = findElement(elementId);
  if (!element) return null;
  return (part ? partBox(elementId, part) : null) ?? elementBox(element); // no such part drawn: outline the whole element
}

/** Outlines drawn above the dashboard so the charts are never re-rendered. */
export function Outlines({ ids, kind, stamp }: { ids: string[]; kind: "selection" | "highlight"; stamp?: number }) {
  return (
    <>
      {ids.map((id) => {
        const r = targetBox(id);
        if (!r) return null;
        return (
          <div key={`${id}-${stamp ?? 0}`} className={`outline outline-${kind}`} data-testid={`${kind}-${id}`}
            style={{ left: r.left, top: r.top, width: r.right - r.left, height: r.bottom - r.top }} />
        );
      })}
    </>
  );
}

/** Transparent layer over the dashboard; dragging on it draws a freeform lasso. */
export function LassoOverlay({ area, onSelect }: { area: DOMRect; onSelect: (ids: string[], box: Box) => void }) {
  const [points, setPoints] = useState<{ x: number; y: number }[]>([]);
  const drawing = useRef(false);

  const point = (e: ReactPointerEvent) => ({ x: e.clientX, y: e.clientY });

  return (
    <div className="lasso-overlay" data-testid="lasso-overlay"
      style={{ left: area.left, top: area.top, width: area.width, height: area.height }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        setPoints([point(e)]);
      }}
      onPointerMove={(e) => {
        if (drawing.current) setPoints((prev) => [...prev, point(e)]);
      }}
      onPointerUp={(e) => {
        if (!drawing.current) return;
        drawing.current = false;
        const box = boundingBox([...points, point(e)]);
        onSelect(elementsInBox(box), box);
        setPoints([]);
      }}>
      <svg width="100%" height="100%">
        <polyline fill="rgba(42,120,214,0.12)" stroke="#2a78d6" strokeWidth={2} strokeDasharray="6 4"
          points={points.map((p) => `${p.x - area.left},${p.y - area.top}`).join(" ")} />
      </svg>
    </div>
  );
}

const HIGHLIGHT_MS = 4000;

/** Pulsing highlights that clear after 4 s and can be re-triggered. */
export function useHighlights() {
  const [state, setState] = useState<{ ids: string[]; stamp: number }>({ ids: [], stamp: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const show = (ids: string[]) => {
    if (timer.current) clearTimeout(timer.current);
    setState((prev) => ({ ids, stamp: prev.stamp + 1 }));
    timer.current = setTimeout(() => setState((prev) => ({ ...prev, ids: [] })), HIGHLIGHT_MS);
  };
  return { ids: state.ids, stamp: state.stamp, show };
}
