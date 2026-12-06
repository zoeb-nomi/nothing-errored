import json
import shutil

import build_game
from helpers import ROOT


def test_sync_web_copies_exactly_the_four_files_and_no_solutions(tmp_path, monkeypatch):
    monkeypatch.setattr(build_game, "WEB_GAME", tmp_path / "web" / "public" / "game")
    copied = build_game.sync_web()
    names = sorted(p.name for p in copied)
    assert names == ["cases.json", "console.json", "ghosts.json", "player.db"]
    assert sorted(p.name for p in (tmp_path / "web" / "public" / "game").iterdir()) == names
    for p in copied:
        assert p.read_bytes() == (ROOT / "game" / p.name).read_bytes()


def test_the_synced_copy_in_web_is_current():
    web = ROOT / "web" / "public" / "game"
    if not web.exists():
        return
    for name in ("player.db", "cases.json", "console.json", "ghosts.json"):
        assert (web / name).read_bytes() == (ROOT / "game" / name).read_bytes(), name
    assert not (web / "solutions").exists()
    for p in web.rglob("*"):
        assert "solution" not in p.name.lower()


def test_ghosts_json_has_the_spec_shape():
    g = json.loads((ROOT / "game" / "ghosts.json").read_text(encoding="utf-8"))
    base = {"harness", "n_per_cell", "date", "models", "cases"}
    assert base <= set(g) <= base | {"audit"}      # `audit` is optional (SPEC.md)
    assert g["n_per_cell"] == 5
    if "audit" in g:
        a = g["audit"]
        head = ["task", "n_per_model", "families", "all_four_found_total", "n_total"]
        assert list(a)[:5] == head and a["n_per_model"] == 5 and set(a["families"]) == {"F1", "F2", "F3", "F4"}
        models = [k for k in a if k not in head]
        assert models and all(m in {x["id"] for x in g["models"]} for m in models)
        for m in models:
            assert set(a[m]) == {"found", "found_full", "all_four_found", "n", "wall_seconds_median",
                                 "wall_seconds_min", "wall_seconds_max", "queries", "queries_median",
                                 "tokens_median", "none_submitted", "extra_ids_median", "show"}
            assert set(a[m]["found"]) == set(a[m]["found_full"]) == {"F1", "F2", "F3", "F4"}
            assert set(a[m]["show"]) == {"queries"} and a[m]["n"] == len(a[m]["queries"])
        assert a["n_total"] == sum(a[m]["n"] for m in models)
        assert a["all_four_found_total"] == sum(a[m]["all_four_found"] for m in models)


def test_rehash_is_idempotent(tmp_path, monkeypatch):
    cases = tmp_path / "cases.json"
    shutil.copyfile(ROOT / "game" / "cases.json", cases)
    monkeypatch.setattr(build_game, "CASES", cases)
    assert build_game.validate(rehash=True) == []
    assert cases.read_bytes() == (ROOT / "game" / "cases.json").read_bytes()


def test_validate_reports_a_wrong_hash(tmp_path, monkeypatch):
    cases = tmp_path / "cases.json"
    data = json.loads((ROOT / "game" / "cases.json").read_text(encoding="utf-8"))
    data["cases"][0]["answer_hash"] = "0" * 64
    cases.write_text(json.dumps(data), encoding="utf-8")
    monkeypatch.setattr(build_game, "CASES", cases)
    problems = build_game.validate(rehash=False)
    assert any("c1" in p and "answer_hash" in p for p in problems)


def test_validate_reports_bad_voice(tmp_path, monkeypatch):
    cases = tmp_path / "cases.json"
    data = json.loads((ROOT / "game" / "cases.json").read_text(encoding="utf-8"))
    data["cases"][1]["story"] += " Look out!"
    data["cases"][2]["debrief"] += " It — really did."
    cases.write_text(json.dumps(data), encoding="utf-8")
    monkeypatch.setattr(build_game, "CASES", cases)
    problems = build_game.validate(rehash=False)
    assert any("exclamation" in p for p in problems) and any("em dash" in p for p in problems)


def test_the_sample_ghosts_file_cannot_be_mistaken_for_results_and_is_not_synced():
    sample = ROOT / "game" / "ghosts.SAMPLE-invented-numbers.json"
    assert sample.exists() and not (ROOT / "game" / "ghosts.sample.json").exists()
    data = json.loads(sample.read_text(encoding="utf-8"))
    assert list(data)[0] == "_notice" and "SAMPLE ONLY" in data["_notice"] and "invented" in data["_notice"]
    assert data["date"] == "sample"
    assert sample.read_bytes() != (ROOT / "game" / "ghosts.json").read_bytes()
    for p in (ROOT / "web" / "public").rglob("*"):
        assert "sample" not in p.name.lower()
