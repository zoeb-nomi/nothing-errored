"""Every submission recorded in the first measurement grades the same under today's checker."""
import glob
import json

from helpers import ROOT, load
from submit import answer_hash, normalise

CASES = load("game/cases.json")
BY_ID = {c["id"]: c for c in CASES["cases"]}


def recorded():
    for path in sorted(glob.glob(str(ROOT / "runs" / "2026-12-06" / "models" / "*" / "*" / "*" / "transcript.jsonl"))):
        for line in open(path, encoding="utf-8"):
            if line.strip():
                row = json.loads(line)
                if "answer" in row:
                    yield path, row


def test_every_recorded_submission_regrades_to_what_was_recorded():
    n = 0
    for path, row in recorded():
        case = BY_ID[row["case"]]
        kind = case["answer_format"]["kind"]
        normalised = normalise(row["answer"], kind)
        correct = answer_hash(CASES["salt"], case["id"], normalised) == case["answer_hash"]
        assert normalised == row["normalised"], (path, row["answer"])
        assert correct == row["correct"], (path, row["answer"])
        n += 1
    assert n >= 60            # one first submission per run, at least; every run is graded


def test_summaries_name_the_commit_each_measurement_ran_from():
    commits = (ROOT / "runs" / "2026-12-06" / "RUN_COMMITS.md").read_text(encoding="utf-8")
    assert "the commit tagged cases-frozen" in commits and "the commit tagged audit-preregistered" in commits
    first = (ROOT / "runs" / "2026-12-06" / "models" / "SUMMARY.md").read_text(encoding="utf-8")
    audit = (ROOT / "runs" / "2026-12-06" / "audit" / "SUMMARY.md").read_text(encoding="utf-8")
    assert "the commit tagged cases-frozen" in first and "the commit tagged audit-preregistered" in audit
    assert "RUN_COMMITS.md" in first and "RUN_COMMITS.md" in audit
