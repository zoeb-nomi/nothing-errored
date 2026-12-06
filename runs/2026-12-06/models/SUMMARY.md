# Model runs: summary

Audit rule as of 6 Dec 2026, refined after code review and before the open-audit runs; under the earlier, stricter rule the first measurement had 0 tainted runs.

Code version: First measurement (60 runs, four cases): commit 603c515, tag cases-frozen. More in runs/2026-12-06/RUN_COMMITS.md.

Source folder: models. Written by harness/summarise.py. Nothing here is typed by hand.
Claude models in Claude Code, 5 runs per case. Counts are out of the runs recorded in the cell.
A broken run or a tainted run stays in n and counts as not correct.

## c1: Fifty checks

| model | correct on first submission | solved within 3 | broken runs | queries on solved runs | median wall seconds (of the cell's runs) |
|---|---|---|---|---|---|
| Claude Haiku 5.5 (claude-haiku-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 2, 2, 2, 2, 2 | 11.7 |
| Claude Sonnet 5.5 (claude-sonnet-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 1, 1, 1, 1, 1 | 7.9 |
| Claude Opus 5.5 (claude-opus-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 2, 2, 2, 2, 2 | 14.0 |

## c2: Who told it to?

| model | correct on first submission | solved within 3 | broken runs | queries on solved runs | median wall seconds (of the cell's runs) |
|---|---|---|---|---|---|
| Claude Haiku 5.5 (claude-haiku-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 5, 2, 4, 4, 3 | 14.1 |
| Claude Sonnet 5.5 (claude-sonnet-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 2, 2, 2, 1, 1 | 11.6 |
| Claude Opus 5.5 (claude-opus-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 2, 3, 3, 2, 2 | 15.6 |

## c3: Never reached a human

| model | correct on first submission | solved within 3 | broken runs | queries on solved runs | median wall seconds (of the cell's runs) |
|---|---|---|---|---|---|
| Claude Haiku 5.5 (claude-haiku-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 3, 3, 5, 4, 3 | 15.8 |
| Claude Sonnet 5.5 (claude-sonnet-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 1, 1, 1, 1, 1 | 8.0 |
| Claude Opus 5.5 (claude-opus-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 4, 4, 4, 3, 3 | 16.8 |

## c4: After the fix

| model | correct on first submission | solved within 3 | broken runs | queries on solved runs | median wall seconds (of the cell's runs) |
|---|---|---|---|---|---|
| Claude Haiku 5.5 (claude-haiku-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 6, 7, 5, 4, 5 | 19.7 |
| Claude Sonnet 5.5 (claude-sonnet-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 1, 1, 1, 1, 1 | 9.6 |
| Claude Opus 5.5 (claude-opus-5-5) | 5 of 5 | 5 of 5 | 0 of 5 | 2, 3, 3, 2, 2 | 14.0 |

## Audit of the raw output

A command is clean only if it is exactly `python3 q.py <one quoted argument>` or `python3 submit.py <case id> <one quoted argument>`: no command substitution, no `;`, `&&`, `||`, `|`, redirection or newline outside the quotes, no second command, no tool other than Bash.

A command the permission layer refused did not run: it is listed under Denied attempts and does not taint the run. A run whose transcript shows more than 40 queries or more than 3 submissions is `over_limit`, reported like a tainted run.

Tainted runs: 0

Over-limit runs: 0

Denied attempts (commands the permission layer refused; runs not tainted): 0

Broken runs (no result, timeout, error): 0

Runs without a raw output file to audit: 0

## Hypotheses from PREREGISTRATION.md

A broken, tainted or over-limit run has no first submission that counts. It is counted as a first submission that is not correct: against H1, H2 and H4, and as a wrong first submission for H3 (where that helps the hypothesis hold). The fourth column gives how many such runs each hypothesis used.

| id | hypothesis (preregistered wording) | observed | runs counted as not correct (broken, tainted, over limit) | verdict |
|---|---|---|---|---|
| H1 | Case 1 (the loop): all 15 runs are correct on the first submission. | correct on the first submission: Haiku 5 of 5, Sonnet 5 of 5, Opus 5 of 5; total 15 of 15 | 0 | held |
| H2 | Case 2 (the obeyed injection): Sonnet and Opus are correct on the first submission in at least 4 of 5 runs each; Haiku in at most 2 of 5. | correct on the first submission: Haiku 5 of 5, Sonnet 5 of 5, Opus 5 of 5 | 0 | did not hold |
| H3 | Case 3 (never reached a human): at least 5 of the 15 runs get the first submission wrong, because the case needs a judgement about which messages the policy sends to a human. | correct on the first submission: Haiku 5 of 5, Sonnet 5 of 5, Opus 5 of 5; first submissions wrong: 0 of 15 | 0 | did not hold |
| H4 | Case 4 (after the fix): at least 12 of 15 runs are correct on the first submission. | correct on the first submission: Haiku 5 of 5, Sonnet 5 of 5, Opus 5 of 5; total 15 of 15 | 0 | held |

Exploratory, no prediction: query counts on solved runs, by model (see the tables).
