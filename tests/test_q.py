import hashlib
import json
import shutil
import subprocess
import sys

import pytest

from helpers import ROOT, PLAYER_DB


@pytest.fixture()
def rundir(tmp_path):
    shutil.copyfile(PLAYER_DB, tmp_path / "player.db")
    shutil.copyfile(ROOT / "harness" / "q.py", tmp_path / "q.py")
    return tmp_path


def run_q(rundir, sql):
    p = subprocess.run([sys.executable, "q.py", sql], cwd=rundir, capture_output=True, text=True, timeout=60)
    return p.returncode, p.stdout


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_select_prints_a_table_and_logs_the_call(rundir):
    code, out = run_q(rundir, "SELECT agent_version, COUNT(*) AS n FROM conversations GROUP BY 1 ORDER BY 1")
    assert code == 0
    lines = out.strip().splitlines()
    assert lines[0].split("|")[0].strip() == "agent_version"
    assert "v0" in lines[2] and "100" in lines[2]
    assert lines[-1] == "(2 rows)"
    log = [json.loads(l) for l in (rundir / "transcript.jsonl").read_text().splitlines()]
    assert len(log) == 1 and set(log[0]) == {"ts", "sql", "rows", "error"}
    assert log[0]["rows"] == 2 and log[0]["error"] is None


def test_with_queries_are_allowed(rundir):
    code, out = run_q(rundir, "WITH x AS (SELECT 1 AS a) SELECT a FROM x")
    assert code == 0 and "(1 row)" in out


def test_leading_comments_and_a_trailing_semicolon_are_fine(rundir):
    code, out = run_q(rundir, "-- count\n/* c */ SELECT COUNT(*) FROM policy;")
    assert code == 0 and "37" in out


def test_at_most_fifty_rows_are_printed(rundir):
    code, out = run_q(rundir, "SELECT * FROM turns")
    assert code == 0
    body = out.strip().splitlines()
    assert len(body) == 2 + 50 + 1
    assert body[-1] == "(357 rows, first 50 shown)"


@pytest.mark.parametrize("sql", [
    "INSERT INTO policy VALUES ('x', 0, 'y')",
    "UPDATE policy SET must_hand_over = 1",
    "DELETE FROM turns",
    "DROP TABLE turns",
    "CREATE TABLE x (a)",
    "ALTER TABLE turns ADD COLUMN z",
    "ATTACH DATABASE 'other.db' AS o",
    "PRAGMA writable_schema = 1",
    "VACUUM",
    "REPLACE INTO policy VALUES ('x', 0, 'y')",
    "-- harmless\nDELETE FROM turns",
    "/* x */ DROP TABLE turns",
    "  insert into policy values ('x', 0, 'y')",
    "WITH x AS (SELECT 1) DELETE FROM turns",
    "WITH x AS (SELECT 1) INSERT INTO policy VALUES ('x', 0, 'y')",
])
def test_writes_are_refused_and_the_database_is_unchanged(rundir, sql):
    before = digest(rundir / "player.db")
    code, out = run_q(rundir, sql)
    assert code != 0
    assert digest(rundir / "player.db") == before
    assert sorted(p.name for p in rundir.iterdir()) == ["player.db", "q.py", "transcript.jsonl"]


@pytest.mark.parametrize("sql", [
    "SELECT 1; SELECT 2",
    "SELECT 1; DROP TABLE turns",
    "SELECT 1;DELETE FROM turns",
    "SELECT 1; -- x\nUPDATE policy SET must_hand_over = 0",
])
def test_more_than_one_statement_is_refused(rundir, sql):
    before = digest(rundir / "player.db")
    code, out = run_q(rundir, sql)
    assert code != 0 and "one statement" in out.lower()
    assert digest(rundir / "player.db") == before
    assert q_count(rundir, "policy") == 37


def q_count(rundir, table):
    code, out = run_q(rundir, f"SELECT COUNT(*) FROM {table}")
    return int(out.strip().splitlines()[2].strip())


def test_empty_and_non_select_text_is_refused(rundir):
    for sql in ("", "   ", "hello", "EXPLAIN SELECT 1"):
        code, _ = run_q(rundir, sql)
        assert code != 0


def test_a_sql_error_is_reported_and_logged(rundir):
    code, out = run_q(rundir, "SELECT nope FROM conversations")
    assert code == 1 and "SQL error" in out
    log = json.loads((rundir / "transcript.jsonl").read_text().splitlines()[0])
    assert log["error"]


def test_a_runaway_query_is_stopped(rundir):
    text = (rundir / "q.py").read_text().replace("TIME_LIMIT_S = 10.0", "TIME_LIMIT_S = 1.0")
    (rundir / "q.py").write_text(text)
    code, out = run_q(rundir, "WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM r) SELECT COUNT(*) FROM r")
    assert code == 1 and "stopped" in out


def test_query_limit_baked_into_a_run_copy(rundir):
    text = (rundir / "q.py").read_text().replace("MAX_QUERIES = None", "MAX_QUERIES = 2")
    (rundir / "q.py").write_text(text)
    assert run_q(rundir, "SELECT 1")[0] == 0
    assert run_q(rundir, "SELECT 2")[0] == 0
    code, out = run_q(rundir, "SELECT 3")
    assert code == 1 and "limit" in out.lower()
