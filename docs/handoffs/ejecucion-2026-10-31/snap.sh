#!/bin/bash
# prints a git tree hash of the working dir without touching the real index or making commits
cd "C:/Users/falon/Projects/AGENT DEX/claude-plugin-agent-dex"
export GIT_INDEX_FILE="C:/Users/falon/AppData/Local/Temp/claude/C--Users-falon-Projects/7edccf4e-2d89-4d63-af3f-ca624eba6f00/scratchpad/sdd/idx"
rm -f "$GIT_INDEX_FILE"
git add -A >/dev/null 2>&1
git write-tree
