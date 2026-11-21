// Turns rows + interaction state into the numbers each chart displays.
import type { Agg, ChartConfig, CrossFilter, FilterConfig, FilterValue, Metric, RecordColumn, Row } from "../types/study";

// ---------------------------------------------------------------- filtering
export function applyFilters(rows: Row[], filters: FilterConfig[], values: Record<string, FilterValue>): Row[] {
  const active = filters.filter((f) => values[f.id] !== null && values[f.id] !== undefined);
  if (!active.length) return rows;
  return rows.filter((row) =>
    active.every((f) => {
      const v = values[f.id];
      const cell = String(row[f.field]);
      if (Array.isArray(v)) {
        const [from, to] = v;
        return (!from || cell >= from) && (!to || cell <= to);
      }
      return cell === v;
    }),
  );
}

/** Cross-filters apply to every chart except the one they were clicked in. */
export function applyCrossFilters(rows: Row[], crossFilters: CrossFilter[], chartId: string): Row[] {
  const active = crossFilters.filter((c) => c.chartId !== chartId);
  if (!active.length) return rows;
  return rows.filter((row) => active.every((c) => c.values.includes(String(row[c.field]))));
}

// ---------------------------------------------------------------- aggregation
export function aggregate(rows: Row[], agg: Agg, field?: string | null): number {
  if (agg === "count") return rows.length;
  if (!field || rows.length === 0) return 0;
  let sum = 0;
  for (const r of rows) sum += Number(r[field]);
  return agg === "sum" ? sum : sum / rows.length;
}

function groupBy(rows: Row[], field: string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = String(r[field]);
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }
  return groups;
}

export interface SeriesData {
  name: string;
  values: number[]; // one per category
  extras: number[][]; // extras[metricIndex][categoryIndex]
}

export type ChartData =
  | { kind: "kpi"; value: number }
  | { kind: "category"; xField: string; xLabel: string; categories: string[]; series: SeriesData[]; extraMetrics: Metric[] }
  | { kind: "groupTable"; groupLabel: string; metrics: Metric[]; rows: { key: string; values: number[] }[] }
  | { kind: "records"; columns: RecordColumn[]; rows: Row[] };

function orderCategories(chart: ChartConfig, groups: Map<string, Row[]>, totals: Map<string, number>, level: number): string[] {
  const keys = [...groups.keys()];
  const sort = level > 0 ? "valueDesc" : chart.sort ?? (chart.categoryOrder ? "fixed" : "valueDesc");
  if (sort === "labelAsc") return keys.sort((a, b) => a.localeCompare(b));
  if (sort === "fixed" && chart.categoryOrder) {
    const order = chart.categoryOrder;
    const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
    return keys.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }
  return keys.sort((a, b) => totals.get(b)! - totals.get(a)! || a.localeCompare(b));
}

/** The records behind one mark, for a chart's right-click list. */
export function recordsBehind(chart: ChartConfig, rows: Row[], category: string, series: string | null): Row[] {
  const spec = chart.interactions.showRecords!;
  let picked = rows.filter((r) => String(r[chart.x!]) === category);
  if (series !== null && chart.series) picked = picked.filter((r) => String(r[chart.series!]) === series);
  const { field, dir } = spec.recordSort;
  return picked.sort((a, b) => compareCells(a[field], b[field]) * (dir === "asc" ? 1 : -1));
}

/**
 * Compute what one chart shows.
 * @param rows rows after filters and cross-filters for this chart
 * @param drillPath values clicked so far in this chart's drill-down
 */
export function chartData(chart: ChartConfig, rows: Row[], drillPath: string[] = []): ChartData {
  const y = chart.y;
  if (chart.type === "kpi") return { kind: "kpi", value: aggregate(rows, y!.agg, y!.field) };

  if (chart.type === "table") {
    const metrics = chart.metrics ?? [];
    const groups = groupBy(rows, chart.groupBy!);
    const tableRows = [...groups.entries()].map(([key, g]) => ({ key, values: metrics.map((m) => aggregate(g, m.agg, m.field)) }));
    tableRows.sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0) || a.key.localeCompare(b.key));
    return { kind: "groupTable", groupLabel: chart.groupLabel ?? chart.groupBy!, metrics, rows: tableRows };
  }

  // Drill-down: narrow rows to the path, then group by the next level (or list records).
  let xField = chart.x!;
  let xLabel = chart.xLabel ?? chart.x!;
  const dd = chart.interactions.drilldown;
  if (dd && drillPath.length) {
    for (let i = 0; i < drillPath.length; i++) {
      const f = dd.levels[i].field;
      rows = rows.filter((r) => String(r[f]) === drillPath[i]);
    }
    if (drillPath.length >= dd.levels.length) {
      const { field, dir } = dd.recordSort;
      const sorted = [...rows].sort((a, b) => compareCells(a[field], b[field]) * (dir === "asc" ? 1 : -1));
      return { kind: "records", columns: dd.recordColumns, rows: sorted };
    }
    xField = dd.levels[drillPath.length].field;
    xLabel = dd.levels[drillPath.length].label;
  }

  const extraMetrics = typeof chart.interactions.tooltip === "object" ? chart.interactions.tooltip.extra : [];
  const groups = groupBy(rows, xField);
  const totals = new Map([...groups.entries()].map(([k, g]) => [k, aggregate(g, y!.agg, y!.field)]));
  const categories = orderCategories(chart, groups, totals, drillPath.length);

  const seriesNames =
    chart.type === "stackedBar" && chart.series
      ? orderSeries(chart.seriesOrder ?? [], [...new Set(rows.map((r) => String(r[chart.series!])))])
      : [y!.label];

  const series: SeriesData[] = seriesNames.map((name) => {
    const values: number[] = [];
    const extras: number[][] = extraMetrics.map(() => []);
    for (const cat of categories) {
      let g = groups.get(cat)!;
      if (chart.type === "stackedBar") g = g.filter((r) => String(r[chart.series!]) === name);
      values.push(aggregate(g, y!.agg, y!.field));
      extraMetrics.forEach((m, i) => extras[i].push(g.length ? aggregate(g, m.agg, m.field) : NaN));
    }
    return { name, values, extras };
  });

  return { kind: "category", xField, xLabel, categories, series, extraMetrics };
}

function orderSeries(order: string[], present: string[]): string[] {
  const known = order.filter((s) => present.includes(s));
  return [...known, ...present.filter((s) => !order.includes(s)).sort()];
}

export function compareCells(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

/** Sorted distinct values of a field (dropdown options). */
export function distinctValues(rows: Row[], field: string): string[] {
  return [...new Set(rows.map((r) => String(r[field])))].sort((a, b) => a.localeCompare(b));
}
