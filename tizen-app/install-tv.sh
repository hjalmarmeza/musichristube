#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Uso: ./tizen-app/install-tv.sh <IP_DE_LA_TV> [PERFIL_TIZEN]"
  echo "Ejemplo TV 2: ./tizen-app/install-tv.sh 192.168.0.XX Butaca7TV2"
  exit 1
fi

TV_IP="$1"
PROFILE="${2:-Butaca7TV2}"
TIZEN_BIN="$HOME/tizen-studio/tools/ide/bin/tizen"
SDB_BIN="$HOME/tizen-studio/tools/sdb"
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
OUT_DIR="/tmp/musichris-wgt"

echo "Conectando a TV Samsung ($TV_IP)..."
"$SDB_BIN" disconnect "$TV_IP" >/dev/null 2>&1 || true
"$SDB_BIN" connect "$TV_IP"
TARGET="$("$SDB_BIN" devices | awk -v ip="$TV_IP:26101" '$1==ip && $2=="device" {print $3; exit}')"
if [ -z "$TARGET" ]; then
  echo "No se detectó la TV en $TV_IP:26101 (verifica que Developer Mode esté ON)."
  exit 1
fi

rm -rf "$OUT_DIR" && mkdir -p "$OUT_DIR"
"$TIZEN_BIN" package -t wgt -s "$PROFILE" -o "$OUT_DIR" -- "$APP_DIR"
rm -f "$APP_DIR/author-signature.xml" "$APP_DIR/signature1.xml" "$APP_DIR/.manifest.tmp" "$APP_DIR/.delta.lst"

echo "Instalando MusiChris en $TARGET con perfil $PROFILE..."
"$TIZEN_BIN" install -n MusiChris.wgt -t "$TARGET" -- "$OUT_DIR"
"$TIZEN_BIN" run -p musichris0.MusiChris -t "$TARGET"
echo "¡Listo! MusiChris instalado y abierto en $TARGET."
