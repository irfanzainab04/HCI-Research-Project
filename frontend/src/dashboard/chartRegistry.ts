// Finds where a chart mark is drawn on screen. Used by the Playwright tests
// (and later by the lasso and highlight layers). The live ECharts instance is
// looked up from the DOM each time, so it is never stale after a re-mount.
import { getInstanceByDom, type ECharts } from "echarts";

export function getChartInstance(chartId: string): ECharts | undefined {
  const el = document.querySelector<HTMLElement>(`[data-element-id="${chartId}"] .echarts-for-react`);
  return el ? getInstanceByDom(el) : undefined;
}

type ItemLayout =
  | { x: number; y: number; width: number; height: number }
  | { cx: number; cy: number; r: number; r0: number; startAngle: number; endAngle: number }
  | [number, number];

/**
 * Page coordinates of the centre of a mark (bar, pie slice or line point),
 * or null if the chart or mark is not rendered.
 */
export function markPoint(chartId: string, dataIndex: number, seriesIndex = 0): { x: number; y: number } | null {
  const inst = getChartInstance(chartId);
  if (!inst || inst.isDisposed()) return null;
  // getModel() is internal to ECharts but stable; only used to locate marks.
  const model = (inst as unknown as {
    getModel(): {
      getSeriesByIndex(i: number): { getData(): { getItemLayout(i: number): unknown; getLayout(key: string): unknown } } | undefined;
    } | null;
  }).getModel();
  const data = model?.getSeriesByIndex(seriesIndex)?.getData();
  let layout = data?.getItemLayout(dataIndex) as ItemLayout | undefined;
  if (!layout && data) {
    // Line series keep all point positions in one flat [x0, y0, x1, y1, ...] array.
    const points = data.getLayout("points") as ArrayLike<number> | undefined;
    if (points && points.length > dataIndex * 2 + 1) layout = [points[dataIndex * 2], points[dataIndex * 2 + 1]];
  }
  if (!layout) return null;
  const rect = inst.getDom().getBoundingClientRect();
  let px: number;
  let py: number;
  if (Array.isArray(layout)) {
    [px, py] = layout;
  } else if ("cx" in layout) {
    const mid = (layout.startAngle + layout.endAngle) / 2;
    const r = (layout.r + layout.r0) / 2;
    px = layout.cx + Math.cos(mid) * r;
    py = layout.cy + Math.sin(mid) * r;
  } else {
    px = layout.x + layout.width / 2;
    py = layout.y + layout.height / 2;
  }
  return { x: rect.left + px, y: rect.top + py };
}
