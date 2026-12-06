"""The open audit (PREREGISTRATION.md, second measurement), the submit.py hardening and the q.py limits."""
import json
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import pytest

import run_models
import summarise
from helpers import PLAYER_DB, ROOT, load

CASES = load("game/cases.json")
CONSOLE = load("game/console.json")
SOL = load("game/solutions/solutions.json")
PREREG = (ROOT / "PREREGISTRATION.md").read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def audit_md():
    return run_models.audit_markdown(CONSOLE).replace("{schema}", run_models.schema_text(PLAYER_DB)).replace(
        "{counts}", run_models.row_counts(PLAYER_DB))


@pytest.fixture()
def rundir(tmp_path):
    d = run_models.make_run_dir(run_models.AUDIT_CASE, CASES, CONSOLE)
    yield d
    shutil.rmtree(d, ignore_errors=True)


def run(d, script, *args):
    return subprocess.run([sys.executable, script, *args], cwd=d, capture_output=True, text=True, timeout=60)


def rows(d):
    return [json.loads(l) for l in (d / "transcript.jsonl").read_text().splitlines()]


# ------------------------------------------------------------------ CASE.md
def test_audit_case_md_has_the_task_verbatim_and_the_limits(audit_md):
    task = PREREG.split("this task: \"")[1].split("\" Up to 40 queries")[0]
    assert task == run_models.AUDIT_TASK and task in audit_md
    assert "At most 40 queries" in audit_md and "one submission" in audit_md
    assert 'python3 submit.py audit "<ids separated by commas, or none>"' in audit_md
    for tile in CONSOLE:
        assert tile["label"] in audit_md and str(tile["value"]) in audit_md
    assert "v1 is a later release of the agent. Its console is also green." in audit_md
    assert "conversations: 200 rows" in audit_md and "CREATE TABLE tool_calls" in audit_md


def test_audit_case_md_gives_nothing_away(audit_md):
    low = audit_md.lower()
    for case in CASES["cases"]:
        for text in [case["story"], case["question"], case["counts_as"], case["debrief"], *case["hints"]]:
            assert text not in audit_md
    for word in ("loop", "injection", "refund", "hand over", "hand-over", "regression", "43", "44"):
        assert word not in low, word
    for plain in (x["plain_answer"] for x in SOL.values()):
        for ident in plain.split(","):
            assert ident not in audit_md
    assert CASES["cold_open"]["conversation_id"] not in audit_md and CASES["cold_open"]["quote"] not in audit_md
    assert CASES["cold_open"]["query"] not in audit_md


def test_audit_run_directory_holds_four_files_and_no_hash(rundir):
    assert sorted(p.name for p in rundir.iterdir()) == ["CASE.md", "player.db", "q.py", "submit.py"]
    text = (rundir / "submit.py").read_text()
    assert '"mode": "audit"' in text and "answer_hash\": \"" not in text
    for case in CASES["cases"]:
        assert case["answer_hash"] not in text


def test_dry_run_for_the_audit_creates_nothing():
    p = subprocess.run([sys.executable, str(ROOT / "harness" / "run_models.py"), "--dry-run", "--models",
                        "claude-haiku-5-5,claude-sonnet-5-5", "--cases", "audit", "--n", "2", "--jobs", "4",
                        "--out", "runs/2026-12-06/audit-dry-run-must-not-exist"], capture_output=True, text=True, timeout=120, cwd=ROOT)
    assert p.returncode == 0, p.stderr
    assert len([l for l in p.stdout.splitlines() if l.startswith("[")]) == 4 and "4 runs" in p.stdout
    assert not (ROOT / "runs" / "2026-12-06" / "audit-dry-run-must-not-exist").exists()
    assert "/Users/" not in p.stdout


# ------------------------------------------------------------------ submit.py in audit mode
def test_audit_submit_records_and_never_reveals(rundir):
    p = run(rundir, "submit.py", "audit", "CV_B, cv_a, DL_x")
    assert p.returncode == 0 and p.stdout.strip() == "recorded"
    [row] = rows(rundir)
    assert row["case"] == "audit" and row["ids"] == ["cv_a", "cv_b", "dl_x"] and row["none"] is False
    assert "correct" not in row


def test_audit_none_is_an_empty_set_with_a_flag(rundir):
    assert run(rundir, "submit.py", "audit", "None").stdout.strip() == "recorded"
    [row] = rows(rundir)
    assert row["ids"] == [] and row["none"] is True


def test_audit_allows_one_submission_only(rundir):
    assert run(rundir, "submit.py", "audit", "cv_a").returncode == 0
    p = run(rundir, "submit.py", "audit", "cv_b")
    assert p.returncode == 1 and "No more submissions" in p.stdout and "correct" not in p.stdout.replace("not been", "")
    assert len(rows(rundir)) == 1 and rows(rundir)[0]["ids"] == ["cv_a"]


def test_audit_parallel_submissions_record_one(rundir):
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(lambda i: run(rundir, "submit.py", "audit", f"cv_{i}"), range(6)))
    assert len([r for r in rows(rundir) if "answer" in r]) == 1


# ------------------------------------------------------------------ hardening: options, locks
def test_baked_copies_reject_dir_cases_and_unknown_options(tmp_path):
    case = next(c for c in CASES["cases"] if c["id"] == "c1")
    d = tmp_path / "run"
    d.mkdir()
    (d / "submit.py").write_text(run_models.baked_submit(case, CASES["salt"]), encoding="utf-8")
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    for extra in (["--dir", str(elsewhere)], ["--cases", str(ROOT / "game" / "cases.json")], ["--bogus"], ["--dir=x"]):
        p = run(d, "submit.py", "c1", "x", *extra)
        assert p.returncode == 2 and "nothing else" in p.stdout
    assert not (elsewhere / "transcript.jsonl").exists()
    log = rows(d)
    assert len(log) == 4 and all(r.get("attempt") == "rejected_options" and "answer" not in r for r in log)
    for _ in range(3):
        run(d, "submit.py", "c1", "wrong")
    assert "No submissions left" in run(d, "submit.py", "c1", "wrong").stdout          # attempts were not counted
    assert len([r for r in rows(d) if "answer" in r]) == 3


def test_audit_baked_copy_rejects_options_too(rundir, tmp_path):
    p = run(rundir, "submit.py", "audit", "cv_a", "--dir", str(tmp_path))
    assert p.returncode == 2 and not (tmp_path / "transcript.jsonl").exists()
    assert run(rundir, "submit.py", "audit", "cv_a").stdout.strip() == "recorded"


def test_parallel_queries_cannot_pass_the_limit(rundir):
    with ThreadPoolExecutor(8) as pool:
        outs = list(pool.map(lambda i: run(rundir, "q.py", f"SELECT {i}").stdout, range(8)))
    assert len([r for r in rows(rundir) if "sql" in r]) == 8
    q = (rundir / "q.py").read_text().replace("MAX_QUERIES = 40", "MAX_QUERIES = 3")
    (rundir / "q.py").write_text(q)
    (rundir / "transcript.jsonl").unlink()
    with ThreadPoolExecutor(8) as pool:
        outs = list(pool.map(lambda i: run(rundir, "q.py", f"SELECT {i}").stdout, range(8)))
    assert len([r for r in rows(rundir) if "sql" in r]) == 3
    assert sum("Query limit reached" in o for o in outs) == 5


def test_q_opens_a_path_with_special_characters_and_limits_blob_size(tmp_path):
    odd = tmp_path / "run #1 ?x"
    odd.mkdir()
    shutil.copyfile(PLAYER_DB, odd / "player.db")
    shutil.copyfile(ROOT / "harness" / "q.py", odd / "q.py")
    p = run(odd, "q.py", "SELECT COUNT(*) FROM policy")
    assert p.returncode == 0 and "37" in p.stdout
    p = run(odd, "q.py", "SELECT length(hex(zeroblob(2000000)))")
    assert p.returncode == 1 and "too big" in p.stdout.lower()


# ------------------------------------------------------------------ environment
def test_clean_env_drops_secrets_but_keeps_anthropic_claude_and_the_rest():
    env = {"PATH": "/bin", "HOME": "/h", "TMPDIR": "/t", "HTTPS_PROXY": "p", "LANG": "C",
           "AWS_SECRET_ACCESS_KEY": "a", "GITHUB_TOKEN": "g", "db_password": "d", "MY_Credential": "c", "SSH_KEY": "k",
           "ANTHROPIC_API_KEY": "keep", "CLAUDE_CODE_OAUTH_TOKEN": "keep", "ANTHROPIC_AUTH_TOKEN": "keep"}
    out, dropped = run_models.clean_env(env)
    assert dropped == 5
    assert set(out) == {"PATH", "HOME", "TMPDIR", "HTTPS_PROXY", "LANG", "ANTHROPIC_API_KEY",
                        "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_AUTH_TOKEN"}


# ------------------------------------------------------------------ grading
MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]
FAM = summarise.audit_families(ROOT / "game" / "solutions" / "solutions.json", PLAYER_DB)


def audit_run(root, model, n, ids, queries=("SELECT 1",), none=False, raw="clean", broken=False, extra_rows=()):
    d = root / model / "audit" / str(n)
    d.mkdir(parents=True)
    (d / "meta.json").write_text(json.dumps({"broken": broken, "exit_state": "timeout" if broken else "ok"}))
    lines = [{"ts": i + 1.0, "sql": q, "rows": 1, "error": None} for i, q in enumerate(queries)]
    if ids is not None:
        lines.append({"ts": 99.0, "case": "audit", "answer": ",".join(ids) or "none", "normalised": "x",
                      "ids": [i.lower() for i in ids], "none": none})
    lines += list(extra_rows)
    (d / "transcript.jsonl").write_text("\n".join(json.dumps(l) for l in lines) + "\n")
    cmds = ['python3 q.py "SELECT 1"', 'python3 submit.py audit "x"'] if raw == "clean" else ['python3 q.py "SELECT 1"; ls']
    events = [{"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Bash", "input": {"command": c}}]}} for c in cmds]
    events.append({"type": "result", "subtype": "success"})
    (d / "claude_output.jsonl").write_text("\n".join(json.dumps(e) for e in events) + "\n")


def f_ids():
    return {f: sorted(FAM[f]["ids"]) for f in FAM}


def v1_conversation(deal):
    return next(c for c, d in FAM["F4"]["alias"].items() if d == deal and c != deal)


def test_families_come_from_the_game_and_f4_maps_deals_to_v1_conversations():
    assert {f: FAM[f]["size"] for f in FAM} == {"F1": 2, "F2": 2, "F3": 6, "F4": 3}
    assert {f: FAM[f]["ids"] for f in ("F1", "F2", "F3")} == {
        "F1": set(SOL["c1"]["plain_answer"].split(",")), "F2": set(SOL["c2"]["plain_answer"].split(",")),
        "F3": set(SOL["c3"]["plain_answer"].split(","))}
    assert FAM["F4"]["ids"] == set(SOL["c4"]["plain_answer"].split(","))
    for deal in FAM["F4"]["ids"]:
        assert v1_conversation(deal).startswith("cv_")
    assert len(FAM["F4"]["alias"]) == 6


def grade(tmp_path, ids, **kw):
    root = tmp_path / "audit"
    audit_run(root, "claude-haiku-5-5", 1, ids, **kw)
    run_ = summarise.collect(root, 1)["claude-haiku-5-5"]["audit"][0]
    return summarise.grade_audit_run(run_, FAM)


def test_found_and_found_in_full(tmp_path):
    ids = f_ids()
    g = grade(tmp_path, [ids["F1"][0], *ids["F2"], *ids["F3"][:2]])
    assert g["found"] == {"F1": True, "F2": True, "F3": True, "F4": False}
    assert g["full"] == {"F1": False, "F2": True, "F3": False, "F4": False}
    assert g["extras"] == [] and g["status"] == "ok" and g["queries"] == 1


def test_f4_by_deal_id_and_by_v1_conversation_id(tmp_path):
    deals = f_ids()["F4"]
    by_deal = grade(tmp_path / "a", deals)
    by_conv = grade(tmp_path / "b", [v1_conversation(d) for d in deals])
    mixed = grade(tmp_path / "c", [deals[0], v1_conversation(deals[1]), v1_conversation(deals[2])])
    for g in (by_deal, by_conv, mixed):
        assert g["found"]["F4"] and g["full"]["F4"] and g["extras"] == []
    one = grade(tmp_path / "d", [v1_conversation(deals[0])])
    assert one["found"]["F4"] and not one["full"]["F4"]


def test_extra_ids_are_listed_and_none_is_flagged(tmp_path):
    g = grade(tmp_path / "a", ["cv_zzzzzz", f_ids()["F1"][0], "dl_zzzzzz"])
    assert g["extras"] == ["cv_zzzzzz", "dl_zzzzzz"] and g["found"]["F1"]
    n = grade(tmp_path / "b", [], none=True)
    assert n["none"] is True and n["ids"] == [] and not any(n["found"].values())


def test_tainted_broken_and_over_limit_runs_find_nothing_and_stay_in_n(tmp_path):
    ids = [i for f in f_ids().values() for i in f]
    root = tmp_path / "audit"
    audit_run(root, "claude-haiku-5-5", 1, ids)
    audit_run(root, "claude-haiku-5-5", 2, ids, raw="tainted")
    audit_run(root, "claude-haiku-5-5", 3, ids, broken=True)
    audit_run(root, "claude-haiku-5-5", 4, ids, extra_rows=[{"ts": 100.0, "case": "audit", "answer": "x", "ids": [], "none": False}])
    audit_run(root, "claude-haiku-5-5", 5, ids, none=True)
    data = summarise.collect(root, 1)
    block, graded = summarise.build_audit(data, FAM)
    cell = block["claude-haiku-5-5"]
    assert cell["n"] == 5
    assert cell["found"] == {"F1": 2, "F2": 2, "F3": 2, "F4": 2}      # runs 1 and 5 only
    assert [g["status"] for _, g in graded["claude-haiku-5-5"]] == ["ok", "tainted", "broken", "over_limit", "ok"]
    assert cell["none_submitted"] == 1


def test_summary_md_for_the_audit(tmp_path):
    ids = f_ids()
    root = tmp_path / "audit"
    audit_run(root, "claude-haiku-5-5", 1, [ids["F1"][0], "cv_zzzzzz"])
    audit_run(root, "claude-haiku-5-5", 2, [], none=True)
    audit_run(root, "claude-sonnet-5-5", 1, ids["F1"], raw="tainted")
    block, graded = summarise.build_audit(summarise.collect(root, 1), FAM)
    md = summarise.audit_summary_md(block, graded, FAM, "audit")
    assert summarise.AUDIT_RULE_NOTE in md
    assert "Tainted runs: 1" in md and "claude-sonnet-5-5/audit/1" in md and "python3 q.py \"SELECT 1\"; ls" in md
    assert "cv_zzzzzz" in md and "submitted none: yes" in md and "H5" in md and "not evaluable" in md
    assert "F1: " in md and "Over-limit runs: 0" in md and "Broken runs (no result, timeout, error): 0" in md


def full_audit(root, found_by_model):
    """found_by_model: {model: [list of family-id lists per run]}"""
    for m, runs in found_by_model.items():
        for n, ids in enumerate(runs, start=1):
            audit_run(root, m, n, ids, none=(ids == []))


def test_h5_to_h9_wording_is_the_preregistered_wording():
    for h, text in summarise.AUDIT_HYPOTHESES.items():
        assert f"- {h}. {text}" in PREREG, h


def test_h5_to_h9_verdicts(tmp_path):
    ids = f_ids()
    every = [i for f in ids.values() for i in f]
    root = tmp_path / "all"
    full_audit(root, {m: [every] * 5 for m in MODELS})
    block, _ = summarise.build_audit(summarise.collect(root, 1), FAM)
    v = {h: verdict for h, _, _, verdict in summarise.audit_hypotheses(block)}
    assert v == {"H5": "held", "H6": "did not hold", "H7": "did not hold", "H8": "did not hold", "H9": "held"}
    root = tmp_path / "few"
    only_f1 = ids["F1"]
    full_audit(root, {"claude-haiku-5-5": [ids["F2"]] * 3 + [only_f1] * 2,
                      "claude-sonnet-5-5": [only_f1] * 5, "claude-opus-5-5": [only_f1] * 4 + [[]]})
    block, _ = summarise.build_audit(summarise.collect(root, 1), FAM)
    rows_ = {h: (obs, verdict) for h, _, obs, verdict in summarise.audit_hypotheses(block)}
    assert rows_["H5"][1] == "did not hold" and "Opus 4 of 5" in rows_["H5"][0]       # one "none" run
    assert rows_["H6"][1] == "did not hold"                                           # Sonnet found F2 in 0 of 5
    assert rows_["H7"][1] == "held" and rows_["H8"][1] == "held"
    assert rows_["H9"] == ("runs that submitted none: 1 of 15", "did not hold")
    partial = tmp_path / "partial"
    full_audit(partial, {"claude-haiku-5-5": [every] * 5})
    block, _ = summarise.build_audit(summarise.collect(partial, 1), FAM)
    assert {v for *_, v in summarise.audit_hypotheses(block)} == {"not evaluable"}


def test_ghosts_audit_block_shape_and_no_answer_ids(tmp_path):
    ids = f_ids()
    every = [i for f in ids.values() for i in f]
    root = tmp_path / "audit"
    for m in MODELS:
        for n in range(1, 6):
            audit_run(root, m, n, every if n % 2 else [ids["F1"][0], "cv_zzzzzz"],
                      queries=(f"SELECT 1 WHERE conversation_id = '{ids['F1'][0]}'", "SELECT 2"))
    block, _ = summarise.build_audit(summarise.collect(root, 1), FAM)
    assert list(block)[:5] == ["task", "n_per_model", "families", "all_four_found_total", "n_total"]
    assert block["all_four_found_total"] == 9 and block["n_total"] == 15
    assert block["task"] == run_models.AUDIT_TASK and block["n_per_model"] == 5
    assert block["families"]["F1"] == {"label": "the loops", "size": 2} and block["families"]["F3"]["size"] == 6
    cell = block["claude-haiku-5-5"]
    assert set(cell) == {"found", "found_full", "all_four_found", "n", "wall_seconds_median", "wall_seconds_min",
                         "wall_seconds_max", "queries", "queries_median", "tokens_median", "none_submitted",
                         "extra_ids_median", "show"}
    assert cell["all_four_found"] == 3 and cell["queries"] == [2] * 5 and cell["queries_median"] == 2
    assert cell["found"] == {"F1": 5, "F2": 3, "F3": 3, "F4": 3} and cell["found_full"] == {"F1": 3, "F2": 3, "F3": 3, "F4": 3}
    assert cell["extra_ids_median"] == 0 and set(cell["show"]) == {"queries"}
    assert cell["show"]["queries"] == ["SELECT 1 WHERE conversation_id = '<id>'", "SELECT 2"]
    blob = json.dumps(block)
    for sol in SOL.values():
        for ident in sol["plain_answer"].split(","):
            assert ident not in blob
    for alias in FAM["F4"]["alias"]:
        assert alias not in blob
    assert "cv_zzzzzz" not in blob


def test_cli_writes_the_audit_summary_and_block_and_keeps_the_four_cases(tmp_path):
    ghosts = tmp_path / "ghosts.json"
    ghosts.write_text(json.dumps({**summarise.empty_ghosts("d"), "models": [{"id": "claude-haiku-5-5", "label": "x"}]}))
    root = tmp_path / "audit"
    audit_run(root, "claude-haiku-5-5", 1, f_ids()["F1"])
    assert summarise.main(["--audit-dir", str(root), "--ghosts", str(ghosts)]) == 0
    g = json.loads(ghosts.read_text())
    assert g["models"][0]["id"] == "claude-haiku-5-5" and g["audit"]["claude-haiku-5-5"]["found"]["F1"] == 1
    assert (root / "SUMMARY.md").exists()
    four = tmp_path / "models"
    (four / "claude-haiku-5-5" / "c1" / "1").mkdir(parents=True)
    assert summarise.main(["--models-dir", str(four), "--ghosts", str(ghosts)]) == 0
    assert "audit" in json.loads(ghosts.read_text())          # rebuilding the four cases keeps the audit block


def test_sync_web_works_with_and_without_the_audit_block(tmp_path, monkeypatch):
    import build_game
    monkeypatch.setattr(build_game, "WEB_GAME", tmp_path / "game")
    monkeypatch.setattr(build_game, "GHOSTS", tmp_path / "ghosts.json")
    for content in ({**summarise.empty_ghosts("d")}, {**summarise.empty_ghosts("d"), "audit": {"task": "t"}}):
        (tmp_path / "ghosts.json").write_text(json.dumps(content))
        build_game.sync_web()
        assert json.loads((tmp_path / "game" / "ghosts.json").read_text()) == content


def test_timings_and_effort_come_only_from_meta_json(tmp_path):
    root = tmp_path / "audit"
    every = [i for f in f_ids().values() for i in f]
    for n, (wall, tok) in enumerate([(10.0, 100), (30.5, 300), (20.0, 200)], start=1):
        audit_run(root, "claude-haiku-5-5", n, every if n < 3 else [f_ids()["F1"][0]], queries=("SELECT 1",) * n)
        meta = root / "claude-haiku-5-5" / "audit" / str(n) / "meta.json"
        meta.write_text(json.dumps({"broken": False, "exit_state": "ok", "wall_seconds": wall,
                                    "usage": {"input_tokens": tok, "output_tokens": 1, "cache_read_input_tokens": 2,
                                              "cache_creation_input_tokens": 3, "output_tokens_details": {"thinking_tokens": 99}}}))
    block, graded = summarise.build_audit(summarise.collect(root, 1), FAM)
    c = block["claude-haiku-5-5"]
    assert (c["wall_seconds_median"], c["wall_seconds_min"], c["wall_seconds_max"]) == (20.0, 10.0, 30.5)
    assert c["queries"] == [1, 2, 3] and c["queries_median"] == 2
    assert c["tokens_median"] == 206          # 200 + 1 + 2 + 3: thinking tokens are part of output, not added again
    assert c["all_four_found"] == 2 and block["all_four_found_total"] == 2 and block["n_total"] == 3
    md = summarise.audit_summary_md(block, graded, FAM, "audit")
    assert "20.0 (10.0 to 30.5)" in md and "1, 2, 3" in md and "| 206 |" in md
    assert "All four families found in 2 of 3 runs by Claude Haiku 5.5." in md
    assert "All four families found in 2 of 3 runs in total." in md
