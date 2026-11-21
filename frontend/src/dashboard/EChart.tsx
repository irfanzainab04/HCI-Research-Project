import { useMemo, useRef } from "react";
import ReactECharts from "echarts-for-react";

export interface ChartClick {
  name: string;
  seriesName?: string;
  dataIndex: number;
  /** ECharts wraps the browser's click event here; used to detect Ctrl+click. */
  event?: { event?: { ctrlKey?: boolean; metaKey?: boolean; preventDefault?: () => void } };
}

interface Props {
  option: Record<string, unknown>;
  onClick: (params: ChartClick) => void;
  onMouseOut: () => void;
  onLegend?: (params: { name: string; selected: Record<string, boolean> }) => void;
  /** Right-click on a mark. When set, the browser's own menu is suppressed on marks. */
  onContextMenu?: (params: ChartClick) => void;
}

/**
 * Thin wrapper around echarts-for-react. Event handlers are passed through a
 * ref so the chart is not re-created every time the parent re-renders.
 */
export default function EChart({ option, onClick, onMouseOut, onLegend, onContextMenu }: Props) {
  const handlers = useRef({ onClick, onMouseOut, onLegend, onContextMenu });
  handlers.current = { onClick, onMouseOut, onLegend, onContextMenu };

  const events = useMemo(
    () => ({
      click: (p: ChartClick) => handlers.current.onClick(p),
      globalout: () => handlers.current.onMouseOut(),
      legendselectchanged: (p: { name: string; selected: Record<string, boolean> }) => handlers.current.onLegend?.(p),
      contextmenu: (p: ChartClick) => {
        if (!handlers.current.onContextMenu) return;
        p.event?.event?.preventDefault?.();
        handlers.current.onContextMenu(p);
      },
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
