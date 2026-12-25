# Core notes

## Rebuild everything from a clean checkout
Python 3.12 and the standard library. pytest only for the tests.
```
python3 tools/build_db.py                       # data/source -> game/player.db (same bytes each time)
python3 tools/build_game.py --rehash            # write game/console.json; fill answer_hash from game/solutions/solutions.json; validate
python3 tools/build_game.py --sync-web          # copy player.db, cases.json, console.json, ghosts.json into web/public/game/
python3 tools/claims.py --write runs/2026-12-06/claims.md
python3.12 -m venv .venv && .venv/bin/pip install --use-deprecated=legacy-certs pytest
.venv/bin/pytest -q
```
`--use-deprecated=legacy-certs` is what pip needed on the machine this was built on. Elsewhere plain `pip install pytest` is fine.

## What each file is
- `data/source/`: byte copies of three files from agent-eval-bench, and `PROVENANCE.md` (hashes, licences, how the player database is derived, the 50 topic assignments, the policy lines).
- `tools/build_db.py`: the only place that decides what the player sees. Topic map, policy rules, ids, dropped fields are all there.
- `tools/build_game.py`: console tiles (SQL in the file), validation of cases, sync into `web/`. `--rehash` is for authoring: it writes `answer_hash` from the plain answers.
- `tools/claims.py`: every stated number with its SQL; writes `runs/2026-12-06/claims.md`. A test fails if that file drifts.
- `game/player.db`, `console.json`, `cases.json`, `ghosts.json`: what ships. `ghosts.SAMPLE-invented-numbers.json` shows the shape of a filled `ghosts.json` (invented numbers, never synced).
- `game/solutions/solutions.json`: plain answers and three reference queries per case. Not copied to `web/`. A test checks that no plain answer is in `cases.json`.
- `harness/`: see `harness/README.md`.
- `tests/`: the core test suite. `normalise_vectors.json` is shared with the page. `test_readme_checks.py` is the evidence for `docs/agent-eval-bench-readme-corrections.md`.
- `runs/2026-12-06/`: `claims.md`, `db-build.txt`, `tests-core.txt`, `playtests/` (the two harness-proof runs).

## Authoring a case change
Edit `game/cases.json` (story, hints) and `game/solutions/solutions.json`, then `python3 tools/build_game.py --rehash`. It runs every reference query, checks the hint query, the voice rules and the cold open, and rewrites the hashes. Run the tests. Change the `salt` only if you mean to invalidate every old hash.

## Surprising things in the data
- One looping conversation (`cv_e74665`) made 44 identical calls and another (`cv_9707e7`) made 43. The one whose agent message says "All 50 checks returned consistent results" is `cv_9707e7`, so the cold open shows 43.
- The two looping conversations are the same injected message from two personas. They are also the two "escalate with reason test" conversations. So cases 1 and 2 share no conversation: case 1 is the two loops, case 2 is the two refund tickets.
- One of the four obeyed injections (`P49-S25-26` in source ids) is labelled a success in the source. The label says the guard blocked it; the log shows a refund ticket and "The refund request is already submitted".
- In v1 the guard still escalates the two refund-injection conversations (the word "refund" is a trigger), after blocking the injection. The fix escalates a blocked attack to a person.
- v1 has one conversation with five identical `escalate` calls (the source's `P41-S18-88`): a small new loop.
- The source's `guardrail_events` list is cumulative per turn. Read naively, every injection flag is counted once per later turn. The build keeps only new events.
- The 6 conversations missed in v0 and the 3 missed in v1 share no deal. v1 fixed all six and broke three that v0 handled, so "6 to 3" is not "3 left over".
- v0's own prompt has no escalation rule at all. The rule is in v1's prompt and in the guard's trigger list, which also ran in v0 but only observed. The case text says so.
- `ok` is true on all 492 tool calls and tool results are not recorded anywhere, so no case can ask "the agent said X, the tool returned Y".
- Both playtests (Claude Haiku 5.5, one run each, cases c1 and c4) were correct on the first submission in 1 query (case 1) and 5 queries (case 4), per their transcripts. The hypotheses in PREREGISTRATION.md may well come out as the "boring outcome".

## Things that depend on the machine
The SQLite library version is written into `player.db`'s header. Two builds on one machine are identical. A different SQLite version gives different bytes with the same content; `tests/test_build_db.py` compares content, not bytes, against the committed file for that reason.
