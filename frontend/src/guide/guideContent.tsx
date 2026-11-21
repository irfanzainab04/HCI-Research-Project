// Content of the full guide page, kept separate so it is easy to review.
import type { DashboardConfig } from "../types/study";

// TEAM INPUT NEEDED: general usage tips are a draft. They must never contain task answers.
export const GUIDE_TIPS = [
  "Look at the filter bar before reading a number. A filter or chart selection that is still on changes what every chart shows.",
  "Use Reset to go back to the starting view at any time.",
  "Hover over a chart before adding numbers up yourself. The tooltip may already show what you need.",
];

const list = (titles: string[]) => titles.join(", ");

/** One plain sentence per kind of interaction this dashboard offers, generated from its config. */
export function interactionSummary(config: DashboardConfig): string[] {
  const titles = (keep: (c: DashboardConfig["charts"][number]) => boolean) => config.charts.filter(keep).map((c) => c.title);
  const hasExtraTooltip = config.charts.some((c) => typeof c.interactions.tooltip === "object");
  const marks = titles((c) => Boolean(c.interactions.crossFilter) && c.type !== "table");
  const rows = titles((c) => Boolean(c.interactions.crossFilter) && c.type === "table");
  const multi = config.charts.some((c) => c.interactions.crossFilter?.multiSelect);
  const legends = titles((c) => Boolean(c.interactions.legendToggle));
  const drilldown = titles((c) => Boolean(c.interactions.drilldown));
  const records = titles((c) => Boolean(c.interactions.showRecords));
  const lines: string[] = [];
  if (config.filters.length) lines.push(`Filters at the top (${list(config.filters.map((f) => f.label))}) limit every chart.`);
  if (config.charts.some((c) => c.interactions.tooltip)) {
    lines.push(`Hover over a bar, point or slice to see its exact value.${hasExtraTooltip ? " Some tooltips also show details that are not drawn on the chart." : ""}`);
  }
  if (marks.length) lines.push(`Click a mark in ${list(marks)} to filter the other charts. Click it again to clear it.`);
  if (rows.length) lines.push(`Click a row in ${list(rows)} to filter the other charts. Click it again to clear it.`);
  if (multi) lines.push("Hold Ctrl while clicking to select more than one.");
  if (legends.length) lines.push(`Click a name in the legend of ${list(legends)} to hide or show it.`);
  if (drilldown.length) {
    lines.push(`Click a bar in ${list(drilldown)} to open the next level. Use Back above the chart to return. Click a column heading in a list to sort it.`);
  }
  if (records.length) {
    lines.push(`Right-click a bar or slice in ${list(records)} to see the list of records behind it. Use Back above the chart to return.`);
  }
  lines.push("Reset returns the whole dashboard to its starting view.");
  return lines;
}

/** Layout diagram marking where an element sits. A diagram, not a screenshot, so it can never show a task answer. */
export function GuideFigure({ config, elementId, title }: { config: DashboardConfig; elementId: string; title: string }) {
  const columns = Math.max(...config.charts.map((c) => c.grid.col + c.grid.w - 1));
  const rows = Math.max(...config.charts.map((c) => c.grid.row + c.grid.h - 1));
  const barHeight = 8;
  const width = 200;
  const cellWidth = width / columns;
  const cellHeight = 90 / rows;
  const onBar = !config.charts.some((c) => c.id === elementId);
  return (
    <figure className="guide-figure" data-testid={`guide-figure-${elementId}`}>
      <svg viewBox={`0 0 ${width} ${barHeight + 94}`} role="img" aria-label={`Where ${title} is on the dashboard`}>
        <rect className={onBar ? "guide-figure-target" : "guide-figure-box"} x={1} y={1} width={width - 2} height={barHeight} rx={1.5} />
        {config.charts.map((c) => (
          <rect key={c.id} className={c.id === elementId ? "guide-figure-target" : "guide-figure-box"}
            x={(c.grid.col - 1) * cellWidth + 1} y={barHeight + 4 + (c.grid.row - 1) * cellHeight}
            width={c.grid.w * cellWidth - 2} height={c.grid.h * cellHeight - 2} rx={1.5} />
        ))}
      </svg>
      <figcaption>{onBar ? "In the bar along the top of the dashboard" : "Its place on the dashboard"}</figcaption>
    </figure>
  );
}
