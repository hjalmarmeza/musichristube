import http from 'node:http';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
} from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3891);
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

async function pickBestVideoUrl(query, targetDurSec) {
  if (!targetDurSec || targetDurSec <= 0) {
    return `ytsearch1:${query}`;
  }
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
      .filter((c) => c.id && c.dur > 20);

    if (candidates.length > 0) {
      candidates.sort(
        (a, b) => Math.abs(a.dur - targetDurSec) - Math.abs(b.dur - targetDurSec)
      );
      return `https://www.youtube.com/watch?v=${candidates[0].id}`;
    }
  } catch {
    // fallback to ytsearch1
  }
  return `ytsearch1:${query}`;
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
      cleanupHashFiles(hash);
      const target = await pickBestVideoUrl(q, dur);
      await execFileAsync(
        'yt-dlp',
        [
          '--no-playlist',
          '--no-warnings',
          '--force-ipv4',
          '--socket-timeout',
          '10',
          '--retries',
          '2',
          '-f',
          'bestaudio[ext=m4a]/bestaudio/best',
          '-o',
          outTemplate,
          target,
        ],
        { timeout: 38000, maxBuffer: 2 * 1024 * 1024 }
      );

      let found = null;
      let foundExt = 'm4a';
      for (const ext of ['m4a', 'mp4', 'webm', 'opus']) {
        const p = path.join(TMP_DIR, `${hash}.${ext}`);
        if (existsSync(p)) {
          found = p;
          foundExt = ext;
          break;
        }
      }

      if (!found) {
        cleanupHashFiles(hash);
        res.writeHead(500);
        res.end('Download failed');
        return;
      }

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
});
