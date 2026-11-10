# Pilot checklist (Phase 9)

Status of each item from the development plan. Run `scripts/preflight.py` after
`npm run build` to repeat the automated checks.

**The study software is not ready for participants yet.** The items below that are
still open must be finished first.

## Done and checked automatically

- [x] Playwright smoke test passes for both conditions (`session.spec.ts`).
- [x] Every participant code in `assignment.csv` loads the right condition,
      versions and order (`test_session_log.py`).
- [x] Log header records git commit, prompt version, model IDs, temperature and
      seed, plus `assistantBackend`, which reads `stub` for now.
- [x] No API key in the frontend bundle (`preflight.py`).
- [x] `logs/` and `.env` are not tracked by git (`preflight.py`).

## AI model

- [x] Groq client, prompt `v1` and prompt harness built; `/api/assist` uses the model.
- [x] Groq model chosen: `openai/gpt-oss-20b`, set in `backend/.env.example`.
- [x] Prompt harness on the real model (2026-11-09, prompt v1): 48 questions, zero
      LEAK flags, valid JSON on all, median latency 1.95 s (slowest 11.1 s). The current
      prompt is v2; its results are in `analysis/prompt_tests/v2.csv`.
- [x] pytest covers fallback on 429/timeout, invalid JSON handling and no dataset
      values in the prompt (simulated providers).
- [ ] Install the fallback model on the study machine: `ollama pull qwen2.5:7b`.
- [ ] Backend falls back to Ollama when Groq is unreachable (test by blocking network).
- [ ] Team reads the answers in `analysis/prompt_tests/v2.csv`. The harness catches
      leaks, not wrong directions.
- [ ] Replace the Groq key that was shared in a chat session.

## Manual checks for the team

- [ ] Review the drafts in `docs/TEAM_INPUT_NEEDED.md`, sections 10 and 11.
- [ ] Rehearse `docs/EXPERIMENTER_PROTOCOL.md`.
- [ ] Update the consent form: audio recording, age and gender questions, and the
      right to stop with the Exit session button.
- [ ] Full session runs end to end in both conditions in 55-65 minutes. Tasks have
      no time limit and there is added training, so check this carefully.
- [ ] Voice in Chrome with a real microphone on every dashboard (automated tests
      use a scripted recogniser).
- [ ] Screen recording (OBS) running alongside does not slow the dashboards.
- [ ] `analysis/models.R` runs on simulated tables (needs R, lme4 and tidyverse):
      see the commands at the top of `scripts/simulate_sessions.py`.

## Release

- [ ] Tag `v1.0-pilot` once everything above is done; after pilot fixes, tag
      `v1.0-study` and freeze code, prompt and model.
