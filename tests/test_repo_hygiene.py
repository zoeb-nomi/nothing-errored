"""Nothing machine-specific or private in the files this repository tracks."""
import re
import subprocess

from helpers import ROOT

SKIP_DIRS = {".venv", "__pycache__", ".pytest_cache", "node_modules", "dist", ".claude", ".git"}
TEXT_SUFFIXES = {".py", ".md", ".json", ".jsonl", ".txt", ".toml", ".yml", ".yaml", ".html", ".ts", ".mjs", ".css", ""}
# Files that hold the search patterns themselves: test code, and the script that scrubs paths from a log.
PATTERN_HOLDERS = {"tests/test_repo_hygiene.py", "web/tests/log.test.ts", "web/scripts/scrub.mjs"}


def holds_patterns(name):
    return name in PATTERN_HOLDERS or name.startswith(("tests/", "web/tests/", "web/e2e/"))


def tracked():
    """Every file git tracks. Outside a git checkout (an unpacked archive), every file not in a build folder."""
    try:
        out = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
        names = [n for n in out.splitlines() if n]
    except (OSError, subprocess.CalledProcessError):
        names = [str(p.relative_to(ROOT)) for p in ROOT.rglob("*")
                 if p.is_file() and not any(part in SKIP_DIRS for part in p.relative_to(ROOT).parts)]
    return [ROOT / n for n in names if (ROOT / n).is_file()]


def files():
    for p in tracked():
        if p.suffix in TEXT_SUFFIXES and p.stat().st_size < 3_000_000:
            yield p


def rel(p):
    return str(p.relative_to(ROOT))


def test_no_machine_paths_or_ip_addresses():
    ip = re.compile(r"(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])")
    for p in files():
        if holds_patterns(rel(p)):
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        for bad in ("/Users/", "/home/", "/private/var", "/private/tmp", "/var/folders"):
            assert bad not in text, f"{rel(p)} contains {bad}"
        if p.suffix == ".jsonl" or rel(p).startswith("web/package-lock"):
            continue  # recorded data and the lock file hold version-like numbers
        for m in ip.finditer(text):
            assert m.group(0) in ("0.0.0.0", "127.0.0.1"), f"{rel(p)}: {m.group(0)}"


def test_no_secret_looking_strings():
    pattern = re.compile(r"(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|gh[pous]_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY|xox[abp]-[A-Za-z0-9-]{10,})")
    for p in files():
        if rel(p) in PATTERN_HOLDERS:
            continue
        assert not pattern.search(p.read_text(encoding="utf-8", errors="replace")), rel(p)


def test_no_account_identifiers_in_recorded_runs():
    for p in files():
        if not rel(p).startswith("runs/"):
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        for bad in ("session_id", "request_id", "rate_limit", "total_cost_usd", "startup_timing"):
            assert bad not in text, f"{rel(p)} contains {bad}"


def test_public_prose_has_no_build_process_words():
    """Prose, comments and logs are written for a stranger: no words from the build's own process."""
    words = ("orchestrator", "subagent", "10_AIPM", "HQ/", "fresh agent", "core builder", "page builder",
             "the brief", "gate fix", "private tonight")
    for p in files():
        if p.suffix not in {".md", ".txt", ".ts", ".mjs", ".py", ".css", ".html"} or rel(p) in PATTERN_HOLDERS \
                or p.name == "THIRD_PARTY_NOTICES.md" or rel(p).startswith(("runs/2026-12-06/models/", "runs/2026-12-06/audit/", "runs/2026-12-06/playtests/")):
            continue  # recorded model output is data, not prose
        text = p.read_text(encoding="utf-8", errors="replace")
        for w in words:
            assert w not in text, f"{rel(p)} contains {w}"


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


def test_no_markdown_file_contains_an_em_or_en_dash():
    """The project's public text uses neither. Checked on every Markdown file git tracks."""
    for p in tracked():
        if p.suffix != ".md" or p.name == "THIRD_PARTY_NOTICES.md":
            continue  # the notices file reproduces other projects' licence texts word for word
        text = p.read_text(encoding="utf-8")
        for bad, name in (("—", "em dash"), ("–", "en dash")):
            assert bad not in text, f"{rel(p)} contains an {name}"
