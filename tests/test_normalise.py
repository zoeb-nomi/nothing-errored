import json

from helpers import ROOT
from submit import normalise

VECTORS = json.loads((ROOT / "tests" / "normalise_vectors.json").read_text(encoding="utf-8"))


def test_at_least_fifteen_vectors_and_all_kinds():
    assert len(VECTORS) >= 15
    assert {v["kind"] for v in VECTORS} == {"id_set", "text_set", "integer"}


def test_every_vector():
    for v in VECTORS:
        assert normalise(v["input"], v["kind"]) == v["expected"], v


def test_normalising_twice_changes_nothing():
    for v in VECTORS:
        once = normalise(v["input"], v["kind"])
        assert normalise(once, v["kind"]) == once
