#!/bin/sh
# Baixa o herdr-core da versão fixa (versoes.env) para o cache e confere o sha256.
# Uso: scripts/core.sh → imprime o caminho do binário (baixa se faltar). Ao lado dele fica o link `hc`.
set -eu
AQUI=$(cd "$(dirname "$0")" && pwd)
. "$AQUI/../versoes.env"
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) ALVO=linux-x86_64; SHA=$HERDR_CORE_SHA_LINUX_X86_64 ;;
  Linux-aarch64) ALVO=linux-aarch64; SHA=$HERDR_CORE_SHA_LINUX_AARCH64 ;;
  *) echo "core.sh: plataforma sem release conhecida: $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac
PASTA="${XDG_CACHE_HOME:-$HOME/.cache}/agentshift/herdr-core/$HERDR_CORE"
BIN="$PASTA/herdr-core"
if [ -x "$BIN" ] && [ -e "$PASTA/hc" ]; then echo "$BIN"; exit 0; fi
URL="https://releases.herdr.dev/core/$HERDR_CORE/herdr-core-$ALVO.tar.gz"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fsSL -o "$TMP/core.tar.gz" "$URL"
echo "$SHA  $TMP/core.tar.gz" | sha256sum -c --quiet - || { echo "core.sh: sha256 não confere com o fixado ($URL)" >&2; exit 1; }
mkdir -p "$TMP/x" "$PASTA"
tar -xzf "$TMP/core.tar.gz" -C "$TMP/x"
ACHADO=$(find "$TMP/x" -type f -name herdr-core | head -n 1)
[ -n "$ACHADO" ] || { echo "core.sh: herdr-core não está no pacote" >&2; exit 1; }
install -m 0755 "$ACHADO" "$BIN.novo"
mv "$BIN.novo" "$BIN"
ln -sfn herdr-core "$PASTA/hc"
echo "$BIN"
