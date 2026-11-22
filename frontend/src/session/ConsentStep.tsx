import { useState } from "react";
import type { Logger } from "../logging/logger";

// TEAM INPUT NEEDED: draft consent wording. It must match the approved consent form and be
// checked by the ethics board. Fill in the research team's contact details.
// The same text is shown in both conditions, so it does not reveal which group someone is in.

const STATEMENTS = [
  { id: "read_information", text: "I have read the information above about the study." },
  { id: "age_18_35", text: "I am between 18 and 35 years old." },
  { id: "screen_microphone", text: "I agree to my whole screen and my microphone being recorded during the session." },
  { id: "data_use", text: "I agree that my answers, my actions on the dashboards and the recording are stored and used for this research, under my participant code only." },
  { id: "external_services", text: "I understand that questions I type or speak to an assistant are sent to an external AI service, and that speech recognition in Chrome sends audio to Google." },
  { id: "voluntary", text: "I understand that taking part is voluntary and that I can stop at any time without giving a reason." },
  { id: "agree", text: "I agree to take part in this study." },
] as const;

interface Props {
  participant: string;
  logger: Logger;
  onDone: () => void;
}

/** Consent form: the participant ticks every statement before the study continues. */
export default function ConsentStep({ participant, logger, onDone }: Props) {
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const all = STATEMENTS.every((s) => ticked[s.id]);

  const submit = () => {
    logger.log("questionnaire_submit", { instrument: "consent", responses: Object.fromEntries(STATEMENTS.map((s) => [s.id, true])) });
    onDone();
  };

  return (
    <main className="screen consent" data-testid="consent-step">
      <h1>Consent to take part</h1>
      <p>Your participant code is <b>{participant}</b>. Please keep it; it is the only way we can find your data if you later want to withdraw it.</p>

      <h2>What the study is about</h2>
      <p>We are studying how people learn to use data dashboards they have not seen before, and which kinds of help make that easier.</p>

      <h2>What you will do</h2>
      <p>The session takes about 45 minutes. You will answer a few questions about yourself, practise on a short example, then complete tasks on three dashboards and answer short questionnaires after them. Depending on the version of the study, you will have a written user guide and possibly an AI assistant you can type or speak to. If a researcher is with you, they may ask you to say your thoughts aloud as you work.</p>

      <h2>Recording</h2>
      <p>Your whole screen and your microphone are recorded from the next page until the end of the session. The recording is stored in the research team's Google Drive and is used only to analyse how the dashboards were used.</p>

      <h2>Your data</h2>
      <p>We never ask for your name or email. Your answers, your actions on the dashboards and the recording are stored under your participant code on the study server and in the research team's Google Drive, and are only seen by the research team. Results are reported without anything that could identify you.</p>

      <h2>Taking part is voluntary</h2>
      <p>You can stop at any time with the <b>Exit session</b> button at the bottom left, without giving a reason. To withdraw your data later, contact the research team with your participant code.</p>
      <p className="muted">Contact: [research team name and email — to be filled in]</p>

      <h2>Please confirm</h2>
      <div className="consent-list">
        {STATEMENTS.map((s) => (
          <label key={s.id} className="consent-item">
            <input type="checkbox" data-testid={`consent-${s.id}`} checked={Boolean(ticked[s.id])}
              onChange={(e) => setTicked({ ...ticked, [s.id]: e.target.checked })} />
            <span>{s.text}</span>
          </label>
        ))}
      </div>
      <p className="muted">If you do not wish to take part, click <b>Exit session</b> at the bottom left.</p>
      <button type="button" className="primary" data-testid="consent-continue" disabled={!all} onClick={submit}>I agree, continue</button>
    </main>
  );
}
