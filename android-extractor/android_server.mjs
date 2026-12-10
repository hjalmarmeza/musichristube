import http from 'node:http';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3891);
const TMP_DIR = '/data/data/com.termux/files/usr/tmp/mct_tmp';
mkdirSync(TMP_DIR, { recursive: true });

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
    if (!q) {
      res.writeHead(400);
      res.end('Missing q');
      return;
    }

    const hash = createHash('sha1').update(q.toLowerCase().trim()).digest('hex');
    const outTemplate = path.join(TMP_DIR, `${hash}.%(ext)s`);

    try {
      await execFileAsync(
        'yt-dlp',
        [
          '--no-playlist',
          '--no-warnings',
          '-f',
          'bestaudio[abr<=96][ext=m4a]/bestaudio[ext=m4a]/bestaudio/best',
          '-o',
          outTemplate,
          `ytsearch1:${q}`,
        ],
        { timeout: 45000, maxBuffer: 2 * 1024 * 1024 }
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
      stream.on('close', () => {
        try {
          unlinkSync(found);
        } catch {}
      });
    } catch (err) {
      res.writeHead(500);
      res.end(err?.message || 'yt-dlp failed');
    }
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Android extractor listening on 127.0.0.1:${PORT}`);
});
