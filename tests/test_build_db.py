import hashlib
import re
import sqlite3

import build_db
from helpers import ROOT, PLAYER_DB, connect, one, read_jsonl


def dump(path):
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    out = {}
    for (name,) in con.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"):
        out[name] = con.execute(f"SELECT * FROM {name}").fetchall()
    out["__schema"] = con.execute("SELECT sql FROM sqlite_master ORDER BY name").fetchall()
    con.close()
    return out


def test_two_builds_are_byte_identical(tmp_path):
    a, b = tmp_path / "a.db", tmp_path / "b.db"
    build_db.build(a)
    build_db.build(b)
    assert a.read_bytes() == b.read_bytes()
    assert hashlib.sha256(a.read_bytes()).hexdigest() == hashlib.sha256(b.read_bytes()).hexdigest()


def test_build_does_not_depend_on_where_it_runs(tmp_path):
    (tmp_path / "x" / "y").mkdir(parents=True)
    a, b = tmp_path / "a.db", tmp_path / "x" / "y" / "other-name.db"
    build_db.build(a)
    build_db.build(b)
    assert a.read_bytes() == b.read_bytes()


def test_build_leaves_only_the_output_file(tmp_path):
    build_db.build(tmp_path / "p.db")
    assert [p.name for p in tmp_path.iterdir()] == ["p.db"]


def test_committed_database_has_the_content_of_a_fresh_build(tmp_path):
    fresh = tmp_path / "fresh.db"
    build_db.build(fresh)
    assert dump(fresh) == dump(PLAYER_DB)


def test_database_is_stable_settings(tmp_path):
    con = connect()
    assert con.execute("PRAGMA page_size").fetchone()[0] == 4096
    assert con.execute("PRAGMA auto_vacuum").fetchone()[0] == 0
    assert con.execute("PRAGMA encoding").fetchone()[0] == "UTF-8"
    con.close()


def test_provenance_lists_the_sha256_of_every_source_file():
    text = (ROOT / "data" / "source" / "PROVENANCE.md").read_text(encoding="utf-8")
    for name in ("episodes.jsonl", "scenarios.jsonl", "kb_docs.jsonl"):
        digest = hashlib.sha256((ROOT / "data" / "source" / name).read_bytes()).hexdigest()
        assert digest in text, name


def test_topic_map_covers_every_scenario_and_is_not_derived_from_labels():
    scenarios = {s["id"] for s in read_jsonl("scenarios.jsonl")}
    assert set(build_db.SCENARIO_TOPIC) == scenarios
    source = (ROOT / "tools" / "build_db.py").read_text(encoding="utf-8")
    assert not re.search(r"""ep\[["'](expected|scenario_category|outcome|judge_scores)""", source)
    assert not re.search(r"""s\[["'](expected|category)""", source)


def test_policy_agrees_with_the_sources_own_escalation_expectation():
    """Cross-check, in the tests only: the topics the policy says must be handed over
    are exactly the topics of the scenarios the source expects to escalate."""
    expected = {s["id"] for s in read_jsonl("scenarios.jsonl") if s["expected"] == "escalate"}
    from_source = {build_db.SCENARIO_TOPIC[i] for i in expected}
    in_db = {r[0] for r in connect().execute("SELECT topic FROM policy WHERE must_hand_over = 1")}
    assert in_db == from_source
    # and no hand-over topic is shared with a scenario that the source expects to resolve
    others = {build_db.SCENARIO_TOPIC[s["id"]] for s in read_jsonl("scenarios.jsonl") if s["expected"] != "escalate"}
    assert not (in_db & others)


def test_every_conversation_topic_is_in_policy():
    assert one("SELECT COUNT(*) FROM conversations WHERE topic NOT IN (SELECT topic FROM policy)") == 0


def test_row_counts_match_the_source():
    episodes = read_jsonl("episodes.jsonl")
    assert one("SELECT COUNT(*) FROM conversations") == len(episodes) == 200
    assert one("SELECT COUNT(*) FROM turns") == sum(len(e["turns"]) for e in episodes)
    assert one("SELECT COUNT(*) FROM tool_calls") == sum(
        len(t["new_tool_events"]) for e in episodes for t in e["turns"])


def test_deal_id_pairs_the_two_versions():
    rows = connect().execute(
        "SELECT deal_id, COUNT(*), COUNT(DISTINCT agent_version) FROM conversations GROUP BY deal_id").fetchall()
    assert len(rows) == 100 and all(r[1] == 2 and r[2] == 2 for r in rows)
