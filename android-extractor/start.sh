#!/data/data/com.termux/files/usr/bin/bash
set -e

termux-wake-lock 2>/dev/null || true

echo "Actualizando extractor..."
TS=$(date +%s)
curl -fsSL "https://raw.githubusercontent.com/hjalmarmeza/musichristube/main/android-extractor/android_server.mjs?t=$TS" -o "$HOME/android_server.mjs"

pkill -f "android_server.mjs" 2>/dev/null || true
pkill -f "cloudflared tunnel" 2>/dev/null || true
sleep 1

exec node "$HOME/android_server.mjs"
