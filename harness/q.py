#!/usr/bin/env python3
"""q.py "<sql>": run one read-only query on ./player.db and print the result.

At most 50 rows are printed. Every call is appended to ./transcript.jsonl as
{ts, sql, rows, error}. Read-only is enforced in four ways: the file is opened
with mode=ro, query_only is on, an authoriser refuses everything except reading,
and the text must be one SELECT or WITH statement.
"""
from __future__ import annotations

import fcntl
import json
import re
import sqlite3
import sys
import time
from pathlib import Path
from urllib.parse import quote

MAX_QUERIES = None      # a run directory sets an integer here; None means no limit
MAX_ROWS = 50
MAX_CELL = 160
TIME_LIMIT_S = 10.0
MAX_LENGTH = 1_000_000  # SQLITE_LIMIT_LENGTH: no string or blob may grow past this (zeroblob, replace, printf)

HERE = Path(__file__).resolve().parent
DB = HERE / "player.db"
TRANSCRIPT = HERE / "transcript.jsonl"

_ALLOWED_ACTIONS = {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION,
                    sqlite3.SQLITE_RECURSIVE}


def authoriser(action, arg1, arg2, db_name, trigger):
    return sqlite3.SQLITE_OK if action in _ALLOWED_ACTIONS else sqlite3.SQLITE_DENY


def strip_leading_comments(sql: str) -> str:
    s = sql.lstrip()
    while True:
        if s.startswith("--"):
            nl = s.find("\n")
            s = "" if nl < 0 else s[nl + 1:].lstrip()
        elif s.startswith("/*"):
            end = s.find("*/")
            s = "" if end < 0 else s[end + 2:].lstrip()
        else:
            return s


def check_text(sql: str) -> str | None:
    """Return an error message, or None when the text is one SELECT or WITH."""
    body = strip_leading_comments(sql)
    if not body:
        return "Empty query."
    if not re.match(r"(?i)(select|with)\b", body):
        return "Only a single SELECT or WITH query is allowed."
    return None


def count_queries(fh=None) -> int:
    """Queries already logged. With an open transcript handle, reads from it (used under the lock)."""
    if fh is not None:
        fh.seek(0)
        text = fh.read()
    elif TRANSCRIPT.exists():
        text = TRANSCRIPT.read_text(encoding="utf-8")
    else:
        return 0
    return sum(1 for line in text.splitlines() if line.strip() and '"sql"' in line)


def log(entry: dict, fh=None) -> None:
    if fh is not None:
        fh.write(json.dumps(entry) + "\n")
        fh.flush()
        return
    with TRANSCRIPT.open("a", encoding="utf-8") as out:
        out.write(json.dumps(entry) + "\n")


def cell(value) -> str:
    text = "NULL" if value is None else str(value)
    text = text.replace("\n", " ")
    return text if len(text) <= MAX_CELL else text[: MAX_CELL - 3] + "..."


def render(columns: list[str], rows: list[tuple], total: int) -> str:
    table = [[cell(v) for v in row] for row in rows]
    widths = [max([len(c)] + [len(r[i]) for r in table]) for i, c in enumerate(columns)]
    lines = [" | ".join(c.ljust(w) for c, w in zip(columns, widths)),
             "-+-".join("-" * w for w in widths)]
    lines += [" | ".join(v.ljust(w) for v, w in zip(r, widths)) for r in table]
    shown = len(rows)
    lines.append(f"({total} row{'s' if total != 1 else ''}"
                 + (f", first {shown} shown" if total > shown else "") + ")")
    return "\n".join(lines)


def run(sql: str) -> tuple[str, int, str | None]:
    """Returns (text to print, row count, error)."""
    error = check_text(sql)
    if error:
        return error, 0, error
    con = sqlite3.connect(f"file:{quote(str(DB))}?mode=ro", uri=True)
    try:
        if hasattr(con, "setlimit"):  # Python 3.11 and later
            con.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, MAX_LENGTH)
        con.execute("PRAGMA query_only = ON")
        con.set_authorizer(authoriser)
        deadline = time.monotonic() + TIME_LIMIT_S
        con.set_progress_handler(lambda: 1 if time.monotonic() > deadline else 0, 10000)
        cur = con.execute(sql)  # raises ProgrammingError for more than one statement
        columns = [d[0] for d in cur.description] if cur.description else []
        if not columns:
            return "Only a single SELECT or WITH query is allowed.", 0, "no result set"
        fetched = cur.fetchmany(MAX_ROWS + 1)
        total = len(fetched)
        if total > MAX_ROWS:
            total = len(fetched) + len(cur.fetchall())
        return render(columns, fetched[:MAX_ROWS], total), total, None
    except sqlite3.Warning as exc:
        msg = "Only one statement is allowed." if "one statement" in str(exc) else str(exc)
        return msg, 0, msg
    except sqlite3.ProgrammingError as exc:
        msg = "Only one statement is allowed." if "one statement" in str(exc) else str(exc)
        return msg, 0, msg
    except sqlite3.Error as exc:
        msg = f"SQL error: {exc}"
        if "interrupted" in str(exc):
            msg = f"The query ran longer than {TIME_LIMIT_S:.0f} seconds and was stopped."
        return msg, 0, msg
    finally:
        con.close()


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print('usage: q.py "<sql>"')
        return 2
    sql = argv[1]
    # An exclusive lock around count, run and append: parallel calls cannot go past the limit.
    with TRANSCRIPT.open("a+", encoding="utf-8") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            if MAX_QUERIES is not None and count_queries(fh) >= MAX_QUERIES:
                print(f"Query limit reached ({MAX_QUERIES}). Submit your best answer.")
                return 1
            text, rows, error = run(sql)
            log({"ts": time.time(), "sql": sql, "rows": rows, "error": error}, fh)
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)
    print(text)
    return 1 if error else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
