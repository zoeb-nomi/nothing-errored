import json
import re
import subprocess
import sys

import run_models
from helpers import ROOT, load


def dry_run(*extra):
    return subprocess.run([sys.executable, str(ROOT / "harness" / "run_models.py"), "--dry-run", *extra],
                          capture_output=True, text=True, timeout=120, cwd=ROOT)


def test_dry_run_prints_one_command_per_run_and_calls_no_model():
    p = dry_run("--models", "claude-haiku-5-5,claude-sonnet-5-5", "--cases", "c1,c2", "--n", "2")
    assert p.returncode == 0, p.stderr
    commands = [l for l in p.stdout.splitlines() if l.startswith("[")]
    assert len(commands) == 2 * 2 * 2
    assert "8 runs" in p.stdout


def test_command_line_restricts_the_tools_to_the_two_commands():
    flags = run_models.claude_flags("claude-haiku-5-5", 3)
    assert flags[0] == "-p"
    assert flags[flags.index("--model") + 1] == "claude-haiku-5-5"
    assert flags[flags.index("--tools") + 1] == "Bash"
    allowed = flags[flags.index("--allowedTools") + 1:flags.index("--allowedTools") + 3]
    assert allowed == ["Bash(python3 q.py *)", "Bash(python3 submit.py *)"]
    assert flags[flags.index("--permission-mode") + 1] == "dontAsk"
    assert flags[flags.index("--permission-prompts") + 1] == "none"
    for must in ("--strict-mcp-config", "--disable-slash-commands", "--safe-mode", "--no-session-persistence"):
        assert must in flags
    joined = " ".join(flags)
    for forbidden in ("Read", "Grep", "Glob", "Web", "Agent", "Edit", "Write", "dangerously", "bypass"):
        assert forbidden not in joined
    assert flags[flags.index("--output-format") + 1] == "stream-json"


def test_run_directory_is_outside_the_repository_and_holds_four_files():
    cases = load("game/cases.json")
    console = load("game/console.json")
    d = run_models.make_run_dir(cases["cases"][0], cases, console)
    try:
        assert ROOT not in d.resolve().parents
        assert sorted(p.name for p in d.iterdir()) == ["CASE.md", "player.db", "q.py", "submit.py"]
        text = (d / "CASE.md").read_text()
        assert "Hint" not in text and "hint" not in text.lower()
        assert cases["cases"][0]["debrief"] not in text
        assert "CREATE TABLE tool_calls" in text and "{schema}" not in text
        assert (d / "player.db").read_bytes() == (ROOT / "game" / "player.db").read_bytes()
        assert "MAX_QUERIES = 40" in (d / "q.py").read_text()
        submit_text = (d / "submit.py").read_text()
        assert cases["cases"][0]["answer_hash"] in submit_text
        assert cases["cases"][1]["answer_hash"] not in submit_text
    finally:
        import shutil
        shutil.rmtree(d, ignore_errors=True)


def test_case_text_contains_no_hint_and_no_plain_answer():
    cases = load("game/cases.json")
    sol = load("game/solutions/solutions.json")
    console = load("game/console.json")
    for case in cases["cases"]:
        md = run_models.case_markdown(case, console, cases["cold_open"])
        for hint in case["hints"]:
            assert hint not in md
        assert case["debrief"] not in md
        assert sol[case["id"]]["plain_answer"] not in md
        assert case["story"] in md and case["question"] in md and case["counts_as"] in md
        assert case["answer_format"]["kind"] in md


def test_measured_runs_need_full_model_ids():
    p = dry_run("--models", "haiku", "--cases", "c1", "--n", "1")
    assert p.returncode != 0 and "full model ids" in (p.stderr + p.stdout)


def test_playtest_writes_under_playtests(tmp_path):
    p = dry_run("--playtest", "--models", "haiku", "--cases", "c1", "--n", "1")
    assert p.returncode == 0 and "runs/2026-12-06/playtests" in p.stdout


def test_dry_run_leaves_nothing_behind_and_prints_no_machine_path():
    # A dry run must create no output folder. It is pointed at a folder that does not exist
    # (the real runs/<date>/models folder exists once the measured runs are recorded).
    out = ROOT / "runs" / "dry-run-must-not-create-this"
    assert not out.exists()
    try:
        p = dry_run("--models", "claude-haiku-5-5", "--cases", "c1", "--n", "1", "--out", str(out.relative_to(ROOT)))
        assert p.returncode == 0
        assert "/Users/" not in p.stdout and "/private/" not in p.stdout and "/var/" not in p.stdout
        assert not out.exists()
    finally:
        if out.exists():
            import shutil
            shutil.rmtree(out)


def test_parse_stream_reads_model_and_usage():
    raw = "\n".join(json.dumps(e) for e in [
        {"type": "system", "subtype": "init", "tools": ["Bash"], "mcp_servers": [], "model": "claude-haiku-5-5",
         "permissionMode": "dontAsk"},
        {"type": "result", "subtype": "success", "is_error": False, "num_turns": 3, "total_cost_usd": 0.01,
         "usage": {"input_tokens": 1}, "modelUsage": {"claude-haiku-5-5": {}}, "duration_ms": 5}])
    info = run_models.parse_stream(raw)
    assert info["model_id"] == "claude-haiku-5-5" and info["tools"] == ["Bash"] and info["subtype"] == "success"


def test_scrub_removes_machine_paths(tmp_path):
    d = tmp_path / "nothing-errored-run-abc"
    d.mkdir()
    out = run_models.scrub(f"cwd {d} and {run_models.ROOT} and home", d)
    assert str(d) not in out and str(run_models.ROOT) not in out
    assert "<run-dir>" in out and "<project>" in out


def test_two_runs_in_parallel_share_no_run_directory_and_no_transcript(tmp_path):
    """--jobs N: every run gets its own run directory (own q.py, own transcript) and its own output folder."""
    import shutil
    import subprocess
    from concurrent.futures import ThreadPoolExecutor

    cases = load("game/cases.json")
    console = load("game/console.json")
    case = cases["cases"][0]
    jobs = [("claude-haiku-5-5", 1), ("claude-haiku-5-5", 2), ("claude-sonnet-5-5", 1), ("claude-sonnet-5-5", 2)]

    def work(job):
        model, n = job
        return run_models.run_one(model, case, cases, console, n, tmp_path / "out", 3.0, 60, True, True)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(work, jobs))
    dirs = [r["run_dir"] for r in results]
    try:
        assert len(set(dirs)) == len(dirs) == 4
        assert len({r["dest"] for r in results}) == 4
        assert all(r["dest"].startswith(str(tmp_path / "out")) for r in results)

        def query(args):
            i, d = args
            return subprocess.run([sys.executable, "q.py", f"SELECT {i + 1} AS marker"], cwd=d,
                                  capture_output=True, text=True, timeout=60)

        with ThreadPoolExecutor(max_workers=4) as pool:
            procs = list(pool.map(query, enumerate(dirs)))
        assert all(p.returncode == 0 for p in procs), [p.stderr for p in procs]
        for i, d in enumerate(dirs):
            lines = [json.loads(l) for l in (__import__("pathlib").Path(d) / "transcript.jsonl").read_text().splitlines()]
            assert [l["sql"] for l in lines] == [f"SELECT {i + 1} AS marker"]
    finally:
        for d in dirs:
            shutil.rmtree(d, ignore_errors=True)


def test_run_models_saves_the_reduced_stream_scrubbed():
    source = (run_models.HARNESS / "run_models.py").read_text(encoding="utf-8")
    assert '"claude_output.jsonl").write_text(scrub(reduce_stream(raw), run_dir)' in source


def full_stream():
    """A stream shaped like the real one: every field the reducer must drop is present."""
    sid = {"session_id": "5db3d4cc", "uuid": "8f034a73"}
    events = [
        {"type": "system", "subtype": "init", "model": "claude-haiku-5-5", "tools": ["Bash"], "mcp_servers": [],
         "permissionMode": "dontAsk", "slash_commands": [], "skills": [], "claude_code_version": "2.1.334",
         "apiKeySource": "none", "sandbox_enabled": False, "plugins": [{"name": "p"}], "cwd": "/tmp/x",
         "startup_timing": {"a": 1}, "scratchpad_path": "/tmp/s", **sid},
        {"type": "system", "subtype": "thinking_tokens", "estimated_tokens": 3, **sid},
        {"type": "rate_limit_event", "rate_limit_info": {"status": "ok"}, **sid},
        {"type": "mystery_event", "payload": 1},
        {"type": "assistant", "request_id": "req_1", "parent_tool_use_id": None, "timestamp": "2026-12-06T10:00:00Z",
         "message": {"role": "assistant", "model": "claude-haiku-5-5", "id": "msg_1", "usage": {"input_tokens": 1},
                     "content": [{"type": "thinking", "thinking": "think", "signature": "sig"},
                                 {"type": "text", "text": "hello"},
                                 {"type": "tool_use", "id": "toolu_1", "name": "Bash",
                                  "input": {"command": 'python3 q.py "SELECT 1"'}}]}, **sid},
        {"type": "user", "timestamp": "2026-12-06T10:00:01Z", "tool_use_result": {"stdout": "1"},
         "tool_result_meta": [{"id": "toolu_1"}],
         "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "toolu_1", "content": "1",
                                                 "is_error": False}]}, **sid},
        {"type": "system", "subtype": "post_turn_summary", **sid},
        {"type": "system", "subtype": "task_summary", **sid},
        {"type": "result", "subtype": "success", "is_error": False, "num_turns": 2, "duration_ms": 5,
         "duration_api_ms": 4, "stop_reason": "end_turn", "terminal_reason": "completed", "result": "done",
         "total_cost_usd": 0.01, "permission_denials": [{"tool_name": "Bash", "tool_input": {"command": "ls"}}],
         "usage": {"input_tokens": 6, "output_tokens": 8, "service_tier": "standard", "output_tokens_details": {"thinking_tokens": 2},
                   "iterations": [{"input_tokens": 1}]},
         "modelUsage": {"claude-haiku-5-5": {"inputTokens": 6, "outputTokens": 8, "costUSD": 0.01, "contextWindow": 1000,
                                             "maxOutputTokens": 100, "provider": "firstParty"}},
         "credential_expires_at": "2026-12-29", **sid},
    ]
    return "\n".join(json.dumps(e) for e in events) + "\n"


def test_reducer_drops_ids_cost_plugins_and_unknown_events():
    reduced = run_models.reduce_stream(full_stream())
    for banned in ("session_id", "request_id", "rate_limit", "plugins", "startup_timing", "total_cost_usd", "uuid",
                   "costUSD", "credential", "scratchpad", "signature", "tool_result_meta", "mystery"):
        assert banned not in reduced, banned
    events = [json.loads(l) for l in reduced.splitlines()]
    assert [e["type"] for e in events] == ["system", "assistant", "user", "result"]
    assert set(events[0]) == {"type", "subtype", "model", "tools", "mcp_servers", "permissionMode", "slash_commands",
                              "skills", "claude_code_version", "apiKeySource", "sandbox_enabled"}
    assert set(events[1]) == {"type", "message", "timestamp"} and set(events[1]["message"]) == {"role", "content", "model"}
    assert events[1]["message"]["content"] == [
        {"type": "thinking", "thinking": "think"}, {"type": "text", "text": "hello"},
        {"type": "tool_use", "name": "Bash", "input": {"command": 'python3 q.py "SELECT 1"'}}]
    assert events[2]["message"]["content"] == [{"type": "tool_result", "content": "1"}]
    res = events[3]
    assert res["usage"] == {"input_tokens": 6, "output_tokens": 8, "output_tokens_details": {"thinking_tokens": 2}}
    assert res["modelUsage"] == {"claude-haiku-5-5": {"inputTokens": 6, "outputTokens": 8}}
    assert res["permission_denials"] == {"count": 1, "tools": ["Bash"]}
    assert res["result"] == "done" and res["stop_reason"] == "end_turn" and res["num_turns"] == 2


def test_reduced_stream_still_audits_and_parses():
    import summarise
    reduced = run_models.reduce_stream(full_stream())
    audit = summarise.audit_raw(reduced)
    assert audit["commands"] == ['python3 q.py "SELECT 1"'] and audit["offending"] == [] and audit["has_result"]
    info = run_models.parse_stream(reduced)
    assert info["model_id"] == "claude-haiku-5-5" and info["subtype"] == "success" and info["tools"] == ["Bash"]


def test_reduce_meta_has_no_cost_ids_or_paths(tmp_path):
    (tmp_path / "transcript.jsonl").write_text(
        json.dumps({"ts": 1, "sql": "SELECT 1", "rows": 1, "error": None}) + "\n"
        + json.dumps({"ts": 2, "case": "c1", "answer": "x", "normalised": "x", "correct": False}) + "\n")
    meta = {"model_id": "m", "exit_state": "ok", "wall_seconds": 1.5, "cost_usd": 0.5, "session_id": "s",
            "usage": {"input_tokens": 3, "service_tier": "standard", "iterations": [{"input_tokens": 1}]}}
    out = run_models.reduce_meta(meta, tmp_path / "transcript.jsonl")
    assert out["usage"] == {"input_tokens": 3} and out["queries"] == 1 and out["submissions"] == 1
    assert out["wall_seconds"] == 1.5 and out["exit_state"] == "ok"
    text = json.dumps(out)
    for banned in ("cost", "session", "request", "/Users", "/tmp"):
        assert banned not in text
