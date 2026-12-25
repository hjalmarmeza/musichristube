import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const CONFIG_PATH = '/home/ubuntu/musichristube-audio/telegram.json';
const AUDIO_ERR_LOG = '/home/ubuntu/.pm2/logs/musichris-audio-error.log';
const PUBLIC_HEALTH = 'https://audio.butaca7.duckdns.org:8085/health';
const LOCAL_HEALTH = 'http://127.0.0.1:3890/health';
const CHECK_INTERVAL_MS = 5 * 60 * 1000; // Every 5 minutes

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

async function registerBotCommands() {
  try {
    const { botToken } = loadTelegramConfig();
    await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: [
          { command: 'estado', description: 'Ver estado en vivo del servidor y Android' },
          { command: 'fallos', description: 'Ver si hubo algún fallo reciente' },
          { command: 'reiniciar', description: 'Reiniciar el servidor de audio' },
          { command: 'ayuda', description: 'Mostrar comandos disponibles' },
        ],
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {}
}

async function checkEndpoint(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

function getRecentErrorLines(limit = 5) {
  try {
    if (!existsSync(AUDIO_ERR_LOG)) return [];
    const lines = readFileSync(AUDIO_ERR_LOG, 'utf8')
      .trim()
      .split('\n')
      .filter((l) => l.trim().length > 0);
    return lines.slice(-limit);
  } catch {
    return [];
  }
}

async function buildStatusReport(includeRecentErrors = false) {
  let publicData = null;
  let publicErr = null;
  let localOk = false;

  try {
    publicData = await checkEndpoint(PUBLIC_HEALTH);
  } catch (err) {
    publicErr = err?.message || String(err);
  }

  try {
    const localData = await checkEndpoint(LOCAL_HEALTH);
    localOk = Boolean(localData?.ok);
  } catch {}

  const lines = [];
  if (publicData?.ok) {
    lines.push('🟢 *MusiChris: Todo funcionando correctamente*');
    lines.push(`• Servidor HTTPS (\`8085\`): En línea`);
    lines.push(
      `• Puente Android (mct): ${publicData.androidOnline ? '🟢 Conectado' : '🔴 Desconectado'}`
    );
    lines.push(
      `• Playlists guardadas: ${publicData.cachedTracks ?? 0} canciones (${publicData.usedMB ?? 0} MB / ${publicData.limitMB ?? 10240} MB)`
    );
  } else {
    lines.push('🔴 *MusiChris: Fallo detectado*');
    lines.push(`• Servidor HTTPS (\`8085\`): ❌ No responde (\`${publicErr}\`)`);
    lines.push(`• Servicio interno (\`3890\`): ${localOk ? '🟢 Activo' : '🔴 Caído'}`);
  }

  if (includeRecentErrors) {
    const recent = getRecentErrorLines(4);
    lines.push('');
    if (recent.length === 0) {
      lines.push('📋 *Últimos fallos:* Ninguno registrado.');
    } else {
      lines.push('📋 *Últimos avisos en registro:*');
      for (const l of recent) {
        lines.push(`• \`${l.slice(0, 140).replace(/`/g, "'")}\``);
      }
    }
  }

  return lines.join('\n');
}

async function handleTelegramCommand(rawText) {
  const cmd = rawText.trim().split(/\s+/)[0].toLowerCase().split('@')[0];

  if (cmd === '/estado' || cmd === '/status' || cmd === '/start' || cmd === 'estado') {
    await sendTelegram(await buildStatusReport(true));
    return;
  }

  if (cmd === '/fallos' || cmd === '/errores' || cmd === 'fallos') {
    await sendTelegram(await buildStatusReport(true));
    return;
  }

  if (cmd === '/reiniciar') {
    await sendTelegram('🔄 Reiniciando servidor de audio MusiChris...');
    try {
      await execFileAsync('pm2', ['restart', 'musichris-audio'], { timeout: 15000 });
      await new Promise((r) => setTimeout(r, 2000));
      await sendTelegram(await buildStatusReport(false));
    } catch (err) {
      await sendTelegram(`❌ Error al reiniciar: \`${err?.message || err}\``);
    }
    return;
  }

  if (cmd === '/ayuda' || cmd === '/help') {
    await sendTelegram(
      '🤖 *Comandos de MusiChris*\n• `/estado` — Estado del servidor, Android y almacenamiento\n• `/fallos` — Ver últimos fallos registrados\n• `/reiniciar` — Reiniciar el servicio de audio en Oracle'
    );
  }
}

async function pollTelegramCommands() {
  let offset = 0;
  // Skip stale messages queued before monitor startup
  try {
    const { botToken } = loadTelegramConfig();
    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/getUpdates?timeout=0`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (res.ok) {
      const data = await res.json();
      const list = data?.result || [];
      if (list.length > 0) {
        offset = list[list.length - 1].update_id + 1;
      }
    }
  } catch {}

  while (true) {
    try {
      const { botToken, chatId } = loadTelegramConfig();
      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/getUpdates?offset=${offset}&timeout=25`,
        { signal: AbortSignal.timeout(32000) }
      );
      if (!res.ok) {
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      const data = await res.json();
      for (const upd of data?.result || []) {
        offset = Math.max(offset, upd.update_id + 1);
        const msg = upd.message;
        if (!msg?.text) continue;
        if (String(msg.chat?.id) !== String(chatId)) continue;
        await handleTelegramCommand(msg.text);
      }
    } catch {
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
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
        `🟢 *Monitor MusiChris activo*\n• Servidor Oracle: OK (\`${PUBLIC_HEALTH}\`)\n• Puente Android (mct): ${androidState}\n• Playlists guardadas: ${publicData.cachedTracks ?? 0} canciones (${publicData.usedMB ?? 0} MB / ${publicData.limitMB ?? 10240} MB)\n\nEscribe /estado en cualquier momento para consultarme.`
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
      if (androidDownStreak >= 2 && !androidAlertedDown) {
        androidAlertedDown = true;
        await sendTelegram(
          `⚠️ *MusiChris: Puente Android desconectado*\nLleva ~10 min sin responder. Tus playlists guardadas siguen funcionando, pero las canciones nuevas no bajarán hasta ejecutar \`mct\` en tu Android.`
        );
      }
    }
    return;
  }

  serverDownStreak += 1;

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

  if (serverDownStreak >= 1 && !serverAlertedDown) {
    serverAlertedDown = true;
    await sendTelegram(
      `🚨 *MusiChris: Servidor caído*\nNo responde \`${PUBLIC_HEALTH}\`.\nMotivo: \`${publicErr}\`\nLocal HTTP: ${localOk ? 'OK (falla HTTPS/puerto 8085)' : 'caído (se intentó reinicio automático)'}.`
    );
  }
}

console.log('MusiChris Telegram watchdog started');
registerBotCommands();
tick();
setInterval(tick, CHECK_INTERVAL_MS);
pollTelegramCommands();
