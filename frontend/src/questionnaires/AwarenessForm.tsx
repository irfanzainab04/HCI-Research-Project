import { useState } from "react";
import type { Logger } from "../logging/logger";
import { AWARENESS_STATEMENTS } from "./instruments";

interface Props {
  dashboards: { id: string; title: string }[];
  logger: Logger;
  onDone: () => void;
}

const ANSWERS = ["Yes", "No", "Not sure"];

/**
 * The awareness check on one page: a row per statement, a column per dashboard.
 * It is logged as one questionnaire_submit per dashboard, so the analysis stays per dashboard.
 */
export default function AwarenessForm({ dashboards, logger, onDone }: Props) {
  const [answers, setAnswers] = useState<Record<string, Record<string, string>>>({});
  const complete = dashboards.every((d) => AWARENESS_STATEMENTS.every((s) => answers[d.id]?.[s.id]));

  const set = (dashboardId: string, statementId: string, value: string) =>
    setAnswers((prev) => ({ ...prev, [dashboardId]: { ...prev[dashboardId], [statementId]: value } }));

  const submit = () => {
    for (const d of dashboards) {
      logger.log("questionnaire_submit", { instrument: "awareness", responses: answers[d.id] }, { dashboardId: d.id, taskId: null });
    }
    logger.setContext({ dashboardId: null, taskId: null });
    onDone();
  };

  return (
    <form className="questionnaire" data-testid="questionnaire-awareness" onSubmit={(e) => { e.preventDefault(); if (complete) submit(); }}>
      {/* TEAM INPUT NEEDED: awareness wording is a draft */}
      <h1>Thinking back</h1>
      <p>Could you do each of these on each dashboard? Answer from memory.</p>
      <table className="awareness-table">
        <thead>
          <tr>
            <th scope="col">On this dashboard, could you…</th>
            {dashboards.map((d) => <th key={d.id} scope="col">{d.title}</th>)}
          </tr>
        </thead>
        <tbody>
          {AWARENESS_STATEMENTS.map((s) => (
            <tr key={s.id}>
              <th scope="row">{s.text}</th>
              {dashboards.map((d) => (
                <td key={d.id}>
                  <select aria-label={`${s.text}: ${d.title}`} data-testid={`awareness-${d.id}-${s.id}`}
                    value={answers[d.id]?.[s.id] ?? ""} onChange={(e) => set(d.id, s.id, e.target.value)}>
                    <option value="">Choose…</option>
                    {ANSWERS.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <button type="submit" className="primary" data-testid="questionnaire-submit" disabled={!complete}>Continue</button>
    </form>
  );
}
