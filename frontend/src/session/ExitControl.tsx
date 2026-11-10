import { useState } from "react";

/** Always-visible way out of the session, with one confirmation so it cannot be pressed by accident. */
export default function ExitControl({ onExit }: { onExit: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <button type="button" className="exit-session" data-testid="exit-session" onClick={() => setConfirming(true)}>Exit session</button>
      {confirming && (
        <div className="modal-backdrop exit-backdrop">
          <div className="modal" role="dialog" aria-modal="true" aria-label="Exit session">
            {/* TEAM INPUT NEEDED: exit wording must match the consent form */}
            <h1 className="exit-title">Exit the session?</h1>
            <p>You can stop at any time and you do not need to give a reason. What you have done so far is saved. This session cannot be continued afterwards.</p>
            <div className="task-actions">
              <button type="button" data-testid="exit-cancel" onClick={() => setConfirming(false)}>Keep going</button>
              <button type="button" className="primary" data-testid="exit-confirm" onClick={onExit}>Exit session</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
