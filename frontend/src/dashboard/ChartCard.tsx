import { useMemo, useRef, useState } from "react";
import type { ChartConfig, RecordColumn, Row } from "../types/study";
import { chartData, compareCells, recordsBehind } from "./aggregate";
import { buildOption } from "./chartOptions";
import EChart from "./EChart";
import { formatCategory, formatValue } from "./format";
import type { RecordsTarget } from "./state";

export interface ChartCallbacks {
  onMarkClick: (chartId: string, category: string, series: string | null, additive: boolean) => void;
  onDrillBack: (chartId: string) => void;
  onTooltip: (chartId: string, category: string, series: string | null) => void;
  onTooltipEnd: (chartId: string) => void;
  onSort: (chartId: string, field: string, dir: "asc" | "desc") => void;
  onLegend: (chartId: string, name: string, visible: boolean) => void;
  onShowRecords: (chartId: string, category: string, series: string | null, count: number) => void;
  onCloseRecords: (chartId: string) => void;
}

interface Props extends ChartCallbacks {
  chart: ChartConfig;
  rows: Row[];
  drillPath: string[];
  selected: string[];
  /** The mark whose records are listed after a right-click, if any. */
  records: RecordsTarget | null;
}

export default function ChartCard({ chart, rows, drillPath, selected, records, ...cb }: Props) {
  const data = useMemo(() => chartData(chart, rows, drillPath), [chart, rows, drillPath]);
  // Latest callbacks in a ref so the chart option (and the drawn chart) only
  // changes when the data or selection changes.
  const cbRef = useRef(cb);
  cbRef.current = cb;
  const option = useMemo(
    () =>
      data.kind === "category"
        ? buildOption(chart, data, selected, (cat, series) => cbRef.current.onTooltip(chart.id, cat, series), drillPath.length)
        : null,
    [chart, data, selected, drillPath.length],
  );
  const dd = chart.interactions.drilldown;
  const sr = chart.interactions.showRecords;
  const listed = useMemo(
    () => (sr && records ? recordsBehind(chart, rows, records.category, records.series) : null),
    [chart, sr, rows, records],
  );
  const g = chart.grid;

  return (
    <section
      className="chart-card"
      data-element-id={chart.id}
      data-testid={`chart-${chart.id}`}
      style={{ gridColumn: `${g.col} / span ${g.w}`, gridRow: `${g.row} / span ${g.h}` }}
    >
      <header className="chart-header">
        <h3>{chart.title}</h3>
        {dd && drillPath.length > 0 && (
          <nav className="drill-nav" aria-label="Drill-down path">
            <button type="button" className="drill-back" onClick={() => cb.onDrillBack(chart.id)}>
              ← Back
            </button>
            <span className="drill-path" data-testid={`drill-path-${chart.id}`}>
              {["All", ...drillPath].join(" › ")}
            </span>
          </nav>
        )}
        {sr && records && (
          <nav className="drill-nav" aria-label="Record list">
            <button type="button" className="drill-back" data-testid={`records-back-${chart.id}`} onClick={() => cb.onCloseRecords(chart.id)}>
              ← Back
            </button>
            <span className="drill-path">{[formatCategory(records.category, chart.xFormat), records.series].filter(Boolean).join(" › ")}</span>
          </nav>
        )}
      </header>
      <div className="chart-body">
        {data.kind === "kpi" && (
          <div className="kpi">
            <div className="kpi-value" data-testid={`kpi-${chart.id}`}>
              {formatValue(data.value, chart.y?.format)}
            </div>
            <div className="kpi-label">{chart.y?.label}</div>
          </div>
        )}

        {data.kind === "groupTable" && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{data.groupLabel}</th>
                  {data.metrics.map((m) => (
                    <th key={m.label} className="num">
                      {m.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.key} data-testid={`row-${chart.id}-${r.key}`}
                    className={chart.interactions.crossFilter && selected.length > 0 && !selected.includes(r.key) ? "dimmed" : undefined}
                    onClick={chart.interactions.crossFilter ? (e) => cb.onMarkClick(chart.id, r.key, null, e.ctrlKey || e.metaKey) : undefined}>
                    <td>{r.key}</td>
                    {r.values.map((v, i) => (
                      <td key={i} className="num">
                        {formatValue(v, data.metrics[i].format)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data.kind === "records" && (
          <RecordTable
            key={drillPath.join("|")}
            chartId={chart.id}
            columns={data.columns}
            rows={data.rows}
            onSort={cb.onSort}
          />
        )}

        {listed && sr && (
          <RecordTable key={`${records!.category}|${records!.series}`} chartId={chart.id} columns={sr.recordColumns} rows={listed} onSort={cb.onSort} />
        )}

        {!listed && data.kind === "category" &&
          (data.categories.length === 0 ? (
            <div className="empty">No data for the current filters</div>
          ) : (
            <EChart
              option={option!}
              onClick={(p) =>
                cb.onMarkClick(
                  chart.id,
                  data.categories[p.dataIndex] ?? p.name,
                  chart.type === "stackedBar" ? p.seriesName ?? null : null,
                  Boolean(p.event?.event?.ctrlKey || p.event?.event?.metaKey),
                )
              }
              onMouseOut={() => cb.onTooltipEnd(chart.id)}
              onLegend={(p) => cb.onLegend(chart.id, p.name, p.selected[p.name])}
              onContextMenu={
                sr
                  ? (p) => {
                      const category = data.categories[p.dataIndex] ?? p.name;
                      const series = chart.type === "stackedBar" ? p.seriesName ?? null : null;
                      cb.onShowRecords(chart.id, category, series, recordsBehind(chart, rows, category, series).length);
                    }
                  : undefined
              }
            />
          ))}
      </div>
    </section>
  );
}

function RecordTable({
  chartId,
  columns,
  rows,
  onSort,
}: {
  chartId: string;
  columns: RecordColumn[];
  rows: Row[];
  onSort: ChartCallbacks["onSort"];
}) {
  const [sort, setSort] = useState<{ field: string; dir: "asc" | "desc" } | null>(null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const s = [...rows].sort((a, b) => compareCells(a[sort.field], b[sort.field]));
    return sort.dir === "desc" ? s.reverse() : s;
  }, [rows, sort]);

  const toggle = (field: string) => {
    const dir = sort?.field === field && sort.dir === "desc" ? "asc" : "desc";
    setSort({ field, dir });
    onSort(chartId, field, dir);
  };

  return (
    <div className="table-scroll" data-testid={`records-${chartId}`}>
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.field} className={c.format ? "num" : undefined}>
                <button type="button" className="sort-btn" onClick={() => toggle(c.field)}>
                  {c.label}
                  <span className="sort-mark">{sort?.field === c.field ? (sort.dir === "desc" ? " ▼" : " ▲") : ""}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td key={c.field} className={c.format ? "num" : undefined}>
                  {c.format ? formatValue(Number(r[c.field]), c.format) : String(r[c.field])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="table-foot">{rows.length} records</div>
    </div>
  );
}

