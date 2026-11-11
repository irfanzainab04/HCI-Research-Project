// Finds where a chart mark is drawn on screen. Used by the Playwright tests
// (and later by the lasso and highlight layers). The live ECharts instance is
// looked up from the DOM each time, so it is never stale after a re-mount.
import { getInstanceByDom, type ECharts } from "echarts";

export function getChartInstance(chartId: string): ECharts | undefined {
  const el = document.querySelector<HTMLElement>(`[data-element-id="${chartId}"] .echarts-for-react`);
  return el ? getInstanceByDom(el) : undefined;
}

const PIE_LEGEND_HEIGHT = 28;

/**
 * Page rectangle of one chart part (x_axis, y_axis or legend), or null when the
 * chart has no such part on screen. Axes come from the drawn plot area; the
 * legend is the strip above the plot, or below a pie, as set in chartOptions.
 */
export function partBox(chartId: string, part: string): { left: number; top: number; right: number; bottom: number } | null {
  const inst = getChartInstance(chartId);
  if (!inst || inst.isDisposed()) return null;
  // getModel() is internal to ECharts but stable; only used to locate the plot area.
  const model = (inst as unknown as {
    getModel(): { getComponent(type: string): { coordinateSystem?: { getRect(): { x: number; y: number; width: number; height: number } } } | undefined } | null;
  }).getModel();
  const plot = model?.getComponent("grid")?.coordinateSystem?.getRect();
  const hasLegend = Boolean(model?.getComponent("legend"));
  const page = inst.getDom().getBoundingClientRect();
  const within = (left: number, top: number, right: number, bottom: number) => ({
    left: page.left + left,
    top: page.top + top,
    right: page.left + right,
    bottom: page.top + bottom,
  });
  const width = page.width;
  const height = page.height;
  if (part === "legend") {
    if (!hasLegend) return null;
    return plot ? within(0, 0, width, plot.y) : within(0, height - PIE_LEGEND_HEIGHT, width, height);
  }
  if (!plot) return null;
  if (part === "x_axis") return within(plot.x, plot.y + plot.height, plot.x + plot.width, height);
  if (part === "y_axis") return within(0, plot.y, plot.x, plot.y + plot.height);
  return null;
}

/** Toggles the first legend entry of a chart, as a click on it would. Used by the Playwright tests. */
export function toggleLegend(chartId: string): string | null {
  const inst = getChartInstance(chartId);
  if (!inst || inst.isDisposed()) return null;
  const series = (inst.getOption() as { series: { type: string; name?: string; data?: { name: string }[] }[] }).series[0];
  const name = series.type === "pie" ? series.data![0].name : series.name!;
  inst.dispatchAction({ type: "legendToggleSelect", name });
  return name;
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
