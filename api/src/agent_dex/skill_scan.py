"""Bounded, read-only inspection of a skill folder. Nothing is executed or imported.

Bounds: directories deeper than MAX_DEPTH (the skill folder is depth 0) are not entered, at most
MAX_ENTRIES entries (files and folders) are looked at, `node_modules` and `.git` are not entered, and
symlinks / junctions / reparse points are never followed (nor read). Whenever a bound is hit the
result carries the token "incomplete": a skill that cannot be fully inspected is never reported clean.
"""

from __future__ import annotations

import os
import re
import stat
from collections.abc import Iterator
from pathlib import Path

from .discovery import parse_markdown

SCRIPT_SUFFIXES = {
    ".py", ".sh", ".js", ".ts", ".ps1", ".bat", ".cmd", ".mjs", ".cjs",
    ".rb", ".pl", ".php", ".lua", ".vbs", ".wsf", ".jar", ".exe", ".dll", ".so", ".dylib", ".msi",
    ".bin", ".com", ".scr", ".zsh", ".fish", ".pyw", ".psm1", ".psd1", ".ps1xml", ".app", ".apk",
    ".vb", ".applescript", ".awk", ".tcl", ".groovy", ".kts",
}
# Shebang, ELF, PE ("MZ") and the Mach-O magic numbers; checked only on extension-less files.
MAGIC_PREFIXES = (
    b"#!",
    b"\x7fELF",
    b"MZ",
    b"\xfe\xed\xfa\xce",
    b"\xfe\xed\xfa\xcf",
    b"\xce\xfa\xed\xfe",
    b"\xcf\xfa\xed\xfe",
    b"\xca\xfe\xba\xbe",
)
MAX_DEPTH = 4
MAX_ENTRIES = 2000
MAX_FILE_NAMES = 50
MAX_NAME_CHARS = 120
SHEBANG_READ_BYTES = 4096
MAX_SKILL_MD_BYTES = 256 * 1024
RAW_HOOKS_BYTES = 64 * 1024
SKIP_DIRS = {"node_modules", ".git"}
TOKEN_ORDER = ("scripts", "hooks", "tools", "links", "incomplete")
_REPARSE_POINT = 0x400  # FILE_ATTRIBUTE_REPARSE_POINT
_RAW_HOOKS = re.compile(r"^\s*hooks\s*:", re.IGNORECASE | re.MULTILINE)
_FORMAT_RANGES = ((0x200B, 0x200F), (0x202A, 0x202E), (0x2060, 0x2069), (0xFEFF, 0xFEFF))


def _is_link(entry: os.DirEntry[str]) -> bool:
    try:
        if entry.is_symlink():
            return True
        attrs = getattr(entry.stat(follow_symlinks=False), "st_file_attributes", 0)
        return bool(attrs & _REPARSE_POINT)
    except OSError:
        return True  # unreadable: treat as unsafe


class WalkReport:
    """Filled while walking: what the bounded walk could not (or chose not to) look at."""

    def __init__(self) -> None:
        self.truncated = False  # a bound was hit, a folder was unreadable or a skipped folder exists
        self.links = False  # a symlink/junction/reparse point was found (never followed)


def walk_files(top: Path, report: WalkReport | None = None) -> Iterator[tuple[str, os.DirEntry[str]]]:
    """Yield (relative posix name, entry) for regular files, bounded and without following links."""
    report = report or WalkReport()
    seen = 0
    stack: list[tuple[str, str, int]] = [(str(top), "", 0)]
    while stack:
        directory, prefix, depth = stack.pop()
        try:
            with os.scandir(directory) as it:
                entries = sorted(it, key=lambda e: e.name)
        except OSError:
            report.truncated = True
            continue
        subdirs: list[tuple[str, str, int]] = []
        for entry in entries:
            seen += 1
            if seen > MAX_ENTRIES:
                report.truncated = True
                return
            if _is_link(entry):
                report.links = True
                continue
            try:
                if entry.is_dir(follow_symlinks=False):
                    if depth < MAX_DEPTH and entry.name not in SKIP_DIRS:
                        subdirs.append((entry.path, f"{prefix}{entry.name}/", depth + 1))
                    else:
                        report.truncated = True
                elif entry.is_file(follow_symlinks=False):
                    yield f"{prefix}{entry.name}", entry
            except OSError:
                report.truncated = True
        stack.extend(reversed(subdirs))  # keep a stable, name-sorted order


def _bad_name_char(ch: str) -> bool:
    code = ord(ch)
    return code < 32 or code == 127 or any(lo <= code <= hi for lo, hi in _FORMAT_RANGES)


def file_names(top: Path) -> list[str]:
    """Relative file names (forward slashes, no control/format characters, 120 chars max), at most 50."""
    names: list[str] = []
    for rel, _entry in walk_files(top):
        if any(_bad_name_char(ch) for ch in rel):
            continue
        names.append(rel[:MAX_NAME_CHARS])
        if len(names) >= MAX_FILE_NAMES:
            break
    return names


def _looks_like_script(entry: os.DirEntry[str]) -> bool:
    suffix = os.path.splitext(entry.name)[1].lower()
    if suffix in SCRIPT_SUFFIXES:
        return True
    if suffix:
        return False
    try:
        if os.name != "nt" and entry.stat(follow_symlinks=False).st_mode & (
            stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH
        ):
            return True
        with open(entry.path, "rb") as fh:
            return fh.read(SHEBANG_READ_BYTES).startswith(MAGIC_PREFIXES)
    except OSError:
        return False


def _has_hooks_key(frontmatter: dict) -> bool:
    for key, value in frontmatter.items():
        if str(key).casefold() == "hooks":
            return True
        if isinstance(value, dict) and any(str(k).casefold() == "hooks" for k in value):
            return True
    return False


def _has_allowed_tools(frontmatter: dict) -> bool:
    for key, value in frontmatter.items():
        if str(key).casefold().replace("-", "").replace("_", "") == "allowedtools":
            if isinstance(value, str):
                if value.strip():
                    return True
            elif value:
                return True
    return False


def _raw_hooks_line(skill_file: Path) -> bool:
    with open(skill_file, "rb") as fh:
        text = fh.read(RAW_HOOKS_BYTES).decode("utf-8", errors="replace")
    return bool(_RAW_HOOKS.search(text))


def attention_for(skill_file: Path) -> list[str]:
    """Reasons the owner must confirm a skill, as tokens in TOKEN_ORDER.

    scripts (executable-looking files), hooks, tools (pre-approved allowed-tools), links (symlink or
    junction inside the folder, never followed), incomplete (a bound was hit or SKILL.md could not be
    fully inspected). Any unexpected error gives ["incomplete"], never an empty list.
    """
    try:
        folder = skill_file.parent
        found: set[str] = set()
        report = WalkReport()
        for rel, entry in walk_files(folder, report):
            if rel != skill_file.name and "scripts" not in found and _looks_like_script(entry):
                found.add("scripts")
        if report.truncated:
            found.add("incomplete")
        if report.links:
            found.add("links")
        try:
            with os.scandir(folder) as it:
                if any(
                    e.name.casefold() in {"hooks", ".hooks"} and e.is_dir(follow_symlinks=False) for e in it
                ):
                    found.add("hooks")
        except OSError:
            found.add("incomplete")
        try:
            if _raw_hooks_line(skill_file):
                found.add("hooks")
            if skill_file.stat().st_size > MAX_SKILL_MD_BYTES:
                found.add("incomplete")
            else:
                frontmatter, _, error = parse_markdown(skill_file)
                if error is not None:
                    found.add("incomplete")
                if _has_hooks_key(frontmatter):
                    found.add("hooks")
                if _has_allowed_tools(frontmatter):
                    found.add("tools")
        except Exception:  # noqa: BLE001 - unreadable SKILL.md: cannot vouch for it
            found.add("incomplete")
        return [t for t in TOKEN_ORDER if t in found]
    except Exception:  # noqa: BLE001 - never report clean when inspection failed
        return ["incomplete"]
