# Web notes

## Run it
```
cd web
npm ci --cache "$TMPDIR/npm-cache"   # sandbox: allow registry.npmjs.org
npm run build        # tsc strict + vite build -> dist/
npm run lint         # biome
npm test             # vitest
npm run e2e          # playwright, Chromium, dist served by request interception (no port)
npm run shots        # writes ../docs/screenshots
```
`npm run dev` serves `/game/*` from `fixtures/` when `public/game/` lacks the file (dev only; `build` never reads fixtures).
Playwright uses the Chromium in `~/Library/Caches/ms-playwright` (or `CHROME_PATH`). Inside the Claude Code sandbox the browser cannot start (Mach port error); run `e2e` and `shots` outside the sandbox.

## Questions about SPEC.md, and the reading chosen
1. **`console.json` tile count.** The real file has five tiles. The layout handles any count.
2. **`cold_open.query` result.** Taken as one row, one numeric cell, compared with `expected_count`. If it differs, the page shows the plain result table instead of the count moment and still offers "Start case 1". The agent's claimed number is the first number found in `cold_open.quote` ("50"); if none, a generic caption is used.
3. **Integer normaliser.** SPEC says "strip separators". Implemented as removing commas, whitespace and underscores after trim and lower-case. If `tests/normalise_vectors.json` holds other rules (leading zeros, signs, decimals), `web/tests/norm.test.ts` loads that file when it exists and will fail loudly; fix `src/norm.ts` to match.
4. **Three wrong submissions.** The case ends as "not solved", the answer stays hidden, the reveal opens. SPEC does not say; this keeps the reveal from being a way to read answers early. "Give up" is always available and has the same effect.
5. **Reveal and card are earned.** `#cX/reveal` only opens for a solved or missed case; `#card` only after all four cases are done. Other hashes fall back.
6. **Ghosts.** `models: []` or a missing case entry renders "No recorded runs yet." with the harness line. `n` shown is `n_per_cell` (default 5). `broken` runs are shown as "counted as not correct" (SPEC does not say how they count in `first_correct`; the page prints the numbers as given).
7. **`{{REPO_URL}}`** lives only in `src/config.ts`. While it is a placeholder the About section says the link is added when the repository goes public. Replace the string in that one file before the public build.
8. **Fonts.** The brief names IBM Plex Sans/Mono and Instrument Serif (the portfolio itself uses Archivo). Files and OFL licences are in `public/fonts/`. Dark theme only; light theme from the design system is not built.
9. **Query safety.** SQLite runs in a Web Worker with `PRAGMA query_only = 1`; a query over 8 s ends the worker and the page starts a new one. Results keep 200 rows and count to 10,000.
