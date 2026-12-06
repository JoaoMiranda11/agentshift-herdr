#!/bin/sh
# Instala o mod na casa de verdade do herdr-app, com backup antes, num comando só (`make instalar-usuario`).
# Um comando só para a regra `ask` do Claude Code virar pedido de aprovação (a combinação backup + instalação era
# recusada pelo modo automático). Uso: scripts/instalar-usuario.sh [--teclas]
# BACKUP=<pasta> troca onde o backup vai (padrão: ~/Documentos/scraps).
set -eu
CASA="$HOME/.config/herdr-app"
test -d "$CASA" || { echo "sem casa do herdr-app em $CASA" >&2; exit 1; }
BASE="${BACKUP:-$HOME/Documentos/scraps}"
mkdir -p "$BASE"
DESTINO=$(mktemp -d "$BASE/agentshift-antes-da-instalacao-$(date +%Y%m%d-%H%M%S)-XXXX")
for p in mods/agentshift mods/agentshift-editor layouts/agentshift-mod.json data/agentshift-mod/instalado.json keys.json; do
  if [ -e "$CASA/$p" ]; then mkdir -p "$DESTINO/$(dirname "$p")"; cp -a "$CASA/$p" "$DESTINO/$p"; fi
done
echo "backup em $DESTINO"
exec node "$(dirname "$0")/../instalar.ts" --casa "$CASA" --casa-do-usuario "$@"
