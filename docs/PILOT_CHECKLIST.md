# Pilot checklist (Phase 9)

Status of each item from the development plan. Run `scripts/preflight.py` after
`npm run build` to repeat the automated checks.

**The study software is not ready for participants yet.** The AI assistant is a
placeholder until the model is integrated.

## Done and checked automatically

- [x] Playwright smoke test passes for both conditions (`session.spec.ts`).
- [x] Every participant code in `assignment.csv` loads the right condition,
      versions and order (`test_session_log.py`).
- [x] Log header records git commit, prompt version, model IDs, temperature and
      seed, plus `assistantBackend`, which reads `stub` for now.
- [x] No API key in the frontend bundle (`preflight.py`).
- [x] `logs/` and `.env` are not tracked by git (`preflight.py`).

## Blocked until the AI model is integrated

- [ ] Build `backend/app/llm.py`, `backend/app/prompts/v1.txt` and
      `scripts/test_prompts.py` (Phase 6), and replace the call to `respond` in
      `backend/app/routes/assist.py`.
- [ ] Confirm the Groq model ID. `openai/gpt-oss-24b` is set in
      `backend/.env.example`, but Groq's model list on 2026-11-08 showed only
      `openai/gpt-oss-20b` and `openai/gpt-oss-120b`.
- [ ] Backend falls back to Ollama when Groq is unreachable (test by blocking network).
- [ ] Prompt harness: zero LEAK flags, valid JSON on all test questions,
      median latency under 3 s.
- [ ] pytest covers fallback on 429/timeout, invalid JSON handling and no dataset
      values in the prompt.

## Manual checks for the team

- [ ] Full session runs end to end in both conditions in 55-65 minutes.
- [ ] Voice in Chrome with a real microphone on every dashboard (automated tests
      use a scripted recogniser).
- [ ] Screen recording (OBS) running alongside does not slow the dashboards.
- [ ] `analysis/models.R` runs on simulated tables (needs R, lme4 and tidyverse):
      see the commands at the top of `scripts/simulate_sessions.py`.

## Release

- [ ] Tag `v1.0-pilot` once everything above is done; after pilot fixes, tag
      `v1.0-study` and freeze code, prompt and model.
