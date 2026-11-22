import GuidePage from "../guide/GuidePage";
import SessionApp from "../session/SessionApp";
import DevHome from "./DevHome";
import DashboardPreview from "./DashboardPreview";
import "./app.css";

// A deployed build sets VITE_STUDY_MODE=on: the research team's preview pages are then
// off, because they show the tasks.
const STUDY_MODE = import.meta.env.VITE_STUDY_MODE === "on";

// Minimal path router. Participants use "/"; /dev and /dashboard/:id are
// preview tools for the research team.
export default function App() {
  const path = window.location.pathname;
  const guide = path.match(/^\/guide\/([\w-]+)\/?$/);
  if (guide) return <GuidePage dashboardId={guide[1]} />;
  if (STUDY_MODE) return <SessionApp />;
  const match = path.match(/^\/dashboard\/([\w-]+)\/?$/);
  if (match) return <DashboardPreview dashboardId={match[1]} />;
  if (/^\/dev\/?$/.test(path)) return <DevHome />;
  return <SessionApp />;
}
