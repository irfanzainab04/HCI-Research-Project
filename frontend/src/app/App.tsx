import DevHome from "./DevHome";
import DashboardPreview from "./DashboardPreview";
import "./app.css";

// Minimal path router. The participant session flow (Phase 3) will replace the
// home page; /dashboard/:id stays as a preview tool for the research team.
export default function App() {
  const path = window.location.pathname;
  const match = path.match(/^\/dashboard\/([\w-]+)\/?$/);
  if (match) return <DashboardPreview dashboardId={match[1]} />;
  return <DevHome />;
}
