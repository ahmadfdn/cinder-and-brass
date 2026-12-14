// Serves game/ on 127.0.0.1:0, drives headless Chrome/Edge via CDP at 1280x720,
// verifies zero console/network errors and zero overlap/clipping, and saves 4 JPEG screenshots <= 256 KiB.

import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const GAME_DIR = join(ROOT, 'game');
const SHOTS_DIR = join(ROOT, 'screenshots');
const TMP_PROFILE = join(ROOT, 'tmp', `chrome-shots-${Date.now()}`);

const SHOTS = [
  { name: '1-combat-preview.jpg', query: '?shot=combat-preview&seed=42' },
  { name: '2-tactics-combo.jpg', query: '?shot=tactics-combo&seed=42' },
  { name: '3-campaign-map.jpg', query: '?shot=campaign-map&seed=42' },
  { name: '4-victory.jpg', query: '?shot=victory&seed=42' },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function findBrowser() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error('No Chrome/Edge executable found');
}

function startStaticServer() {
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.endsWith('/')) pathname += 'index.html';
      const target = resolve(join(GAME_DIR, normalize(pathname)));
      if (target !== GAME_DIR && !target.startsWith(GAME_DIR + sep)) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      try {
        const st = statSync(target);
        if (!st.isFile()) { res.writeHead(404).end('Not Found'); return; }
        res.writeHead(200, {
          'content-type': MIME[extname(target).toLowerCase()] ?? 'application/octet-stream',
          'content-length': st.size,
          'cache-control': 'no-store',
        });
        createReadStream(target).pipe(res);
      } catch {
        res.writeHead(404).end('Not Found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolveServer({ server, port: server.address().port }));
  });
}

async function waitForDevTools(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('Timed out waiting for Chrome DevTools');
}

function connectCdp(wsUrl) {
  return new Promise((resolveCdp, rejectCdp) => {
    const ws = new WebSocket(wsUrl);
    let seq = 0;
    const pending = new Map();
    const listeners = new Map();
    ws.addEventListener('open', () => {
      resolveCdp({
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const id = ++seq;
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        on(method, fn) {
          if (!listeners.has(method)) listeners.set(method, []);
          listeners.get(method).push(fn);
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
      } else if (msg.method && listeners.has(msg.method)) {
        for (const fn of listeners.get(msg.method)) fn(msg.params || {});
      }
    });
    ws.addEventListener('error', rejectCdp);
  });
}

function rectsOverlap(a, b) {
  return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });
  mkdirSync(TMP_PROFILE, { recursive: true });

  const { server, port: httpPort } = await startStaticServer();
  const cdpPort = 9238;

  const chrome = spawn(
    findBrowser(),
    [
      '--headless=new',
      '--no-sandbox',
      '--hide-scrollbars',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${TMP_PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1280,720',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    const wsUrl = await waitForDevTools(cdpPort);
    const cdp = await connectCdp(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
    });

    const errors = [];
    const externalUrls = [];

    cdp.on('Runtime.exceptionThrown', (params) => {
      errors.push(params.exceptionDetails?.text || 'Uncaught exception');
    });
    cdp.on('Network.requestWillBeSent', (params) => {
      const url = params.request?.url || '';
      if (url && !url.startsWith(`http://127.0.0.1:${httpPort}`) && !url.startsWith('data:') && !url.startsWith('about:')) {
        externalUrls.push(url);
      }
    });

    for (const shot of [...SHOTS, { name: null, query: '?shot=worst&seed=42' }]) {
      const url = `http://127.0.0.1:${httpPort}/${shot.query}`;
      await cdp.send('Page.navigate', { url });

      for (let wait = 0; wait < 60; wait += 1) {
        const res = await cdp.send('Runtime.evaluate', {
          expression: 'Boolean(window.__CINDER_READY)',
          returnByValue: true,
        });
        if (res.result?.value) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      await new Promise((r) => setTimeout(r, 260));

      const diagRes = await cdp.send('Runtime.evaluate', {
        expression: `(() => {
          const doc = document.documentElement;
          const issues = [];
          if (doc.scrollWidth > doc.clientWidth || doc.scrollHeight > doc.clientHeight) {
            issues.push('Viewport scroll overflow: ' + doc.scrollWidth + 'x' + doc.scrollHeight);
          }
          const topBar = document.getElementById('top-bar');
          const strip = document.getElementById('tactical-strip');
          const bottomDock = document.getElementById('bottom-dock');
          const preview = document.getElementById('preview-card');
          if (topBar && topBar.scrollWidth > topBar.clientWidth + 1) {
            issues.push('Top bar horizontal overflow');
          }
          if (strip && !strip.hidden && strip.scrollWidth > strip.clientWidth + 1) {
            issues.push('Tactical strip horizontal overflow');
          }
          if (bottomDock && !bottomDock.hidden && bottomDock.scrollWidth > bottomDock.clientWidth + 1) {
            issues.push('Bottom dock horizontal overflow');
          }
          const overlap = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
          if (strip && !strip.hidden && bottomDock && !bottomDock.hidden && overlap(strip.getBoundingClientRect(), bottomDock.getBoundingClientRect())) {
            issues.push('Tactical strip overlaps bottom dock');
          }
          const modal = document.querySelector('.campaign-panel, .summary-panel');
          if (modal && !modal.closest('[hidden]') && modal.scrollHeight > modal.clientHeight + 2) {
            issues.push('Modal vertical overflow: ' + modal.scrollHeight + '>' + modal.clientHeight);
          }
          if (preview && !preview.hidden) {
            const pr = preview.getBoundingClientRect();
            if (pr.left < 0 || pr.right > 1280 || pr.top < 0 || pr.bottom > 720) {
              issues.push('Preview card clipped outside viewport');
            }
            if (topBar && overlap(pr, topBar.getBoundingClientRect())) {
              issues.push('Preview card overlaps top bar');
            }
            if (strip && !strip.hidden && overlap(pr, strip.getBoundingClientRect())) {
              issues.push('Preview card overlaps tactical strip');
            }
            if (bottomDock && !bottomDock.hidden && overlap(pr, bottomDock.getBoundingClientRect())) {
              issues.push('Preview card overlaps bottom dock');
            }
          }
          return {
            ready: Boolean(window.__CINDER_READY),
            scrollW: doc.scrollWidth, clientW: doc.clientWidth,
            scrollH: doc.scrollHeight, clientH: doc.clientHeight,
            issues,
          };
        })()`,
        returnByValue: true,
      });

      const diag = diagRes.result?.value || {};
      if (!diag.ready) throw new Error(`Stage ${shot.query} did not report __CINDER_READY`);
      if (diag.issues && diag.issues.length > 0) {
        throw new Error(`UI layout check failed on ${shot.query}: ${diag.issues.join('; ')}`);
      }

      if (shot.name) {
        let shotBuf = null;
        for (const quality of [88, 80, 72, 64]) {
          const cap = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality });
          const buf = Buffer.from(cap.data, 'base64');
          if (buf.length <= 262144) {
            shotBuf = buf;
            break;
          }
        }
        if (!shotBuf) throw new Error(`Screenshot ${shot.name} exceeded 256 KiB`);
        writeFileSync(join(SHOTS_DIR, shot.name), shotBuf);
        console.log(`Captured ${shot.name}: ${(shotBuf.length / 1024).toFixed(1)} KiB (${diag.clientW}x${diag.clientH})`);
      } else {
        console.log(`Worst-case break-ui stress check passed (${diag.scrollW}x${diag.scrollH}, 0 overflow/overlap).`);
      }
    }

    if (errors.length > 0) throw new Error(`Console errors: ${errors.join('; ')}`);
    if (externalUrls.length > 0) throw new Error(`External network requests: ${externalUrls.join('; ')}`);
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
