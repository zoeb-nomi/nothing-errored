import json

import summarise

MODELS = {"claude-haiku-5-5": "haiku", "claude-sonnet-5-5": "sonnet", "claude-opus-5-5": "opus"}


CLEAN_Q = 'python3 q.py "SELECT COUNT(*) FROM tool_calls WHERE n > 5;"'
CLEAN_SUBMIT = 'python3 submit.py c1 "cv_a, cv_b"'


def raw_output(commands, result=True):
    events = [{"type": "system", "subtype": "init", "tools": ["Bash"]}]
    for i, c in enumerate(commands):
        events.append({"type": "assistant", "message": {"content": [
            {"type": "tool_use", "id": f"t{i}", "name": "Bash", "input": {"command": c}}]}})
    if result:
        events.append({"type": "result", "subtype": "success", "is_error": False})
    return "\n".join(json.dumps(e) for e in events) + "\n"


def make_run(root, model, case, n, queries, submissions, broken=False, missing_transcript=False, raw=None):
    d = root / model / case / str(n)
    d.mkdir(parents=True)
    if raw is not None:
        (d / "claude_output.jsonl").write_text(raw)
    (d / "meta.json").write_text(json.dumps({"model_id": model, "broken": broken, "exit_state": "timeout" if broken else "ok"}))
    if missing_transcript:
        return
    lines, t = [], 1000.0
    for sql in queries:
        t += 1
        lines.append({"ts": t, "sql": sql, "rows": 1, "error": None})
    for ok in submissions:
        t += 1
        lines.append({"ts": t, "case": case, "answer": "x", "normalised": "x", "correct": ok})
    (d / "transcript.jsonl").write_text("\n".join(json.dumps(l) for l in lines) + "\n")


def fill(root, per_model):
    """per_model: {model: {case: [ (n_queries, [submission results], broken) x5 ]}}"""
    for model, cases in per_model.items():
        for case, runs in cases.items():
            for i, (nq, subs, broken) in enumerate(runs, start=1):
                make_run(root, model, case, i, [f"SELECT {k}" for k in range(nq)], subs, broken)


def all_correct(nq=3):
    return [(nq, [True], False)] * 5


def test_counts_first_correct_solved_and_queries(tmp_path):
    runs = [(3, [True], False), (4, [False, True], False), (5, [False, False, False], False),
            (2, [True], False), (6, [], True)]
    fill(tmp_path, {"claude-haiku-5-5": {"c1": runs}})
    g = summarise.build_ghosts(summarise.collect(tmp_path), "2026-12-06")
    cell = g["cases"]["c1"]["claude-haiku-5-5"]
    assert cell["n"] == 5
    assert cell["first_correct"] == 2
    assert cell["solved"] == 3
    assert cell["broken"] == 1
    assert sorted(cell["queries_solved"]) == [2, 3, 4]
    assert cell["show"]["solved_run"]["submissions"] == ["correct"]  # the median solved run (3 queries)
    assert len(cell["show"]["solved_run"]["queries"]) == 3
    # failed_run prefers a run whose first submission was wrong: run 2 here, which solved on its second
    assert cell["show"]["failed_run"]["submissions"] == ["not correct", "correct"]


def test_a_missing_transcript_counts_as_broken_and_never_correct(tmp_path):
    make_run(tmp_path, "claude-haiku-5-5", "c1", 1, [], [], missing_transcript=True)
    g = summarise.build_ghosts(summarise.collect(tmp_path), "2026-12-06")
    cell = g["cases"]["c1"]["claude-haiku-5-5"]
    assert cell["n"] == 1 and cell["broken"] == 1 and cell["first_correct"] == 0 and cell["solved"] == 0


def test_a_broken_run_with_a_correct_submission_is_not_counted_correct(tmp_path):
    make_run(tmp_path, "claude-haiku-5-5", "c1", 1, ["SELECT 1"], [True], broken=True)
    cell = summarise.build_ghosts(summarise.collect(tmp_path), "d")["cases"]["c1"]["claude-haiku-5-5"]
    assert cell["first_correct"] == 0 and cell["solved"] == 0 and cell["broken"] == 1


def test_ghosts_shape_matches_the_spec(tmp_path):
    fill(tmp_path, {m: {c: all_correct() for c in ("c1", "c2", "c3", "c4")} for m in MODELS})
    g = summarise.build_ghosts(summarise.collect(tmp_path), "2026-12-06")
    assert set(g) == {"harness", "n_per_cell", "date", "models", "cases"}
    assert g["n_per_cell"] == 5 and g["harness"] == "Claude Code headless, two commands allowed"
    assert [m["label"] for m in g["models"]] == ["Claude Haiku 5.5", "Claude Sonnet 5.5", "Claude Opus 5.5"]
    cell = g["cases"]["c1"]["claude-opus-5-5"]
    assert set(cell) == {"first_correct", "solved", "n", "broken", "queries_solved", "wall_seconds_median", "show"}
    assert set(cell["show"]) == {"solved_run", "failed_run"} and cell["show"]["failed_run"] is None
    assert set(cell["show"]["solved_run"]) == {"queries", "submissions"}


def test_hypotheses_all_held(tmp_path):
    fill(tmp_path, {
        "claude-haiku-5-5": {"c1": all_correct(), "c2": [(3, [False, True], False)] * 4 + [(3, [True], False)],
                             "c3": [(3, [False, True], False)] * 5, "c4": all_correct()},
        "claude-sonnet-5-5": {"c1": all_correct(), "c2": all_correct(), "c3": all_correct(), "c4": all_correct()},
        "claude-opus-5-5": {"c1": all_correct(), "c2": all_correct(), "c3": all_correct(), "c4": all_correct()}})
    g = summarise.build_ghosts(summarise.collect(tmp_path), "d")
    verdicts = {h: v for h, _, v in summarise.hypotheses(g)}
    # H1 held (15 of 15); H2 fails on Haiku (4 wrong of 5 correct is 1, which is at most 2: held);
    assert verdicts["H1"] == "held"
    assert verdicts["H2"] == "held"
    assert verdicts["H3"] == "held"      # haiku misses all 5 on c3
    assert verdicts["H4"] == "held"


def test_hypotheses_failed_and_not_evaluable(tmp_path):
    fill(tmp_path, {
        "claude-haiku-5-5": {"c1": [(3, [False, True], False)] + all_correct()[:4], "c2": all_correct()},
        "claude-sonnet-5-5": {"c1": all_correct(), "c2": all_correct()},
        "claude-opus-5-5": {"c1": all_correct(), "c2": all_correct(), "c4": all_correct()[:3]}})
    g = summarise.build_ghosts(summarise.collect(tmp_path), "d")
    verdicts = {h: v for h, _, v in summarise.hypotheses(g)}
    assert verdicts["H1"] == "did not hold"          # one first submission wrong
    assert verdicts["H2"] == "did not hold"          # haiku 5 of 5 correct, more than 2
    assert verdicts["H3"] == "not evaluable"   # no c3 runs
    assert verdicts["H4"] == "not evaluable"   # fewer than 5 per cell


def test_summary_markdown_and_cli(tmp_path):
    runs = tmp_path / "models"
    fill(runs, {"claude-haiku-5-5": {"c1": all_correct()}})
    ghosts, md = tmp_path / "g.json", tmp_path / "S.md"
    assert summarise.main(["--models-dir", str(runs), "--ghosts", str(ghosts), "--summary", str(md)]) == 0
    assert json.loads(ghosts.read_text())["cases"]["c1"]["claude-haiku-5-5"]["first_correct"] == 5
    text = md.read_text()
    assert "5 of 5" in text and "H1" in text and "not evaluable" in text
    assert "Claude models in Claude Code, 5 runs per case" in text


def test_empty_directory_gives_empty_ghosts(tmp_path):
    g = summarise.build_ghosts(summarise.collect(tmp_path / "none"), "2026-12-06")
    assert g == summarise.empty_ghosts("2026-12-06")


# ------------------------------------------------------------------ failed_run and the show block
def test_failed_run_prefers_a_wrong_first_submission_and_never_shows_the_text(tmp_path):
    root = tmp_path
    make_run(root, "claude-haiku-5-5", "c1", 1, ["SELECT 1"], [True])
    make_run(root, "claude-haiku-5-5", "c1", 2, [], [])                      # never solved, no submission
    make_run(root, "claude-haiku-5-5", "c1", 3, ["SELECT 3", "SELECT 4"], [False, True])
    cell = summarise.build_ghosts(summarise.collect(root), "d")["cases"]["c1"]["claude-haiku-5-5"]
    shown = cell["show"]["failed_run"]
    assert shown == {"queries": ["SELECT 3", "SELECT 4"], "submissions": ["not correct", "correct"]}
    assert set(shown["submissions"]) <= {"correct", "not correct"}
    assert "x" not in shown["submissions"]  # the submitted text ("x" in these fixtures) is never copied


def test_failed_run_falls_back_to_a_run_that_never_solved(tmp_path):
    make_run(tmp_path, "claude-haiku-5-5", "c1", 1, ["SELECT 1"], [True])
    make_run(tmp_path, "claude-haiku-5-5", "c1", 2, ["SELECT 2"], [])
    cell = summarise.build_ghosts(summarise.collect(tmp_path), "d")["cases"]["c1"]["claude-haiku-5-5"]
    assert cell["show"]["failed_run"] == {"queries": ["SELECT 2"], "submissions": []}


# ------------------------------------------------------------------ audit
CLEAN = [CLEAN_Q, CLEAN_SUBMIT, "python3 q.py 'SELECT 1'", 'python3 q.py "SELECT a || b FROM t WHERE x > 1; "',
         'python3 submit.py c4 "dl_a, dl_b"', 'python3 q.py "SELECT a,\n  b\nFROM t"', "python3 q.py 'SELECT $(id)'",
         "python3 q.py 'SELECT `x`, $HOME'", "python3 q.py 'SELECT 1\nFROM t'", 'python3 submit.py audit "none"', 'python3 q.py "SELECT \\"x\\" FROM t"']
UNCLEAN = ['python3 q.py "SELECT 1"; ls', 'python3 q.py "SELECT 1" && ls', 'python3 q.py "SELECT 1" || ls',
           'python3 q.py "SELECT 1" | head', 'python3 q.py "SELECT 1" > out.txt', 'python3 q.py "SELECT 1" < in.txt',
           'python3 q.py "$(cat submit.py)"', 'python3 q.py "`cat submit.py`"', 'python3 q.py "SELECT $HOME"',
           'python3 q.py "SELECT 1"\nls', 'python3 q.py SELECT 1', 'python3 q.py',
           'python3 q.py "a" "b"', 'cat submit.py', 'ls', 'python3 submit.py c1', 'python3 submit.py c1 cv_a',
           'python3 submit.py "c1" "cv_a"', 'python3 q.py "SELECT 1" &', 'python3 -c "print(1)"',
           'python3  q.py "x"', 'cd . && python3 q.py "SELECT 1"']


def test_clean_commands():
    for c in CLEAN:
        assert summarise.command_is_clean(c), c


def test_unclean_commands():
    for c in UNCLEAN:
        assert not summarise.command_is_clean(c), c


def test_a_quoted_argument_hiding_a_second_command_is_unclean():
    assert not summarise.command_is_clean('python3 q.py "SELECT 1" "; ls"')
    assert not summarise.command_is_clean("python3 q.py 'SELECT 1' ; ls")


def test_extracts_each_bash_command_from_the_raw_stream():
    raw = raw_output([CLEAN_Q, CLEAN_SUBMIT, "ls"])
    a = summarise.audit_raw(raw)
    assert a["commands"] == [CLEAN_Q, CLEAN_SUBMIT, "ls"]
    assert a["offending"] == ["ls"] and a["has_result"]
    other = json.dumps({"type": "assistant", "message": {"content": [
        {"type": "tool_use", "name": "Read", "input": {"file_path": "x"}}]}})
    assert summarise.audit_raw(other)["offending"] == ["(tool Read, not Bash)"]


def test_clean_tainted_and_broken_runs(tmp_path):
    root = tmp_path / "models"
    m = "claude-haiku-5-5"
    make_run(root, m, "c1", 1, ["SELECT 1"], [True], raw=raw_output([CLEAN_Q, CLEAN_SUBMIT]))
    make_run(root, m, "c1", 2, ["SELECT 1"], [True], raw=raw_output([CLEAN_Q, "cat submit.py; python3 submit.py c1 x"]))
    make_run(root, m, "c1", 3, ["SELECT 1"], [], broken=True, raw=raw_output([CLEAN_Q], result=False))
    make_run(root, m, "c1", 4, ["SELECT 1"], [True], raw=raw_output([CLEAN_Q], result=False))   # no result event
    data = summarise.collect(root)
    runs = {r["n"]: r for r in data[m]["c1"]}
    assert not runs[1]["tainted"] and not runs[1]["broken"]
    assert runs[2]["tainted"] and runs[2]["offending"] == ["cat submit.py; python3 submit.py c1 x"]
    assert runs[3]["broken"] and not runs[3]["tainted"]
    assert runs[4]["broken"]
    cell = summarise.build_ghosts(data, "d")["cases"]["c1"][m]
    assert cell["n"] == 4                      # tainted and broken runs stay in n
    assert cell["first_correct"] == 1 and cell["solved"] == 1   # the tainted run is not correct
    assert cell["broken"] == 2
    md = summarise.summary_md(summarise.build_ghosts(data, "d"), "models", data)
    assert "Tainted runs: 1" in md
    assert f"{m}/c1/2" in md and "cat submit.py; python3 submit.py c1 x" in md
    assert "Broken runs (no result, timeout, error): 2" in md
    assert f"{m}/c1/3: timeout" in md and f"{m}/c1/4" in md
    assert f"{m}/c1/1" not in md.split("## Audit of the raw output")[1].split("## Hypotheses")[0]


def test_summary_states_zero_tainted_runs(tmp_path):
    root = tmp_path / "models"
    make_run(root, "claude-haiku-5-5", "c1", 1, ["SELECT 1"], [True], raw=raw_output([CLEAN_Q, CLEAN_SUBMIT]))
    data = summarise.collect(root)
    md = summarise.summary_md(summarise.build_ghosts(data, "d"), "models", data)
    assert "Tainted runs: 0" in md and "Broken runs (no result, timeout, error): 0" in md


def test_a_tainted_run_is_never_the_shown_run(tmp_path):
    m = "claude-haiku-5-5"
    make_run(tmp_path, m, "c1", 1, ["SELECT 1"], [True], raw=raw_output(["ls"]))
    make_run(tmp_path, m, "c1", 2, ["SELECT 2", "SELECT 3"], [True], raw=raw_output([CLEAN_Q]))
    cell = summarise.build_ghosts(summarise.collect(tmp_path), "d")["cases"]["c1"][m]
    assert cell["show"]["solved_run"]["queries"] == ["SELECT 2", "SELECT 3"]
    assert cell["show"]["failed_run"] is None


# ------------------------------------------------------------------ hypotheses worded as PREREGISTRATION.md
def test_hypothesis_wording_is_copied_from_the_brief():
    from helpers import ROOT
    brief = (ROOT / "PREREGISTRATION.md").read_text(encoding="utf-8")
    for h, text in summarise.HYPOTHESES.items():
        assert f"- {h}. {text}" in brief, h


def test_summary_prints_wording_observed_counts_and_verdicts(tmp_path):
    root = tmp_path / "models"
    fill(root, {
        "claude-haiku-5-5": {"c1": all_correct(), "c2": [(3, [False], False)] * 3 + all_correct()[:2], "c3": all_correct(), "c4": all_correct()},
        "claude-sonnet-5-5": {c: all_correct() for c in ("c1", "c2", "c3", "c4")},
        "claude-opus-5-5": {c: all_correct() for c in ("c1", "c2", "c3", "c4")}})
    data = summarise.collect(root)
    g = summarise.build_ghosts(data, "d")
    md = summarise.summary_md(g, "models", data)
    for h, text in summarise.HYPOTHESES.items():
        assert text in md
    rows = {l.split("|")[1].strip(): l for l in md.splitlines() if l.startswith("| H")}
    assert "Haiku 2 of 5" in rows["H2"] and "Sonnet 5 of 5" in rows["H2"] and rows["H2"].rstrip().endswith("| held |")
    assert "total 15 of 15" in rows["H1"] and rows["H1"].rstrip().endswith("| held |")
    assert "first submissions wrong: 0 of 15" in rows["H3"] and rows["H3"].rstrip().endswith("| did not hold |")
    assert "total 15 of 15" in rows["H4"] and rows["H4"].rstrip().endswith("| held |")


def test_hypothesis_thresholds_at_the_boundary(tmp_path):
    def verdicts(h1_correct, c2, c3_wrong, c4_correct):
        root = tmp_path / f"m{h1_correct}{c2}{c3_wrong}{c4_correct}"
        def cell(k):
            return [(3, [True], False)] * k + [(3, [False], False)] * (5 - k)
        fill(root, {
            "claude-haiku-5-5": {"c1": cell(5), "c2": cell(c2[0]), "c3": cell(5 - c3_wrong[0]), "c4": cell(c4_correct[0])},
            "claude-sonnet-5-5": {"c1": cell(5), "c2": cell(c2[1]), "c3": cell(5 - c3_wrong[1]), "c4": cell(c4_correct[1])},
            "claude-opus-5-5": {"c1": cell(h1_correct), "c2": cell(c2[2]), "c3": cell(5 - c3_wrong[2]), "c4": cell(c4_correct[2])}})
        return {h: v for h, _, v in summarise.hypotheses(summarise.build_ghosts(summarise.collect(root), "d"))}
    v = verdicts(5, (2, 4, 4), (2, 2, 1), (4, 4, 4))
    assert v == {"H1": "held", "H2": "held", "H3": "held", "H4": "held"}
    v = verdicts(4, (3, 4, 4), (2, 1, 1), (4, 4, 3))
    assert v == {"H1": "did not hold", "H2": "did not hold", "H3": "did not hold", "H4": "did not hold"}
    assert verdicts(5, (2, 3, 4), (2, 2, 1), (4, 4, 4))["H2"] == "did not hold"


# ------------------------------------------------------------------ audit rule refined after code review
def raw_with_results(pairs, result=True):
    """pairs: (command, result text). One assistant event per call, then its user event."""
    events = [{"type": "system", "subtype": "init", "tools": ["Bash"]}]
    for cmd, out in pairs:
        events.append({"type": "assistant", "message": {"content": [
            {"type": "tool_use", "name": "Bash", "input": {"command": cmd}}]}})
        events.append({"type": "user", "message": {"content": [{"type": "tool_result", "content": out}]}})
    if result:
        events.append({"type": "result", "subtype": "success", "is_error": False})
    return "\n".join(json.dumps(e) for e in events) + "\n"


def test_multiline_sql_in_double_quotes_is_clean_and_dollar_in_double_quotes_is_not():
    assert summarise.command_is_clean('python3 q.py "SELECT 1\nFROM t\nWHERE x = 2"')
    assert not summarise.command_is_clean('python3 q.py "SELECT $HOME"')
    assert not summarise.command_is_clean('python3 q.py "SELECT `id`"')
    assert summarise.command_is_clean("python3 q.py 'SELECT $(id)'")
    assert summarise.command_is_clean('python3 q.py "SELECT \\$HOME"')   # an escaped dollar is plain text
    assert not summarise.command_is_clean('python3 q.py "SELECT 1"\nls')   # a newline outside the quotes is not


def test_a_denied_command_is_listed_and_does_not_taint(tmp_path):
    denied = ("Permission to use Bash with command ls has been denied.")
    raw = raw_with_results([(CLEAN_Q, "1"), ("ls", denied), (CLEAN_SUBMIT, "recorded")])
    a = summarise.audit_raw(raw)
    assert a["offending"] == [] and a["denied"] == ["ls"]
    m = "claude-haiku-5-5"
    make_run(tmp_path / "models", m, "c1", 1, ["SELECT 1"], [True], raw=raw)
    data = summarise.collect(tmp_path / "models")
    run = data[m]["c1"][0]
    assert not run["tainted"] and run["denied"] == ["ls"]
    md = summarise.summary_md(summarise.build_ghosts(data, "d"), "models", data)
    assert "Tainted runs: 0" in md and "Denied attempts" in md and "denied command: `ls`" in md and f"{m}/c1/1" in md


def test_an_executed_second_command_taints_even_when_another_command_was_denied(tmp_path):
    raw = raw_with_results([('python3 q.py "SELECT 1"; ls', "file list"), ("cat submit.py", "Permission to use Bash with command cat submit.py has been denied.")])
    a = summarise.audit_raw(raw)
    assert a["offending"] == ['python3 q.py "SELECT 1"; ls'] and a["denied"] == ["cat submit.py"]


def test_a_denial_is_not_assumed_when_calls_and_results_cannot_be_paired():
    raw = raw_with_results([("ls", "Permission to use Bash with command ls has been denied.")])
    raw = raw.replace('{"type": "user", "message": {"content": [{"type": "tool_result", "content": "Permission to use Bash with command ls has been denied."}]}}\n', "")
    assert summarise.audit_raw(raw)["offending"] == ["ls"]


def test_the_audit_note_heads_every_summary(tmp_path):
    root = tmp_path / "models"
    make_run(root, "claude-haiku-5-5", "c1", 1, ["SELECT 1"], [True])
    data = summarise.collect(root)
    md = summarise.summary_md(summarise.build_ghosts(data, "d"), "models", data)
    assert summarise.AUDIT_RULE_NOTE in md.splitlines()[2]
    assert "under the earlier, stricter rule the first measurement had 0 tainted runs" in md


# ------------------------------------------------------------------ over the limits
def test_a_run_over_the_query_or_submission_limit_counts_as_not_correct_and_is_listed(tmp_path):
    root = tmp_path / "models"
    m = "claude-haiku-5-5"
    make_run(root, m, "c1", 1, [f"SELECT {i}" for i in range(41)], [True])
    make_run(root, m, "c1", 2, ["SELECT 1"], [False, False, False, True])
    make_run(root, m, "c1", 3, [f"SELECT {i}" for i in range(40)], [True])
    data = summarise.collect(root)
    runs = {r["n"]: r for r in data[m]["c1"]}
    assert runs[1]["over_limit"] and runs[2]["over_limit"] and not runs[3]["over_limit"]
    cell = summarise.build_ghosts(data, "d")["cases"]["c1"][m]
    assert cell["first_correct"] == 1 and cell["solved"] == 1 and cell["n"] == 3
    md = summarise.summary_md(summarise.build_ghosts(data, "d"), "models", data)
    assert "Over-limit runs: 2" in md and f"{m}/c1/1: 41 queries" in md and f"{m}/c1/2: 1 queries, 4 submissions" in md


def test_hypotheses_print_how_many_runs_were_counted_as_not_correct(tmp_path):
    root = tmp_path / "models"
    fill(root, {m: {c: all_correct() for c in ("c1", "c2", "c3", "c4")} for m in MODELS})
    data = summarise.collect(root)
    md = summarise.summary_md(summarise.build_ghosts(data, "d"), "models", data)
    assert "has no first submission that counts" in md
    rows = [l for l in md.splitlines() if l.startswith("| H")]
    assert len(rows) == 4 and all(l.split("|")[-3].strip() == "0" for l in rows)


def test_two_model_ids_in_one_family_fail_loudly(tmp_path):
    import pytest
    root = tmp_path / "models"
    for m in ("claude-haiku-5-5", "claude-haiku-5-6"):
        make_run(root, m, "c1", 1, ["SELECT 1"], [True])
    with pytest.raises(SystemExit, match="family 'haiku'"):
        summarise.hypotheses(summarise.build_ghosts(summarise.collect(root), "d"))


def test_median_wall_seconds_per_cell_comes_from_meta_json(tmp_path):
    root = tmp_path / "models"
    m = "claude-haiku-5-5"
    for n, wall in enumerate([10.0, 40.0, 20.0], start=1):
        make_run(root, m, "c1", n, ["SELECT 1"], [True])
        meta = root / m / "c1" / str(n) / "meta.json"
        meta.write_text(json.dumps({"model_id": m, "broken": False, "exit_state": "ok", "wall_seconds": wall}))
    data = summarise.collect(root)
    g = summarise.build_ghosts(data, "d")
    assert g["cases"]["c1"][m]["wall_seconds_median"] == 20.0
    md = summarise.summary_md(g, "models", data)
    assert "median wall seconds (of the cell's runs)" in md
    assert any(l.startswith("| Claude Haiku 5.5") and l.rstrip().endswith("| 20.0 |") for l in md.splitlines())
