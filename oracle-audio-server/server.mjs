import http from 'node:http';
import https from 'node:https';
import { execFile } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3890);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 8085);
const TLS_CERT_PATH = '/home/ubuntu/musichristube-audio/certs/fullchain.pem';
const TLS_KEY_PATH = '/home/ubuntu/musichristube-audio/certs/privkey.pem';
const YTDLP = '/home/ubuntu/musichristube-audio/yt-dlp';
const COOKIES_PATH = '/home/ubuntu/musichristube-audio/cookies.txt';
const ANDROID_URL_FILE = '/home/ubuntu/musichristube-audio/android_url.txt';
const BRIDGE_SECRET_FILE = '/home/ubuntu/musichristube-audio/bridge_secret.txt';
const CACHE_DIR = '/home/ubuntu/musichristube-audio/cache';
const TEMP_CACHE_DIR = '/home/ubuntu/musichristube-audio/temp_cache';
const SHARES_DIR = '/home/ubuntu/musichristube-audio/shares';
const BACKUPS_DIR = '/home/ubuntu/musichristube-audio/backups';
const MAX_CACHE_BYTES = Math.floor(10 * 1024 * 1024 * 1024); // 10 GB
const MAX_TEMP_FILES = 40; // ~95 MB max rolling temp buffer safe for 15+ simultaneous searches
const TEMP_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_SHARE_FILES = 500;
const MAX_BACKUP_PROFILES = 50;

function loadBridgeSecret() {
  if (process.env.MCT_BRIDGE_SECRET?.trim()) {
    return process.env.MCT_BRIDGE_SECRET.trim();
  }
  try {
    if (existsSync(BRIDGE_SECRET_FILE)) {
      return readFileSync(BRIDGE_SECRET_FILE, 'utf8').trim();
    }
  } catch {}
  return '';
}

function safeSecretEqual(candidate, expected) {
  if (!candidate || !expected) return false;
  const a = Buffer.from(String(candidate));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isAuthorizedBridge(req, urlObj, bodySecret) {
  const expected = loadBridgeSecret();
  if (!expected) return false;
  const auth = String(req.headers.authorization || '');
  if (auth.startsWith('Bearer ')) {
    return safeSecretEqual(auth.slice(7).trim(), expected);
  }
  // Legacy fallback for currently running Termux client using ?secret=
  const qs = urlObj.searchParams.get('secret');
  if (qs) return safeSecretEqual(qs, expected);
  if (bodySecret) return safeSecretEqual(bodySecret, expected);
  return false;
}

const rateBuckets = new Map();
function isLocalAddress(ip) {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function checkRateLimit(req, bucketName, maxRequests, windowMs = 60000) {
  const ip = req.socket?.remoteAddress || 'unknown';
  if (isLocalAddress(ip)) return true;
  const key = `${bucketName}:${ip}`;
  const now = Date.now();
  let b = rateBuckets.get(key);
  if (!b || now - b.start >= windowMs) {
    b = { start: now, count: 1, windowMs };
    rateBuckets.set(key, b);
    return true;
  }
  b.count += 1;
  return b.count <= maxRequests;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, b] of rateBuckets.entries()) {
    if (now - b.start >= b.windowMs) rateBuckets.delete(k);
  }
}, 5 * 60 * 1000).unref();

function isAllowedAppleMusicUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    if (u.hostname.toLowerCase() !== 'music.apple.com') return false;
    if (u.username || u.password) return false;
    if (u.port && u.port !== '443') return false;
    return true;
  } catch {
    return false;
  }
}

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (origin === 'null') return true;
  if (origin === 'https://hjalmarmeza.github.io') return true;
  if (origin === 'https://161-153-197-23.sslip.io') return true;
  try {
    const u = new URL(origin);
    if (
      (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {}
  return false;
}

let androidExtractorUrl = '';
try {
  if (existsSync(ANDROID_URL_FILE)) {
    androidExtractorUrl = readFileSync(ANDROID_URL_FILE, 'utf8').trim();
  }
} catch {}

mkdirSync(CACHE_DIR, { recursive: true });
mkdirSync(TEMP_CACHE_DIR, { recursive: true });
mkdirSync(SHARES_DIR, { recursive: true });
mkdirSync(BACKUPS_DIR, { recursive: true });

function normalizeBackupKey(raw) {
  const clean = (raw || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  return clean.length >= 2 ? clean : null;
}

const inFlight = new Map();
const warmQueue = [];
let warming = false;

let lastAndroidPollMs = 0;
let waitingPollRes = null;
let waitingPollTimer = null;
const androidPendingJobs = [];
const androidActiveJobs = new Map();

function isAndroidBridgeOnline() {
  return Date.now() - lastAndroidPollMs < 120000;
}

function flushPendingJobToWaiter() {
  if (!waitingPollRes || androidPendingJobs.length === 0) return false;
  const res = waitingPollRes;
  waitingPollRes = null;
  if (waitingPollTimer) {
    clearTimeout(waitingPollTimer);
    waitingPollTimer = null;
  }
  const job = androidPendingJobs.shift();
  if (!job) return false;
  androidActiveJobs.set(job.jobId, job);
  try {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ job: { jobId: job.jobId, query: job.query, dur: job.dur } }));
    return true;
  } catch {
    androidActiveJobs.delete(job.jobId);
    androidPendingJobs.unshift(job);
    return false;
  }
}

function dispatchJobToAndroid(query, dur = 0, priority = 'high') {
  return new Promise((resolve, reject) => {
    const jobId = createHash('sha1')
      .update(`${query}-${Date.now()}-${Math.random()}`)
      .digest('hex')
      .slice(0, 12);

    const timer = setTimeout(() => {
      const idx = androidPendingJobs.findIndex((j) => j.jobId === jobId);
      if (idx >= 0) androidPendingJobs.splice(idx, 1);
      androidActiveJobs.delete(jobId);
      reject(new Error('Android bridge timeout'));
    }, 90000);

    const job = { jobId, query, dur: Math.round(dur || 0), resolve, reject, timer };
    if (priority === 'high') {
      androidPendingJobs.unshift(job);
    } else {
      androidPendingJobs.push(job);
    }
    flushPendingJobToWaiter();
  });
}

function normalizeKey(query) {
  return query
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function findCachedFileInDir(dir, hash) {
  for (const ext of ['m4a', 'mp4', 'webm', 'opus']) {
    const p = path.join(dir, `${hash}.${ext}`);
    if (existsSync(p)) {
      try {
        const now = new Date();
        utimesSync(p, now, now);
      } catch {}
      return { filePath: p, ext };
    }
  }
  return null;
}

function findCachedFile(hash) {
  const perm = findCachedFileInDir(CACHE_DIR, hash);
  if (perm) return { ...perm, isTemp: false };
  const temp = findCachedFileInDir(TEMP_CACHE_DIR, hash);
  if (temp) return { ...temp, isTemp: true };
  return null;
}

function promoteTempToPermanent(hash) {
  const perm = findCachedFileInDir(CACHE_DIR, hash);
  if (perm) return perm;
  const temp = findCachedFileInDir(TEMP_CACHE_DIR, hash);
  if (!temp) return null;
  const dest = path.join(CACHE_DIR, `${hash}.${temp.ext}`);
  try {
    renameSync(temp.filePath, dest);
  } catch {
    copyFileSync(temp.filePath, dest);
    try {
      unlinkSync(temp.filePath);
    } catch {}
  }
  pruneCacheIfNeeded();
  return { filePath: dest, ext: temp.ext };
}

function pruneTempCacheIfNeeded() {
  try {
    const cutoff = Date.now() - TEMP_TTL_MS;
    const files = readdirSync(TEMP_CACHE_DIR)
      .map((name) => {
        const full = path.join(TEMP_CACHE_DIR, name);
        const st = statSync(full);
        return { full, size: st.size, mtimeMs: st.mtimeMs };
      })
      .sort((a, b) => a.mtimeMs - b.mtimeMs);

    const remaining = [];
    for (const f of files) {
      if (f.mtimeMs < cutoff) {
        try {
          unlinkSync(f.full);
        } catch {}
      } else {
        remaining.push(f);
      }
    }

    while (remaining.length > MAX_TEMP_FILES) {
      const oldest = remaining.shift();
      if (oldest) {
        try {
          unlinkSync(oldest.full);
        } catch {}
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

function pruneCacheIfNeeded() {
  try {
    const files = readdirSync(CACHE_DIR)
      .map((name) => {
        const full = path.join(CACHE_DIR, name);
        const st = statSync(full);
        return { full, size: st.size, mtimeMs: st.mtimeMs };
      })
      .sort((a, b) => a.mtimeMs - b.mtimeMs);

    let totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    while (totalBytes > MAX_CACHE_BYTES && files.length > 0) {
      const oldest = files.shift();
      if (oldest) {
        unlinkSync(oldest.full);
        totalBytes -= oldest.size;
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

async function normalizeToIosM4a(rawPath, finalM4aPath) {
  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-threads',
      '0',
      '-i',
      rawPath,
      '-vn',
      '-c:a',
      'aac',
      '-b:a',
      '80k',
      '-movflags',
      '+faststart',
      finalM4aPath,
    ],
    { timeout: 45000, maxBuffer: 2 * 1024 * 1024 }
  );
  if (rawPath !== finalM4aPath && existsSync(rawPath)) {
    try {
      unlinkSync(rawPath);
    } catch {}
  }
}

async function resolveAudioFile(
  query,
  targetDurSec = 0,
  savePermanent = false,
  priority = 'high'
) {
  const key = normalizeKey(query);
  const hash = createHash('sha1').update(key).digest('hex');

  const permExisting = findCachedFileInDir(CACHE_DIR, hash);
  if (permExisting) return permExisting;

  const tempExisting = findCachedFileInDir(TEMP_CACHE_DIR, hash);
  if (tempExisting) {
    if (savePermanent) {
      return promoteTempToPermanent(hash) || tempExisting;
    }
    return tempExisting;
  }

  if (inFlight.has(hash)) {
    const res = await inFlight.get(hash);
    if (savePermanent) {
      return promoteTempToPermanent(hash) || res;
    }
    return res;
  }

  const targetDir = savePermanent ? CACHE_DIR : TEMP_CACHE_DIR;
  const finalizeCache = () =>
    savePermanent ? pruneCacheIfNeeded() : pruneTempCacheIfNeeded();

  const promise = (async () => {
    const finalM4a = path.join(targetDir, `${hash}.m4a`);

    // 1. Try outbound Android home-Wi-Fi bridge first (no incoming tunnel needed)
    if (isAndroidBridgeOnline()) {
      try {
        const { buf, ext } = await dispatchJobToAndroid(query, targetDurSec, priority);
        if (buf.length > 10000) {
          const safeExt = ['m4a', 'mp4', 'webm', 'opus'].includes(ext) ? ext : 'm4a';
          const rawPath = path.join(targetDir, `${hash}.raw.${safeExt}`);
          writeFileSync(rawPath, buf);
          await normalizeToIosM4a(rawPath, finalM4a);
          finalizeCache();
          return { filePath: finalM4a, ext: 'm4a' };
        }
      } catch (err) {
        console.warn(`[android-bridge] failed for "${query}": ${err?.message || err}`);
      }
    }

    // 2. Try legacy registered Android tunnel URL if configured
    if (androidExtractorUrl && !isAndroidBridgeOnline()) {
      try {
        const res = await fetch(
          `${androidExtractorUrl}/fetch?q=${encodeURIComponent(query)}&dur=${Math.round(targetDurSec || 0)}`,
          { signal: AbortSignal.timeout(52000) }
        );
        if (res.ok) {
          const extHeader = res.headers.get('x-audio-ext') || 'm4a';
          const ext = ['m4a', 'mp4', 'webm', 'opus'].includes(extHeader)
            ? extHeader
            : 'm4a';
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 10000) {
            const rawPath = path.join(targetDir, `${hash}.raw.${ext}`);
            writeFileSync(rawPath, buf);
            await normalizeToIosM4a(rawPath, finalM4a);
            finalizeCache();
            return { filePath: finalM4a, ext: 'm4a' };
          }
        } else {
          console.warn(`[android] HTTP ${res.status} for "${query}"`);
        }
      } catch (err) {
        console.warn(`[android] failed for "${query}": ${err?.message || err}`);
        // fallback to local yt-dlp below
      }
    }

    // 3. Fallback to local yt-dlp
    const outTemplate = path.join(targetDir, `${hash}.raw.%(ext)s`);
    const args = [
      '--ignore-config',
      '--js-runtimes',
      'deno:/home/ubuntu/musichristube-audio/deno/bin/deno',
      '--no-playlist',
      '--no-warnings',
      '-f',
      'bestaudio[ext=m4a]/bestaudio/best',
      '-o',
      outTemplate,
      `ytsearch1:${query}`,
    ];

    if (existsSync(COOKIES_PATH)) {
      args.unshift('--cookies', COOKIES_PATH);
    }

    await execFileAsync(YTDLP, args, {
      timeout: 45000,
      maxBuffer: 2 * 1024 * 1024,
    });

    let rawDownloaded = null;
    for (const ext of ['m4a', 'mp4', 'webm', 'opus']) {
      const p = path.join(targetDir, `${hash}.raw.${ext}`);
      if (existsSync(p)) {
        rawDownloaded = p;
        break;
      }
    }
    if (!rawDownloaded) throw new Error('Audio download failed');
    await normalizeToIosM4a(rawDownloaded, finalM4a);
    finalizeCache();
    return { filePath: finalM4a, ext: 'm4a' };
  })().finally(() => {
    inFlight.delete(hash);
  });

  inFlight.set(hash, promise);
  return promise;
}

async function processWarmQueue() {
  if (warming) return;
  warming = true;
  while (warmQueue.length > 0) {
    const q = warmQueue.shift();
    if (!q) continue;
    // Pause warming if a live user stream is currently downloading
    if (inFlight.size > 0) {
      warmQueue.unshift(q);
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    try {
      await resolveAudioFile(q, 0, true, 'low');
    } catch {
      // skip failed track
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  warming = false;
}

function setSecurityAndCors(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  const origin = req.headers?.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Range, Content-Length, Accept-Ranges'
    );
  }
}

const MIME_MAP = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  webm: 'audio/webm',
  opus: 'audio/ogg',
};

const requestHandler = async (req, res) => {
  setSecurityAndCors(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const urlObj = new URL(req.url || '/', `http://localhost:${PORT}`);
  const isBridgeRoute =
    urlObj.pathname === '/android-poll' ||
    urlObj.pathname === '/android-upload' ||
    urlObj.pathname === '/android-error';
  if (!isBridgeRoute && urlObj.pathname !== '/health') {
    const isHeavy =
      urlObj.pathname === '/import-apple' ||
      (urlObj.pathname === '/share-playlist' && req.method === 'POST') ||
      (urlObj.pathname === '/user-backup' && req.method === 'POST');
    if (isHeavy && !checkRateLimit(req, 'heavy', 20, 60000)) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
      res.end(JSON.stringify({ error: 'Demasiadas peticiones, espera un minuto.' }));
      return;
    }
    if (!checkRateLimit(req, 'general', 180, 60000)) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
      res.end(JSON.stringify({ error: 'Rate limit exceeded' }));
      return;
    }
  }

  if (urlObj.pathname === '/health') {
    let usedBytes = 0;
    let fileCount = 0;
    let tempBytes = 0;
    let tempCount = 0;
    try {
      const names = readdirSync(CACHE_DIR);
      fileCount = names.length;
      usedBytes = names.reduce(
        (acc, n) => acc + statSync(path.join(CACHE_DIR, n)).size,
        0
      );
    } catch {}
    try {
      pruneTempCacheIfNeeded();
      const tNames = readdirSync(TEMP_CACHE_DIR);
      tempCount = tNames.length;
      tempBytes = tNames.reduce(
        (acc, n) => acc + statSync(path.join(TEMP_CACHE_DIR, n)).size,
        0
      );
    } catch {}
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        hasCookies: existsSync(COOKIES_PATH),
        androidConfigured: isAndroidBridgeOnline() || Boolean(androidExtractorUrl),
        androidOnline: isAndroidBridgeOnline(),
        cachedTracks: fileCount,
        usedMB: Math.round((usedBytes / (1024 * 1024)) * 10) / 10,
        limitMB: Math.round(MAX_CACHE_BYTES / (1024 * 1024)),
        tempTracks: tempCount,
        tempMB: Math.round((tempBytes / (1024 * 1024)) * 10) / 10,
      })
    );
    return;
  }

  if (urlObj.pathname === '/android-poll' && req.method === 'GET') {
    if (!isAuthorizedBridge(req, urlObj)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return;
    }

    lastAndroidPollMs = Date.now();
    if (androidPendingJobs.length > 0) {
      const job = androidPendingJobs.shift();
      if (job) {
        androidActiveJobs.set(job.jobId, job);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({ job: { jobId: job.jobId, query: job.query, dur: job.dur } })
        );
        return;
      }
    }

    if (waitingPollRes && waitingPollRes !== res) {
      if (waitingPollTimer) {
        clearTimeout(waitingPollTimer);
        waitingPollTimer = null;
      }
      try {
        waitingPollRes.writeHead(204);
        waitingPollRes.end();
      } catch {}
    }

    waitingPollRes = res;
    waitingPollTimer = setTimeout(() => {
      if (waitingPollRes === res) {
        waitingPollRes = null;
        waitingPollTimer = null;
        try {
          res.writeHead(204);
          res.end();
        } catch {}
      }
    }, 18000);

    req.on('close', () => {
      if (waitingPollRes === res) {
        waitingPollRes = null;
        if (waitingPollTimer) {
          clearTimeout(waitingPollTimer);
          waitingPollTimer = null;
        }
      }
    });
    return;
  }

  if (urlObj.pathname === '/android-upload' && req.method === 'POST') {
    const jobId = urlObj.searchParams.get('jobId') || '';
    const ext = urlObj.searchParams.get('ext') || 'm4a';
    if (!isAuthorizedBridge(req, urlObj)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return;
    }

    lastAndroidPollMs = Date.now();
    const chunks = [];
    let totalLen = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      totalLen += chunk.length;
      if (totalLen > 35 * 1024 * 1024) {
        aborted = true;
        if (!res.headersSent) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Payload too large' }));
        }
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      const buf = Buffer.concat(chunks);
      const job = androidActiveJobs.get(jobId);
      if (job) {
        clearTimeout(job.timer);
        androidActiveJobs.delete(jobId);
        if (buf.length > 10000) {
          job.resolve({ buf, ext });
        } else {
          job.reject(new Error('Empty audio upload from Android'));
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    return;
  }

  if (urlObj.pathname === '/android-error' && req.method === 'POST') {
    const jobId = urlObj.searchParams.get('jobId') || '';
    if (!isAuthorizedBridge(req, urlObj)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return;
    }

    lastAndroidPollMs = Date.now();
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 8192) req.destroy();
    });
    req.on('end', () => {
      let msg = 'Android download failed';
      try {
        const parsed = JSON.parse(body || '{}');
        if (parsed.error) msg = String(parsed.error);
      } catch {}
      const job = androidActiveJobs.get(jobId);
      if (job) {
        clearTimeout(job.timer);
        androidActiveJobs.delete(jobId);
        job.reject(new Error(msg));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    return;
  }

  if (urlObj.pathname === '/register-android' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 4096) req.destroy();
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        if (!isAuthorizedBridge(req, urlObj, parsed.secret) || !parsed.url?.startsWith('https://')) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Forbidden' }));
          return;
        }
        try {
          const regUrl = new URL(parsed.url);
          const host = regUrl.hostname.toLowerCase();
          if (
            host === 'localhost' ||
            host === '127.0.0.1' ||
            host === '::1' ||
            /^10\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
          ) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid bridge host' }));
            return;
          }
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid bridge URL' }));
          return;
        }
        androidExtractorUrl = parsed.url.replace(/\/$/, '');
        writeFileSync(ANDROID_URL_FILE, androidExtractorUrl);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, androidUrl: androidExtractorUrl }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  if (urlObj.pathname === '/user-backup' && req.method === 'GET') {
    const key = normalizeBackupKey(urlObj.searchParams.get('key'));
    if (!key) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Nombre inválido (mínimo 2 letras o números).' }));
      return;
    }
    const filePath = path.join(BACKUPS_DIR, `${key}.json`);
    if (!existsSync(filePath)) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, exists: false }));
      return;
    }
    try {
      const data = JSON.parse(readFileSync(filePath, 'utf8'));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, exists: true, data }));
    } catch {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'No se pudo leer el respaldo.' }));
    }
    return;
  }

  if (urlObj.pathname === '/user-backup' && req.method === 'POST') {
    const key = normalizeBackupKey(urlObj.searchParams.get('key'));
    if (!key) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Nombre inválido (mínimo 2 letras o números).' }));
      return;
    }
    const chunks = [];
    let totalLen = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      totalLen += chunk.length;
      if (totalLen > 2 * 1024 * 1024) {
        aborted = true;
        if (!res.headersSent) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Respaldo demasiado grande (máx 2 MB).' }));
        }
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const playlists = Array.isArray(parsed.playlists) ? parsed.playlists : [];
        const favorites = Array.isArray(parsed.favorites) ? parsed.favorites : [];
        const pinnedItems = Array.isArray(parsed.pinnedItems) ? parsed.pinnedItems : [];
        const geoFavs = Array.isArray(parsed.geoFavs) ? parsed.geoFavs : [];
        const updatedAt = Date.now();
        const payload = { playlists, favorites, pinnedItems, geoFavs, updatedAt };
        const filePath = path.join(BACKUPS_DIR, `${key}.json`);
        const prevPath = path.join(BACKUPS_DIR, `${key}.prev.json`);
        const tmpPath = path.join(BACKUPS_DIR, `${key}.tmp.${updatedAt}`);
        if (!existsSync(filePath)) {
          const existingProfiles = readdirSync(BACKUPS_DIR).filter(
            (f) => f.endsWith('.json') && !f.endsWith('.prev.json')
          );
          if (existingProfiles.length >= MAX_BACKUP_PROFILES) {
            res.writeHead(429, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Límite de perfiles de respaldo alcanzado.' }));
            return;
          }
        }
        if (existsSync(filePath)) {
          try {
            copyFileSync(filePath, prevPath);
          } catch {}
        }
        writeFileSync(tmpPath, JSON.stringify(payload));
        renameSync(tmpPath, filePath);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            updatedAt,
            playlistsCount: playlists.length,
            favoritesCount: favorites.length,
          })
        );
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid backup JSON' }));
      }
    });
    return;
  }

  if (urlObj.pathname === '/share-playlist' && req.method === 'POST') {
    let body = '';
    let aborted = false;
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 500000) {
        aborted = true;
        if (!res.headersSent) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Playlist demasiado grande.' }));
        }
        req.destroy();
      }
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const parsed = JSON.parse(body || '{}');
        if (!parsed.name || !Array.isArray(parsed.tracks)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid playlist' }));
          return;
        }
        const shareFiles = readdirSync(SHARES_DIR).filter((f) => f.endsWith('.json'));
        if (shareFiles.length >= MAX_SHARE_FILES) {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Límite de playlists compartidas alcanzado.' }));
          return;
        }
        const id = createHash('sha1')
          .update(`${parsed.name}-${Date.now()}-${Math.random()}`)
          .digest('hex')
          .slice(0, 8);
        writeFileSync(
          path.join(SHARES_DIR, `${id}.json`),
          JSON.stringify({ name: parsed.name, tracks: parsed.tracks })
        );
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  if (urlObj.pathname === '/share-playlist' && req.method === 'GET') {
    const id = (urlObj.searchParams.get('id') || '').replace(/[^a-f0-9]/gi, '');
    const filePath = path.join(SHARES_DIR, `${id}.json`);
    if (!id || !existsSync(filePath)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Playlist no encontrada' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(readFileSync(filePath, 'utf8'));
    return;
  }

  if (urlObj.pathname === '/search-music') {
    const q = urlObj.searchParams.get('q');
    if (!q) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing q' }));
      return;
    }
    try {
      const r = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=20`,
        { signal: AbortSignal.timeout(8000) }
      );
      const text = await r.text();
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      res.end(text);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err?.message || 'Search failed' }));
    }
    return;
  }

  if (urlObj.pathname === '/prepare-sync') {
    const q = urlObj.searchParams.get('q');
    const dur = Number(urlObj.searchParams.get('dur') || 0);
    const save = urlObj.searchParams.get('save') === '1';
    if (!q) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing q' }));
      return;
    }
    try {
      const key = normalizeKey(q);
      const hash = createHash('sha1').update(key).digest('hex');
      const wasCached = Boolean(findCachedFile(hash));
      if (!wasCached && androidPendingJobs.length >= 4) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ready: false, busy: true }));
        return;
      }
      await resolveAudioFile(q, dur, save, 'low');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ready: true, cached: wasCached }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ready: false, error: err?.message || 'Failed' }));
    }
    return;
  }

  if (urlObj.pathname === '/pin-track') {
    const q = urlObj.searchParams.get('q');
    if (!q) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing q' }));
      return;
    }
    const key = normalizeKey(q);
    const hash = createHash('sha1').update(key).digest('hex');
    const promoted = promoteTempToPermanent(hash);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, pinned: Boolean(promoted) }));
    return;
  }

  if (urlObj.pathname === '/warm-playlist' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 200000) req.destroy();
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const queries = Array.isArray(parsed.queries) ? parsed.queries : [];
        for (const q of queries.slice(0, 6)) {
          if (typeof q === 'string' && q.trim() && !warmQueue.includes(q.trim())) {
            warmQueue.push(q.trim());
          }
        }
        processWarmQueue();
        res.writeHead(202, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ queued: warmQueue.length }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  if (urlObj.pathname === '/import-apple') {
    const playlistUrl = urlObj.searchParams.get('url');
    if (!playlistUrl || !isAllowedAppleMusicUrl(playlistUrl)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Enlace de Apple Music inválido' }));
      return;
    }

    try {
      let currentUrl = playlistUrl;
      let pageRes = null;
      for (let hop = 0; hop < 3; hop++) {
        pageRes = await fetch(currentUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(10000),
        });
        if (pageRes.status >= 300 && pageRes.status < 400) {
          const loc = pageRes.headers.get('location');
          if (!loc) break;
          const nextUrl = new URL(loc, currentUrl).toString();
          if (!isAllowedAppleMusicUrl(nextUrl)) {
            throw new Error('Redirección externa no permitida');
          }
          currentUrl = nextUrl;
          continue;
        }
        break;
      }
      if (!pageRes) throw new Error('Sin respuesta de Apple Music');
      if (pageRes.status === 404) {
        throw new Error(
          'Apple Music devolvió 404: esa playlist está en modo privado. En Apple Music edita la playlist y activa "Mostrar en mi perfil" para poder importarla.'
        );
      }
      if (!pageRes.ok) throw new Error(`HTTP ${pageRes.status}`);
      const html = await pageRes.text();

      const ldMatches = [
        ...html.matchAll(
          /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g
        ),
      ];

      let playlistName =
        html
          .match(/<meta property="og:title" content="([^"]+)"/)?.[1]
          ?.replace(/\s+on Apple Music$/i, '')
          ?.replace(/\s+en Apple Music$/i, '') || 'Playlist Importada';

      const trackIds = [];
      const fallbackTracks = [];

      for (const m of ldMatches) {
        try {
          const parsed = JSON.parse(m[1]);
          if (parsed['@type'] === 'MusicPlaylist' && Array.isArray(parsed.track)) {
            if (parsed.name) playlistName = parsed.name;
            for (const t of parsed.track) {
              const idMatch = String(t.url || '').match(/\/(\d+)(?:\?|$)/);
              if (idMatch) {
                trackIds.push(idMatch[1]);
              } else if (t.name) {
                fallbackTracks.push({
                  id: `am-${fallbackTracks.length}-${Date.now()}`,
                  title: t.name,
                  artist: t.byArtist?.name || 'Apple Music',
                  album: playlistName,
                  artwork: t.audio?.thumbnailUrl || './icon.svg',
                });
              }
            }
          }
        } catch {}
      }

      if (trackIds.length === 0) {
        for (const m of html.matchAll(
          /<meta\s+property="music:song"\s+content="([^"]+)"/gi
        )) {
          const idMatch = m[1].match(/\/(\d+)(?:\?|$)/);
          if (idMatch && !trackIds.includes(idMatch[1])) {
            trackIds.push(idMatch[1]);
          }
        }
      }

      if (trackIds.length === 0) {
        for (const m of html.matchAll(
          /https:\/\/music\.apple\.com\/[a-z-]+\/song\/[^"'\\]+\/(\d+)/gi
        )) {
          if (!trackIds.includes(m[1])) {
            trackIds.push(m[1]);
          }
        }
      }

      const tracks = [];
      for (let i = 0; i < trackIds.length; i += 50) {
        const chunk = trackIds.slice(i, i + 50).join(',');
        const lookupRes = await fetch(
          `https://itunes.apple.com/lookup?id=${chunk}`
        );
        if (lookupRes.ok) {
          const lookupData = await lookupRes.json();
          for (const item of lookupData.results || []) {
            if (item.wrapperType !== 'track') continue;
            tracks.push({
              id: String(item.trackId),
              title: item.trackName,
              artist: item.artistName,
              album: item.collectionName || playlistName,
              artwork: (item.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
              previewUrl: item.previewUrl,
              durationMs: item.trackTimeMillis,
            });
          }
        }
      }

      const finalTracks = tracks.length > 0 ? tracks : fallbackTracks;
      if (finalTracks.length === 0) {
        throw new Error('No se encontraron canciones públicas en este enlace');
      }

      // Keep on-demand caching only (avoid bulk background downloads that trigger YouTube bot checks)

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ name: playlistName, tracks: finalTracks }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({ error: err?.message || 'No se pudo importar la playlist' })
      );
    }
    return;
  }

  if (urlObj.pathname === '/stream-hash') {
    const hash = (urlObj.searchParams.get('hash') || '').toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(hash)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid hash parameter' }));
      return;
    }

    const found = findCachedFileInDir(CACHE_DIR, hash);
    if (!found) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Cached track not found' }));
      return;
    }

    try {
      const { filePath, ext } = found;
      const stat = statSync(filePath);
      const total = stat.size;
      const contentType = MIME_MAP[ext] || 'audio/mp4';
      const range = req.headers.range;

      if (range) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        const start = match ? Number(match[1]) : 0;
        const end = match && match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;

        if (start >= total || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }

        res.writeHead(206, {
          'Content-Type': contentType,
          'Content-Length': end - start + 1,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=86400',
        });

        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': total,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=86400',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        createReadStream(filePath).pipe(res);
      }
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err?.message || 'Stream failed' }));
      } else if (!res.writableEnded) {
        res.end();
      }
    }
    return;
  }

  if (urlObj.pathname === '/stream') {
    const q = urlObj.searchParams.get('q');
    const dur = Number(urlObj.searchParams.get('dur') || 0);
    const save = urlObj.searchParams.get('save') === '1';
    if (!q) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing q parameter' }));
      return;
    }

    try {
      const { filePath, ext } = await resolveAudioFile(q, dur, save, 'high');
      const stat = statSync(filePath);
      const total = stat.size;
      const contentType = MIME_MAP[ext] || 'audio/mp4';
      const range = req.headers.range;

      if (range) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        const start = match ? Number(match[1]) : 0;
        const end = match && match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;

        if (start >= total || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }

        res.writeHead(206, {
          'Content-Type': contentType,
          'Content-Length': end - start + 1,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=3600',
        });

        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': total,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=3600',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        createReadStream(filePath).pipe(res);
      }
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err?.message || 'Stream failed' }));
      } else if (!res.writableEnded) {
        res.end();
      }
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
};

const httpServer = http.createServer(requestHandler);
httpServer.listen(PORT, '127.0.0.1', () => {
  console.log(`MusiChris audio bridge HTTP listening on 127.0.0.1:${PORT}`);
});

if (existsSync(TLS_CERT_PATH) && existsSync(TLS_KEY_PATH)) {
  const httpsServer = https.createServer(
    {
      cert: readFileSync(TLS_CERT_PATH),
      key: readFileSync(TLS_KEY_PATH),
    },
    requestHandler
  );
  httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
    console.log(`MusiChris audio bridge HTTPS listening on 0.0.0.0:${HTTPS_PORT}`);
  });
}
