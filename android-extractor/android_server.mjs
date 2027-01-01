import http from 'node:http';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3891);
const ORACLE_URL =
  process.env.ORACLE_URL || 'https://audio.butaca7.duckdns.org:8085';
const SECRET_FILE =
  process.env.MCT_BRIDGE_SECRET_FILE || path.join(os.homedir(), '.mct_bridge_secret');

function loadBridgeSecret() {
  if (process.env.MCT_BRIDGE_SECRET?.trim()) {
    return process.env.MCT_BRIDGE_SECRET.trim();
  }
  if (existsSync(SECRET_FILE)) {
    return readFileSync(SECRET_FILE, 'utf8').trim();
  }
  return '';
}

const SECRET = loadBridgeSecret();
if (!SECRET) {
  console.error(
    `Falta el secreto del puente. Define MCT_BRIDGE_SECRET o crea ${SECRET_FILE}`
  );
  process.exit(1);
}
const TMP_DIR = '/data/data/com.termux/files/usr/tmp/mct_tmp';
mkdirSync(TMP_DIR, { recursive: true });

function cleanupHashFiles(hash) {
  try {
    for (const name of readdirSync(TMP_DIR)) {
      if (name.startsWith(hash)) {
        try {
          unlinkSync(path.join(TMP_DIR, name));
        } catch {}
      }
    }
  } catch {}
}

function findDownloaded(hash) {
  for (const ext of ['m4a', 'mp4', 'webm', 'opus']) {
    const p = path.join(TMP_DIR, `${hash}.${ext}`);
    if (existsSync(p)) return { found: p, foundExt: ext };
  }
  return null;
}

async function tryYtDlp(args, hash) {
  cleanupHashFiles(hash);
  try {
    await execFileAsync('yt-dlp', args, {
      timeout: 32000,
      maxBuffer: 2 * 1024 * 1024,
    });
  } catch (err) {
    // yt-dlp exits with code 101 when --max-downloads 1 succeeds
    const dlOnMax = findDownloaded(hash);
    if (dlOnMax) return dlOnMax;
    throw err;
  }
  const dl = findDownloaded(hash);
  if (!dl) throw new Error('Download produced no file');
  return dl;
}

async function downloadBestAudio(query, dur, hash, outTemplate) {
  const minDur = dur > 20 ? Math.max(25, Math.round(dur * 0.65)) : 25;
  const maxDur = dur > 20 ? Math.min(900, Math.round(dur * 1.45)) : 720;
  const durFilter = `duration > ${minDur} & duration < ${maxDur}`;

  const jsFlags = [
    '--js-runtimes',
    `node:${process.execPath}`,
    '--remote-components',
    'ejs:github',
  ];
  const baseFlags = [
    '--no-warnings',
    '--force-ipv4',
    '--socket-timeout',
    '8',
    '--retries',
    '2',
    '--concurrent-fragments',
    '4',
    ...jsFlags,
  ];

  const attempts = [
    [
      ...baseFlags,
      '--match-filters',
      durFilter,
      '--max-downloads',
      '1',
      '-f',
      'bestaudio[ext=m4a][abr<=160]/bestaudio[ext=m4a]/bestaudio/best',
      '-o',
      outTemplate,
      `ytsearch3:${query}`,
    ],
    [
      ...baseFlags,
      '--no-playlist',
      '--extractor-args',
      'youtube:player_client=android_vr,tv,web_embedded',
      '-f',
      'bestaudio/best',
      '-o',
      outTemplate,
      `ytsearch1:${query}`,
    ],
  ];

  let lastErr = null;
  for (const args of attempts) {
    try {
      return await tryYtDlp(args, hash);
    } catch (err) {
      lastErr = err;
      cleanupHashFiles(hash);
    }
  }
  throw lastErr || new Error('yt-dlp failed');
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (urlObj.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, device: 'termux-android' }));
    return;
  }

  if (urlObj.pathname === '/fetch') {
    const q = urlObj.searchParams.get('q');
    const dur = Number(urlObj.searchParams.get('dur') || 0);
    if (!q) {
      res.writeHead(400);
      res.end('Missing q');
      return;
    }

    const hash = createHash('sha1').update(q.toLowerCase().trim()).digest('hex');
    const outTemplate = path.join(TMP_DIR, `${hash}.%(ext)s`);

    try {
      const { found, foundExt } = await downloadBestAudio(q, dur, hash, outTemplate);

      res.writeHead(200, {
        'Content-Type': foundExt === 'webm' ? 'audio/webm' : 'audio/mp4',
        'X-Audio-Ext': foundExt,
      });

      const stream = createReadStream(found);
      stream.pipe(res);
      const clean = () => cleanupHashFiles(hash);
      stream.on('close', clean);
      res.on('close', clean);
    } catch (err) {
      cleanupHashFiles(hash);
      if (!res.headersSent) {
        res.writeHead(500);
        res.end(err?.message || 'yt-dlp failed');
      } else if (!res.writableEnded) {
        res.end();
      }
    }
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Android extractor listening on 127.0.0.1:${PORT}`);
  startAndroidBridgeWorker();
});

async function startAndroidBridgeWorker() {
  console.log('Conectando directamente con Oracle (sin tunel externo)...');
  let announcedConnected = false;

  while (true) {
    try {
      const pollRes = await fetch(`${ORACLE_URL}/android-poll`, {
        headers: { Authorization: `Bearer ${SECRET}` },
        signal: AbortSignal.timeout(28000),
      });

      if (!announcedConnected && (pollRes.status === 200 || pollRes.status === 204)) {
        announcedConnected = true;
        console.log('============================================');
        console.log('CONECTADO DIRECTAMENTE A ORACLE');
        console.log('Ya puedes minimizar Termux y usar MusichrisTube.');
        console.log('============================================');
      }

      if (pollRes.status === 204) {
        continue;
      }

      if (!pollRes.ok) {
        console.warn(`[poll] HTTP ${pollRes.status}`);
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }

      const data = await pollRes.json();
      const job = data?.job;
      if (!job?.jobId || !job?.query) {
        continue;
      }

      const hash = createHash('sha1')
        .update(job.query.toLowerCase().trim())
        .digest('hex');
      const outTemplate = path.join(TMP_DIR, `${hash}.%(ext)s`);

      try {
        console.log(`[descarga] ${job.query}`);
        const { found, foundExt } = await downloadBestAudio(
          job.query,
          job.dur || 0,
          hash,
          outTemplate
        );
        const audioBuf = readFileSync(found);
        cleanupHashFiles(hash);

        const upRes = await fetch(
          `${ORACLE_URL}/android-upload?jobId=${encodeURIComponent(
            job.jobId
          )}&ext=${encodeURIComponent(foundExt)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              Authorization: `Bearer ${SECRET}`,
            },
            body: audioBuf,
            signal: AbortSignal.timeout(35000),
          }
        );
        console.log(`[ok] ${job.query} (${Math.round(audioBuf.length / 1024)} KB, HTTP ${upRes.status})`);
      } catch (err) {
        cleanupHashFiles(hash);
        const msg = err?.message || 'yt-dlp failed';
        console.warn(`[error] ${job.query}: ${msg}`);
        await fetch(
          `${ORACLE_URL}/android-error?jobId=${encodeURIComponent(job.jobId)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${SECRET}`,
            },
            body: JSON.stringify({ error: msg }),
            signal: AbortSignal.timeout(10000),
          }
        ).catch(() => {});
      }
    } catch (err) {
      announcedConnected = false;
      console.warn(`[reconectando] ${err?.message || err}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
