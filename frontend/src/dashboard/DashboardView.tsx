import { useCallback, useEffect, useImperativeHandle, useMemo, useReducer, useRef, type Ref } from "react";
import type { DashboardConfig, DashboardStateSnapshot, FilterValue, Row } from "../types/study";
import { applyCrossFilters, applyFilters } from "./aggregate";
import ChartCard, { type ChartCallbacks } from "./ChartCard";
import { markPoint, toggleLegend } from "./chartRegistry";
import FilterBar from "./FilterBar";
import { initialState, reducer, snapshot } from "./state";
import "./dashboard.css";

/** Interaction events, named exactly as in the log event schema (Phase 3). */
export type InteractionEvent =
  | "filter_change"
  | "cross_filter"
  | "tooltip_show"
  | "drilldown"
  | "drill_back"
  | "reset"
  | "chart_click";

export interface DashboardHandle {
  getDashboardState: () => DashboardStateSnapshot;
  /** source "task_start" marks the automatic reset so it is not counted as a participant action. */
  reset: (source?: "user" | "task_start") => void;
}

interface Props {
  config: DashboardConfig;
  rows: Row[];
  onEvent?: (event: InteractionEvent, data: Record<string, unknown>) => void;
  handleRef?: Ref<DashboardHandle>;
}

declare global {
  interface Window {
    __study?: {
      getDashboardState: () => DashboardStateSnapshot;
      markPoint: typeof markPoint;
      toggleLegend: typeof toggleLegend;
    };
  }
}

/** Renders any dashboard from its config. No dashboard-specific code lives here. */
export default function DashboardView({ config, rows, onEvent, handleRef }: Props) {
  const [state, dispatch] = useReducer(reducer, config, initialState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const emit = useCallback((event: InteractionEvent, data: Record<string, unknown>) => onEvent?.(event, data), [onEvent]);
  const lastTooltip = useRef(new Map<string, string>());

  const getDashboardState = useCallback(() => snapshot(config.id, stateRef.current), [config.id]);
  const reset = useCallback((source: "user" | "task_start" = "user") => {
    dispatch({ type: "reset", config });
    emit("reset", { source });
  }, [config, emit]);

  useImperativeHandle(handleRef, () => ({ getDashboardState, reset }), [getDashboardState, reset]);

  // Exposed for the Playwright tests and for inspecting state in the browser console.
  useEffect(() => {
    window.__study = { getDashboardState, markPoint, toggleLegend };
    return () => {
      delete window.__study;
    };
  }, [getDashboardState]);

  const filtered = useMemo(() => applyFilters(rows, config.filters, state.filters), [rows, config.filters, state.filters]);
  const rowsByChart = useMemo(
    () => Object.fromEntries(config.charts.map((c) => [c.id, applyCrossFilters(filtered, state.crossFilters, c.id)])),
    [config.charts, filtered, state.crossFilters],
  );

  const onFilterChange = (filterId: string, value: FilterValue) => {
    dispatch({ type: "setFilter", filterId, value });
    emit("filter_change", { filterId, value });
  };

  const callbacks: ChartCallbacks = {
    onMarkClick: (chartId, category, series, additive) => {
      const chart = config.charts.find((c) => c.id === chartId)!;
      emit("chart_click", { chartId, category, series });
      const dd = chart.interactions.drilldown;
      const path = stateRef.current.drill[chartId] ?? [];
      if (dd && path.length < dd.levels.length) {
        dispatch({ type: "drillDown", chartId, value: category });
        emit("drilldown", { chartId, level: path.length + 1, value: category, path: [...path, category] });
        return;
      }
      const cf = chart.interactions.crossFilter;
      if (cf) {
        additive = additive && Boolean(cf.multiSelect); // Ctrl+click only adds where multi-select exists
        const current = stateRef.current.crossFilters.find((c) => c.chartId === chartId)?.values ?? [];
        const selected = current.includes(category);
        let action = "add";
        if (additive) action = selected ? "remove" : "add";
        else if (current.length > 0) action = selected && current.length === 1 ? "remove" : "replace";
        dispatch({ type: "toggleCrossFilter", chartId, field: cf.field, value: category, additive });
        emit("cross_filter", { chartId, field: cf.field, value: category, action, multi: additive });
      }
    },
    onDrillBack: (chartId) => {
      const path = (stateRef.current.drill[chartId] ?? []).slice(0, -1);
      dispatch({ type: "drillBack", chartId });
      emit("drill_back", { chartId, level: path.length, path });
    },
    onTooltip: (chartId, category, series) => {
      const key = `${category}|${series ?? ""}`;
      if (lastTooltip.current.get(chartId) === key) return;
      lastTooltip.current.set(chartId, key);
      emit("tooltip_show", { chartId, category, series });
    },
    onTooltipEnd: (chartId) => {
      lastTooltip.current.delete(chartId);
    },
    onSort: (chartId, field, dir) => emit("chart_click", { chartId, action: "sort", field, dir }),
    onLegend: (chartId, name, visible) => emit("chart_click", { chartId, action: "legend", name, visible }),
    onShowRecords: (chartId, category, series, count) => {
      dispatch({ type: "showRecords", chartId, target: { category, series } });
      emit("chart_click", { chartId, action: "show_records", category, series, records: count });
    },
    onCloseRecords: (chartId) => {
      dispatch({ type: "closeRecords", chartId });
      emit("chart_click", { chartId, action: "close_records" });
    },
  };

  return (
    <div className="dashboard" data-dashboard-id={config.id}>
      <div className="dashboard-title">
        <h1>{config.title}</h1>
      </div>
      <FilterBar
        filters={config.filters}
        charts={config.charts}
        rows={rows}
        values={state.filters}
        crossFilters={state.crossFilters}
        onFilterChange={onFilterChange}
        onRemoveCrossFilter={(chartId) => {
          const existing = stateRef.current.crossFilters.find((c) => c.chartId === chartId);
          dispatch({ type: "removeCrossFilter", chartId });
          if (existing) emit("cross_filter", { ...existing, action: "remove", via: "chip" });
        }}
        onReset={() => reset()}
      />
      <div className="chart-grid">
        {config.charts.map((chart) => (
          <ChartCard
            key={chart.id}
            chart={chart}
            rows={rowsByChart[chart.id]}
            drillPath={state.drill[chart.id] ?? EMPTY}
            selected={state.crossFilters.find((c) => c.chartId === chart.id)?.values ?? EMPTY}
            records={state.records[chart.id] ?? null}
            {...callbacks}
          />
        ))}
      </div>
    </div>
  );
}

const EMPTY: string[] = [];
