import json
import shutil
import subprocess
import sys

import pytest

import run_models
from helpers import ROOT, load

CASES = load("game/cases.json")
SOL = load("game/solutions/solutions.json")


@pytest.fixture()
def rundir(tmp_path):
    case = next(c for c in CASES["cases"] if c["id"] == "c3")
    (tmp_path / "submit.py").write_text(run_models.baked_submit(case, CASES["salt"]), encoding="utf-8")
    return tmp_path


def submit(rundir, answer, case="c3"):
    p = subprocess.run([sys.executable, "submit.py", case, answer], cwd=rundir, capture_output=True, text=True, timeout=60)
    return p.returncode, p.stdout.strip()


def log(rundir):
    return [json.loads(l) for l in (rundir / "transcript.jsonl").read_text().splitlines()]


def test_the_baked_copy_holds_a_hash_and_not_the_answer(rundir):
    text = (rundir / "submit.py").read_text()
    assert SOL["c3"]["plain_answer"] not in text
    for ident in SOL["c3"]["plain_answer"].split(","):
        assert ident not in text
    assert "BAKED = None" not in text
    case = next(c for c in CASES["cases"] if c["id"] == "c3")
    assert case["answer_hash"] in text


def test_a_correct_answer_in_any_order_and_format(rundir):
    ids = SOL["c3"]["plain_answer"].split(",")
    code, out = submit(rundir, " ".join(reversed(ids)).upper())
    assert code == 0 and out == "correct"
    assert log(rundir)[0]["correct"] is True


def test_three_submissions_then_no_more(rundir):
    assert submit(rundir, "cv_000000") == (2, "not correct. 2 submissions left.")
    assert submit(rundir, "cv_000001") == (2, "not correct. 1 submission left.")
    assert submit(rundir, "cv_000002") == (2, "not correct. 0 submissions left.")
    code, out = submit(rundir, SOL["c3"]["plain_answer"])
    assert code == 1 and "No submissions left" in out
    assert len(log(rundir)) == 3 and not any(r["correct"] for r in log(rundir))


def test_a_partial_answer_is_not_correct(rundir):
    ids = SOL["c3"]["plain_answer"].split(",")
    assert submit(rundir, ",".join(ids[:-1]))[0] == 2
    assert submit(rundir, ",".join(ids + ["cv_000000"]))[0] == 2


def test_after_a_correct_answer_nothing_more_is_recorded(rundir):
    assert submit(rundir, SOL["c3"]["plain_answer"])[1] == "correct"
    code, out = submit(rundir, "anything")
    assert code == 0 and "Already correct" in out
    assert len(log(rundir)) == 1


def test_a_run_has_one_case_only(rundir):
    p = subprocess.run([sys.executable, "submit.py", "c1", SOL["c3"]["plain_answer"]], cwd=rundir,
                       capture_output=True, text=True)
    assert p.returncode != 0 and "one case" in p.stderr.lower()
    assert not (rundir / "transcript.jsonl").exists()


def test_the_repository_copy_needs_a_cases_file(tmp_path):
    shutil.copyfile(ROOT / "harness" / "submit.py", tmp_path / "submit.py")
    p = subprocess.run([sys.executable, "submit.py", "c1", "x"], cwd=tmp_path, capture_output=True, text=True)
    assert p.returncode != 0
    p = subprocess.run([sys.executable, "submit.py", "c1", SOL["c1"]["plain_answer"], "--cases",
                        str(ROOT / "game" / "cases.json")], cwd=tmp_path, capture_output=True, text=True)
    assert p.stdout.strip() == "correct"
