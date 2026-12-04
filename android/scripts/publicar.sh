#!/bin/sh
# Atajo compatible hacia `npm run deploy:android` (android/scripts/deploy.mjs):
#
#   sh android/scripts/publicar.sh <versión> <código> "<notas>" [mínimo]
#   sh android/scripts/publicar.sh 1.1.0 2 "Fotos de referencia desde la cámara"
#
# Para el flujo habitual con incremento automático de versión y pruebas previas, usa:
#   npm run deploy:android -- [--minor|--major] [--notas "..."] [--obligatoria]
set -e
NOMBRE="$1"; CODIGO="$2"; NOTAS="${3:-}"; MINIMO="${4:-}"
if [ -z "$NOMBRE" ] || [ -z "$CODIGO" ]; then
  echo "Uso: sh android/scripts/publicar.sh <versión> <código> \"<notas>\" [mínimo]" >&2
  echo "O bien: npm run deploy:android -- [--minor|--major] [--notas \"...\"]" >&2
  exit 1
fi
SSH="${NELTUME_SSH:-chome}"
DIR="${NELTUME_DIR:-/srv/cotizador-neltume}"
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
set -- "$RAIZ/android/scripts/deploy.mjs" --ssh "$SSH" --dir "$DIR" --version "$NOMBRE" --codigo "$CODIGO"
if [ -n "$NOTAS" ]; then
  set -- "$@" --notas "$NOTAS"
fi
if [ -n "$MINIMO" ]; then
  set -- "$@" --minimo "$MINIMO"
fi
exec node "$@"
