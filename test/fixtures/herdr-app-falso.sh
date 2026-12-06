#!/bin/sh
# herdr-app falso dos testes do instalador (test/setup.ts o aponta em JSMD_HERDR_HERDR_APP): `check <pasta>` passa, ou
# falha com AS_CHECK_FALHA=1, e anota em AS_CHECK_LOG a casa e o índice que viu. Os testes de bancada usam o de verdade.
[ "$1" = check ] || exit 2
if [ -n "$AS_CHECK_LOG" ]; then
  { echo "casa=$HERDR_APP_HOME"; echo "pasta=$2"; cat "$2/plugins/indice.js"; } >> "$AS_CHECK_LOG"
fi
if [ -n "$AS_CHECK_FALHA" ]; then
  echo "mod jsmd-herdr: cannot resolve module ./quebrado.js" >&2
  exit 1
fi
echo "check passed"
