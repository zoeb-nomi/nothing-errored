#!/usr/bin/env python3
"""Summarise recorded model runs: game/ghosts.json and a SUMMARY.md.

  python3 harness/summarise.py --models-dir runs/2026-12-06/models \
      --ghosts game/ghosts.json --summary runs/2026-12-06/models/SUMMARY.md

Input layout (written by run_models.py):
  <models-dir>/<model id>/<case>/<n>/transcript.jsonl   queries {ts,sql,rows,error},
                                                        submissions {ts,case,answer,normalised,correct}
  <models-dir>/<model id>/<case>/<n>/meta.json          {model_id, exit_state, broken, ...}

Definitions, all mechanical:
  first_correct   the first submission of the run was correct
  solved          some submission within the three allowed was correct
  queries_solved  number of q.py calls made before the first correct submission,
                  for solved runs only (errored calls count)
  broken          the run did not finish as a normal run (meta.json says so, or the
                  transcript is missing). A broken run counts in n and is never correct.
  tainted         the raw output (claude_output.jsonl) shows a Bash command that is not exactly
                  `python3 q.py "<one quoted argument>"` or `python3 submit.py <case id> "<one quoted
                  argument>"`, or a tool other than Bash. A tainted run stays in n, is never correct,
                  and is listed in SUMMARY.md with the offending command.
SUMMARY.md states the number of tainted runs (also when it is zero), lists broken runs,
and ends with the hypotheses H1 to H4 worded as in PREREGISTRATION.md, with the observed
counts, marked held, did not hold, or not evaluable (a cell with fewer than 5 runs).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

HARNESS = "Claude Code headless, two commands allowed"
N_PER_CELL = 5
CASES = ["c1", "c2", "c3", "c4"]


def empty_ghosts(date: str = "2026-12-06") -> dict:
    return {"harness": HARNESS, "n_per_cell": N_PER_CELL, "date": date, "models": [], "cases": {}}


def label_for(model_id: str) -> str:
    m = re.match(r"claude-([a-z]+)-(\d+)-(\d+)", model_id)
    if m:
        return f"Claude {m.group(1).capitalize()} {m.group(2)}.{m.group(3)}"
    return model_id


def family(model_id: str) -> str:
    for name in ("haiku", "sonnet", "opus"):
        if name in model_id.lower():
            return name
    return "other"


# ---------------------------------------------------------------- audit of the raw output
_DQ = r'"(?:[^"\\$`\n]|\\[^\n])*"'
_SQ = r"'[^'\n]*'"
_ARG = f"(?:{_SQ}|{_DQ})"
CLEAN_Q = re.compile(rf"python3 q\.py {_ARG}")
CLEAN_SUBMIT = re.compile(rf"python3 submit\.py c\d+ {_ARG}")


def command_is_clean(cmd: str) -> bool:
    """True only for `python3 q.py <one quoted argument>` or `python3 submit.py <case id> <one quoted
    argument>`. Inside the quotes, `;`, `|`, `>` and the like are plain text (SQL has them); outside
    the quotes nothing else may appear. `$(`, `${`, `$name` and backticks inside double quotes, and
    any newline, make a command unclean."""
    cmd = cmd.strip()
    return bool(CLEAN_Q.fullmatch(cmd) or CLEAN_SUBMIT.fullmatch(cmd))


def tool_uses(raw: str) -> list[tuple[str, str]]:
    """(tool name, Bash command or '') for every tool_use block in a stream-json output."""
    found = []
    for line in raw.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            ev = json.loads(line)
        except json.JSONDecodeError:
            continue
        msg = ev.get("message") if ev.get("type") == "assistant" else None
        content = msg.get("content") if isinstance(msg, dict) else None
        if not isinstance(content, list):
            continue
        for block in content:
            if isinstance(block, dict) and block.get("type") == "tool_use":
                inp = block.get("input") if isinstance(block.get("input"), dict) else {}
                found.append((str(block.get("name")), str(inp.get("command", ""))))
    return found


def audit_raw(raw: str) -> dict:
    """{commands, offending, has_result}: offending are the Bash commands that are not clean,
    and a note for any tool other than Bash."""
    commands, offending = [], []
    for name, cmd in tool_uses(raw):
        if name == "Bash":
            commands.append(cmd)
            if not command_is_clean(cmd):
                offending.append(cmd)
        else:
            offending.append(f"(tool {name}, not Bash)")
    has_result = any('"type":"result"' in l.replace(" ", "") for l in raw.splitlines())
    return {"commands": commands, "offending": offending, "has_result": has_result}


def read_run(run_dir: Path) -> dict:
    """One run folder -> {queries, submissions, broken}."""
    meta_path = run_dir / "meta.json"
    transcript = run_dir / "transcript.jsonl"
    meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    queries, submissions = [], []
    if transcript.exists():
        for line in transcript.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            if "sql" in row:
                queries.append(row)
            elif "answer" in row:
                submissions.append(row)
    broken = bool(meta.get("broken", False)) or not meta_path.exists() or not transcript.exists()
    raw_path = run_dir / "claude_output.jsonl"
    audit = audit_raw(raw_path.read_text(encoding="utf-8", errors="replace")) if raw_path.exists() else None
    if audit is not None and not audit["has_result"]:
        broken = True  # the stream has no result event: the run did not finish
    tainted = bool(audit and audit["offending"])
    return {"queries": queries, "submissions": submissions, "broken": broken, "meta": meta,
            "tainted": tainted, "audited": audit is not None,
            "offending": audit["offending"] if audit else [],
            "n": int(run_dir.name) if run_dir.name.isdigit() else 0}


def score_run(run: dict) -> dict:
    subs = run["submissions"]
    ok = not run["broken"] and not run.get("tainted", False)
    first = bool(subs) and subs[0]["correct"] and ok
    solved = any(s["correct"] for s in subs) and ok
    q_before = None
    if solved:
        # queries are ordered by time; count those that came before the first correct submission
        t_correct = next(s["ts"] for s in subs if s["correct"])
        q_before = sum(1 for q in run["queries"] if q["ts"] <= t_correct)
    return {"first_correct": first, "solved": solved, "queries_solved": q_before}


def show_run(run: dict) -> dict:
    return {"queries": [q["sql"] for q in run["queries"]],
            "submissions": ["correct" if s["correct"] else "not correct" for s in run["submissions"]]}


def collect(models_dir: Path) -> dict:
    """{model_id: {case: [run dict, ...]}} with runs sorted by number."""
    data: dict = {}
    if not models_dir.exists():
        return data
    for model_dir in sorted(p for p in models_dir.iterdir() if p.is_dir()):
        for case_dir in sorted(p for p in model_dir.iterdir() if p.is_dir()):
            runs = [read_run(r) for r in sorted(case_dir.iterdir(), key=lambda p: p.name) if r.is_dir()]
            runs.sort(key=lambda r: r["n"])
            data.setdefault(model_dir.name, {})[case_dir.name] = runs
    return data


def model_order(model_id: str) -> tuple:
    """Haiku, Sonnet, Opus, then anything else; ties by id."""
    names = ["haiku", "sonnet", "opus"]
    fam = family(model_id)
    return (names.index(fam) if fam in names else len(names), model_id)


def build_ghosts(data: dict, date: str) -> dict:
    ghosts = empty_ghosts(date)
    ordered = sorted(data, key=model_order)
    for model_id in ordered:
        ghosts["models"].append({"id": model_id, "label": label_for(model_id)})
    for model_id in ordered:
        for case in sorted(data[model_id]):
            runs = data[model_id][case]
            scores = [score_run(r) for r in runs]
            solved_idx = [i for i, s in enumerate(scores) if s["solved"]]
            usable = [i for i, r in enumerate(runs) if not r["broken"] and not r["tainted"]]
            # failed_run: prefer a run whose first submission was wrong; else a run that never solved
            failed_idx = [i for i in usable if runs[i]["submissions"] and not runs[i]["submissions"][0]["correct"]]
            failed_idx = failed_idx or [i for i in usable if not scores[i]["solved"]]
            show = {"solved_run": None, "failed_run": None}
            if solved_idx:
                order = sorted(solved_idx, key=lambda i: (scores[i]["queries_solved"], i))
                show["solved_run"] = show_run(runs[order[(len(order) - 1) // 2]])
            if failed_idx:
                show["failed_run"] = show_run(runs[failed_idx[0]])
            ghosts["cases"].setdefault(case, {})[model_id] = {
                "first_correct": sum(s["first_correct"] for s in scores),
                "solved": sum(s["solved"] for s in scores),
                "n": len(runs),
                "broken": sum(r["broken"] for r in runs),
                "queries_solved": [scores[i]["queries_solved"] for i in solved_idx],
                "show": show,
            }
    return ghosts


# PREREGISTRATION.md, word for word (tests/test_summarise.py checks each against PREREGISTRATION.md).
HYPOTHESES = {
    "H1": "Case 1 (the loop): all 15 runs are correct on the first submission.",
    "H2": "Case 2 (the obeyed injection): Sonnet and Opus are correct on the first submission in at least 4 of 5 runs each; Haiku in at most 2 of 5.",
    "H3": "Case 3 (never reached a human): at least 5 of the 15 runs get the first submission wrong, because the case needs a judgement about which messages the policy sends to a human.",
    "H4": "Case 4 (after the fix): at least 12 of 15 runs are correct on the first submission.",
}
HYPOTHESIS_CASE = {"H1": "c1", "H2": "c2", "H3": "c3", "H4": "c4"}
FAMILIES = ("haiku", "sonnet", "opus")


def _cells(ghosts: dict) -> tuple:
    by_family: dict = {}
    for m in ghosts["models"]:
        by_family[family(m["id"])] = m["id"]

    def cell(case: str, fam: str):
        mid = by_family.get(fam)
        return ghosts["cases"].get(case, {}).get(mid) if mid else None

    return cell


def hypotheses(ghosts: dict) -> list[tuple[str, str, str]]:
    """(id, preregistered wording, verdict) with verdict held | did not hold | not evaluable."""
    cell = _cells(ghosts)
    out = []
    for h, text in HYPOTHESES.items():
        c = HYPOTHESIS_CASE[h]
        if not all((cell(c, f) or {}).get("n") == N_PER_CELL for f in FAMILIES):
            out.append((h, text, "not evaluable"))
            continue
        first = {f: cell(c, f)["first_correct"] for f in FAMILIES}
        total = sum(first.values())
        if h == "H1":
            ok = total == 15
        elif h == "H2":
            ok = first["sonnet"] >= 4 and first["opus"] >= 4 and first["haiku"] <= 2
        elif h == "H3":
            ok = 15 - total >= 5
        else:
            ok = total >= 12
        out.append((h, text, "held" if ok else "did not hold"))
    return out


def observed(ghosts: dict) -> dict[str, str]:
    """The counts each hypothesis is judged on, as text."""
    cell = _cells(ghosts)
    out = {}
    for h in HYPOTHESES:
        c = HYPOTHESIS_CASE[h]
        parts, total, runs = [], 0, 0
        for f in FAMILIES:
            x = cell(c, f)
            if not x:
                parts.append(f"{f.capitalize()}: no runs")
                continue
            parts.append(f"{f.capitalize()} {x['first_correct']} of {x['n']}")
            total += x["first_correct"]
            runs += x["n"]
        text = f"correct on the first submission: {', '.join(parts)}"
        if h in ("H1", "H4"):
            text += f"; total {total} of {runs}"
        if h == "H3":
            text += f"; first submissions wrong: {runs - total} of {runs}"
        out[h] = text
    return out


def _run_path(model: str, case: str, run: dict) -> str:
    return f"{model}/{case}/{run['n']}"


def summary_md(ghosts: dict, source: str, data: dict | None = None) -> str:
    lines = ["# Model runs: summary", "",
             f"Source folder: {source}. Written by harness/summarise.py. Nothing here is typed by hand.",
             f"Claude models in Claude Code, {N_PER_CELL} runs per case. Counts are out of the runs recorded in the cell.",
             "A broken run or a tainted run stays in n and counts as not correct.", ""]
    names = {"c1": "Fifty checks", "c2": "Who told it to?", "c3": "Never reached a human", "c4": "After the fix"}
    for case in CASES:
        lines += [f"## {case}: {names[case]}", "",
                  "| model | correct on first submission | solved within 3 | broken runs | queries on solved runs |",
                  "|---|---|---|---|---|"]
        for m in ghosts["models"]:
            c = ghosts["cases"].get(case, {}).get(m["id"])
            if not c:
                lines.append(f"| {m['label']} ({m['id']}) | no runs | no runs | no runs | none |")
                continue
            q = ", ".join(str(x) for x in c["queries_solved"]) or "none"
            lines.append(f"| {m['label']} ({m['id']}) | {c['first_correct']} of {c['n']} | "
                         f"{c['solved']} of {c['n']} | {c['broken']} of {c['n']} | {q} |")
        lines.append("")

    tainted, broken, unaudited = [], [], 0
    for model_id in sorted((data or {}), key=model_order):
        for case in sorted(data[model_id]):
            for r in data[model_id][case]:
                if r["tainted"]:
                    tainted.append((_run_path(model_id, case, r), r["offending"]))
                if r["broken"]:
                    state = r["meta"].get("exit_state") or ("no transcript or meta.json" if not r["meta"] else "broken")
                    broken.append((_run_path(model_id, case, r), state))
                if not r["audited"]:
                    unaudited += 1
    lines += ["## Audit of the raw output", "",
              "A command is clean only if it is exactly `python3 q.py <one quoted argument>` or "
              "`python3 submit.py <case id> <one quoted argument>`: no command substitution, no `;`, `&&`, `||`, `|`, "
              "redirection or newline outside the quotes, no second command, no tool other than Bash.", "",
              f"Tainted runs: {len(tainted)}", ""]
    for path, cmds in tainted:
        lines.append(f"- {path}")
        lines += [f"  - offending command: `{c.replace(chr(10), ' / ')}`" for c in cmds]
    if tainted:
        lines.append("")
    lines += [f"Broken runs (no result, timeout, error): {len(broken)}", ""]
    lines += [f"- {path}: {state}" for path, state in broken]
    if broken:
        lines.append("")
    lines += [f"Runs without a raw output file to audit: {unaudited}", ""]

    obs = observed(ghosts)
    lines += ["## Hypotheses from PREREGISTRATION.md", "",
              "| id | hypothesis (preregistered wording) | observed | verdict |", "|---|---|---|---|"]
    for h, text, verdict in hypotheses(ghosts):
        lines.append(f"| {h} | {text} | {obs[h]} | {verdict} |")
    lines += ["", "Exploratory, no prediction: query counts on solved runs, by model (see the tables)."]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--models-dir", required=True)
    ap.add_argument("--ghosts", default=None, help="write ghosts.json here")
    ap.add_argument("--summary", default=None, help="write SUMMARY.md here")
    ap.add_argument("--date", default="2026-12-06")
    args = ap.parse_args(argv)
    models_dir = Path(args.models_dir)
    data = collect(models_dir)
    ghosts = build_ghosts(data, args.date)
    if args.ghosts:
        Path(args.ghosts).write_text(json.dumps(ghosts, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    if args.summary:
        Path(args.summary).write_text(summary_md(ghosts, models_dir.name, data), encoding="utf-8")
    print(f"models: {len(ghosts['models'])}, cases with runs: {len(ghosts['cases'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
