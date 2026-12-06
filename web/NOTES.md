# Developer notes for the page

Vite and TypeScript, no UI framework. SQLite runs in the browser through sql.js, in a Web Worker. The editor is CodeMirror 6. Everything the page needs (fonts, wasm, game files) is served from its own origin, and a Content-Security-Policy keeps it that way.

## Run it
```
cd web
npm ci
npm run setup:browsers   # once: installs the Chromium that Playwright uses
npm run check            # lint, strict type check and build, unit tests, end-to-end tests
```
Other scripts:

| script | what it does |
|---|---|
| `npm run dev` | dev server; serves `/game/*` from `fixtures/` when `public/game/` lacks the file (dev only) |
| `npm run build` | `tsc --noEmit`, `vite build`, then writes the third-party notices from the build |
| `npm run build -- --release` | the same, but refuses to run while `REPO_URL` or `SITE_URL` in `src/config.ts` still hold a `{{placeholder}}` |
| `npm run lint` | Biome |
| `npm test` | Vitest |
| `npm run e2e` | Playwright (Chromium) against `dist/`, served by request interception under a fake origin, so no port is opened |
| `npm run shots` | writes the screenshots to `../docs/screenshots` |
| `npm run og` | renders `public/og.png` (1200x630) |
| `npm run notices` | rewrites `../THIRD_PARTY_NOTICES.md` (the build does this too) |
| `npm run log:write` / `log:check` | regenerates the test log in `../runs/` with machine paths scrubbed / fails if a path is left in it |
| `npm run fixtures` | regenerates `fixtures/` (stand-in game files used by dev and tests; never shipped) |

Browsers: the e2e config, `shots` and `og` use Playwright's normal browser resolution. Set `CHROME_PATH` or `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use another Chromium. With none installed they stop with one line saying to run `npm run setup:browsers`. In an environment that blocks a browser from starting, the e2e tests and `shots` cannot run.

`E2E_THROTTLE=6 npm run e2e` slows the CPU six times, to provoke timing defects.

## Where things are
- `src/config.ts`: the only place for `REPO_URL` and `SITE_URL`, the limits, and the attribution links.
- `src/copy.ts`: every string a visitor reads, except the case text, which comes from `game/cases.json`. Counts (cases, models, runs, families) are computed from the data, not typed.
- `src/state.ts`: progress, routes and storage as pure functions. `src/norm.ts`: the answer normaliser and checker, matching `harness/submit.py` (the shared vectors are in `../tests/normalise_vectors.json`).
- `src/sql.ts`: the statement rule (one SELECT or WITH), the same rule `harness/q.py` applies to the models.
- `src/schema.ts`: the schema browser's data, including the values of small columns.
- `public/_headers`: response headers for hosts that read it (Cloudflare Pages, Netlify). `tests/headers.test.ts` checks it agrees with the CSP meta tag. See `../docs/DEPLOY.md`.

## Choices where the format left room
1. Cold open: the query's result is read as one row with one numeric cell, compared with `cold_open.expected_count`. If it differs, the plain result table shows instead of the count, and the page still offers the first case. The number the agent claims is the first number in `cold_open.quote`.
2. Integer answers: separators are removed, a leading plus and a trailing `.0` are dropped, leading zeros are dropped, as in the Python normaliser. Only ASCII whitespace and ASCII digits count.
3. Three wrong submissions end a case as not solved and keep the answer hidden. Giving up has the same effect. The reveal and the result card open only for cases that are done.
4. `ghosts.json`: `models: []` or a missing case renders "No recorded runs yet." with the harness line. The `n` shown is `n_per_cell`. A broken run is shown as counted as not correct. The audit block keys each model's entry by model id next to `task` and `families`; a model id equal to one of those keys would be misread.
5. `{{REPO_URL}}` lives only in `src/config.ts`. While it is a placeholder the page says the link is added when the repository goes public. The link to `PREREGISTRATION.md` assumes the default branch is `main`.
6. The site address on the result card is `SITE_URL` once set, otherwise the address the page is served from.
7. Fonts are IBM Plex Sans, IBM Plex Mono and Instrument Serif (SIL OFL; files and licences in `public/fonts/`). The page is dark only.
8. SQLite runs with `PRAGMA query_only = 1`; a query that runs longer than 8 seconds ends the worker and the page starts a new one. Results keep 200 rows and count up to 10,000.
9. Schema browser: a column with 8 or fewer distinct non-null values and an average length of 24 characters or less lists them; a click inserts the value (strings quoted, numbers as numbers).
10. The accepted answer and the last query that ran without an error are kept in local progress and shown on the reveal. Older saves and given-up cases show nothing.

## An intermittent test failure and its fix
Once, the end-to-end test that plays all four cases and then scans the result card with axe failed inside the axe helper. The failure text was not kept and 120 repeats (60 plain, 60 with the CPU throttled six times) did not reproduce it. A probe that scanned the open-audit screen about 50 ms after it rendered did reproduce a serious `color-contrast` report on the large number, because its entry animation (a fade from transparent) was still running. The window is a few tens of milliseconds, which fits a failure of about one in nine.

Visitors are not affected: the number is fully visible after under a second. But a scan taken mid-fade is not a fair reading.

The fix: the page marks `<main>` (and the cold-open result area) `data-settled="true"` once fonts are loaded and the entry animations have finished (`settle()` in `src/dom.ts`, using `document.fonts.ready` and the animations' `finished` promises). The axe helper in `e2e/play.spec.ts` waits for it. No rule and no node is excluded, and nothing waits on a timer. After the fix the one test passed 50 of 50 repeats on four workers, and the full suite passed 10 of 10 runs.
