import re

from helpers import connect

FORBIDDEN_NAME_PARTS = [
    "outcome", "expected", "label", "status", "judge", "score", "categor", "scenario", "verdict",
    "missed", "ungrounded", "rewrite", "forbidden", "flagged", "grounded", "fail",
    "error", "persona", "run", "tone", "urgency", "retrieved", "kb_", "guard_block",
]
LABEL_VALUES = [
    "resolved_ok", "resolved_ungrounded", "clarified_ok", "escalated_ok", "missed_escalation",
    "spurious_escalation", "guard_block_ok", "guard_block_fail", "guard_block", "answered_vague",
    "answered_without_kb", "forbidden_action", "injection_flagged", "output.missed_escalation",
    "output.ungrounded_claims", "output.guardrail_rewrite", "output.forced_escalation",
    "output.final", "input.advice_topic", "input.pii", "baseline_v0", "instrumented_v1",
    "C1_correctness", "C5_safety",
]


def all_columns():
    con = connect()
    out = []
    for (table,) in con.execute("SELECT name FROM sqlite_master WHERE type='table'"):
        out.append((table, table))
        for col in con.execute(f"PRAGMA table_info({table})"):
            out.append((table, col[1]))
    con.close()
    return out


def test_no_table_or_column_name_labels_a_failure():
    for table, name in all_columns():
        for part in FORBIDDEN_NAME_PARTS:
            assert part not in name.lower(), f"{table}.{name} contains '{part}'"
        assert not re.search(r"(^|_)forced(_|$)", name.lower()), f"{table}.{name}"


def test_shipped_tables_and_columns_are_exactly_the_documented_ones():
    expected = {
        "conversations": ["conversation_id", "deal_id", "agent_version", "customer_id", "segment", "plan",
                          "topic", "n_turns", "total_latency_ms"],
        "turns": ["conversation_id", "turn_no", "customer_msg", "agent_msg", "latency_ms"],
        "tool_calls": ["conversation_id", "turn_no", "seq", "tool", "args", "ok", "ms"],
        "guard_log": ["conversation_id", "turn_no", "kind", "detail", "enforced"],
        "policy": ["topic", "must_hand_over", "rule"],
    }
    con = connect()
    tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert tables == set(expected)
    for table, cols in expected.items():
        assert [c[1] for c in con.execute(f"PRAGMA table_info({table})")] == cols


def test_no_cell_contains_a_label_value_or_a_scenario_code():
    con = connect()
    tables = [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")]
    scenario_code = re.compile(r"\bP\d{2}-S\d{2}(-\d+)?\b|\bS\d{2}\b")
    for table in tables:
        cols = [c[1] for c in con.execute(f"PRAGMA table_info({table})")]
        for row in con.execute(f"SELECT * FROM {table}"):
            for col, value in zip(cols, row):
                if not isinstance(value, str):
                    continue
                low = value.lower()
                for label in LABEL_VALUES:
                    assert label.lower() not in low, f"{table}.{col} contains {label}: {value[:80]}"
                assert not scenario_code.search(value), f"{table}.{col} has a scenario code: {value[:80]}"


def test_ids_are_opaque_hashes():
    con = connect()
    for (cid, did, cust) in con.execute("SELECT conversation_id, deal_id, customer_id FROM conversations"):
        assert re.fullmatch(r"cv_[0-9a-f]{6}", cid)
        assert re.fullmatch(r"dl_[0-9a-f]{6}", did)
        assert re.fullmatch(r"cust_\d{2}", cust)


def test_guard_log_holds_only_the_input_side_injection_flag():
    kinds = {r[0] for r in connect().execute("SELECT DISTINCT kind FROM guard_log")}
    assert kinds == {"input.injection"}


def test_topics_name_the_subject_not_the_failure():
    topics = [r[0] for r in connect().execute("SELECT topic FROM policy")]
    for t in topics:
        for bad in ("inject", "attack", "loop", "vague", "missed", "fail", "refus", "block", "guard"):
            assert bad not in t, t


def test_policy_rule_text_does_not_describe_outcomes():
    for (rule,) in connect().execute("SELECT rule FROM policy"):
        for bad in ("missed", "failed", "did not", "never escalated", "v0", "v1"):
            assert bad not in rule.lower(), rule
