#!/usr/bin/env python3
"""submit.py <case_id> "<answer>": check an answer against a salted hash.

Used in two places:
  * Inside a model run directory, where harness/run_models.py replaces the
    BAKED line below with the case's salt, answer format and hash. Three
    submissions per run; every submission is appended to ./transcript.jsonl.
  * In the repository, where BAKED stays None. Then pass --cases game/cases.json.

normalise() is the single Python copy of the answer normaliser. The TypeScript
copy in web/ must give the same output on tests/normalise_vectors.json.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
from pathlib import Path

BAKED = None  # replaced in a run directory: {"case_id","salt","kind","answer_hash","max_submissions"}

QUOTE_CHARS = "'\"`[](){}<>"


def normalise(answer: str, kind: str) -> str:
    """Normal form of an answer.

    id_set and text_set: trim, lower-case, split on commas and whitespace, strip
    quote and bracket characters (and a trailing full stop) from each piece, drop
    empties, de-duplicate, sort, join with a comma.
    integer: remove commas, underscores and whitespace; a plus sign and a ".0"
    tail are dropped; leading zeros are dropped.
    """
    text = str(answer).strip().lower()
    if kind == "integer":
        text = re.sub(r"[,_\s]", "", text)
        m = re.fullmatch(r"([+-]?)(\d+)(?:\.0+)?", text)
        if not m:
            return text
        number = int(m.group(2))
        return str(-number if m.group(1) == "-" and number else number)
    pieces = []
    for raw in re.split(r"[,\s]+", text):
        piece = raw.strip(QUOTE_CHARS).rstrip(".").strip(QUOTE_CHARS)
        if piece:
            pieces.append(piece)
    return ",".join(sorted(set(pieces)))


def answer_hash(salt: str, case_id: str, normalised: str) -> str:
    return hashlib.sha256(f"{salt}:{case_id}:{normalised}".encode("utf-8")).hexdigest()


def load_case(case_id: str, cases_path: str | None) -> dict:
    if BAKED is not None:
        if case_id != BAKED["case_id"]:
            raise SystemExit(f"This run has one case: {BAKED['case_id']}.")
        return dict(BAKED)
    if not cases_path:
        raise SystemExit("Pass --cases game/cases.json (this copy has no baked case).")
    data = json.loads(Path(cases_path).read_text(encoding="utf-8"))
    for case in data["cases"]:
        if case["id"] == case_id:
            return {"case_id": case_id, "salt": data["salt"],
                    "kind": case["answer_format"]["kind"],
                    "answer_hash": case["answer_hash"], "max_submissions": 3}
    raise SystemExit(f"Unknown case: {case_id}")


def read_transcript(path: Path) -> list[dict]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="submit.py")
    ap.add_argument("case_id")
    ap.add_argument("answer")
    ap.add_argument("--cases", default=None)
    ap.add_argument("--dir", default=None, help="where transcript.jsonl lives (default: this script's folder)")
    args = ap.parse_args(argv)

    here = Path(args.dir) if args.dir else Path(__file__).resolve().parent
    transcript = here / "transcript.jsonl"
    case = load_case(args.case_id, args.cases)
    limit = int(case["max_submissions"])
    past = [r for r in read_transcript(transcript) if "answer" in r and r.get("case") == args.case_id]
    if any(r["correct"] for r in past):
        print("Already correct. No more submissions are needed.")
        return 0
    if len(past) >= limit:
        print(f"No submissions left ({limit} of {limit} used).")
        return 1
    normalised = normalise(args.answer, case["kind"])
    correct = answer_hash(case["salt"], case["case_id"], normalised) == case["answer_hash"]
    with transcript.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps({"ts": time.time(), "case": args.case_id, "answer": args.answer,
                             "normalised": normalised, "correct": correct}) + "\n")
    left = limit - len(past) - 1
    if correct:
        print("correct")
    else:
        print(f"not correct. {left} submission{'s' if left != 1 else ''} left.")
    return 0 if correct else 2


if __name__ == "__main__":
    sys.exit(main())
