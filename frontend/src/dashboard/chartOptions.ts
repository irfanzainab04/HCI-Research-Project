// Builds the ECharts option for bar, stackedBar, line and pie charts.
import type { ChartConfig } from "../types/study";
import type { ChartData } from "./aggregate";
import { formatCategory, formatValue } from "./format";
import { DIMMED_OPACITY, INK, SERIES_COLORS, SINGLE_SERIES_COLOR } from "./theme";

/** Same cursor on every mark, so the cursor never signals which marks can be clicked. */
const NO_CUE = "default";

type CategoryData = Extract<ChartData, { kind: "category" }>;

export interface TooltipHook {
  (category: string, series: string | null): void;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Fixed colour per category for pies: position in categoryOrder, never rank. */
function colorFor(name: string, order: string[] | null | undefined, fallbackIndex: number): string {
  const idx = order?.includes(name) ? order.indexOf(name) : (order?.length ?? 0) + fallbackIndex;
  return SERIES_COLORS[idx % SERIES_COLORS.length];
}

/**
 * @param selected categories currently cross-filtered FROM this chart (others are dimmed)
 * @param drillLevel current drill depth (month formatting only applies at level 0)
 */
export function buildOption(
  chart: ChartConfig,
  data: CategoryData,
  selected: string[],
  onTooltip: TooltipHook,
  drillLevel = 0,
): Record<string, unknown> {
  const yFormat = chart.y?.format ?? "integer";
  const xFormat = drillLevel === 0 ? chart.xFormat : null;
  const catLabel = (c: string) => formatCategory(c, xFormat);
  const showTooltip = chart.interactions.tooltip !== false;
  const isPie = chart.type === "pie";
  const isStacked = chart.type === "stackedBar";

  const tooltip = {
    show: showTooltip,
    trigger: "item",
    className: "study-tooltip",
    confine: true,
    backgroundColor: INK.surface,
    borderColor: INK.axis,
    textStyle: { color: INK.primary, fontSize: 13 },
    formatter: (p: { dataIndex: number; seriesIndex: number; color: string; percent?: number }) => {
      const cat = data.categories[p.dataIndex];
      const s = data.series[isPie ? 0 : p.seriesIndex];
      onTooltip(cat, isStacked ? s.name : null);
      const dot = `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${p.color};margin-right:6px"></span>`;
      const lines = [`${dot}<b>${escapeHtml(catLabel(cat))}</b>${isStacked ? ` · ${escapeHtml(s.name)}` : ""}`];
      const pct = isPie && p.percent !== undefined ? ` (${p.percent.toFixed(0)}%)` : "";
      lines.push(`${escapeHtml(chart.y!.label)}: <b>${formatValue(s.values[p.dataIndex], yFormat)}</b>${pct}`);
      data.extraMetrics.forEach((m, i) => {
        const v = s.extras[i][p.dataIndex];
        lines.push(`${escapeHtml(m.label)}: <b>${Number.isNaN(v) ? "–" : formatValue(v, m.format)}</b>`);
      });
      return lines.join("<br/>");
    },
  };

  const opacity = (cat: string) => (selected.length > 0 && !selected.includes(cat) ? DIMMED_OPACITY : 1);
  const textStyle = { fontFamily: "inherit" };

  if (isPie) {
    const s = data.series[0];
    return {
      textStyle,
      animationDuration: 300,
      tooltip,
      legend: { selectedMode: Boolean(chart.interactions.legendToggle), bottom: 0, icon: "circle", itemWidth: 10, itemHeight: 10, textStyle: { color: INK.secondary, fontSize: 12 } },
      series: [
        {
          type: "pie",
          cursor: NO_CUE,
          radius: ["42%", "68%"],
          center: ["50%", "45%"],
          label: { show: false },
          labelLine: { show: false },
          emphasis: { scale: true, scaleSize: 4 },
          itemStyle: { borderColor: INK.surface, borderWidth: 2 },
          data: data.categories.map((c, i) => ({
            name: c,
            value: s.values[i],
            itemStyle: { color: colorFor(c, chart.categoryOrder, i), opacity: opacity(c) },
          })),
        },
      ],
    };
  }

  const categoryAxis = {
    type: "category",
    data: data.categories,
    axisLine: { lineStyle: { color: INK.axis } },
    axisTick: { show: false },
    axisLabel: {
      color: INK.secondary,
      fontSize: 12,
      interval: 0,
      width: 84,
      overflow: "break",
      formatter: (v: string) => catLabel(v),
    },
  };
  const valueAxis = {
    type: "value",
    splitLine: { lineStyle: { color: INK.grid } },
    axisLabel: { color: INK.muted, fontSize: 11, formatter: (v: number) => formatValue(v, yFormat) },
  };

  const lastSeries = data.series.length - 1;
  const series = data.series.map((s, si) => {
    if (chart.type === "line") {
      return {
        type: "line",
        cursor: NO_CUE,
        name: s.name,
        data: s.values.map((v, i) => ({
          value: v,
          symbolSize: selected.includes(data.categories[i]) ? 14 : 9,
          itemStyle: { opacity: opacity(data.categories[i]) },
        })),
        symbol: "circle",
        showSymbol: true,
        lineStyle: { width: 2, color: SINGLE_SERIES_COLOR },
        itemStyle: { color: SINGLE_SERIES_COLOR, borderColor: INK.surface, borderWidth: 2 },
        emphasis: { scale: 1.4 },
      };
    }
    const color = isStacked ? colorFor(s.name, chart.seriesOrder, si) : SINGLE_SERIES_COLOR;
    return {
      type: "bar",
      cursor: NO_CUE,
      name: s.name,
      stack: isStacked ? "total" : undefined,
      barMaxWidth: 56,
      data: s.values.map((v, i) => ({ value: v, itemStyle: { opacity: opacity(data.categories[i]) } })),
      itemStyle: {
        color,
        borderColor: INK.surface,
        borderWidth: isStacked ? 1 : 0,
        // Round only the outer end of the bar (top segment when stacked).
        borderRadius: !isStacked || si === lastSeries ? [4, 4, 0, 0] : 0,
      },
    };
  });

  return {
    textStyle,
    animationDuration: 300,
    tooltip,
    legend: isStacked
      ? { selectedMode: Boolean(chart.interactions.legendToggle), top: 0, right: 0, icon: "roundRect", itemWidth: 12, itemHeight: 12, textStyle: { color: INK.secondary, fontSize: 12 } }
      : undefined,
    grid: { left: 8, right: 16, top: isStacked ? 32 : 16, bottom: 8, containLabel: true },
    xAxis: categoryAxis,
    yAxis: valueAxis,
    series,
  };
}
