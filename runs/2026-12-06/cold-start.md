# Cold-start test

Date: Sun Dec 6 18:00:58 IST 2026 (start) to about 18:11 IST (end).
Tested: a fresh clone of the repository as it stood at the start time above. That commit was later folded into the commit that added this file; after this test the README changed only where the stumbles below asked for it.
Method: fresh clone at `<clone>`, read only README.md (and, once it named them, `runs/2026-12-06/claims.md` and the two SUMMARY.md files, by grep for ids and tables, after the build). No source, tests, test config, package.json or scripts were opened. Browser driving used a Playwright script written for this test in `<tmp>`.

Notes about the test machine (not counted as stumbles): it restricts network access and local servers for scripted commands, so npm ran with a temporary cache folder, pip needed `--use-deprecated=legacy-certs`, and the web server and the browser were started outside that restriction. Run under the restriction, `npx playwright install chromium` hung past 120 seconds and was stopped; run normally it returned in 1 second with no output (a browser was already installed).

## Commands, as written in the README

| # | Command | Worked as written | Seconds | What a stranger sees |
|---|---|---|---|---|
| 1 | `git clone` (setup) | yes | 1 | the clone's HEAD |
| 2 | `cd web && npm ci` | yes | 1 (warm cache) | "found 0 vulnerabilities"; a warning that fsevents has install scripts not yet covered by allowScripts |
| 3 | `npm run build` | yes | 2 | ends with "build ok (placeholders allowed; use --release for a public build)", as the README says |
| 4 | `python3 -m http.server --directory dist 8000` | yes | under 1 | HTTP 200 on localhost:8000 |
| 5 | `npx playwright install chromium` | yes | 1 (already installed) | silent success |
| 6 | `npm run check` (lint, strict build, unit, browser tests) | yes | 38 | 43 passed, 1 skipped; axe audits 0 violations |
| 7 | `python3 -m venv .venv` | yes | 2 | nothing |
| 8 | `.venv/bin/pip install pytest` | yes | 3 | pip upgrade notice only |
| 9 | `.venv/bin/pytest -q` | yes | 7 | 199 passed in 6.68 s |
| 10 | `python3 tools/build_db.py` | yes | under 1 | prints a sha256 and `player.db` |
| 11 | `python3 tools/claims.py --write runs/2026-12-06/claims.md` | yes | under 1 | "wrote runs/2026-12-06/claims.md" |
| 12 | `python3 harness/summarise.py --models-dir ... --summary ...` | yes | under 1 | "models: 3, cases with runs: 4" |
| 13 | `python3 harness/summarise.py --audit-dir ...` | yes | 1 | "audit models: 3" |

## Measured times

- First command (clone) to a served page returning 200: 21 seconds, including the tester's pauses between commands. The commands themselves took about 4 seconds with a warm npm cache.
- Page load to first-screen console numbers and Run button visible: 139 ms.
- Run pressed to the count appearing: 59 ms (the page reports "Ran in <1 ms").
- Case 1 solve: 1 query, 457 ms scripted from opening the case to the reveal being reachable (a human would take longer; I did not time a human). No hints used. Time reading the page was not measured.

## Page drive results

- First screen: tiles read 100 conversations, 100 %, 0 errors (n = 300), 89 %, 13.5 s; the quote reads "All 50 checks returned consistent results" (conversation cv_9707e7). All match the "What it is" paragraph.
- Run button: result 43, with the line "The agent said 50. The log holds 43." Matches the README.
- Case 1: story, question, the "Stuck means the same tool with the same arguments more than five times in one conversation" line, and a schema browser with value chips were all enough. My query grouped `tool_calls` by conversation, tool and args for `agent_version = 'v0'` with a count above 5. It returned cv_9707e7 (43) and cv_e74665 (44). Submitted both: "Solved. Correct on submission 1. No hints used."
- Reveal: shows the model-run table (all three models 5 of 5 on the first submission, medians 11.7 s / 7.9 s / 14.0 s and 2 / 1 / 2 queries), the Sonnet query, "YOUR LAST QUERY" holding the tester's own query, "YOUR ACCEPTED ANSWER", and the eval note.
- Open audit: opening `#audit` after solving only case 1 changed the address to `#cases` and showed the case list with "The open audit and the result card open after the fourth case." So it stays locked, but the address does not remain `#audit`; it is redirected.
- Cases 2 to 4 were not solved by me; the unlock after case 4 was not exercised by hand (the shipped browser test covers it and passed).

## Console errors and off-origin requests

- Console errors or warnings: none, across the first screen, run, case, submit, reveal and `#audit` visits.
- Requests that left the origin (localhost:8000): none (data: and blob: excluded).

## Reproduction

After the four "Check the numbers yourself" commands: `git status --short` printed nothing and `git diff --stat` printed nothing. The README's claim that the numbers reproduce held, including the database bytes (a tracked `game/player.db` showed no change). `.venv` and `web/dist` did not show in status (ignored).

## Stumbles

No command in the README failed. Items a stranger could trip on, most important first:

1. `npm run check` starts or expects a browser and a server; the README does not say whether the server from step 4 must be stopped or left running (it passed with port 8000 held). Fix: add one sentence, "`npm run check` starts its own server; it is fine to leave the one from above running", after confirming which is true.
2. The README says progress is kept and that the open audit unlocks after the fourth case, but not that opening `#audit` early redirects to `#cases`. Fix: add "the open audit address redirects to the case list until all four cases are done or given up".
3. `npm ci` prints an install-scripts warning about fsevents. Fix: add "an fsevents install-script warning is harmless" to the install paragraph, or silence it in the project.
4. `npx playwright install chromium` is silent when a browser is already cached, which reads like nothing happened. Fix: say "it prints nothing if Chromium is already present".
5. The README says "a recent Node (it was built with Node 26)". Fix: name the oldest tested Node major, or state that only Node 26 was tried.

## The sceptic's list

Claims I could not confirm by following the README:
- That the nine predictions were committed before the runs, and that the commit history starts at the freeze. I confirmed only that the tags `cases-frozen` and `audit-preregistered` exist; I did not inspect commit order or timestamps.
- That the model runs were real and as described (headless Claude Code, two allowed commands). I confirmed that recorded runs reproduce into the stated tables, not that they were made as described.
- Cases 2 to 4 answerability and the post-case-4 unlock, which I did not play.
- "60 of 60 correct on the first submission": I saw case 1 (15 of 15 in the reveal) and rows H1 to H4 in the models summary; I did not add up all cases.

Checked and held: the first screen numbers and quote; 43; the 15 of 15 table and its medians (58.0, 19.2, 51.9 seconds; 15, 5, 12 queries); the slowest run (76.9 s, README says 77); the extra-id counts per run (Haiku 1,1,1,1,2; Sonnet 0 in all; Opus 7,0,1,7,7 per the audit summary lists); the "in full" counts for the missed hand-overs (3, 4, 5 of 5); four predictions held and five did not; the claim ids (`tile-1` to `tile-5`, `cold-open-checks`, `missed-v0`, `fixed-deals`, `regressed-deals`) exist in `claims.md`; no request leaves the origin; database and summaries reproduce byte for byte.

Named files that do not exist: none. Every file the README names was present: the screenshot, `claims.md`, both SUMMARY.md files, PREREGISTRATION.md, harness/README.md, SPEC.md, docs/DEPLOY.md, LICENSE, THIRD_PARTY_NOTICES.md, data/source/PROVENANCE.md, game/cases.json, game/solutions/, web/public/fonts/.

Ambiguities:
- "Held" means a prediction was met; in the table the empty header column is unlabelled.
- "Four held, five did not" and "Five of nine were wrong" use different wording for the same count.
- The README says "a median of 19.2 seconds and 5 queries" for the "fastest model" while also saying it does not rank models; the comparison is described as non-ranking, yet "fastest" is used.
- The core test line says Python 3.12 or newer; I used 3.14 and it worked, so the upper bound is untested for others.
- The public link is a placeholder ("added when the page is deployed"), so the first screenful cannot be played from the README alone without the local steps.

First screenful within ten seconds: yes. The title, the one-sentence premise (a perfect console, four cases), the quote versus 43 calls, the surprising finding (five of nine predictions wrong) and the screenshot are all above the fold. Why you might care is clear from the second bullet.
