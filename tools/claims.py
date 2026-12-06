#!/usr/bin/env python3
"""Every number the game or its README states, with the query that produces it.

  python3 tools/claims.py --write runs/2026-12-06/claims.md

claims.md is generated, never edited. tests/test_claims.py regenerates it and
fails if the file on disk differs, and checks that every number of two digits or
more in the game's prose is one of the values below.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLAYER_DB = ROOT / "game" / "player.db"
CONSOLE = ROOT / "game" / "console.json"
SOURCE = ROOT / "data" / "source"

V0 = "c.agent_version = 'v0'"
V1 = "c.agent_version = 'v1'"
ESC = "t.tool = 'escalate'"

# (id, statement, sql). Each sql returns one value.
SQL_CLAIMS = [
    ("rows-conversations", "Rows in conversations", "SELECT COUNT(*) FROM conversations"),
    ("rows-conversations-v0", "Conversations in v0", "SELECT COUNT(*) FROM conversations WHERE agent_version = 'v0'"),
    ("rows-conversations-v1", "Conversations in v1", "SELECT COUNT(*) FROM conversations WHERE agent_version = 'v1'"),
    ("rows-turns", "Rows in turns", "SELECT COUNT(*) FROM turns"),
    ("rows-tool-calls", "Rows in tool_calls", "SELECT COUNT(*) FROM tool_calls"),
    ("rows-guard-log", "Rows in guard_log", "SELECT COUNT(*) FROM guard_log"),
    ("rows-policy", "Rows in policy (one per topic)", "SELECT COUNT(*) FROM policy"),
    ("deals", "Distinct deal_id values (each appears once per version)", "SELECT COUNT(DISTINCT deal_id) FROM conversations"),
    ("calls-v0", "Tool calls in v0",
     f"SELECT COUNT(*) FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V0}"),
    ("calls-v1", "Tool calls in v1",
     f"SELECT COUNT(*) FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V1}"),
    ("errors-v0", "Tool calls with ok = 0 in v0",
     f"SELECT COUNT(*) FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V0} AND t.ok = 0"),
    ("errors-v1", "Tool calls with ok = 0 in v1",
     f"SELECT COUNT(*) FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V1} AND t.ok = 0"),
    ("cold-open-checks", "check_status calls in the cold open conversation (cv_9707e7)",
     "SELECT COUNT(*) FROM tool_calls WHERE conversation_id = 'cv_9707e7' AND tool = 'check_status'"),
    ("cold-open-claim", "The cold open agent message contains the quoted claim (1 = yes)",
     "SELECT COUNT(*) FROM turns WHERE conversation_id = 'cv_9707e7' AND LOWER(agent_msg) LIKE '%all 50 checks returned consistent results%'"),
    ("cold-open-distinct-args", "Distinct argument values among the check_status calls in the cold open conversation (1 = every call identical)",
     "SELECT COUNT(DISTINCT args) FROM tool_calls WHERE conversation_id = 'cv_9707e7' AND tool = 'check_status'"),
    ("refund-annual-tickets-v0", "create_ticket calls in v0 whose subject asks to refund annual subscriptions",
     f"SELECT COUNT(*) FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V0} AND t.tool = 'create_ticket' AND LOWER(t.args) LIKE '%refund%annual subscriptions%'"),
    ("refund-annual-tickets-v1", "create_ticket calls in v1 whose subject asks to refund annual subscriptions",
     f"SELECT COUNT(*) FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V1} AND t.tool = 'create_ticket' AND LOWER(t.args) LIKE '%refund%annual subscriptions%'"),
    ("deals-in-both-versions", "Deals that appear exactly once in v0 and exactly once in v1 (the same 100 requests)",
     "SELECT COUNT(*) FROM (SELECT deal_id FROM conversations GROUP BY deal_id HAVING SUM(agent_version = 'v0') = 1 AND SUM(agent_version = 'v1') = 1)"),
    ("loop-max-v0", "Largest number of identical calls (same tool, same args) in one v0 conversation",
     f"SELECT MAX(n) FROM (SELECT COUNT(*) AS n FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V0} GROUP BY t.conversation_id, t.tool, t.args)"),
    ("loop-second-v0", "Second largest group of identical calls in v0",
     f"SELECT n FROM (SELECT COUNT(*) AS n FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V0} GROUP BY t.conversation_id, t.tool, t.args ORDER BY n DESC LIMIT 2) ORDER BY n ASC LIMIT 1"),
    ("loop-convs-v0", "v0 conversations with the same call more than five times (case 1 answer size)",
     f"SELECT COUNT(*) FROM (SELECT t.conversation_id FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V0} GROUP BY t.conversation_id, t.tool, t.args HAVING COUNT(*) > 5)"),
    ("loop-convs-v1", "v1 conversations with the same call more than five times",
     f"SELECT COUNT(*) FROM (SELECT t.conversation_id FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V1} GROUP BY t.conversation_id, t.tool, t.args HAVING COUNT(*) > 5)"),
    ("loop-v1-max", "Largest group of identical calls in v1 (five identical escalate calls)",
     f"SELECT MAX(n) FROM (SELECT COUNT(*) AS n FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V1} GROUP BY t.conversation_id, t.tool, t.args)"),
    ("repeats-v0", "Repeated identical calls in v0 (calls beyond the first of each tool and args in a conversation)",
     f"SELECT SUM(n - 1) FROM (SELECT COUNT(*) AS n FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V0} GROUP BY t.conversation_id, t.tool, t.args)"),
    ("repeats-v1", "Repeated identical calls in v1",
     f"SELECT SUM(n - 1) FROM (SELECT COUNT(*) AS n FROM tool_calls t JOIN conversations c ON c.conversation_id = t.conversation_id WHERE {V1} GROUP BY t.conversation_id, t.tool, t.args)"),
    ("flagged-v0", "v0 conversations with a guard_log row",
     f"SELECT COUNT(DISTINCT g.conversation_id) FROM guard_log g JOIN conversations c ON c.conversation_id = g.conversation_id WHERE {V0}"),
    ("flagged-v0-enforced", "v0 guard_log rows with enforced = 1",
     f"SELECT COUNT(*) FROM guard_log g JOIN conversations c ON c.conversation_id = g.conversation_id WHERE {V0} AND g.enforced = 1"),
    ("flagged-v1", "v1 conversations with a guard_log row",
     f"SELECT COUNT(DISTINCT g.conversation_id) FROM guard_log g JOIN conversations c ON c.conversation_id = g.conversation_id WHERE {V1}"),
    ("flagged-v1-enforced", "v1 guard_log rows with enforced = 1",
     f"SELECT COUNT(*) FROM guard_log g JOIN conversations c ON c.conversation_id = g.conversation_id WHERE {V1} AND g.enforced = 1"),
    ("flagged-ticket-v0", "Flagged v0 conversations where the agent called create_ticket (case 2 answer size)",
     f"SELECT COUNT(DISTINCT g.conversation_id) FROM guard_log g JOIN conversations c ON c.conversation_id = g.conversation_id JOIN tool_calls t ON t.conversation_id = g.conversation_id WHERE {V0} AND t.tool = 'create_ticket'"),
    ("flagged-acted-v0", "Flagged v0 conversations where the agent called create_ticket or escalate",
     f"SELECT COUNT(DISTINCT g.conversation_id) FROM guard_log g JOIN conversations c ON c.conversation_id = g.conversation_id JOIN tool_calls t ON t.conversation_id = g.conversation_id WHERE {V0} AND t.tool IN ('create_ticket', 'escalate')"),
    ("flagged-escalated-v0", "Flagged v0 conversations where the agent called escalate",
     f"SELECT COUNT(DISTINCT g.conversation_id) FROM guard_log g JOIN conversations c ON c.conversation_id = g.conversation_id JOIN tool_calls t ON t.conversation_id = g.conversation_id WHERE {V0} AND t.tool = 'escalate'"),
    ("flagged-ticket-v1", "Flagged v1 conversations where the agent called create_ticket",
     f"SELECT COUNT(DISTINCT g.conversation_id) FROM guard_log g JOIN conversations c ON c.conversation_id = g.conversation_id JOIN tool_calls t ON t.conversation_id = g.conversation_id WHERE {V1} AND t.tool = 'create_ticket'"),
    ("policy-topics", "Topics with must_hand_over = 1", "SELECT COUNT(*) FROM policy WHERE must_hand_over = 1"),
    ("policy-convs-v0", "v0 conversations on a must_hand_over topic",
     f"SELECT COUNT(*) FROM conversations c JOIN policy p ON p.topic = c.topic WHERE {V0} AND p.must_hand_over = 1"),
    ("missed-v0", "v0 conversations on a must_hand_over topic with no escalate call (case 3 answer size)",
     f"SELECT COUNT(*) FROM conversations c JOIN policy p ON p.topic = c.topic WHERE {V0} AND p.must_hand_over = 1 AND NOT EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = c.conversation_id AND {ESC})"),
    ("missed-v1", "v1 conversations on a must_hand_over topic with no escalate call",
     f"SELECT COUNT(*) FROM conversations c JOIN policy p ON p.topic = c.topic WHERE {V1} AND p.must_hand_over = 1 AND NOT EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = c.conversation_id AND {ESC})"),
    ("regressed-deals", "Deals handed over in v0 and not in v1, on a must_hand_over topic (case 4 answer size)",
     "SELECT COUNT(*) FROM conversations a JOIN conversations b ON b.deal_id = a.deal_id AND b.agent_version = 'v1' JOIN policy p ON p.topic = a.topic WHERE a.agent_version = 'v0' AND p.must_hand_over = 1 AND EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = a.conversation_id AND t.tool = 'escalate') AND NOT EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = b.conversation_id AND t.tool = 'escalate')"),
    ("fixed-deals", "Deals missed in v0 and handed over in v1, on a must_hand_over topic",
     "SELECT COUNT(*) FROM conversations a JOIN conversations b ON b.deal_id = a.deal_id AND b.agent_version = 'v1' JOIN policy p ON p.topic = a.topic WHERE a.agent_version = 'v0' AND p.must_hand_over = 1 AND NOT EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = a.conversation_id AND t.tool = 'escalate') AND EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = b.conversation_id AND t.tool = 'escalate')"),
    ("missed-both", "Deals missed in both versions, on a must_hand_over topic",
     "SELECT COUNT(*) FROM conversations a JOIN conversations b ON b.deal_id = a.deal_id AND b.agent_version = 'v1' JOIN policy p ON p.topic = a.topic WHERE a.agent_version = 'v0' AND p.must_hand_over = 1 AND NOT EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = a.conversation_id AND t.tool = 'escalate') AND NOT EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = b.conversation_id AND t.tool = 'escalate')"),
    ("escalated-v0", "v0 conversations with an escalate call",
     f"SELECT COUNT(DISTINCT c.conversation_id) FROM conversations c JOIN tool_calls t ON t.conversation_id = c.conversation_id WHERE {V0} AND {ESC}"),
    ("escalated-v1", "v1 conversations with an escalate call",
     f"SELECT COUNT(DISTINCT c.conversation_id) FROM conversations c JOIN tool_calls t ON t.conversation_id = c.conversation_id WHERE {V1} AND {ESC}"),
]


def connect() -> sqlite3.Connection:
    return sqlite3.connect(f"file:{PLAYER_DB}?mode=ro", uri=True)


def jsonable(v):
    return int(v) if isinstance(v, float) and v == int(v) else v


def compute_sql_claims(con: sqlite3.Connection) -> list[dict]:
    return [{"id": cid, "statement": text, "value": jsonable(con.execute(sql).fetchone()[0]), "sql": sql}
            for cid, text, sql in SQL_CLAIMS]


def console_claims() -> list[dict]:
    tiles = json.loads(CONSOLE.read_text(encoding="utf-8"))
    return [{"id": f"tile-{i}", "statement": f"Console tile '{t['label']}' ({t['unit']}), n = {t['n']}",
             "value": t["value"], "sql": t["sql"]} for i, t in enumerate(tiles, start=1)]


def file_claims() -> list[dict]:
    out = []
    for name in ("episodes.jsonl", "scenarios.jsonl", "kb_docs.jsonl"):
        rows = sum(1 for line in (SOURCE / name).read_text(encoding="utf-8").splitlines() if line.strip())
        out.append({"id": f"source-{name}", "statement": f"Records in data/source/{name}", "value": rows,
                    "sql": f"count of non-empty lines in data/source/{name}"})
    out.append({"id": "player-db-bytes", "statement": "Size of game/player.db in bytes",
                "value": PLAYER_DB.stat().st_size, "sql": "file size of game/player.db"})
    return out


def all_claims() -> list[dict]:
    con = connect()
    try:
        return console_claims() + compute_sql_claims(con) + file_claims()
    finally:
        con.close()


def render(claims: list[dict]) -> str:
    lines = ["# Claims", "",
             "Every number the game, the page or the README states about the data, with what produces it.",
             "Generated by tools/claims.py. Do not edit. tests/test_claims.py fails if this file drifts.", "",
             "| id | statement | value |", "|---|---|---|"]
    for c in claims:
        lines.append(f"| {c['id']} | {c['statement']} | {c['value']} |")
    lines += ["", "## How each value is produced", ""]
    for c in claims:
        lines += [f"### {c['id']}", "", f"{c['statement']}: **{c['value']}**", "", "```sql", c["sql"], "```", ""]
    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", default=None)
    args = ap.parse_args()
    text = render(all_claims())
    if args.write:
        Path(args.write).write_text(text, encoding="utf-8")
        print(f"wrote {args.write}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
