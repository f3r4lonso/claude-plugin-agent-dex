#!/bin/bash
# usage: pkg.sh BEFORE_TREE AFTER_TREE OUT_FILE
cd "C:/Users/falon/Projects/AGENT DEX/claude-plugin-agent-dex"
git diff -U10 "$1" "$2" > "$3"
wc -l "$3"
