import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const CONFIG_PATH = '/home/ubuntu/musichristube-audio/telegram.json';
const PUBLIC_HEALTH = 'https://audio.butaca7.duckdns.org:8085/health';
const LOCAL_HEALTH = 'http://127.0.0.1:3890/health';
const CHECK_INTERVAL_MS = 60 * 1000;

function loadTelegramConfig() {
  if (!existsSync(CONFIG_PATH)) {
    throw new Error(`Missing ${CONFIG_PATH}`);
  }
  const parsed = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  if (!parsed.botToken || !parsed.chatId) {
    throw new Error('telegram.json must include botToken and chatId');
  }
  return parsed;
}

async function sendTelegram(text) {
  try {
    const { botToken, chatId } = loadTelegramConfig();
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: String(chatId),
        text,
        parse_mode: 'Markdown',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.warn(`[telegram] HTTP ${res.status}: ${await res.text()}`);
    }
  } catch (err) {
    console.warn(`[telegram] error: ${err?.message || err}`);
  }
}

async function checkEndpoint(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

let serverDownStreak = 0;
let serverAlertedDown = false;
let androidDownStreak = 0;
let androidAlertedDown = false;
let sentBootMessage = false;

async function tick() {
  let publicData = null;
  let publicErr = null;
  try {
    publicData = await checkEndpoint(PUBLIC_HEALTH);
  } catch (err) {
    publicErr = err?.message || String(err);
  }

  if (publicData?.ok) {
    if (serverAlertedDown) {
      serverAlertedDown = false;
      await sendTelegram(
        `✅ *MusiChris: Servidor recuperado*\nEl servicio vuelve a responder en \`${PUBLIC_HEALTH}\` (${publicData.cachedTracks ?? 0} canciones guardadas).`
      );
    }
    serverDownStreak = 0;

    if (!sentBootMessage) {
      sentBootMessage = true;
      const androidState = publicData.androidOnline ? '🟢 Conectado' : '🟡 Desconectado';
      await sendTelegram(
        `🟢 *Monitor MusiChris activo*\n• Servidor Oracle: OK (\`${PUBLIC_HEALTH}\`)\n• Puente Android (mct): ${androidState}\n• Playlists guardadas: ${publicData.cachedTracks ?? 0} canciones (${publicData.usedMB ?? 0} MB / ${publicData.limitMB ?? 10240} MB)`
      );
    }

    if (publicData.androidOnline) {
      if (androidAlertedDown) {
        androidAlertedDown = false;
        await sendTelegram(
          `✅ *MusiChris: Puente Android reconectado*\nYa se pueden descargar canciones nuevas desde Buscar.`
        );
      }
      androidDownStreak = 0;
    } else {
      androidDownStreak += 1;
      if (androidDownStreak >= 3 && !androidAlertedDown) {
        androidAlertedDown = true;
        await sendTelegram(
          `⚠️ *MusiChris: Puente Android desconectado*\nLleva ${androidDownStreak} min sin responder. Tus playlists guardadas siguen funcionando, pero las canciones nuevas no bajarán hasta ejecutar \`mct\` en tu Android.`
        );
      }
    }
    return;
  }

  serverDownStreak += 1;

  // Try self-healing local audio process if local HTTP is also down
  let localOk = false;
  try {
    const localData = await checkEndpoint(LOCAL_HEALTH);
    localOk = Boolean(localData?.ok);
  } catch {}

  if (!localOk) {
    try {
      await execFileAsync('pm2', ['restart', 'musichris-audio'], { timeout: 15000 });
    } catch {}
  }

  if (serverDownStreak >= 2 && !serverAlertedDown) {
    serverAlertedDown = true;
    await sendTelegram(
      `🚨 *MusiChris: Servidor caído*\nNo responde \`${PUBLIC_HEALTH}\` desde hace ${serverDownStreak} min.\nMotivo: \`${publicErr}\`\nLocal HTTP: ${localOk ? 'OK (falla HTTPS/puerto 8085)' : 'caído (se intentó reinicio automático)'}.`
    );
  }
}

console.log('MusiChris Telegram watchdog started');
tick();
setInterval(tick, CHECK_INTERVAL_MS);
