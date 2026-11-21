import { useEffect, useState } from "react";
import { DASHBOARD_IDS, getConfig, getTasks } from "../dashboard/studyFiles";
import { checkHealth } from "./health";

const LEVEL_LABEL: Record<string, string> = { practice: "Practice", low: "Low", medium: "Medium", high: "High" };

/** Research-team start page: backend status and links to every dashboard preview. */
export default function DevHome() {
  const [status, setStatus] = useState<"checking" | "ok" | "error">("checking");
  const [rec, setRec] = useState<{ uploads: string; signedIn: boolean; pendingUploads: number; lastError: string | null } | null>(null);

  useEffect(() => {
    checkHealth().then((ok) => setStatus(ok ? "ok" : "error"));
    fetch("/api/health").then((r) => r.json()).then((b) => setRec(b.recordings ?? null), () => setRec(null));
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

      {rec && (
        <p className={`status ${rec.uploads === "on" && !rec.signedIn ? "status-error" : "status-ok"}`} data-testid="recording-status">
          {rec.uploads !== "on" && `Recordings stay on the server (Drive uploads off). ${rec.pendingUploads} waiting.`}
          {rec.uploads === "on" && rec.signedIn && `Google Drive connected. ${rec.pendingUploads} recording(s) waiting to upload.`}
          {rec.uploads === "on" && !rec.signedIn && `Google Drive sign-in needed: run python scripts/google_signin.py. ${rec.pendingUploads} recording(s) are safe on the server and will upload after you sign in.`}
          {rec.lastError && ` Last problem: ${rec.lastError}`}
        </p>
      )}

      <p className="dev-note">
        Research-team preview. Participant sessions start at the site root (/).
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
