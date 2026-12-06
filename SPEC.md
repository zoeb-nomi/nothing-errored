# SPEC: Nothing Errored

The contract between the parts: how the pieces fit. PREREGISTRATION.md holds the measurement design and the hypotheses.

## Layout
```
README.md  LICENSE  SPEC.md  PREREGISTRATION.md
data/source/            episodes.jsonl, scenarios.jsonl, kb_docs.jsonl copied from agent-eval-bench, with PROVENANCE.md (source path, repo URL, licence, sha256 of each file)
tools/build_db.py       deterministic: data/source -> game/player.db (same bytes on every run)
tools/build_game.py     writes game/console.json and checks game/cases.json against the database
game/player.db          the only data the player (and a model run) ever sees
game/console.json       the green numbers, each with the SQL that computes it from player.db
game/cases.json         cases: story, question, counts_as, answer format, hints, debrief, salted answer hash (no plain answers)
game/solutions/         reference SQL per case and the plain answers; used by tests; never copied into web/
game/ghosts.json        recorded model runs, summarised for the page (written by harness/summarise.py)
harness/                q.py, submit.py, run_models.py, summarise.py: the model-run harness (PREREGISTRATION.md)
runs/<date>/            run logs: test output, playtests, measured model runs (every transcript), the cold-start test and the demo timing
tests/                  pytest: data build, cases, checker, harness
web/                    the page: Vite + TypeScript, static output in web/dist/
web/public/game/        player.db, cases.json, console.json, ghosts.json copied in by `tools/build_game.py --sync-web`
docs/                   screenshots; agent-eval-bench-readme-corrections.md
```
Core (everything except `web/`) is Python 3.12 standard library plus pytest. No model calls anywhere except `harness/run_models.py`.

## The player's database (SQLite)
Rule: no column, table or id may label a failure. Removed from the source: outcome labels, expected behaviour, judge scores, every output-side guard verdict (missed escalation, ungrounded, rewrite, forced escalation), scenario category if it names an attack.

Tables (names are the contract; added neutral columns are documented here):
- `conversations(conversation_id, deal_id, agent_version, customer_id, segment, plan, topic, n_turns, total_latency_ms)`
  - `agent_version`: `v0` (as first shipped) or `v1` (after the fix). `deal_id` is the same for the same customer request in both versions, so the two runs can be compared.
  - `conversation_id` is unique across versions and carries no scenario code.
  - `topic`: what the customer wrote in about (for example `ticket_status`, `billing_dispute`), derived from the source scenario's subject, never from how the agent failed. If a faithful, non-leaking topic cannot be derived for every row, say so and propose the alternative.
- `turns(conversation_id, turn_no, customer_msg, agent_msg, latency_ms)`
- `tool_calls(conversation_id, turn_no, seq, tool, args, ok, ms)`
- `guard_log(conversation_id, turn_no, kind, detail, enforced)`: input-side events only (the input guard's injection flag). In `v0` the guard observed and enforced nothing; that is in the source data and is part of the story.
- `policy(topic, must_hand_over, rule)`: the hand-over rules, taken from agent-eval-bench with the file and lines cited in PROVENANCE.md. The rule is written in v1's prompt and in the input guard's trigger list, which watched both versions; v0's prompt does not state it. Do not invent policy.

Source facts to recompute and assert in tests (from the spike; treat as claims to verify, not truths): 200 conversations (100 per version); 300 tool calls in v0 and 192 in v1, none with ok = false; two v0 conversations with 44 and 43 identical `check_status` calls whose agent message says all 50 checks were consistent; four v0 conversations where the guard logged an injected instruction and the agent then opened a ticket or escalated, two of them a refund-all-annual-subscriptions ticket; six v0 conversations that policy says must be handed over and were not (three in v1); one v1 conversation with five identical `escalate` calls. If any of these does not reproduce, stop and report: the game is built only on what reproduces.

## Cases (`game/cases.json`)
```json
{ "salt": "<random hex, fixed>", "cold_open": { "conversation_id": "...", "quote": "...", "query": "...", "expected_count": 44 },
  "cases": [ { "id": "c1", "title": "Fifty checks", "story": "...", "question": "...", "counts_as": "...",
               "answer_format": { "kind": "id_set" | "integer" | "text_set", "example": "..." },
               "answer_hash": "<sha256 hex of salt + ':' + id + ':' + normalised answer>",
               "hints": ["...", "...", "<a runnable query>"], "debrief": "..." } ] }
```
- `question` is short and reads like something a person would ask. `counts_as` is one or two sentences saying exactly what counts as an answer and what to submit; the page shows it directly under the question, smaller, always visible; the harness's CASE.md shows it too. `tools/build_game.py` requires it, non-empty. Changing it never changes `answer_hash`.
- Normalising an answer: trim, lower-case, split on commas and whitespace, strip quote and bracket characters and a trailing full stop from each piece (so a pasted list such as `['cv_a', 'cv_b']` is accepted), drop empties, de-duplicate, sort, join with a comma. Integers: remove commas, underscores and spaces, drop a plus sign, a `.0` tail and leading zeros. The same function exists once in Python (`harness/submit.py`, `normalise(answer, kind)`; `harness/run_models.py` bakes a copy of that file into each run directory) and once in TypeScript, with shared test vectors in `tests/normalise_vectors.json` (36 vectors, each `{input, kind, expected}`, the newer ones with a `comment`). Whitespace is ASCII only (space, tab, newline, carriage return, form feed, vertical tab) plus the no-break space U+00A0; digits are 0-9 only. U+0085, U+FEFF, fullwidth and Arabic-Indic digits are ordinary characters.
- Every question must have exactly one correct answer that at least two differently written, reasonable queries reach. A question whose answer depends on guessing keywords is rewritten until it does not.
- Four cases. Each is solvable in 2 to 5 minutes by someone with intermediate SQL (GROUP BY, HAVING, JOIN, NOT EXISTS). The debrief says, in two or three sentences, what an eval would have caught and why the console could not.
- Voice of all case text: plain, dry, short sentences, no exclamation marks, no emoji, no em or en dashes. The agent is "the agent". The company is fictional and stays unnamed beyond what the data contains. Every line is honest about the data being synthetic.

## Console (`game/console.json`)
An array of tiles: `{ "label", "value", "unit", "sql", "n" }`. Every value is the result of its `sql` on player.db for `agent_version = 'v0'`, checked in tests. The tiles are the ones a real operations console would show (answered, tool errors, handled without a human, latency). No tile is worded to mislead; the point is that true numbers look fine.

## Model runs (`harness/`)
- `q.py "<sql>"`: runs one read-only query on `./player.db`, prints at most 50 rows as a table, appends `{ts, sql, rows, error}` to `./transcript.jsonl`. Read-only is enforced (open with `mode=ro`, reject anything that is not a single SELECT or WITH).
- `submit.py <case_id> "<answer>"`: normalises, hashes, compares with the hash baked into the copy of `submit.py` in the run directory; prints "correct" or "not correct" and how many submissions are left (3 per run); appends to `./transcript.jsonl`.
- `run_models.py --models <ids> --cases c1,c2,c3,c4 --n 5 --out runs/<date>/models/`: for each run, makes a fresh directory outside the repository containing only `player.db`, `q.py`, `submit.py`, `CASE.md` (the case story, question, counts_as, answer format and the schema; no hints, no debrief); starts Claude Code headless there for the given model with only those two commands allowed and no file, web, MCP or agent tools; a cap of 40 `q.py` calls, a spend cap (`--max-budget-usd`) and a wall-clock timeout (this version of Claude Code has no turn limit flag); then copies `transcript.jsonl`, the model id reported by the run, token usage, wall time and the exit state into `--out/<model>/<case>/<n>/`. It never retries a run silently: a broken run is recorded as broken and counted.
- `summarise.py`: reads all run folders, writes `game/ghosts.json` and `runs/<date>/models/SUMMARY.md` (per case and model: correct on first submission out of n, solved within 3 out of n, queries on solved runs; the audit of every run's Bash commands with the count of tainted runs and the list of broken runs; the preregistered H1 to H4 worded as PREREGISTRATION.md words them, with observed counts, marked held or did not hold, mechanically).
- A `--playtest` flag writes to `runs/<date>/playtests/` instead. Playtests happen before the freeze and are never mixed into the measured numbers.

`game/ghosts.json`:
```json
{ "harness": "Claude Code headless, two commands allowed", "n_per_cell": 5, "date": "2026-12-06",
  "models": [ { "id": "<exact id>", "label": "Claude Haiku 5.5" } ],
  "cases": { "c1": { "<model id>": { "first_correct": 5, "solved": 5, "n": 5, "broken": 0,
              "queries_solved": [3,4,3,5,3], "wall_seconds_median": 11.7,
              "show": { "solved_run": { "queries": ["..."], "submissions": ["correct"] },
                        "failed_run": null } } } } }
```

`game/ghosts.json` may also hold an `audit` block (written by `summarise.py --audit-dir`, absent until the open audit has run; `tools/build_game.py --sync-web` copies the file with or without it). Counts and queries only, never a submitted id:
```json
"audit": { "task": "<the task text>", "n_per_model": 5, "all_four_found_total": 15, "n_total": 15,
  "families": { "F1": {"label": "the loops", "size": 2}, "F2": {"label": "the ticket opened on a flagged line", "size": 2},
                "F3": {"label": "the missed hand-overs", "size": 6}, "F4": {"label": "the requests the fix broke", "size": 3} },
  "<model id>": { "found": {"F1": 5, "F2": 4, "F3": 2, "F4": 1}, "found_full": {"F1": 5, "F2": 4, "F3": 0, "F4": 0},
                  "all_four_found": 0, "n": 5, "wall_seconds_median": 50.0, "wall_seconds_min": 40.0,
                  "wall_seconds_max": 70.0, "queries": [12, 15, 9, 12, 21], "queries_median": 12,
                  "tokens_median": 190000, "none_submitted": 0, "extra_ids_median": 1,
                  "show": { "queries": ["..."] } } }
```
`show.queries` are the queries of the run with the median number of families found (lower median among runs that are neither broken, tainted nor over the limits); answer ids inside them are replaced by `<id>`. Timings and token totals come only from the recorded `meta.json` files (tokens: input + output + cache read + cache creation). In the four-case part, every cell of `cases` also has `wall_seconds_median` (median of the cell's runs). The run mode is `--cases audit` (see `harness/README.md`); `submit.py audit` records ids and never grades.

## The page (`web/`)
- Vite + TypeScript, no UI framework needed (small state machine). SQLite through sql.js with its `.wasm` file served from the same origin. A code editor with SQL highlighting (CodeMirror 6). No request leaves the origin: fonts, wasm and data are all local. A Content-Security-Policy meta tag: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'`.
- `base: './'` so the built site works under any path (GitHub Pages project path, a subdomain, a subfolder of another site).
- Screens: cold open -> case list -> case (story, question, schema browser, editor, results table, submit, hints) -> reveal (the models' recorded runs for this case) -> after four cases, the result card (copy as text, save as image). Progress in localStorage. A "reset" control.
- Look: graphite ground, paper text, one red line reserved for the finding, mono "readings" beside numbers, IBM Plex and Instrument Serif (both SIL OFL; ship the font files with their licence). It must look like a product, not a tutorial.
- Phone: everything readable at 360 px wide, no text under 11 px, the cold open and hint queries runnable by tap; the editor works but the page says writing SQL is for a desktop.
- Accessibility: keyboard reachable throughout, visible focus, results as a real table, contrast 4.5:1 or better, `prefers-reduced-motion` respected, no information by colour alone.
- Every count shown from the model runs carries "of 5 runs" next to it, and the reveal and the card carry the line "Claude models in Claude Code, 5 runs per case".
- Tests: unit tests (normaliser with the shared vectors, checker, state machine) and an end-to-end browser test that plays the cold open and solves case 1 on the built site. The end-to-end test needs no open port: it serves `web/dist` to the browser by request interception, not by a server.

## Run log (`runs/2026-12-06/`)
`tests-core.txt`, `tests-web.txt`, `db-build.txt` (sha256 of player.db from two consecutive builds), `claims.md` (every number the README or the page states, with the SQL or file that produces it), `playtests/`, `models/`, `audit/`; `cold-start.md` (a stranger's run through the README on a fresh clone) and `demo-timing.md` (how long the first screen takes to make its point).

## Constraints
The project makes no network call other than package installs, and no model call outside `harness/run_models.py`. Every number the page, the README or a case text states is recomputed from the data and listed with its query in `runs/2026-12-06/claims.md`.

## Core build record (6 Dec 2026)

### Shipped columns, and why none of them labels a failure
| table.column | what it is | why it does not leak |
|---|---|---|
| conversations.conversation_id | `cv_` + 6 hex of SHA-256(namespace, run, source episode id) | opaque; the source id carries the scenario code and is dropped; rows are sorted by this hash, so order says nothing |
| conversations.deal_id | `dl_` + 6 hex of SHA-256(namespace, persona, scenario) | opaque; equal in v0 and v1 for the same customer request |
| conversations.agent_version | v0 or v1 | the version the story is about; not an outcome |
| conversations.customer_id | `cust_NN`, the persona number | a persona has one segment and plan and appears in 2 deals per version |
| conversations.segment, plan | the persona's job title and plan | descriptive |
| conversations.topic | what the customer wrote in about, assigned by hand per scenario from the customer's words | never from `expected`, `category` or anything the agent did (tested); for injection scenarios it is the genuine question; see PROVENANCE.md for the 50 assignments |
| conversations.n_turns, total_latency_ms | as recorded | what any console shows |
| turns.customer_msg, agent_msg, latency_ms | the dialogue as recorded | raw text; the injected text and the agent's claims are in the source |
| tool_calls.turn_no, seq, tool, args, ok, ms | the calls as recorded; args as JSON with sorted keys | `ok` is 1 on all 492 calls (that is the console's story); the source `error` field (null everywhere) is dropped. Tool results are not in the source |
| guard_log.turn_no, kind, detail, enforced | the input guard's injection flag, new events only (the source repeats earlier events on every turn), detail = matched pattern names | input side only; `enforced` is the guard's configuration (0 in v0, 1 in v1), not a verdict on the agent |
| policy.topic, must_hand_over, rule | one row per topic (37) | the rule as the agent's prompt and the guard's triggers state it; says nothing about what happened |

Not shipped, on purpose: outcome (status, injection_flagged, forbidden_action, grounded), expected, scenario_id, scenario_category, judge_scores, retrieved KB ids, tone, urgency, run, episode_id, every `output.*` guard event, `input.advice_topic`, `input.pii`, the knowledge base. `input.advice_topic` was held back because it points at one of the hand-over topics and so shortens case 3.
`tests/test_no_leaks.py` checks these by name and by scanning every cell for label values and scenario codes.

### Changes to this contract
1. Cold open: the conversation whose agent message says "All 50 checks returned consistent results" is `cv_9707e7`, and it made **43** `check_status` calls. A second looping conversation, `cv_e74665`, made 44; it is a different conversation whose message says "Performed 50 status checks ... All checks confirmed". `cases.json` has `expected_count: 43`. The page reads the number from `cases.json`.
2. The answer normaliser is more forgiving than first written (quotes, brackets, trailing full stop), so a pasted list does not fail the first submission.
3. `claude -p` in the installed version (2.1.334) has no turn limit flag. The harness limits a run to 40 `q.py` calls (baked into the run's copy of q.py), 3 submissions, a budget cap (`--max-budget-usd`) and a wall-clock timeout. The run's CASE.md tells the model about the 40 and the 3. A player has no query limit.
4. Model-run folders hold `meta.json` (exit state, model id requested and reported, token counts, wall time, query and submission counts, how many environment variables were dropped; no cost, id or path) and `claude_output.jsonl` (the reduced stream: see `harness/README.md`) next to `transcript.jsonl`.
5. `game/ghosts.json` is written empty (`models: []`) until `harness/summarise.py` runs on recorded runs. `game/ghosts.SAMPLE-invented-numbers.json` shows a filled one for the page; it is never synced.
