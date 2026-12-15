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
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3891);
const ORACLE_URL =
  process.env.ORACLE_URL || 'https://ricky-numerical-provisions-alpha.trycloudflare.com';
const SECRET = 'mct-bridge-2026';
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

async function pickCandidateTargets(query, targetDurSec) {
  try {
    const { stdout } = await execFileAsync(
      'yt-dlp',
      [
        '--flat-playlist',
        '--no-warnings',
        '--force-ipv4',
        '--socket-timeout',
        '8',
        '--print',
        '%(id)s\t%(duration)s',
        `ytsearch3:${query}`,
      ],
      { timeout: 12000, maxBuffer: 1024 * 1024 }
    );
    const candidates = stdout
      .trim()
      .split('\n')
      .map((line) => {
        const [id, dur] = line.split('\t');
        return { id: id?.trim(), dur: Number(dur || 0) };
      })
      .filter((c) => c.id && c.dur > 25 && c.dur < 900);

    if (candidates.length > 0) {
      if (targetDurSec && targetDurSec > 0) {
        candidates.sort(
          (a, b) => Math.abs(a.dur - targetDurSec) - Math.abs(b.dur - targetDurSec)
        );
      }
      return candidates
        .slice(0, 2)
        .map((c) => `https://www.youtube.com/watch?v=${c.id}`);
    }
  } catch {
    // fallback to ytsearch1
  }
  return [`ytsearch1:${query}`];
}

async function tryYtDlp(args, hash) {
  cleanupHashFiles(hash);
  await execFileAsync('yt-dlp', args, {
    timeout: 36000,
    maxBuffer: 2 * 1024 * 1024,
  });
  const dl = findDownloaded(hash);
  if (!dl) throw new Error('Download produced no file');
  return dl;
}

async function downloadBestAudio(query, dur, hash, outTemplate) {
  const targets = await pickCandidateTargets(query, dur);
  const jsFlags = [
    '--js-runtimes',
    `node:${process.execPath}`,
    '--remote-components',
    'ejs:github',
  ];
  const baseFlags = [
    '--no-playlist',
    '--no-warnings',
    '--force-ipv4',
    '--socket-timeout',
    '10',
    '--retries',
    '2',
    ...jsFlags,
  ];

  let lastErr = null;
  for (const target of targets) {
    const attempts = [
      [...baseFlags, '-f', 'bestaudio[ext=m4a]/bestaudio/best', '-o', outTemplate, target],
      [
        ...baseFlags,
        '--extractor-args',
        'youtube:player_client=android_vr,tv,web_embedded',
        '-f',
        'bestaudio/best',
        '-o',
        outTemplate,
        target,
      ],
    ];
    for (const args of attempts) {
      try {
        return await tryYtDlp(args, hash);
      } catch (err) {
        lastErr = err;
        cleanupHashFiles(hash);
      }
    }
  }
  throw lastErr || new Error('yt-dlp failed');
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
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
      const pollRes = await fetch(
        `${ORACLE_URL}/android-poll?secret=${encodeURIComponent(SECRET)}`,
        { signal: AbortSignal.timeout(32000) }
      );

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
          )}&ext=${encodeURIComponent(foundExt)}&secret=${encodeURIComponent(SECRET)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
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
          `${ORACLE_URL}/android-error?jobId=${encodeURIComponent(
            job.jobId
          )}&secret=${encodeURIComponent(SECRET)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ error: msg }),
            signal: AbortSignal.timeout(10000),
          }
        ).catch(() => {});
      }
    } catch (err) {
      announcedConnected = false;
      console.warn(`[reconectando] ${err?.message || err}`);
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
}
