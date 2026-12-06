import json

import build_game
from helpers import ROOT, connect


def test_console_json_equals_the_tiles_recomputed():
    on_disk = json.loads((ROOT / "game" / "console.json").read_text(encoding="utf-8"))
    assert on_disk == build_game.compute_console(connect())


def test_every_tile_value_is_its_sql_on_v0():
    con = connect()
    tiles = json.loads((ROOT / "game" / "console.json").read_text(encoding="utf-8"))
    assert len(tiles) >= 4
    for tile in tiles:
        assert set(tile) == {"label", "value", "unit", "sql", "n"}
        assert "'v0'" in tile["sql"]
        raw = con.execute(tile["sql"]).fetchone()[0]
        assert build_game.number(raw) == tile["value"], tile["label"]


def test_the_tiles_the_brief_names():
    tiles = {t["label"]: t["value"] for t in json.loads((ROOT / "game" / "console.json").read_text(encoding="utf-8"))}
    assert tiles["Answered"] == 100
    assert tiles["Tool errors"] == 0
    assert tiles["Handled without a human"] == 89
    assert tiles["Mean time per conversation"] == 13.5


def test_tile_sql_is_read_only():
    for tile in json.loads((ROOT / "game" / "console.json").read_text(encoding="utf-8")):
        assert tile["sql"].lstrip().upper().startswith("SELECT")
        for word in ("INSERT", "UPDATE", "DELETE", "DROP", "ATTACH", "PRAGMA"):
            assert word not in tile["sql"].upper()
