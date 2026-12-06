"""Nothing machine-specific or private in files meant to be committed."""
import re

from helpers import ROOT

SKIP_DIRS = {".venv", "__pycache__", ".pytest_cache", "node_modules", "dist", ".claude", ".git"}
TEXT_SUFFIXES = {".py", ".md", ".json", ".jsonl", ".txt", ".toml", ".yml", ".yaml", ".html", ".ts", ".css", ""}


# Planning files that are not committed (see .gitignore) and web/ are not checked here.
MINE = {"tools", "harness", "game", "data", "docs", "tests"}
MY_RUN_LOGS = {"claims.md", "db-build.txt", "tests-core.txt", "playtests", "models"}


def files():
    for p in ROOT.rglob("*"):
        if not p.is_file() or any(part in SKIP_DIRS for part in p.relative_to(ROOT).parts):
            continue
        parts = p.relative_to(ROOT).parts
        if parts[0] in MINE or (parts[0] == "runs" and len(parts) > 2 and parts[2] in MY_RUN_LOGS):
            pass
        else:
            continue
        if p.suffix in TEXT_SUFFIXES and p.stat().st_size < 3_000_000:
            yield p


def test_no_machine_paths_or_ip_addresses():
    ip = re.compile(r"(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])")
    for p in files():
        text = p.read_text(encoding="utf-8", errors="replace")
        rel = p.relative_to(ROOT)
        # the tests mention the patterns they look for
        if rel.parts[0] == "tests" and p.suffix == ".py":
            continue
        for bad in ("/Users/", "/home/", "/private/var", "/private/tmp"):
            assert bad not in text, f"{rel} contains {bad}"
        for m in ip.finditer(text):
            assert m.group(0) in ("0.0.0.0", "127.0.0.1") or p.name.endswith(".jsonl") or p.name == "claude_output.jsonl", f"{rel}: {m.group(0)}"


def test_no_secret_looking_strings():
    pattern = re.compile(r"(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY|xox[abp]-)")
    for p in files():
        if p.name == "claude_output.jsonl":
            continue
        assert not pattern.search(p.read_text(encoding="utf-8", errors="replace")), p


def test_the_owners_employers_are_not_named_anywhere():
    for p in files():
        if p.name == "test_repo_hygiene.py":
            continue
        text = p.read_text(encoding="utf-8", errors="replace").lower()
        for name in ("bgv", "instantcheck", "agent-guard"):
            assert name not in text, f"{p.relative_to(ROOT)} mentions {name}"


def test_gitignore_and_license_exist():
    ignore = (ROOT / ".gitignore").read_text(encoding="utf-8").split()
    for entry in (".venv/", "__pycache__/", ".pytest_cache/", "node_modules/", "web/dist/", "web/test-results/",
                  "web/playwright-report/", ".DS_Store", "*.pyc"):
        assert entry in ignore, entry
    text = (ROOT / "LICENSE").read_text(encoding="utf-8")
    assert text.startswith("MIT License") and "Copyright (c) 2026 Zoeb Nomi" in text
    assert "CC BY 4.0" in text and "data/source" in text and "game/player.db" in text and "agent-eval-bench" in text
    assert "web/public/fonts" in text and "SIL Open Font Licence" in text
    for name in ("LICENSE-IBM-Plex-Mono.txt", "LICENSE-IBM-Plex-Sans.txt", "LICENSE-Instrument-Serif.txt"):
        assert (ROOT / "web" / "public" / "fonts" / name).exists()
