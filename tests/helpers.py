"""Shared helpers for the tests."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLAYER_DB = ROOT / "game" / "player.db"
SOURCE = ROOT / "data" / "source"


def connect(path: Path = PLAYER_DB) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def q(sql: str, params=()):
    con = connect()
    try:
        return con.execute(sql, params).fetchall()
    finally:
        con.close()


def one(sql: str, params=()):
    return q(sql, params)[0][0]


def read_jsonl(name: str) -> list[dict]:
    path = SOURCE / name
    return [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]


def load(path: str):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))
