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
DESTINO=$(mktemp -d "$BASE/jsmd-herdr-antes-da-instalacao-$(date +%Y%m%d-%H%M%S)-XXXX")
# Os nomes antigos (agentshift, até 2026-12-06) também: a instalação os passa ao nome novo.
for p in mods/jsmd-herdr mods/jsmd-herdr-editor layouts/jsmd-herdr-mod.json data/jsmd-herdr-mod/instalado.json \
  mods/agentshift mods/agentshift-editor layouts/agentshift-mod.json data/agentshift-mod keys.json shared.json; do
  if [ -e "$CASA/$p" ]; then mkdir -p "$DESTINO/$(dirname "$p")"; cp -a "$CASA/$p" "$DESTINO/$p"; fi
done
echo "backup em $DESTINO"
node "$(dirname "$0")/../instalar.ts" --casa "$CASA" --casa-do-usuario "$@"
# A janela aberta no layout do nome antigo vai para o novo (o antigo acabou de mudar de nome).
if herdr-app status 2>/dev/null | grep -q '"layout": "agentshift-mod"'; then
  herdr-app do layout.switch --name jsmd-herdr-mod >/dev/null && echo "janela: layout jsmd-herdr-mod"
fi
