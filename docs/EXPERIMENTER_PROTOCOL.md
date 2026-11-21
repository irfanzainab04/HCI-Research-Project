# Experimenter protocol

**TEAM INPUT NEEDED: this whole document is a draft.** It covers the parts of the
original study that a person does and the app cannot.

## Before the participant arrives

- Start the backend and frontend, and check that `/dev` shows "backend OK".
- Open Chrome at the site root. Confirm the microphone works.
- Start OBS with screen and microphone audio.
- Put pen and paper on the desk.

## Session

1. **Consent.** Have the participant sign the form covering audio and screen
   recording, questions sent to an external AI provider, and browser speech
   recognition. Explain that they can stop at any time with the **Exit session**
   button at the bottom left, without giving a reason.
2. **Start.** Have the participant click **Start the study**. The app gives them the
   next unused code and shows it; ask them to note it (it is needed to withdraw data).
   To resume a session after a crash, open "Experimenter: enter a participant code" on
   the first screen and type the code instead. Confirm the recordings are running, then
   continue.
3. **Think-aloud.** Say: "Please think aloud as you work. Tell me what you are
   looking at, what you are trying to do and anything that surprises you."
   If they go quiet, prompt with "What are you thinking now?". Do not help with tasks.
4. **Background questions.** The participant fills these in.
5. **Training, about 5 minutes.**
   - Assistant condition: ask them to tick off all four items on screen, and to try
     combining ways of asking. Use "Experimenter: continue anyway" only if something
     such as the microphone is not working, and note why.
   - Guide condition: ask them to tick off all four items on screen. Use the same
     override rule.
6. **Practice, then the three dashboards.** There is no time limit. If a
   participant is stuck, remind them they can skip the task or exit the session.
7. **Interview, after the app says the session is complete.**
   - How did you find learning this dashboard this way?
   - How does it compare with how you usually learn a new dashboard?
   - Assistant condition: Which way of asking did you prefer, and why? What made you
     switch between them?
   - Did you get enough guidance, and did you feel in control of how you solved the tasks?
   - Was there anything you could not work out?

## After the session

- Stop the recordings and name them with the participant code only.
- If the participant exited early, note the code. The log records where they stopped.
  Decide with the team whether that participant is replaced.
- Never write names or emails in the logs or file names.

## Pilot

Run the pilot as the formative study: use it to refine task wording, prompts and
this protocol. Keep pilot logs out of `logs/` when producing analysis tables.
