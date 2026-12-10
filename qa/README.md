# QA

- `npm test` — юніт-тести логіки (правила R-01…R-21 (R-18 — пріоритетні) у `src/lib/qa-rules.test.ts`).
- E2E (Playwright, Python): запусти `npx vite preview --port 4173`, потім з кореня репо:
  - `python3 qa/e2e.py` — кейси E-01…E-54 за правилами (код виходу 1, якщо є FAIL); у CI — `.github/workflows/e2e.yml` на кожен PR;
  - `python3 qa/flow.py` — повний користувацький сценарій;
  - `python3 qa/swipe.py` — свайп шторки.
