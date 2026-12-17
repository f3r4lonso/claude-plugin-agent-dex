#!/bin/bash
# usage: brief.sh TASK_ID  (extracts the task from estudio-plan.md plus the plan rules)
ID="$1"
OUT="C:/Users/falon/AppData/Local/Temp/claude/C--Users-falon-Projects/7edccf4e-2d89-4d63-af3f-ca624eba6f00/scratchpad/sdd/task-$ID-brief.md"
{
  echo "# Brief: Task $ID (docs/estudio-plan.md)"; echo
  echo "Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md"; echo
  sed -n '/^## Reglas para todas las tareas/,/^## Mapa de dependencias/p' "C:/Users/falon/Projects/AGENT DEX/claude-plugin-agent-dex/docs/estudio-plan.md" | sed '$d'
  awk -v id="$ID" 'BEGIN{p=0} /^### /{ if (index($0, "### " id ".")==1) p=1; else p=0 } /^## /{p=0} p{print}' "C:/Users/falon/Projects/AGENT DEX/claude-plugin-agent-dex/docs/estudio-plan.md"
} > "$OUT"
echo "$OUT"
