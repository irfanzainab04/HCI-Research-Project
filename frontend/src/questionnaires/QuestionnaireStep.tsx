import type { Logger } from "../logging/logger";
import { type Instrument, type Responses, susScore } from "./instruments";
import QuestionnaireForm from "./QuestionnaireForm";

export function logQuestionnaire(logger: Logger, instrument: Instrument, responses: Responses) {
  logger.log("questionnaire_submit", {
    instrument: instrument.id,
    responses,
    ...(instrument.id === "SUS" ? { score: susScore(responses) } : {}),
  });
}

interface Props {
  instruments: Instrument[];
  index: number;
  logger: Logger;
  onIndex: (i: number) => void;
  onDone: () => void;
}

/** Shows a list of instruments one after another. */
export default function QuestionnaireStep({ instruments, index, logger, onIndex, onDone }: Props) {
  const instrument = instruments[index];
  return (
    <main className="screen">
      <QuestionnaireForm key={instrument.id} instrument={instrument} onSubmit={(responses) => {
        logQuestionnaire(logger, instrument, responses);
        if (index + 1 < instruments.length) onIndex(index + 1);
        else onDone();
      }} />
    </main>
  );
}
