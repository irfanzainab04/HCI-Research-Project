import { useMemo } from "react";
import type { ChartConfig, CrossFilter, FilterConfig, FilterValue, Row } from "../types/study";
import { distinctValues } from "./aggregate";
import { formatCategory } from "./format";

interface Props {
  filters: FilterConfig[];
  charts: ChartConfig[];
  rows: Row[];
  values: Record<string, FilterValue>;
  crossFilters: CrossFilter[];
  onFilterChange: (filterId: string, value: FilterValue) => void;
  onRemoveCrossFilter: (chartId: string) => void;
  onReset: () => void;
}

export default function FilterBar({ filters, charts, rows, values, crossFilters, onFilterChange, onRemoveCrossFilter, onReset }: Props) {
  const options = useMemo(
    () => Object.fromEntries(filters.filter((f) => f.type === "dropdown").map((f) => [f.id, distinctValues(rows, f.field)])),
    [filters, rows],
  );
  const dateBounds = useMemo(
    () =>
      Object.fromEntries(
        filters
          .filter((f) => f.type === "dateRange")
          .map((f) => {
            const vals = rows.map((r) => String(r[f.field])).sort();
            return [f.id, [vals[0], vals[vals.length - 1]]];
          }),
      ),
    [filters, rows],
  );

  return (
    <div className="filter-bar">
      {filters.map((f) => {
        const v = values[f.id];
        if (f.type === "dropdown") {
          return (
            <label key={f.id} className="filter" data-element-id={f.id}>
              <span className="filter-label">{f.label}</span>
              <select
                data-testid={`filter-${f.id}`}
                value={typeof v === "string" ? v : ""}
                onChange={(e) => onFilterChange(f.id, e.target.value || null)}
              >
                <option value="">All</option>
                {options[f.id].map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
          );
        }
        const [from, to] = Array.isArray(v) ? v : [null, null];
        const [min, max] = dateBounds[f.id];
        return (
          <div key={f.id} className="filter" data-element-id={f.id} role="group" aria-label={f.label}>
            <span className="filter-label">{f.label}</span>
            <div className="date-range">
              <input
                type="date"
                aria-label={`${f.label} from`}
                data-testid={`filter-${f.id}-from`}
                min={min}
                max={max}
                value={from ?? ""}
                onChange={(e) => onFilterChange(f.id, [e.target.value || null, to])}
              />
              <span className="date-sep">to</span>
              <input
                type="date"
                aria-label={`${f.label} to`}
                data-testid={`filter-${f.id}-to`}
                min={min}
                max={max}
                value={to ?? ""}
                onChange={(e) => onFilterChange(f.id, [from, e.target.value || null])}
              />
            </div>
          </div>
        );
      })}

      <div className="chips" aria-label="Chart selections">
        {crossFilters.map((c) => {
          const chart = charts.find((ch) => ch.id === c.chartId);
          const label = chart?.interactions.crossFilter?.label ?? c.field;
          return (
            <span key={c.chartId} className="chip" data-testid={`chip-${c.chartId}`}>
              {label}: {c.values.map((v) => formatCategory(v, chart?.xFormat)).join(", ")}
              <button type="button" aria-label={`Remove ${label} selection`} onClick={() => onRemoveCrossFilter(c.chartId)}>
                ×
              </button>
            </span>
          );
        })}
      </div>

      <button type="button" className="reset-btn" data-element-id="btn_reset" data-testid="reset" onClick={onReset}>
        Reset
      </button>
    </div>
  );
}
