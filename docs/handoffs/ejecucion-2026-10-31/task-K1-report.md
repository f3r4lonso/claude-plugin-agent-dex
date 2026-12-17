# Task K1 (+K3) report

Status: DONE

Files
- NEW api/src/agent_dex/skill_scan.py (bounded walk: depth 4, 2000 entries, skips node_modules/.git, no links/junctions followed; SCRIPT_SUFFIXES moved here and re-exported from main.py)
- api/src/agent_dex/main.py (AppState.skill_attention union by name, skill_flags = bool(...))
- api/src/agent_dex/studio_api.py (GET /api/studio/skills, SkillOut)
- NEW api/tests/test_studio_api_skills.py (24 tests, incl. end-to-end risk through PUT)

Red run: 20 failed, 4 passed before implementation. Final: 28 passed (skills + wiring); full suite 933 passed, 3 skipped; ruff clean.

Response shape (K2): GET /api/studio/skills?q=&source=installed -> 200 list of
{name, description (<=500 chars, ends with "…" if cut), scope "user"|"project"|"plugin", plugin str|null, installed true, needs_attention bool, attention ["scripts","hooks"] subset in that order, files [str] (relative, forward slashes, max 50, includes SKILL.md)}.
Sorted by name then scope, max 200. q max 100 chars (422 otherwise); source other than installed -> 422 {code:"invalid", message:"Por ahora solo se pueden buscar skills instaladas."}. No absolute paths or bodies. Risk id when assigning: skill:<name> (428 without confirmed_risks).

Decisions: exec bit and shebang checks apply only to extensionless files; listing reports each skill's own attention while risk lookup unions all same-name skills; description truncated to 499 chars + "…" = 500 total; depth bound: folder = depth 0, directories up to depth 4 examined.

## Fix round 1

Ruling: a skill we cannot fully inspect is never reported clean.

Changes (api/src/agent_dex/skill_scan.py, main.py; tests in api/tests/test_studio_api_skills.py, now 86 tests):
- I1: walk reports truncation (depth bound, entry bound, skipped node_modules/.git, unreadable folder) -> token "incomplete". Exactly 2000 entries / depth 4 stays clean.
- I2: suffix set extended (29 new, case-insensitive); extension-less files also detected by magic bytes (ELF, MZ, Mach-O x5), shebang, POSIX exec bit. Token "scripts".
- I3: SKILL.md unreadable/unparseable/over 256 KB -> "incomplete"; raw regex on first 64 KB for `^\s*hooks\s*:` -> "hooks"; frontmatter hooks key case-insensitive, also one level nested; hooks folder case-insensitive, also `.hooks`.
- I4: skill_attention drops the 2 s cache and rescans once when the name matches no discovered skill (test counts exactly one discover call). Any exception -> ["incomplete"].
- Minors: "links" (any symlink/junction/reparse point inside folder), "tools" (non-empty allowed-tools / allowed_tools / allowedTools), file names drop bidi/format characters and are cut to 120 chars.

Red run: 59 failed, 27 passed (before implementing). Final: skills + wiring 90 passed; full suite 995 passed, 3 skipped; ruff clean.

K2 attention token documentation: `attention` is a list in this stable order, subset of
- scripts: executable-looking files (scripts, binaries)
- hooks: hooks in frontmatter or a hooks folder
- tools: pre-approved allowed-tools in frontmatter
- links: a symlink/junction inside the folder (not followed)
- incomplete: could not be fully inspected (too big/deep/unreadable)
needs_attention = attention is non-empty. Risk id on assignment stays `skill:<name>` (428 without confirmation); union across same-name skills in different scopes. Response shape otherwise unchanged (files max 50 names, each at most 120 chars).
