import { useEffect, useState } from "react";
import { DASHBOARD_IDS, getConfig, getTasks } from "../dashboard/studyFiles";
import { checkHealth } from "./health";

const LEVEL_LABEL: Record<string, string> = { practice: "Practice", low: "Low", medium: "Medium", high: "High" };

/** Research-team start page: backend status and links to every dashboard preview. */
export default function DevHome() {
  const [status, setStatus] = useState<"checking" | "ok" | "error">("checking");

  useEffect(() => {
    checkHealth().then((ok) => setStatus(ok ? "ok" : "error"));
  }, []);

  return (
    <main className="dev-home">
      <header>
        <h1>Dashboard Assistant Study</h1>
        <p className={`status status-${status}`} data-testid="backend-status">
          {status === "checking" && "Checking backend…"}
          {status === "ok" && "backend OK"}
          {status === "error" && "backend unreachable"}
        </p>
      </header>

      <p className="dev-note">
        Research-team preview. Participants will start from a session screen instead (built in Phase 3).
      </p>

      <h2>Dashboards</h2>
      <table className="dev-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Title</th>
            <th>Level</th>
            <th className="num">Charts</th>
            <th className="num">Filters</th>
            <th className="num">Cross-filter</th>
            <th className="num">Drill-down</th>
            <th className="num">Tasks</th>
          </tr>
        </thead>
        <tbody>
          {DASHBOARD_IDS.map((id) => {
            const c = getConfig(id)!;
            return (
              <tr key={id}>
                <td>
                  <a href={`/dashboard/${id}`} data-testid={`open-${id}`}>
                    {id}
                  </a>
                </td>
                <td>{c.title}</td>
                <td>{LEVEL_LABEL[c.level]}</td>
                <td className="num">{c.charts.length}</td>
                <td className="num">{c.filters.length}</td>
                <td className="num">{c.charts.filter((ch) => ch.interactions.crossFilter).length}</td>
                <td className="num">{c.charts.filter((ch) => ch.interactions.drilldown).length}</td>
                <td className="num">{getTasks(id).length}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </main>
  );
}
