# QA

- `npm test` — юніт-тести логіки (правила R-01…R-17 у `src/lib/qa-rules.test.ts`).
- E2E (Playwright, Python): запусти `npx vite preview --port 4173`, потім з кореня репо:
  - `python3 qa/e2e.py` — кейси E-01…E-17 за правилами;
  - `python3 qa/flow.py` — повний користувацький сценарій;
  - `python3 qa/swipe.py` — свайп шторки.
