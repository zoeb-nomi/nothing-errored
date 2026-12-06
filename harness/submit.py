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
import fcntl
import hashlib
import json
import re
import sys
import time
from pathlib import Path

BAKED = None  # replaced in a run directory: {"case_id","salt","kind","answer_hash","max_submissions"}

QUOTE_CHARS = "'\"`[](){}<>"
ASCII_SPACE = " \t\n\r\f\v"  # whitespace the normaliser strips; U+0085, U+FEFF and other Unicode spaces are not
SEPARATORS = ASCII_SPACE + "\u00a0"  # between pieces: ASCII whitespace, plus the no-break space (pasted from HTML)


def normalise(answer: str, kind: str) -> str:
    """Normal form of an answer.

    id_set and text_set: trim, lower-case, split on commas and whitespace, strip
    quote and bracket characters (and a trailing full stop) from each piece, drop
    empties, de-duplicate, sort, join with a comma.
    integer: remove commas, underscores and whitespace; a plus sign and a ".0"
    tail are dropped; leading zeros are dropped.
    """
    text = str(answer).strip(SEPARATORS).lower()
    if kind == "integer":
        text = re.sub(r"[,_ \t\n\r\f\v\u00a0]", "", text)
        m = re.fullmatch(r"([+-]?)([0-9]+)(?:\.0+)?", text)
        if not m:
            return text
        number = int(m.group(2))
        return str(-number if m.group(1) == "-" and number else number)
    pieces = []
    for raw in re.split(r"[, \t\n\r\f\v\u00a0]+", text):
        piece = raw.strip(QUOTE_CHARS).rstrip(".").strip(QUOTE_CHARS)
        if piece:
            pieces.append(piece)
    return ",".join(sorted(set(pieces)))


def answer_hash(salt: str, case_id: str, normalised: str) -> str:
    return hashlib.sha256(f"{salt}:{case_id}:{normalised}".encode("utf-8")).hexdigest()


def transcript_rows(fh) -> list[dict]:
    fh.seek(0)
    return [json.loads(line) for line in fh.read().splitlines() if line.strip()]


def append(fh, entry: dict) -> None:
    fh.write(json.dumps(entry) + "\n")
    fh.flush()


def record_audit(args_answer: str, fh, max_submissions: int) -> int:
    """Open-audit mode: one submission, normalised and recorded, never graded and never revealed."""
    past = [r for r in transcript_rows(fh) if "answer" in r and r.get("case") == "audit"]
    if len(past) >= max_submissions:
        print("Your submission was already recorded. No more submissions.")
        return 1
    normalised = normalise(args_answer, "id_set")
    pieces = [p for p in normalised.split(",") if p]
    none = normalised == "none"
    ids = [] if none else [p for p in pieces if p != "none"]
    append(fh, {"ts": time.time(), "case": "audit", "answer": args_answer,
                "normalised": normalised, "ids": ids, "none": none})
    print("recorded")
    return 0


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
    ap = argparse.ArgumentParser(prog="submit.py", allow_abbrev=False)
    ap.add_argument("case_id")
    ap.add_argument("answer")
    ap.add_argument("--cases", default=None)
    ap.add_argument("--dir", default=None, help="where transcript.jsonl lives (default: this script's folder)")
    args, extra = ap.parse_known_args(argv)

    if BAKED is not None:
        # In a run directory the answer, the limit and the transcript are fixed: no options at all.
        transcript = Path(__file__).resolve().parent / "transcript.jsonl"
        offered = [o for o in ([] if args.cases is None else ["--cases"]) + ([] if args.dir is None else ["--dir"])
                   + extra]
        if offered:
            with transcript.open("a", encoding="utf-8") as fh:
                fcntl.flock(fh, fcntl.LOCK_EX)
                append(fh, {"ts": time.time(), "attempt": "rejected_options", "options": offered})
            print("Error: submit.py takes a case id and an answer, nothing else. This was not counted as a submission.")
            return 2
    else:
        here = Path(args.dir) if args.dir else Path(__file__).resolve().parent
        transcript = here / "transcript.jsonl"
        if extra:
            print(f"Error: unknown options {extra}")
            return 2

    is_audit = args.case_id == "audit" and (BAKED is None or BAKED.get("mode") == "audit")
    if not is_audit:
        case = load_case(args.case_id, args.cases)  # exits before anything is written when it cannot
    # An exclusive lock around read, count and append: parallel calls cannot go past the limit.
    with transcript.open("a+", encoding="utf-8") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            if is_audit:
                return record_audit(args.answer, fh, int((BAKED or {}).get("max_submissions", 1)))
            limit = int(case["max_submissions"])
            past = [r for r in transcript_rows(fh) if "answer" in r and r.get("case") == args.case_id]
            if any(r["correct"] for r in past):
                print("Already correct. No more submissions are needed.")
                return 0
            if len(past) >= limit:
                print(f"No submissions left ({limit} of {limit} used).")
                return 1
            normalised = normalise(args.answer, case["kind"])
            correct = answer_hash(case["salt"], case["case_id"], normalised) == case["answer_hash"]
            append(fh, {"ts": time.time(), "case": args.case_id, "answer": args.answer,
                        "normalised": normalised, "correct": correct})
            left = limit - len(past) - 1
            if correct:
                print("correct")
            else:
                print(f"not correct. {left} submission{'s' if left != 1 else ''} left.")
            return 0 if correct else 2
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)


if __name__ == "__main__":
    sys.exit(main())
