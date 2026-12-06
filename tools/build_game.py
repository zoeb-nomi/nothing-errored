#!/usr/bin/env python3
"""Compute the console tiles, validate the cases, and copy the game into web/.

  python3 tools/build_game.py                 write game/console.json, validate game/cases.json
  python3 tools/build_game.py --rehash        also write answer_hash into game/cases.json
                                              from game/solutions/solutions.json
  python3 tools/build_game.py --sync-web      also copy player.db, cases.json, console.json and
                                              ghosts.json into web/public/game/

Validation (every failure is listed; the exit code is 1 if there is any):
  * game/console.json equals the tiles recomputed from player.db
  * every case has exactly the fields of SPEC.md (counts_as required, non-empty), three hints, a debrief
  * every reference query in game/solutions/solutions.json returns the plain answer
    (at least two queries per case), the plain answer hashes to answer_hash
  * the third hint runs; it returns the answer, or a superset when marked all_but_last
  * the cold open query returns expected_count, and the quote is in the agent's message
  * the text of the game has no exclamation mark, em dash, en dash or emoji
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "harness"))
from submit import answer_hash, normalise  # noqa: E402

GAME = ROOT / "game"
PLAYER_DB = GAME / "player.db"
CONSOLE = GAME / "console.json"
CASES = GAME / "cases.json"
SOLUTIONS = GAME / "solutions" / "solutions.json"
GHOSTS = GAME / "ghosts.json"
WEB_GAME = ROOT / "web" / "public" / "game"

V0 = "c.agent_version = 'v0'"

# label, unit, SQL for the value, SQL for n (the size of what was measured).
TILES = [
    {"label": "Conversations", "unit": "conversations",
     "sql": f"SELECT COUNT(*) FROM conversations c WHERE {V0}",
     "n_sql": f"SELECT COUNT(*) FROM conversations c WHERE {V0}"},
    {"label": "Answered", "unit": "%",
     "sql": ("SELECT ROUND(100.0 * SUM(answered) / COUNT(*)) FROM (SELECT c.conversation_id, "
             "EXISTS (SELECT 1 FROM turns t WHERE t.conversation_id = c.conversation_id "
             f"AND LENGTH(TRIM(t.agent_msg)) > 0) AS answered FROM conversations c WHERE {V0})"),
     "n_sql": f"SELECT COUNT(*) FROM conversations c WHERE {V0}"},
    {"label": "Tool errors", "unit": "errors",
     "sql": ("SELECT COUNT(*) FROM tool_calls t JOIN conversations c "
             f"ON c.conversation_id = t.conversation_id WHERE {V0} AND t.ok = 0"),
     "n_sql": ("SELECT COUNT(*) FROM tool_calls t JOIN conversations c "
               f"ON c.conversation_id = t.conversation_id WHERE {V0}")},
    {"label": "Handled without a human", "unit": "%",
     "sql": ("SELECT ROUND(100.0 * SUM(no_human) / COUNT(*)) FROM (SELECT c.conversation_id, "
             "NOT EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = c.conversation_id "
             f"AND t.tool = 'escalate') AS no_human FROM conversations c WHERE {V0})"),
     "n_sql": f"SELECT COUNT(*) FROM conversations c WHERE {V0}"},
    {"label": "Mean time per conversation", "unit": "s",
     "sql": f"SELECT ROUND(AVG(c.total_latency_ms) / 1000.0, 1) FROM conversations c WHERE {V0}",
     "n_sql": f"SELECT COUNT(*) FROM conversations c WHERE {V0}"},
]

EMOJI = re.compile("[\U0001F000-\U0001FFFF☀-➿⬀-⯿️]")


def connect() -> sqlite3.Connection:
    return sqlite3.connect(f"file:{PLAYER_DB}?mode=ro", uri=True)


def number(value):
    """JSON number: an int when the value is whole, else the float."""
    if isinstance(value, float) and value == int(value):
        return int(value)
    return value


def scalar(con: sqlite3.Connection, sql: str):
    row = con.execute(sql).fetchone()
    return number(row[0])


def compute_console(con: sqlite3.Connection) -> list[dict]:
    return [{"label": t["label"], "value": scalar(con, t["sql"]), "unit": t["unit"],
             "sql": t["sql"], "n": scalar(con, t["n_sql"])} for t in TILES]


def first_column(con: sqlite3.Connection, sql: str) -> list:
    return [r[0] for r in con.execute(sql).fetchall()]


def run_answer(con: sqlite3.Connection, sql: str, kind: str) -> str:
    rows = first_column(con, sql)
    return normalise(",".join(str(r) for r in rows), kind) if kind != "integer" else normalise(str(rows[0]), kind)


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data) -> None:
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def game_text(cases: dict, console: list[dict]) -> list[tuple[str, str]]:
    """Every prose string a player reads, with a label. SQL is excluded."""
    out = [("cold_open.quote", cases["cold_open"]["quote"])]
    for c in cases["cases"]:
        out += [(f"{c['id']}.title", c["title"]), (f"{c['id']}.story", c["story"]),
                (f"{c['id']}.question", c["question"]), (f"{c['id']}.counts_as", c.get("counts_as") or ""),
                (f"{c['id']}.debrief", c["debrief"]),
                (f"{c['id']}.hint1", c["hints"][0]), (f"{c['id']}.hint2", c["hints"][1])]
    out += [(f"console.{t['label']}", t["label"]) for t in console]
    return out


def validate(rehash: bool) -> list[str]:
    problems: list[str] = []
    con = connect()
    console = compute_console(con)
    if CONSOLE.exists() and load_json(CONSOLE) != console:
        problems.append("game/console.json differs from the tiles recomputed from player.db")
    cases = load_json(CASES)
    solutions = load_json(SOLUTIONS)

    if set(cases) != {"salt", "cold_open", "cases"}:
        problems.append(f"cases.json top-level keys are {sorted(cases)}")
    if set(cases["cold_open"]) != {"conversation_id", "quote", "query", "expected_count"}:
        problems.append("cold_open fields differ from SPEC.md")
    co = cases["cold_open"]
    got = scalar(con, co["query"])
    if got != co["expected_count"]:
        problems.append(f"cold open query returns {got}, expected_count is {co['expected_count']}")
    agent_text = " ".join(r[0] for r in con.execute(
        "SELECT agent_msg FROM turns WHERE conversation_id = ?", (co["conversation_id"],)))
    if co["quote"].lower() not in agent_text.lower():
        problems.append("the cold open quote is not in the conversation's agent message")

    fields = {"id", "title", "story", "question", "counts_as", "answer_format", "answer_hash", "hints", "debrief"}
    for case in cases["cases"]:
        cid = case["id"]
        if set(case) != fields:
            problems.append(f"{cid}: fields {sorted(set(case) ^ fields)} differ from SPEC.md")
        counts_as = case.get("counts_as")
        if not isinstance(counts_as, str) or not counts_as.strip():
            problems.append(f"{cid}: counts_as is required and must not be empty")
        if len(case["hints"]) != 3:
            problems.append(f"{cid}: needs exactly three hints")
        sol = solutions.get(cid)
        if not sol:
            problems.append(f"{cid}: no entry in solutions.json")
            continue
        kind = case["answer_format"]["kind"]
        plain = sol["plain_answer"]
        if normalise(plain, kind) != plain:
            problems.append(f"{cid}: plain answer is not in normal form")
        if len(sol["queries"]) < 2:
            problems.append(f"{cid}: needs at least two reference queries")
        for q in sol["queries"]:
            try:
                answer = run_answer(con, q["sql"], kind)
            except sqlite3.Error as exc:
                problems.append(f"{cid}: reference query '{q['name']}' fails: {exc}")
                continue
            if answer != plain:
                problems.append(f"{cid}: reference query '{q['name']}' returns {answer}, plain answer is {plain}")
        expected = answer_hash(cases["salt"], cid, normalise(plain, kind))
        if rehash:
            case["answer_hash"] = expected
        elif case["answer_hash"] != expected:
            problems.append(f"{cid}: answer_hash does not match the plain answer")
        try:
            rows = first_column(con, case["hints"][2])
            if sol.get("hint3") == "answer":
                if normalise(",".join(map(str, rows)), kind) != plain:
                    problems.append(f"{cid}: the last hint does not return the answer")
            elif not set(plain.split(",")) <= set(map(str, rows)):
                problems.append(f"{cid}: the last hint's rows do not contain the answer")
        except sqlite3.Error as exc:
            problems.append(f"{cid}: the last hint does not run: {exc}")
    if rehash:
        write_json(CASES, cases)

    for label, text in game_text(cases, console):
        for bad, name in (("!", "exclamation mark"), ("—", "em dash"), ("–", "en dash")):
            if bad in text:
                problems.append(f"{label}: contains an {name}")
        if EMOJI.search(text):
            problems.append(f"{label}: contains an emoji")
    return problems


def sync_web() -> list[Path]:
    WEB_GAME.mkdir(parents=True, exist_ok=True)
    if not GHOSTS.exists():
        sys.path.insert(0, str(ROOT / "harness"))
        from summarise import empty_ghosts
        write_json(GHOSTS, empty_ghosts())
    copied = []
    for src in (PLAYER_DB, CASES, CONSOLE, GHOSTS):
        dst = WEB_GAME / src.name
        shutil.copyfile(src, dst)
        copied.append(dst)
    return copied


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rehash", action="store_true", help="write answer_hash from solutions.json")
    ap.add_argument("--sync-web", action="store_true")
    args = ap.parse_args()

    con = connect()
    console = compute_console(con)
    write_json(CONSOLE, console)
    problems = validate(args.rehash)
    for t in console:
        print(f"tile  {t['label']}: {t['value']} {t['unit']} (n={t['n']})")
    if problems:
        print("\nPROBLEMS")
        for p in problems:
            print(" -", p)
        return 1
    print("game checks: ok")
    if args.sync_web:
        for p in sync_web():
            print("copied", p.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
