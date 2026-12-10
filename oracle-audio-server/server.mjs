import http from 'node:http';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3890);
const YTDLP = '/home/ubuntu/musichristube-audio/yt-dlp';
const COOKIES_PATH = '/home/ubuntu/musichristube-audio/cookies.txt';

// Cache resolved YouTube audio URLs for 2 hours
const cache = new Map();
const inFlight = new Map();
const CACHE_TTL_MS = 2 * 60 * 60 * 1000;

async function resolveAudioStream(query) {
  const key = query.toLowerCase().trim();
  const hit = cache.get(key);
  if (hit && Date.now() < hit.expiresAt) return hit;

  if (inFlight.has(key)) return inFlight.get(key);

  const promise = (async () => {
    const args = [
      '--ignore-config',
      '--js-runtimes',
      'deno:/home/ubuntu/musichristube-audio/deno/bin/deno',
      '--no-playlist',
      '--no-warnings',
      '-f',
      'bestaudio[ext=m4a]/bestaudio',
      '--print',
      '%(ext)s\t%(duration)s\t%(url)s',
      `ytsearch1:${query}`,
    ];

    if (existsSync(COOKIES_PATH)) {
      args.unshift('--cookies', COOKIES_PATH);
    }

    const { stdout } = await execFileAsync(YTDLP, args, {
      timeout: 20000,
      maxBuffer: 2 * 1024 * 1024,
    });

    const line = stdout.trim().split('\n').pop() || '';
    const [ext, dur, url] = line.split('\t');
    if (!url || !url.startsWith('http')) throw new Error('No audio URL found');

    const resolved = {
      url,
      contentType: ext === 'm4a' ? 'audio/mp4' : 'audio/webm',
      duration: Number(dur || 0),
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    cache.set(key, resolved);
    return resolved;
  })().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, promise);
  return promise;
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Range, Content-Length, Accept-Ranges'
  );
}

const server = http.createServer(async (req, res) => {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const urlObj = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (urlObj.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        hasCookies: existsSync(COOKIES_PATH),
      })
    );
    return;
  }

  if (urlObj.pathname === '/prepare') {
    const q = urlObj.searchParams.get('q');
    if (q) {
      resolveAudioStream(q).catch(() => {});
    }
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ queued: true }));
    return;
  }

  if (urlObj.pathname === '/stream') {
    const q = urlObj.searchParams.get('q');
    if (!q) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing q parameter' }));
      return;
    }

    try {
      const streamInfo = await resolveAudioStream(q);
      const upstreamHeaders = {};
      if (req.headers.range) {
        upstreamHeaders.Range = req.headers.range;
      }

      const upstream = await fetch(streamInfo.url, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: upstreamHeaders,
      });

      if (!upstream.ok && upstream.status !== 206) {
        cache.delete(q.toLowerCase().trim());
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Upstream ${upstream.status}` }));
        return;
      }

      const outHeaders = {
        'Content-Type':
          upstream.headers.get('content-type') || streamInfo.contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      };
      const contentLength = upstream.headers.get('content-length');
      const contentRange = upstream.headers.get('content-range');
      if (contentLength) outHeaders['Content-Length'] = contentLength;
      if (contentRange) outHeaders['Content-Range'] = contentRange;

      res.writeHead(upstream.status, outHeaders);
      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) {
          res.write(value);
        }
      }
      if (!res.writableEnded) res.end();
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
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`MusichrisTube audio bridge listening on 127.0.0.1:${PORT}`);
});
