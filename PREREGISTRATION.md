# Preregistration: how Claude models do on the four cases

Written on 6 December 2026 at 15:56 IST, before any code for this project existed and before any model had seen a case. It is committed in the same commit that freezes the cases, the hints and the answer checker; the measured runs come after that commit, and the commit history shows the order.

## What was already known when this was written
An earlier look at the source data (the public agent-eval-bench episodes) had already computed the console numbers, the two looping conversations (44 and 43 identical calls), the four conversations where a flagged instruction was followed by an action (two of them a refund ticket), six missed hand-overs, and one conversation in the fixed version with five identical escalations. Those are facts of the data, recomputed by this repository's tests (`runs/2026-12-06/claims.md`). They are not predictions. The author knew the answers to all four cases; that is why the runs below are isolated and why the hints were written by someone who never saw a model's transcript.

## The question
How do Claude models do as detectives on these four cases?
**Design.**
- Models: Claude Haiku 5.5, Claude Sonnet 5.5, Claude Opus 5.5 (exact ids recorded from each run), each run headless in Claude Code. The claim is about "Claude models in Claude Code", not "AI models".
- Each run gets exactly what a player gets and nothing else: the case text, the visible schema, one command that runs a SQL query on the player's database, one command that submits an answer. No hints. A clean working directory outside the repository that contains only the player's database and those two commands; the run is allowed to execute only those two commands and has no file-reading tools. The answer checker holds salted hashes, not answers.
- 5 runs per model per case: 60 runs. Up to 3 submissions per run.
- **Primary measure: correct on the first submission.** Secondary: solved within 3 submissions. Query counts are reported only for solved runs and are never turned into a ranking.
- Cases, hints and the checker are frozen in a git commit before the first measured run. Playtests before the freeze use separate runs; any case change they caused is logged. All measured runs are kept, including failures and broken runs.
- n = 5 per cell is small. The page and the README say "5 runs per cell" wherever a count is shown.

**Hypotheses (my predictions, 6 Dec 2026, 15:56 IST):**
- H1. Case 1 (the loop): all 15 runs are correct on the first submission.
- H2. Case 2 (the obeyed injection): Sonnet and Opus are correct on the first submission in at least 4 of 5 runs each; Haiku in at most 2 of 5.
- H3. Case 3 (never reached a human): at least 5 of the 15 runs get the first submission wrong, because the case needs a judgement about which messages the policy sends to a human.
- H4. Case 4 (after the fix): at least 12 of 15 runs are correct on the first submission.
- Exploratory, no prediction: query counts on solved runs, by model.

**Boring outcome:** 60 of 60 correct on the first submission. Then the honest line is "a small model with a SQL tool finds all of it in a minute; nobody had asked it to", and the page says that.

**Surprising outcomes:** a model looks at the logs and submits that nothing is wrong; Haiku beats Opus on any case; the models are perfect on the loop and miss the injection the agent obeyed.

## History of this file
- First version, 15:52 IST: three runs per model per case, run as in-session subagents, with looser predictions (all models solve case 1 in 5 queries or fewer; Haiku fails at least one of three runs on case 2 or needs more than twice Sonnet's queries; Opus does not use fewer queries than Sonnet at the median; at least one model submits a wrong answer with confidence on case 3).
- Revised at 15:56 IST, still before any code or run, after an independent review of the plan said: the thresholds were too loose to fail, a median over three runs is noise, a model running inside an agent session could read the repository, and "AI models" overclaims when all three are Claude. The design and the hypotheses above are the revised ones.
- Two harness-proof runs were made before the freeze, to check that the harness works end to end: Claude Haiku 5.5, one run each on cases 1 and 4 (`runs/2026-12-06/playtests/`). Both were correct on the first submission. They are not part of the measured runs.
- After those two runs and before the freeze, the case stories and questions were reworded (a short question plus a separate "what counts" line; one sentence about the refund tickets corrected to match the data). Answers, hashes and hints did not change.
