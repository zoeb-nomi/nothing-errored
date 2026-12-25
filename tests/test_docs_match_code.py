"""The descriptions of saved files in the docs match what the code saves."""
import glob
import json
import re

from helpers import ROOT


def meta_keys():
    keys = set()
    for path in glob.glob(str(ROOT / "runs" / "2026-12-06" / "*" / "*" / "*" / "*" / "meta.json")):
        keys |= set(json.loads(open(path, encoding="utf-8").read()))
    return keys


def sentences_about_meta(path):
    text = (ROOT / path).read_text(encoding="utf-8")
    return [s for s in re.split(r"(?<=[.;])\s+|\n", text) if "meta.json" in s]


def test_recorded_meta_json_holds_no_cost_id_or_path():
    keys = meta_keys()
    assert keys, "no meta.json found"
    for k in keys:
        assert "cost" not in k.lower() and k not in ("session_id", "request_id", "uuid"), k


def test_docs_do_not_say_meta_json_or_the_saved_stream_holds_a_cost_or_is_raw():
    for doc in ("harness/README.md", "SPEC.md"):
        for sentence in sentences_about_meta(doc):
            low = sentence.lower()
            # "no cost" is the honest statement; any other mention of cost next to meta.json is stale
            assert "cost" not in low.replace("no cost", ""), (doc, sentence)
        text = (ROOT / doc).read_text(encoding="utf-8").lower()
        assert "raw stream" not in text and "the raw output" not in text, doc
