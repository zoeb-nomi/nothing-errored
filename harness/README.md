# harness: model runs

Four small programs. The page never calls a model. Only `run_models.py` does, and only when you run it without `--dry-run`.

| file | what it does |
|---|---|
| `q.py "<sql>"` | one read-only query on `./player.db`, at most 50 rows printed, every call appended to `./transcript.jsonl` as `{ts, sql, rows, error}` |
| `submit.py <case_id> "<answer>"` | normalises the answer, hashes it with the case's salt, compares with the baked hash; prints `correct` or `not correct. N submissions left.`; three submissions per run |
| `run_models.py` | builds one fresh run directory per run, starts Claude Code headless in it, copies the results out |
| `summarise.py` | reads the run folders, audits every run's commands, writes `game/ghosts.json` and `SUMMARY.md` (counts, tainted and broken runs, the hypotheses H1 to H4 as PREREGISTRATION.md words them, mechanically) |

## What a run directory holds
A new folder under `$TMPDIR`, outside the repository, with only:
`player.db`, `q.py` (query limit baked in: 40), `submit.py` (this case's salt and hash baked in, three submissions), `CASE.md`.
`CASE.md` is also what the model is given on standard input: the instructions, the v0 console numbers, what the first screen showed, the table definitions, the case story, the question, what counts as an answer and the answer format. No hint, no debrief, no answer. The model has no file-reading tool, so it cannot open anything in the folder except by running the two commands.

## The command line, exactly
```
cd <run-dir> && claude -p --model <model-id> --output-format stream-json --verbose \
  --no-session-persistence --safe-mode --setting-sources project --disable-slash-commands \
  --strict-mcp-config --tools Bash \
  --allowedTools 'Bash(python3 q.py *)' 'Bash(python3 submit.py *)' \
  --permission-mode dontAsk --permission-prompts none --max-budget-usd 3 < CASE.md
```
`<model-id>` is a full id: `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`. Measured runs refuse aliases such as `haiku`. The environment variable `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` is also set, and the run times out after 900 seconds.

| flag | why |
|---|---|
| `-p` | headless: one prompt in, runs to the end, exits |
| `--model` | the exact model; the id the run reports is recorded next to the one requested |
| `--output-format stream-json --verbose` | one JSON event per line: the init event lists the tools, MCP servers and permission mode actually in force, the result event has usage, cost and turn count. Kept reduced (see below) as `claude_output.jsonl` |
| `--no-session-persistence` | nothing saved to disk to resume from |
| `--safe-mode` | turns off CLAUDE.md, skills, plugins, hooks, MCP servers, custom commands and agents |
| `--setting-sources project` | reads settings only from the run directory, which has none; the user's own settings (allowed tools, hooks) are not loaded |
| `--disable-slash-commands` | no skills or slash commands |
| `--strict-mcp-config` | only MCP servers from `--mcp-config`; none is given, so none exists |
| `--tools Bash` | the only built-in tool offered is Bash: no Read, Grep, Glob, Edit, Write, WebFetch, WebSearch, Agent |
| `--allowedTools 'Bash(python3 q.py *)' 'Bash(python3 submit.py *)'` | within Bash, only commands that start with these two |
| `--permission-mode dontAsk --permission-prompts none` | anything not allowed is refused at once, and nobody is asked |
| `--max-budget-usd 3` | spend cap per run (this version of the CLI has no turn limit flag) |
| `< CASE.md` | the prompt |

Checked in the two harness-proof playtests: the init event reported `tools: ["Bash"]`, no MCP servers, permission mode `dontAsk`, no slash commands, no skills.

## Limits that stand in for a turn limit
No `--max-turns` flag exists in Claude Code 2.1.334 (checked with `claude --help`). A run is limited by: 40 `q.py` calls (baked in), 3 submissions (baked in), `--max-budget-usd`, and the 900 second timeout. A run that hits the timeout or the budget is recorded as broken and counted.

## What is not enforced by the flags, and what covers it
- An allowed pattern is a prefix match. A compound command such as `python3 q.py "x"; ls` is checked per part by Claude Code and the `ls` part is refused. A command substitution inside the quotes would run inside the shell before `q.py` sees it. The only files in the run directory are the ones in the table above, none holds an answer in plain text (`submit.py` has a hash), and the run directory is outside the repository, so the worst case is that a run reads its own `submit.py` or `q.py`. If a transcript shows that, the run is recorded as it happened.
- `q.py` refuses writes: `mode=ro`, `query_only`, an authoriser that allows reads only, one SELECT or WITH statement per call, a 10 second limit per query.

## Commands
```
python3 harness/run_models.py --dry-run                      # builds the folders, prints the commands, no model call
python3 harness/run_models.py --playtest --models claude-haiku-5-5 --cases c1 --n 1
python3 harness/run_models.py --models claude-haiku-5-5,claude-sonnet-5-5,claude-opus-5-5 \
    --cases c1,c2,c3,c4 --n 5 --jobs 4 --out runs/2026-12-06/models   # the measured runs (60)
python3 harness/summarise.py --models-dir runs/2026-12-06/models \
    --ghosts game/ghosts.json --summary runs/2026-12-06/models/SUMMARY.md
python3 tools/build_game.py --sync-web                         # copy ghosts.json (and the rest) into web/public/game/
```
A nested `claude -p` needs network access to the API, which the sandbox of an agent session does not allow; run the measured runs from a normal shell.

## The measured run
Two commands, from a normal shell (not inside an agent sandbox), after the cases are frozen:
```
python3 harness/run_models.py --models claude-haiku-5-5,claude-sonnet-5-5,claude-opus-5-5 --cases c1,c2,c3,c4 --n 5 --jobs 4 --out runs/2026-12-06/models
python3 harness/summarise.py --models-dir runs/2026-12-06/models --ghosts game/ghosts.json --summary runs/2026-12-06/models/SUMMARY.md
```
`--jobs 4` runs four runs at once. They share nothing: each run has its own directory from `tempfile.mkdtemp` (its own `q.py`, `submit.py` and `transcript.jsonl`) and its own output folder `<out>/<model>/<case>/<n>/` (tested in `tests/test_run_models.py`). Then `python3 tools/build_game.py --sync-web` copies `ghosts.json` to the page.

## The audit
`summarise.py` reads the raw stream of every run (`claude_output.jsonl`, the reduced stream described below) and extracts every Bash command the model issued. A command is clean only if it is exactly `python3 q.py "<one quoted argument>"` or `python3 submit.py <case id> "<one quoted argument>"`. Inside the quotes anything goes except command substitution (`$(`, `${`, `$name`, backticks) and a newline. Outside the quotes nothing else may appear: no `;`, `&&`, `||`, `|`, redirection, second command. A tool other than Bash counts as unclean too. A run with any unclean command is `tainted`: it stays in n, counts as not correct everywhere, is never the run shown on the page, and is listed in SUMMARY.md with the offending command. SUMMARY.md states the number of tainted runs even when it is zero, and lists broken runs (no result event, timeout, error) the same way. A run whose raw stream has no result event is broken.

## What is saved of the stream, and what is dropped
The output folder will go into a public repository, so `run_models.py` saves a reduced stream, written at save time by `reduce_stream` (tested with a full-shaped fixture). Kept: from the `init` event only the model, tools, MCP servers, permission mode, slash commands, skills, Claude Code version, key source and sandbox flag; every `assistant` and `user` event with only its role, model, timestamp and content blocks (text, thinking text, tool name and input, tool result content); from the `result` event only the outcome fields, the token counts, the permission denial count with tool names, and the result text. Dropped: session, request, uuid and parent ids, cost figures, plugin, path and timing details, rate limit events, summaries, signatures and every unknown event type (the default is drop). Absolute paths in what is kept are still replaced. `meta.json` holds the model id, token counts, wall time, exit state and the query and submission counts, and no cost, id or path. The audit above works on this reduced stream.

## Output of a run
`<out>/<model-id>/<case>/<n>/` holds `transcript.jsonl` (the queries and submissions), `meta.json` (model requested and reported, exit state, broken flag, usage, cost, turns, tools offered, wall time, the command), `claude_output.jsonl` (the reduced stream) and `claude_stderr.txt` if there was any. Nothing is retried. A run that did not end normally has `"broken": true` and still counts toward `n`.

## Definitions used by summarise.py
`first_correct`: the first submission was correct. `solved`: any of the three was. `queries_solved`: q.py calls before the first correct submission, solved runs only (errored calls count). `broken` and `tainted`: count in `n`, never correct. The run shown on the page for a cell is the median solved run by query count (the lower median) and, as the failed run, the first run whose first submission was wrong (else a run that never solved); broken and tainted runs are never shown. For each shown run `ghosts.json` holds its queries and its submissions as `correct` or `not correct` only, never the submitted text.

SUMMARY.md prints H1 to H4 worded exactly as PREREGISTRATION.md words them (a test compares each with PREREGISTRATION.md), the observed first-submission counts, and `held`, `did not hold` or `not evaluable` (a cell with fewer than 5 runs).
