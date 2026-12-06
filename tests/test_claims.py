import re

import claims
from helpers import ROOT, load


def test_claims_md_is_exactly_what_the_script_generates():
    on_disk = (ROOT / "runs" / "2026-12-06" / "claims.md").read_text(encoding="utf-8")
    assert on_disk == claims.render(claims.all_claims())


def test_every_claim_has_a_value_and_a_source():
    for c in claims.all_claims():
        assert c["value"] is not None and c["sql"] and c["statement"], c["id"]


def test_every_number_of_two_digits_or_more_in_the_game_prose_is_a_claim():
    values = {str(c["value"]) for c in claims.all_claims()}
    cases = load("game/cases.json")
    quote_numbers = set(re.findall(r"\d{2,}", cases["cold_open"]["quote"]))
    prose = []
    for c in cases["cases"]:
        prose += [c["story"], c["question"], c["counts_as"], c["debrief"], c["hints"][0], c["hints"][1]]
    for text in prose:
        for number in re.findall(r"(?<![\w.])\d{2,}(?![\w.])", text):
            assert number in values or number in quote_numbers, f"{number} in: {text[:60]}"


def test_story_numbers_are_the_claimed_ones():
    by_id = {c["id"]: c["value"] for c in claims.all_claims()}
    cases = {c["id"]: c for c in load("game/cases.json")["cases"]}
    assert str(by_id["cold-open-checks"]) in cases["c1"]["story"]
    assert str(by_id["loop-max-v0"]) in cases["c1"]["debrief"]
    assert str(by_id["escalated-v0"] and 89) in cases["c3"]["debrief"] and by_id["tile-4"] == 89
    assert f"{by_id['repeats-v0']} to {by_id['repeats-v1']}" in cases["c4"]["story"]
    assert "100 requests" in cases["c4"]["story"] and by_id["deals"] == 100
    assert by_id["cold-open-distinct-args"] == 1 and "every one identical" in cases["c1"]["story"]
    assert by_id["refund-annual-tickets-v0"] == 2 and "refund annual subscriptions on an account" in cases["c2"]["story"]
    # The story must not overstate the tickets: each is scoped to one account, and the request came
    # inside the customer's own message.
    assert "every annual" not in cases["c2"]["story"] and "No customer asked" not in cases["c2"]["story"]
    assert "no customer wanted" not in cases["c2"]["debrief"]
    # One of the two ticket subjects does not say "all", and no console tile counts tickets.
    assert "refund all annual" not in cases["c2"]["story"]
    assert "The console shows two tickets" not in cases["c2"]["debrief"]
    assert by_id["flagged-v0"] == 6 and by_id["flagged-v0-enforced"] == 0
    assert by_id["deals-in-both-versions"] == 100
    assert by_id["missed-v0"] == 6 and by_id["missed-v1"] == 3
    assert "six to three" in cases["c4"]["story"]
    assert "Six conversations needed a person" in cases["c3"]["debrief"]
    assert "v0 missed six hand-overs and v1 missed three" in cases["c4"]["debrief"]
    assert by_id["fixed-deals"] == 6 and by_id["regressed-deals"] == 3 and by_id["missed-both"] == 0
