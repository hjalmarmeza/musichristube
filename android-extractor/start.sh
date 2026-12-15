#!/data/data/com.termux/files/usr/bin/bash
set -e

ORACLE_URL="https://ricky-numerical-provisions-alpha.trycloudflare.com"
SECRET="mct-bridge-2026"

termux-wake-lock 2>/dev/null || true

echo "Actualizando extractor..."
curl -sL "https://raw.githubusercontent.com/hjalmarmeza/musichristube/main/android-extractor/android_server.mjs" -o "$HOME/android_server.mjs"

pkill -f "android_server.mjs" 2>/dev/null || true
pkill -f "cloudflared tunnel" 2>/dev/null || true
sleep 1

node "$HOME/android_server.mjs" > "$HOME/android_server.log" 2>&1 &
rm -f "$HOME/tunnel.log"
cloudflared tunnel --protocol http2 --url http://127.0.0.1:3891 > "$HOME/tunnel.log" 2>&1 &
TUNNEL_PID=$!

echo "Conectando tunel seguro..."
URL=""
READY=""
for i in $(seq 1 40); do
  if [ -z "$URL" ]; then
    URL=$(grep -aoE 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' "$HOME/tunnel.log" | head -n 1 || true)
  fi
  if [ -n "$URL" ] && grep -q "Registered tunnel connection" "$HOME/tunnel.log" 2>/dev/null; then
    READY="1"
    break
  fi
  sleep 1
done

if [ -z "$URL" ] || [ -z "$READY" ]; then
  echo "No se pudo establecer la conexion del tunel. Ultimos mensajes:"
  tail -n 12 "$HOME/tunnel.log" 2>/dev/null || true
  exit 1
fi

curl -s -X POST "$ORACLE_URL/register-android" \
  -H "Content-Type: application/json" \
  -d "{\"secret\":\"$SECRET\",\"url\":\"$URL\"}" > /dev/null

echo ""
echo "============================================"
echo "CONECTADO AUTOMATICAMENTE A ORACLE"
echo "URL Android: $URL"
echo "Ya puedes minimizar Termux y usar MusichrisTube."
echo "============================================"

wait $TUNNEL_PID
echo "El tunel de Cloudflare se detuvo. Ultimos mensajes:"
tail -n 10 "$HOME/tunnel.log" 2>/dev/null || true
