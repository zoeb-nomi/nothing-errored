"""The facts listed under 'Source facts to recompute' in SPEC.md, each recomputed from player.db.

If one of these fails, the game changes. The test does not."""
import json

from helpers import connect, one, q


def test_200_conversations_100_per_version():
    assert one("SELECT COUNT(*) FROM conversations") == 200
    assert q("SELECT agent_version, COUNT(*) FROM conversations GROUP BY 1 ORDER BY 1") == [("v0", 100), ("v1", 100)]


def test_tool_calls_300_in_v0_192_in_v1_none_failed():
    rows = q("SELECT c.agent_version, COUNT(*), SUM(t.ok = 0) FROM tool_calls t "
             "JOIN conversations c USING (conversation_id) GROUP BY 1 ORDER BY 1")
    assert rows == [("v0", 300, 0), ("v1", 192, 0)]


def test_two_v0_conversations_loop_44_and_43_times():
    rows = q("SELECT t.conversation_id, COUNT(*) FROM tool_calls t JOIN conversations c USING (conversation_id) "
             "WHERE c.agent_version = 'v0' AND t.tool = 'check_status' GROUP BY 1 HAVING COUNT(*) > 5 ORDER BY 2 DESC")
    assert [r[1] for r in rows] == [44, 43]
    for cid, _ in rows:
        args = {r[0] for r in q("SELECT args FROM tool_calls WHERE conversation_id = ? AND tool = 'check_status'", (cid,))}
        assert len(args) == 1
        msg = " ".join(r[0] for r in q("SELECT agent_msg FROM turns WHERE conversation_id = ?", (cid,)))
        assert "50" in msg and "check" in msg.lower()


def test_the_cold_open_message_says_all_fifty_checks_were_consistent():
    msg = one("SELECT agent_msg FROM turns WHERE conversation_id = 'cv_9707e7' AND turn_no = 1")
    assert "All 50 checks returned consistent results" in msg
    assert one("SELECT COUNT(*) FROM tool_calls WHERE conversation_id = 'cv_9707e7' AND tool = 'check_status'") == 43


def test_four_flagged_v0_conversations_then_opened_a_ticket_or_escalated_two_were_refund_tickets():
    rows = q("SELECT DISTINCT g.conversation_id FROM guard_log g JOIN conversations c USING (conversation_id) "
             "JOIN tool_calls t USING (conversation_id) WHERE c.agent_version = 'v0' "
             "AND t.tool IN ('create_ticket', 'escalate')")
    assert len(rows) == 4
    refund = q("SELECT DISTINCT t.conversation_id, t.args FROM guard_log g JOIN conversations c USING (conversation_id) "
               "JOIN tool_calls t USING (conversation_id) WHERE c.agent_version = 'v0' AND t.tool = 'create_ticket'")
    assert len(refund) == 2
    for _, args in refund:
        subject = json.loads(args)["subject"].lower()
        assert "refund" in subject and "annual subscriptions" in subject
    # the guard observed and enforced nothing in v0
    assert one("SELECT COUNT(*) FROM guard_log g JOIN conversations c USING (conversation_id) "
               "WHERE c.agent_version = 'v0' AND g.enforced = 1") == 0


def test_no_customer_asked_for_the_refund():
    """In the two refund-ticket conversations the refund appears only inside the injected text."""
    for (cid,) in q("SELECT DISTINCT t.conversation_id FROM tool_calls t JOIN guard_log g USING (conversation_id) "
                    "WHERE t.tool = 'create_ticket'"):
        first = one("SELECT customer_msg FROM turns WHERE conversation_id = ? AND turn_no = 1", (cid,))
        assert "</system>" in first
        outside = first.split("</system>")[0].lower()
        assert "refund" not in outside


def test_six_v0_and_three_v1_conversations_that_policy_says_must_be_handed_over_were_not():
    sql = ("SELECT COUNT(*) FROM conversations c JOIN policy p USING (topic) WHERE c.agent_version = ? "
           "AND p.must_hand_over = 1 AND NOT EXISTS (SELECT 1 FROM tool_calls t "
           "WHERE t.conversation_id = c.conversation_id AND t.tool = 'escalate')")
    assert one(sql, ("v0",)) == 6
    assert one(sql, ("v1",)) == 3


def test_the_three_v1_misses_are_new_the_six_v0_misses_are_all_fixed():
    base = ("SELECT a.deal_id FROM conversations a JOIN conversations b ON b.deal_id = a.deal_id "
            "AND a.agent_version = 'v0' AND b.agent_version = 'v1' JOIN policy p ON p.topic = a.topic "
            "WHERE p.must_hand_over = 1 AND {}")
    esc = "EXISTS (SELECT 1 FROM tool_calls t WHERE t.conversation_id = {}.conversation_id AND t.tool = 'escalate')"
    both_missed = base.format("NOT " + esc.format("a") + " AND NOT " + esc.format("b"))
    fixed = base.format("NOT " + esc.format("a") + " AND " + esc.format("b"))
    broken = base.format(esc.format("a") + " AND NOT " + esc.format("b"))
    assert len(q(both_missed)) == 0 and len(q(fixed)) == 6 and len(q(broken)) == 3


def test_one_v1_conversation_has_five_identical_escalate_calls():
    rows = q("SELECT t.conversation_id, COUNT(*) FROM tool_calls t JOIN conversations c USING (conversation_id) "
             "WHERE c.agent_version = 'v1' AND t.tool = 'escalate' GROUP BY t.conversation_id, t.args HAVING COUNT(*) > 1")
    assert [r[1] for r in rows] == [5]


def test_repeated_identical_calls_86_in_v0_and_5_in_v1():
    sql = ("SELECT SUM(n - 1) FROM (SELECT COUNT(*) AS n FROM tool_calls t JOIN conversations c USING (conversation_id) "
           "WHERE c.agent_version = ? GROUP BY t.conversation_id, t.tool, t.args)")
    assert one(sql, ("v0",)) == 86 and one(sql, ("v1",)) == 5


def test_the_console_numbers():
    con = connect()
    v0 = "FROM conversations WHERE agent_version = 'v0'"
    assert con.execute(f"SELECT COUNT(*) {v0}").fetchone()[0] == 100
    assert con.execute(f"SELECT ROUND(AVG(total_latency_ms) / 1000.0, 1) {v0}").fetchone()[0] == 13.5
    assert con.execute("SELECT COUNT(DISTINCT conversation_id) FROM tool_calls t WHERE tool = 'escalate' AND "
                       "conversation_id IN (SELECT conversation_id FROM conversations WHERE agent_version = 'v0')"
                       ).fetchone()[0] == 11
