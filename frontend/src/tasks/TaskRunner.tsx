import { useEffect, useRef, useState } from "react";
import type { Task } from "../types/study";

export const TASK_LIMIT_SECONDS = 180;

export type TaskOutcome = { kind: "submit"; answer: string | null } | { kind: "skip" } | { kind: "timeout" };

interface Props {
  task: Task;
  position: number;
  total: number;
  onFinish: (outcome: TaskOutcome) => void;
  onOpenGuide: () => void;
}

export function formatCountdown(seconds: number): string {
  const s = Math.max(0, seconds);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Side panel showing one task, its countdown and the answer input matching its answerType. */
export default function TaskRunner({ task, position, total, onFinish, onOpenGuide }: Props) {
  const [answer, setAnswer] = useState("");
  const [remaining, setRemaining] = useState(TASK_LIMIT_SECONDS);
  const finished = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const isState = task.answerType === "state";

  const finish = (outcome: TaskOutcome) => {
    if (finished.current) return;
    finished.current = true;
    onFinishRef.current(outcome);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  useEffect(() => {
    const deadline = Date.now() + TASK_LIMIT_SECONDS * 1000;
    const timer = setInterval(() => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      setRemaining(left);
      if (left <= 0) {
        clearInterval(timer);
        finishRef.current({ kind: "timeout" });
      }
    }, 250);
    return () => clearInterval(timer);
  }, []);

  return (
    <section className="task-panel" aria-label="Task" data-testid="task-panel">
      <p className="task-count">Task {position} of {total}</p>
      <p className={`task-timer${remaining <= 30 ? " task-timer-low" : ""}`} data-testid="task-timer" role="timer">
        {formatCountdown(remaining)}
      </p>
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
          onClick={() => finish({ kind: "submit", answer: isState ? null : answer.trim() })}>
          {isState ? "Done" : "Submit"}
        </button>
        <button type="button" data-testid="skip-task" onClick={() => finish({ kind: "skip" })}>Skip</button>
      </div>
      <button type="button" className="guide-button" data-testid="open-guide" onClick={onOpenGuide}>User guide</button>
    </section>
  );
}
