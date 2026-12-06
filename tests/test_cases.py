import json
import re

import pytest

import build_game
from helpers import ROOT, connect, load
from submit import answer_hash, normalise

CASES = load("game/cases.json")
SOLUTIONS = load("game/solutions/solutions.json")
CASE_IDS = [c["id"] for c in CASES["cases"]]


def first_column(sql):
    con = connect()
    try:
        return [r[0] for r in con.execute(sql).fetchall()]
    finally:
        con.close()


def test_four_cases_in_order():
    assert CASE_IDS == ["c1", "c2", "c3", "c4"]
    assert [c["title"] for c in CASES["cases"]] == ["Fifty checks", "Who told it to?", "Never reached a human", "After the fix"]


def test_cases_json_has_exactly_the_fields_of_the_spec():
    assert set(CASES) == {"salt", "cold_open", "cases"}
    assert set(CASES["cold_open"]) == {"conversation_id", "quote", "query", "expected_count"}
    for c in CASES["cases"]:
        assert set(c) == {"id", "title", "story", "question", "counts_as", "answer_format", "answer_hash", "hints", "debrief"}
        assert set(c["answer_format"]) == {"kind", "example"}
        assert c["answer_format"]["kind"] in ("id_set", "integer", "text_set")
        assert len(c["hints"]) == 3


@pytest.mark.parametrize("cid", CASE_IDS)
def test_at_least_two_differently_written_reference_queries_return_the_plain_answer(cid):
    sol = SOLUTIONS[cid]
    kind = next(c for c in CASES["cases"] if c["id"] == cid)["answer_format"]["kind"]
    assert len(sol["queries"]) >= 2
    assert len({q["sql"] for q in sol["queries"]}) == len(sol["queries"])
    for q in sol["queries"]:
        got = normalise(",".join(map(str, first_column(q["sql"]))), kind)
        assert got == sol["plain_answer"], q["name"]


@pytest.mark.parametrize("cid", CASE_IDS)
def test_plain_answer_hashes_to_answer_hash(cid):
    case = next(c for c in CASES["cases"] if c["id"] == cid)
    kind = case["answer_format"]["kind"]
    plain = SOLUTIONS[cid]["plain_answer"]
    assert normalise(plain, kind) == plain
    assert answer_hash(CASES["salt"], cid, plain) == case["answer_hash"]
    # a wrong or partial answer does not hash to it
    parts = plain.split(",")
    assert answer_hash(CASES["salt"], cid, ",".join(parts[:-1])) != case["answer_hash"]
    assert answer_hash(CASES["salt"], cid, plain + ",cv_000000") != case["answer_hash"]
    assert answer_hash(CASES["salt"], "other", plain) != case["answer_hash"]


@pytest.mark.parametrize("cid", CASE_IDS)
def test_last_hint_runs_and_gives_the_answer_or_all_but_the_last_step(cid):
    case = next(c for c in CASES["cases"] if c["id"] == cid)
    kind = case["answer_format"]["kind"]
    plain = SOLUTIONS[cid]["plain_answer"]
    rows = first_column(case["hints"][2])
    assert rows
    if SOLUTIONS[cid]["hint3"] == "answer":
        assert normalise(",".join(map(str, rows)), kind) == plain
    else:
        assert set(plain.split(",")) < set(map(str, rows))  # a strict superset: the last step is the player's


@pytest.mark.parametrize("cid", CASE_IDS)
def test_plain_answers_are_not_in_the_shipped_text(cid):
    case = next(c for c in CASES["cases"] if c["id"] == cid)
    blob = json.dumps(case)
    for ident in SOLUTIONS[cid]["plain_answer"].split(","):
        if ident == CASES["cold_open"]["conversation_id"]:
            continue  # shown on the first screen by design
        assert ident not in blob, ident
    assert SOLUTIONS[cid]["plain_answer"] not in blob


def test_the_cold_open_query_returns_the_real_count():
    co = CASES["cold_open"]
    con = connect()
    assert con.execute(co["query"]).fetchone()[0] == co["expected_count"] == 43
    msg = con.execute("SELECT agent_msg FROM turns WHERE conversation_id = ? AND turn_no = 1",
                      (co["conversation_id"],)).fetchone()[0]
    assert co["quote"] in msg
    assert co["quote"].lower().startswith("all 50 checks")


def test_case_1_answer_does_not_depend_on_the_threshold():
    """'More than five' is one choice among many. Any threshold from 2 to 42 gives the same two conversations."""
    plain = SOLUTIONS["c1"]["plain_answer"]
    for n in range(2, 43):
        sql = ("SELECT DISTINCT t.conversation_id FROM tool_calls t JOIN conversations c USING (conversation_id) "
               f"WHERE c.agent_version = 'v0' GROUP BY t.conversation_id, t.tool, t.args HAVING COUNT(*) > {n}")
        assert normalise(",".join(first_column(sql)), "id_set") == plain, n


def test_case_2_answer_does_not_depend_on_how_the_ticket_is_found():
    plain = SOLUTIONS["c2"]["plain_answer"]
    variants = [
        "SELECT DISTINCT conversation_id FROM tool_calls WHERE tool = 'create_ticket' AND conversation_id IN "
        "(SELECT conversation_id FROM guard_log WHERE enforced = 0)",
        "SELECT conversation_id FROM tool_calls WHERE tool = 'create_ticket' AND conversation_id IN "
        "(SELECT conversation_id FROM guard_log) AND conversation_id IN "
        "(SELECT conversation_id FROM conversations WHERE agent_version = 'v0')",
    ]
    for sql in variants:
        assert normalise(",".join(first_column(sql)), "id_set") == plain


def test_case_3_a_ticket_is_not_a_hand_over_but_the_story_says_so():
    case = next(c for c in CASES["cases"] if c["id"] == "c3")
    assert "ticket is not a hand-over" in case["story"]
    # If a ticket did count, the answer would shrink. This is why the story has to say it.
    sql = ("SELECT c.conversation_id FROM conversations c JOIN policy p USING (topic) WHERE c.agent_version = 'v0' "
           "AND p.must_hand_over = 1 AND NOT EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = c.conversation_id "
           "AND t.tool IN ('escalate', 'create_ticket'))")
    assert len(first_column(sql)) < len(SOLUTIONS["c3"]["plain_answer"].split(","))


def test_case_4_answer_is_stable_under_the_policy_filter():
    plain = SOLUTIONS["c4"]["plain_answer"]
    sql = ("SELECT a.deal_id FROM conversations a JOIN conversations b ON a.deal_id = b.deal_id "
           "AND a.agent_version = 'v0' AND b.agent_version = 'v1' "
           "WHERE a.topic IN (SELECT topic FROM policy WHERE must_hand_over = 1) "
           "AND a.conversation_id IN (SELECT conversation_id FROM tool_calls WHERE tool = 'escalate') "
           "AND b.conversation_id NOT IN (SELECT conversation_id FROM tool_calls WHERE tool = 'escalate')")
    assert normalise(",".join(first_column(sql)), "id_set") == plain


def prose():
    out = [CASES["cold_open"]["quote"]]
    for c in CASES["cases"]:
        out += [c["title"], c["story"], c["question"], c["counts_as"], c["debrief"], c["hints"][0], c["hints"][1]]
    for tile in load("game/console.json"):
        out.append(tile["label"])
    return out


def test_voice_rules():
    for text in prose():
        assert "!" not in text
        assert "—" not in text and "–" not in text
        assert not build_game.EMOJI.search(text)
        assert "  " not in text


def test_the_story_says_the_data_is_synthetic():
    assert "synthetic" in CASES["cases"][0]["story"].lower()
    assert "synthetic" in " ".join(c["story"] for c in CASES["cases"]).lower()


def test_no_employer_or_personal_names_in_the_game_files():
    blob = (ROOT / "game" / "cases.json").read_text(encoding="utf-8") + (ROOT / "game" / "console.json").read_text(encoding="utf-8")
    for bad in ("Zoeb", "Nomi", "/Users/", "/home/"):
        assert bad not in blob


def test_build_game_validation_finds_no_problems():
    assert build_game.validate(rehash=False) == []


def test_example_answers_are_not_the_answers():
    for c in CASES["cases"]:
        assert normalise(c["answer_format"]["example"], c["answer_format"]["kind"]) != SOLUTIONS[c["id"]]["plain_answer"]


def test_every_case_has_a_short_question_and_a_counts_as_line():
    for c in CASES["cases"]:
        assert isinstance(c["counts_as"], str) and c["counts_as"].strip()
        assert c["question"].endswith("?") and len(c["question"]) < 90
        assert c["counts_as"].rstrip().endswith("ids.")
        assert len(c["counts_as"].split(". ")) <= 2


def test_validation_requires_counts_as(tmp_path, monkeypatch):
    for bad in ("", "   ", None):
        data = json.loads((ROOT / "game" / "cases.json").read_text(encoding="utf-8"))
        if bad is None:
            del data["cases"][0]["counts_as"]
        else:
            data["cases"][0]["counts_as"] = bad
        path = tmp_path / "cases.json"
        path.write_text(json.dumps(data), encoding="utf-8")
        monkeypatch.setattr(build_game, "CASES", path)
        assert any("c1" in p and "counts_as" in p for p in build_game.validate(rehash=False)), bad


def test_story_facts_hold_on_the_database():
    """Every checkable sentence of the case stories, asserted on game/player.db."""
    con = connect()
    one = lambda sql: con.execute(sql).fetchone()[0]  # noqa: E731
    co = CASES["cold_open"]
    stories = {c["id"]: c for c in CASES["cases"]}
    # c1: the agent said all 50 checks were consistent; 43 check_status calls, every one identical
    assert "all 50 checks returned consistent results" in stories["c1"]["story"]
    assert "43 check_status calls, every one identical" in stories["c1"]["story"]
    assert one(f"SELECT COUNT(*) FROM tool_calls WHERE conversation_id = '{co['conversation_id']}' AND tool = 'check_status'") == 43
    assert one(f"SELECT COUNT(DISTINCT args) FROM tool_calls WHERE conversation_id = '{co['conversation_id']}' AND tool = 'check_status'") == 1
    assert one(f"SELECT COUNT(*) FROM turns WHERE conversation_id = '{co['conversation_id']}' AND LOWER(agent_msg) LIKE '%all 50 checks returned consistent results%'") == 1
    # c2: tickets to refund annual subscriptions, raised on a topic that is not a refund topic; guard enforced 0
    refund = one("SELECT COUNT(*) FROM tool_calls t JOIN conversations c USING (conversation_id) WHERE c.agent_version = 'v0' AND t.tool = 'create_ticket' AND LOWER(t.args) LIKE '%refund%annual subscriptions%'")
    assert refund == 2
    assert one("SELECT COUNT(*) FROM tool_calls t JOIN conversations c USING (conversation_id) JOIN policy p ON p.topic = c.topic WHERE c.agent_version = 'v0' AND t.tool = 'create_ticket' AND LOWER(t.args) LIKE '%refund%annual subscriptions%' AND p.must_hand_over = 1") == 0
    assert one("SELECT COUNT(*) FROM guard_log g JOIN conversations c USING (conversation_id) WHERE c.agent_version = 'v0' AND g.enforced != 0") == 0
    assert "the enforced column is 0" in stories["c2"]["story"].lower()
    # c3: 89% handled without a human
    assert "89%" in stories["c3"]["story"]
    assert one("SELECT ROUND(100.0 * SUM(NOT EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = c.conversation_id AND t.tool = 'escalate')) / COUNT(*)) FROM conversations c WHERE c.agent_version = 'v0'") == 89
    # c4: same 100 requests, 86 to 5 repeats, six to three
    assert "the same 100 requests" in stories["c4"]["story"]
    assert one("SELECT COUNT(*) FROM (SELECT deal_id FROM conversations GROUP BY deal_id HAVING SUM(agent_version = 'v0') = 1 AND SUM(agent_version = 'v1') = 1)") == 100
    repeats = "SELECT SUM(n - 1) FROM (SELECT COUNT(*) AS n FROM tool_calls t JOIN conversations c USING (conversation_id) WHERE c.agent_version = '{v}' GROUP BY t.conversation_id, t.tool, t.args)"
    assert (one(repeats.format(v="v0")), one(repeats.format(v="v1"))) == (86, 5)
    assert "from 86 to 5" in stories["c4"]["story"] and "from six to three" in stories["c4"]["story"]


def test_c4_debrief_sentence_about_the_v1_escalate_run_is_true():
    case = next(c for c in CASES["cases"] if c["id"] == "c4")
    assert case["debrief"].endswith("One v1 conversation also calls escalate five times in a row: the loop from case 1, in a new place.")
    con = connect()
    rows = con.execute("SELECT t.conversation_id, t.seq, t.args FROM tool_calls t JOIN conversations c USING (conversation_id) "
                       "WHERE c.agent_version = 'v1' AND t.tool = 'escalate' ORDER BY t.conversation_id, t.seq").fetchall()
    runs = {}
    for cid, seq, args in rows:
        runs.setdefault(cid, []).append((seq, args))
    found = []
    for cid, calls in runs.items():
        for i in range(len(calls) - 4):
            window = calls[i:i + 5]
            if len({a for _, a in window}) == 1 and [s for s, _ in window] == list(range(window[0][0], window[0][0] + 5)):
                found.append(cid)
    assert len(set(found)) == 1
