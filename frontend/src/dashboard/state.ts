// Dashboard interaction state: filters, cross-filters and drill-down paths.
import type { CrossFilter, DashboardConfig, DashboardStateSnapshot, FilterValue } from "../types/study";

export interface DashState {
  filters: Record<string, FilterValue>;
  crossFilters: CrossFilter[];
  drill: Record<string, string[]>;
  /** Charts showing a right-click record list, and for which mark. */
  records: Record<string, RecordsTarget>;
}

export interface RecordsTarget {
  category: string;
  series: string | null;
}

export type DashAction =
  | { type: "setFilter"; filterId: string; value: FilterValue }
  | { type: "toggleCrossFilter"; chartId: string; field: string; value: string; additive?: boolean }
  | { type: "removeCrossFilter"; chartId: string }
  | { type: "drillDown"; chartId: string; value: string }
  | { type: "drillBack"; chartId: string }
  | { type: "showRecords"; chartId: string; target: RecordsTarget }
  | { type: "closeRecords"; chartId: string }
  | { type: "reset"; config: DashboardConfig };

export function initialState(config: DashboardConfig): DashState {
  const filters: Record<string, FilterValue> = {};
  for (const f of config.filters) filters[f.id] = null;
  return { filters, crossFilters: [], drill: {}, records: {} };
}

/** Normalises an empty date range ([null, null]) to null. */
function cleanFilterValue(value: FilterValue): FilterValue {
  if (Array.isArray(value) && !value[0] && !value[1]) return null;
  if (value === "") return null;
  return value;
}

export function reducer(state: DashState, action: DashAction): DashState {
  switch (action.type) {
    case "setFilter":
      return { ...state, filters: { ...state.filters, [action.filterId]: cleanFilterValue(action.value) } };
    case "toggleCrossFilter": {
      const current = state.crossFilters.find((c) => c.chartId === action.chartId)?.values ?? [];
      const others = state.crossFilters.filter((c) => c.chartId !== action.chartId);
      const selected = current.includes(action.value);
      let values: string[];
      if (action.additive) values = selected ? current.filter((v) => v !== action.value) : [...current, action.value];
      else values = selected && current.length === 1 ? [] : [action.value];
      if (values.length === 0) return { ...state, crossFilters: others };
      return { ...state, crossFilters: [...others, { chartId: action.chartId, field: action.field, values }] };
    }
    case "removeCrossFilter":
      return { ...state, crossFilters: state.crossFilters.filter((c) => c.chartId !== action.chartId) };
    case "drillDown":
      return { ...state, drill: { ...state.drill, [action.chartId]: [...(state.drill[action.chartId] ?? []), action.value] } };
    case "drillBack": {
      const path = (state.drill[action.chartId] ?? []).slice(0, -1);
      const drill = { ...state.drill };
      if (path.length) drill[action.chartId] = path;
      else delete drill[action.chartId];
      return { ...state, drill };
    }
    case "showRecords":
      return { ...state, records: { ...state.records, [action.chartId]: action.target } };
    case "closeRecords": {
      const records = { ...state.records };
      delete records[action.chartId];
      return { ...state, records };
    }
    case "reset":
      return initialState(action.config);
  }
}

/** What the participant currently sees; logged with every task submission. */
export function snapshot(dashboardId: string, state: DashState): DashboardStateSnapshot {
  return {
    dashboardId,
    filters: { ...state.filters },
    crossFilters: state.crossFilters.map((c) => ({ ...c, values: [...c.values] })),
    drill: Object.fromEntries(Object.entries(state.drill).filter(([, p]) => p.length > 0).map(([k, p]) => [k, [...p]])),
  };
}
