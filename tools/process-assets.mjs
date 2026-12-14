// Converts raw PNG/JPG assets in tmp/raw-assets/ into game/assets/*.webp
// using headless Chrome Canvas 2D: 1280x720 backdrops, edge flood-fill + enclosed white gap removal + defringe.

import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const RAW_DIR = join(ROOT, 'tmp', 'raw-assets');
const ASSETS_DIR = join(ROOT, 'game', 'assets');
const TMP_PROFILE = join(ROOT, 'tmp', `chrome-assets-${Date.now()}`);

const BACKDROPS = [
  { src: 'bg-sandstone-outpost.jpg', dst: 'bg-sandstone-outpost.webp', width: 1280, height: 720, quality: 0.84 },
  { src: 'bg-brass-citadel.jpg', dst: 'bg-brass-citadel.webp', width: 1280, height: 720, quality: 0.84 },
];

const SPRITES = [
  { src: 'unit-warden.jpg', dst: 'unit-warden.webp', maxDim: 380 },
  { src: 'unit-marksman.jpg', dst: 'unit-marksman.webp', maxDim: 380 },
  { src: 'unit-alchemist.jpg', dst: 'unit-alchemist.webp', maxDim: 380 },
  { src: 'enemy-raider.jpg', dst: 'enemy-raider.webp', maxDim: 380 },
  { src: 'enemy-arbalest.jpg', dst: 'enemy-arbalest.webp', maxDim: 380 },
  { src: 'enemy-juggernaut.jpg', dst: 'enemy-juggernaut.webp', maxDim: 440 },
];

function findBrowser() {
  const paths = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of paths) {
    if (existsSync(p)) return p;
  }
  throw new Error('No Chrome or Edge browser executable found');
}

function startServer() {
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const name = decodeURIComponent((req.url ?? '/').replace(/^\//, ''));
      if (!name || name === 'index.html') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><meta charset="utf-8"><title>Asset Processor</title>');
        return;
      }
      const target = join(RAW_DIR, name);
      if (!existsSync(target) || !statSync(target).isFile()) {
        res.writeHead(404).end('Not found');
        return;
      }
      const mime = extname(name).toLowerCase() === '.jpg' ? 'image/jpeg' : 'image/png';
      res.writeHead(200, { 'content-type': mime, 'cache-control': 'no-store' });
      createReadStream(target).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolveServer({ server, port: server.address().port }));
  });
}

async function waitForDevTools(port) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (r.ok) {
        const list = await r.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Timed out waiting for Chrome DevTools');
}

function connectCdp(wsUrl) {
  return new Promise((resolveCdp, rejectCdp) => {
    const ws = new WebSocket(wsUrl);
    let seq = 0;
    const pending = new Map();
    ws.addEventListener('open', () => {
      resolveCdp({
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const id = ++seq;
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() { ws.close(); },
      });
    });
    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
    ws.addEventListener('error', rejectCdp);
  });
}

async function main() {
  mkdirSync(ASSETS_DIR, { recursive: true });
  mkdirSync(TMP_PROFILE, { recursive: true });

  const { server, port } = await startServer();
  const cdpPort = 9236;
  const chrome = spawn(
    findBrowser(),
    [
      '--headless=new',
      '--no-sandbox',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${TMP_PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    const wsUrl = await waitForDevTools(cdpPort);
    const cdp = await connectCdp(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
    await new Promise((r) => setTimeout(r, 250));

    for (const bg of BACKDROPS) {
      const res = await cdp.send('Runtime.evaluate', {
        awaitPromise: true,
        returnByValue: true,
        expression: `(async () => {
          const img = new Image();
          img.src = '/${bg.src}';
          await img.decode();
          const c = document.createElement('canvas');
          c.width = ${bg.width};
          c.height = ${bg.height};
          const ctx = c.getContext('2d');
          const scale = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight);
          const sw = c.width / scale;
          const sh = c.height / scale;
          const sx = (img.naturalWidth - sw) * 0.5;
          const sy = (img.naturalHeight - sh) * 0.5;
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
          return c.toDataURL('image/webp', ${bg.quality});
        })()`,
      });
      const dataUrl = res.result?.value;
      if (!dataUrl || !dataUrl.startsWith('data:image/webp;base64,')) {
        throw new Error(`Backdrop conversion failed for ${bg.src}`);
      }
      const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
      writeFileSync(join(ASSETS_DIR, bg.dst), buf);
      console.log(`Processed ${bg.dst}: ${(buf.length / 1024).toFixed(1)} KiB`);
    }

    const spriteDataUrls = [];
    for (const sp of SPRITES) {
      const res = await cdp.send('Runtime.evaluate', {
        awaitPromise: true,
        returnByValue: true,
        expression: `(async () => {
          const img = new Image();
          img.src = '/${sp.src}';
          await img.decode();
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const imgData = ctx.getImageData(0, 0, w, h);
          const d = imgData.data;

          // Estimate background color from outer border ring
          let br = 0, bg = 0, bb = 0, bc = 0;
          for (let x = 0; x < w; x += 4) {
            for (const y of [0, 1, h - 2, h - 1]) {
              const i = (y * w + x) * 4;
              br += d[i]; bg += d[i + 1]; bb += d[i + 2]; bc++;
            }
          }
          br /= bc; bg /= bc; bb /= bc;

          const total = w * h;
          const visited = new Uint8Array(total);
          const isBg = new Uint8Array(total);
          const queue = new Int32Array(total);
          let head = 0, tail = 0;

          const bgMatch = (idx) => {
            const p = idx * 4;
            const r = d[p], g = d[p + 1], b = d[p + 2];
            const dist = Math.hypot(r - br, g - bg, b - bb);
            const sat = Math.max(r, g, b) - Math.min(r, g, b);
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            return dist <= 48 && sat <= 34 && lum >= 204;
          };

          const enqueue = (x, y) => {
            if (x < 0 || x >= w || y < 0 || y >= h) return;
            const idx = y * w + x;
            if (visited[idx]) return;
            visited[idx] = 1;
            if (bgMatch(idx)) {
              isBg[idx] = 1;
              queue[tail++] = idx;
            }
          };

          for (let x = 0; x < w; x++) { enqueue(x, 0); enqueue(x, h - 1); }
          for (let y = 0; y < h; y++) { enqueue(0, y); enqueue(w - 1, y); }

          while (head < tail) {
            const cur = queue[head++];
            const x = cur % w;
            const y = (cur / w) | 0;
            enqueue(x - 1, y);
            enqueue(x + 1, y);
            enqueue(x, y - 1);
            enqueue(x, y + 1);
          }

          for (let i = 0; i < total; i++) {
            if (isBg[i]) d[i * 4 + 3] = 0;
          }

          // Enclosed pure-white pocket removal (clears background trapped between limbs/crossbows/hammers)
          const compVisited = new Uint8Array(total);
          const compStack = new Int32Array(total);
          for (let i = 0; i < total; i++) {
            if (isBg[i] || compVisited[i]) continue;
            const p = i * 4;
            const r = d[p], g = d[p + 1], b = d[p + 2];
            const sat = Math.max(r, g, b) - Math.min(r, g, b);
            if (r < 242 || g < 242 || b < 242 || sat > 14) continue;

            let spTop = 0;
            compStack[spTop++] = i;
            compVisited[i] = 1;
            const members = [];
            while (spTop > 0) {
              const cur = compStack[--spTop];
              members.push(cur);
              const cx = cur % w;
              const cy = (cur / w) | 0;
              for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
                if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                const nIdx = ny * w + nx;
                if (isBg[nIdx] || compVisited[nIdx]) continue;
                const np = nIdx * 4;
                const nr = d[np], ng = d[np + 1], nb = d[np + 2];
                const nsat = Math.max(nr, ng, nb) - Math.min(nr, ng, nb);
                if (nr >= 240 && ng >= 240 && nb >= 240 && nsat <= 16) {
                  compVisited[nIdx] = 1;
                  compStack[spTop++] = nIdx;
                }
              }
            }
            if (members.length >= 25) {
              for (const m of members) d[m * 4 + 3] = 0;
            }
          }

          // 2-pass edge feathering & white-halo decontamination on border pixels adjacent to transparency
          for (let pass = 0; pass < 2; pass++) {
            const prevAlpha = new Uint8Array(total);
            for (let i = 0; i < total; i++) prevAlpha[i] = d[i * 4 + 3];
            for (let y = 1; y < h - 1; y++) {
              for (let x = 1; x < w - 1; x++) {
                const idx = y * w + x;
                const p = idx * 4;
                if (prevAlpha[idx] === 0) continue;
                const nearZero = (
                  prevAlpha[idx - 1] === 0 || prevAlpha[idx + 1] === 0 ||
                  prevAlpha[idx - w] === 0 || prevAlpha[idx + w] === 0
                );
                if (!nearZero) continue;
                const r = d[p], g = d[p + 1], b = d[p + 2];
                const dist = Math.hypot(r - br, g - bg, b - bb);
                const sat = Math.max(r, g, b) - Math.min(r, g, b);
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                if (dist <= 65 && sat <= 38 && lum >= 188) {
                  d[p + 3] = 0;
                } else if (dist < 115 && sat < 58 && lum > 150) {
                  const aNorm = Math.min(1, Math.max(0.15, (dist - 40) / 75));
                  d[p + 3] = Math.round(prevAlpha[idx] * aNorm);
                  d[p] = Math.max(0, Math.min(255, Math.round((r - (1 - aNorm) * br) / aNorm)));
                  d[p + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - aNorm) * bg) / aNorm)));
                  d[p + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - aNorm) * bb) / aNorm)));
                }
              }
            }
          }

          ctx.putImageData(imgData, 0, 0);

          // Tight crop around opaque pixels
          let minX = w, minY = h, maxX = -1, maxY = -1;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              if (d[(y * w + x) * 4 + 3] > 12) {
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX < minX || maxY < minY) throw new Error('Empty sprite after flood-fill');

          const cropW = maxX - minX + 1;
          const cropH = maxY - minY + 1;
          const maxDim = ${sp.maxDim};
          const pad = 10;
          const avail = maxDim - pad * 2;
          const scale = Math.min(avail / cropW, avail / cropH);
          const drawW = Math.round(cropW * scale);
          const drawH = Math.round(cropH * scale);

          const out = document.createElement('canvas');
          out.width = maxDim;
          out.height = maxDim;
          const octx = out.getContext('2d');
          const dx = Math.round((maxDim - drawW) * 0.5);
          const dy = Math.round(maxDim - pad - drawH);
          octx.imageSmoothingEnabled = true;
          octx.imageSmoothingQuality = 'high';
          octx.drawImage(c, minX, minY, cropW, cropH, dx, dy, drawW, drawH);

          return {
            webp: out.toDataURL('image/webp', 0.92),
            bgRgb: [Math.round(br), Math.round(bg), Math.round(bb)],
            crop: [cropW, cropH],
          };
        })()`,
      });

      const val = res.result?.value;
      if (!val?.webp?.startsWith('data:image/webp;base64,')) {
        throw new Error(`Sprite conversion failed for ${sp.src}`);
      }
      const buf = Buffer.from(val.webp.split(',')[1], 'base64');
      writeFileSync(join(ASSETS_DIR, sp.dst), buf);
      spriteDataUrls.push({ name: sp.dst, dataUrl: val.webp });
      console.log(`Processed ${sp.dst}: ${(buf.length / 1024).toFixed(1)} KiB (bg=${val.bgRgb.join(',')}, crop=${val.crop.join('x')})`);
    }

    // Generate dark checkerboard audit sheet to verify zero white boxes/halos & facing directions
    const auditRes = await cdp.send('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        const items = ${JSON.stringify(spriteDataUrls)};
        const cellW = 200, cellH = 220;
        const c = document.createElement('canvas');
        c.width = cellW * items.length;
        c.height = cellH;
        const ctx = c.getContext('2d');
        for (let y = 0; y < c.height; y += 20) {
          for (let x = 0; x < c.width; x += 20) {
            ctx.fillStyle = ((x / 20 + y / 20) % 2 === 0) ? '#2b241d' : '#3a3026';
            ctx.fillRect(x, y, 20, 20);
          }
        }
        for (let i = 0; i < items.length; i++) {
          const img = new Image();
          img.src = items[i].dataUrl;
          await img.decode();
          ctx.drawImage(img, i * cellW + 10, 10, 180, 180);
          ctx.fillStyle = '#f6e7c8';
          ctx.font = 'bold 13px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(items[i].name, i * cellW + cellW / 2, 208);
        }
        return c.toDataURL('image/png');
      })()`,
    });
    const auditBuf = Buffer.from(auditRes.result.value.split(',')[1], 'base64');
    writeFileSync(join(ROOT, 'tmp', 'sprite-audit.png'), auditBuf);
    console.log('Saved tmp/sprite-audit.png for visual cutout verification.');
    cdp.close();
  } finally {
    chrome.kill('SIGKILL');
    server.close();
    try { rmSync(TMP_PROFILE, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
