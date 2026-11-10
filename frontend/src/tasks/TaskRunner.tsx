import { useState } from "react";
import type { Task } from "../types/study";

export type TaskOutcome = { kind: "submit"; answer: string | null } | { kind: "skip"; draft: string };

interface Props {
  task: Task;
  position: number;
  total: number;
  onFinish: (outcome: TaskOutcome) => void;
  onOpenGuide: () => void;
}

/** Side panel showing one task and the answer input matching its answerType. There is no time limit. */
export default function TaskRunner({ task, position, total, onFinish, onOpenGuide }: Props) {
  const [answer, setAnswer] = useState("");
  const isState = task.answerType === "state";

  return (
    <section className="task-panel" aria-label="Task" data-testid="task-panel">
      <p className="task-count">Task {position} of {total}</p>
      <p className="task-prompt" data-testid="task-prompt">{task.prompt}</p>
      {task.answerType === "choice" && (
        <select data-testid="answer" value={answer} onChange={(e) => setAnswer(e.target.value)}>
          <option value="">Choose…</option>
          {task.options?.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
      {(task.answerType === "number" || task.answerType === "text") && (
        <input data-testid="answer" type={task.answerType === "number" ? "number" : "text"} value={answer}
          autoComplete="off" onChange={(e) => setAnswer(e.target.value)} />
      )}
      <div className="task-actions">
        <button type="button" className="primary" data-testid="submit-task" disabled={!isState && !answer.trim()}
          onClick={() => onFinish({ kind: "submit", answer: isState ? null : answer.trim() })}>
          {isState ? "Done" : "Submit"}
        </button>
        <button type="button" data-testid="skip-task" onClick={() => onFinish({ kind: "skip", draft: answer })}>Skip</button>
      </div>
      <button type="button" className="guide-button" data-testid="open-guide" onClick={onOpenGuide}>User guide</button>
    </section>
  );
}
