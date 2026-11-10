import { useMemo, useRef } from "react";
import ReactECharts from "echarts-for-react";

export interface ChartClick {
  name: string;
  seriesName?: string;
  dataIndex: number;
  /** ECharts wraps the browser's click event here; used to detect Ctrl+click. */
  event?: { event?: { ctrlKey?: boolean; metaKey?: boolean } };
}

interface Props {
  option: Record<string, unknown>;
  onClick: (params: ChartClick) => void;
  onMouseOut: () => void;
}

/**
 * Thin wrapper around echarts-for-react. Event handlers are passed through a
 * ref so the chart is not re-created every time the parent re-renders.
 */
export default function EChart({ option, onClick, onMouseOut }: Props) {
  const handlers = useRef({ onClick, onMouseOut });
  handlers.current = { onClick, onMouseOut };

  const events = useMemo(
    () => ({
      click: (p: ChartClick) => handlers.current.onClick(p),
      globalout: () => handlers.current.onMouseOut(),
    }),
    [],
  );

  return (
    <ReactECharts
      option={option}
      notMerge
      onEvents={events}
      style={{ width: "100%", height: "100%" }}
      opts={{ renderer: "canvas" }}
    />
  );
}
