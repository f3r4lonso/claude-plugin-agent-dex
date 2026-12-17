# T0 report
Status: DONE. Files: api/src/agent_dex/data/studio_catalog.json (new), api/tests/test_studio_catalog.py (new), docs/compatibility.md (appended section). pyproject unchanged: hatch wheel packages src/agent_dex, so data/ is included (catalog.json already ships that way).
Verified against code.claude.com docs (sub-agents, skills, tools-reference, permission-modes, model-config, settings) on 2026-10-29.
Tests: new file 5 passed; full suite 38 passed; ruff clean.
(V) decisions: name -> docs allow up to 256 chars, no ':', no leading '-'; lowercase is Studio recommendation (both patterns in catalog). model, color (8), disallowedTools, permissionMode (6 modes + manual alias), skills: all verified. No observed_only fields. permissionMode/hooks/mcpServers ignored for plugin agents. Task renamed Agent. TodoWrite off by default in new versions.
Real agents in ~/.claude/agents use only: name, description, tools, model, color, skills, disallowedTools.
Concerns: WebFetch pages were truncated at 100k chars (tail unread); tool risk/grants are Studio judgment. Added extra keys (skill_fields, mcp_rule). No git commands run.
