#!/bin/sh
# Pruebas de punta a punta de la app en un emulador o teléfono conectado, contra el servidor de pruebas (datos
# sembrados, IA y Starken simulados: sin costo). Desde la raíz del repo:  sh android/scripts/e2e.sh
set -e
cd "$(dirname "$0")/../.."
PUERTO=3102
ADB="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
LOG=$(mktemp)
# next dev a veces se detiene para mostrar un aviso de actualización: se reintenta.
for i in 1 2 3 4 5; do
  sh android/scripts/servidor-pruebas.sh > "$LOG" 2>&1 &
  SERVIDOR=$!
  for s in $(seq 1 120); do
    curl -s -o /dev/null "http://127.0.0.1:$PUERTO/api/salud" && break
    kill -0 $SERVIDOR 2>/dev/null || break
    sleep 1
  done
  # Puede responder y detenerse segundos después para mostrar el aviso: se da por listo si sigue vivo.
  if curl -s -o /dev/null "http://127.0.0.1:$PUERTO/api/salud"; then
    sleep 8
    kill -0 $SERVIDOR 2>/dev/null && curl -s -o /dev/null "http://127.0.0.1:$PUERTO/api/salud" && break
  fi
  kill $SERVIDOR 2>/dev/null || true
done
trap 'kill $SERVIDOR 2>/dev/null || true' EXIT
# next dev compila cada ruta en su primera visita: se compilan antes, para que la app no agote su espera y diga
# «Sin conexión» con el equipo ocupado (ingreso, acciones, despachos, catálogo, documentos y app).
for RUTA in api/auth/get-session api/accion api/despachos api/catalogo api/clientes api/ajustes api/app/version api/documento/x.pdf; do
  curl -s -o /dev/null --max-time 180 "http://127.0.0.1:$PUERTO/$RUTA" || true
done
curl -s -o /dev/null --max-time 180 -X POST -H 'content-type: application/json' -H "origin: http://127.0.0.1:$PUERTO" \
  -d '{"email":"nadie@neltume.test","password":"x"}' "http://127.0.0.1:$PUERTO/api/auth/sign-in/email" || true
"$ADB" reverse tcp:$PUERTO tcp:$PUERTO
"$ADB" shell pm clear cl.puertasneltume.cotizador.debug >/dev/null 2>&1 || true
(cd android && ./gradlew :app:connectedDebugAndroidTest "-Pneltume.servidor=http://127.0.0.1:$PUERTO" --console=plain)
# ParidadAppWebTest dejó una revisión emitida: su PDF debe traer el nombre editado y la línea de flete.
NELTUME_MOVIL_URL="http://127.0.0.1:$PUERTO" npx tsx scripts/e2e-movil-pdf.ts
