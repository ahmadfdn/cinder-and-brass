// High-craft painterly Canvas 2D generator for Bastion Warden and Iron Raider sprites
// with comic-ink hatching, metallic weathering, leather straps, and rim highlights.

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const RAW_DIR = join(ROOT, 'tmp', 'raw-assets');
const TMP_PROFILE = join(ROOT, 'tmp', `chrome-paint-${Date.now()}`);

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

function startBlankServer() {
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>Painter</title>');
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

const PAINTER_SCRIPT = `(() => {
  function strokeFill(ctx, fillStyle, lineW = 4.2) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1b1410';
    ctx.lineWidth = lineW;
    ctx.stroke();
  }

  function addHatch(ctx, lines, color = 'rgba(22, 14, 10, 0.45)', w = 2) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of lines) {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.restore();
  }

  function addRim(ctx, pts, color = 'rgba(255, 240, 198, 0.65)', w = 3) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.restore();
  }

  function drawWardenSprite() {
    const S = 768;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);

    // 1. Tattered verdigris-teal desert vanguard cloak billowing left (hero faces RIGHT)
    ctx.beginPath();
    ctx.moveTo(286, 206);
    ctx.bezierCurveTo(205, 272, 134, 396, 104, 548);
    ctx.lineTo(148, 534);
    ctx.lineTo(164, 574);
    ctx.lineTo(212, 540);
    ctx.lineTo(246, 566);
    ctx.lineTo(314, 538);
    ctx.lineTo(356, 238);
    ctx.closePath();
    const cloakG = ctx.createLinearGradient(104, 210, 320, 570);
    cloakG.addColorStop(0, '#3c9188');
    cloakG.addColorStop(0.55, '#215d58');
    cloakG.addColorStop(1, '#123634');
    strokeFill(ctx, cloakG, 4.8);
    addHatch(ctx, [[236, 290, 176, 480], [268, 305, 218, 510], [294, 325, 266, 520]], 'rgba(10, 28, 28, 0.55)', 3);

    // 2. Tall ember-tipped brass halberd angled behind shoulder
    ctx.save();
    ctx.translate(454, 344);
    ctx.rotate(0.16);
    ctx.beginPath();
    ctx.rect(-7, -268, 14, 566);
    strokeFill(ctx, '#6b4423', 4.4);
    // Leather grip wraps & brass socket collar
    ctx.beginPath(); ctx.roundRect(-11, -186, 22, 36, 4); strokeFill(ctx, '#d49a45', 3.8);
    ctx.beginPath(); ctx.roundRect(-9, 10, 18, 72, 3); strokeFill(ctx, '#4b2d18', 3.4);
    // Halberd crescent axe head & spear spike
    ctx.beginPath();
    ctx.moveTo(0, -304); ctx.lineTo(18, -214);
    ctx.bezierCurveTo(78, -206, 90, -132, 38, -112);
    ctx.lineTo(8, -142); ctx.lineTo(-30, -158); ctx.lineTo(-10, -212);
    ctx.closePath();
    const hGrad = ctx.createLinearGradient(-15, -300, 82, -115);
    hGrad.addColorStop(0, '#f7db86');
    hGrad.addColorStop(0.55, '#bd8030');
    hGrad.addColorStop(1, '#ff7824');
    strokeFill(ctx, hGrad, 4.8);
    addRim(ctx, [[2, -290], [16, -214], [58, -184]], 'rgba(255, 250, 220, 0.72)', 2.5);
    ctx.restore();

    // 3. Rear & front armored legs with leather straps and steel-brass boots
    // Rear leg
    ctx.beginPath();
    ctx.moveTo(286, 424); ctx.lineTo(344, 424); ctx.lineTo(320, 544); ctx.lineTo(256, 540); ctx.closePath();
    strokeFill(ctx, '#4d3a2c', 4.4);
    ctx.beginPath();
    ctx.moveTo(256, 524); ctx.lineTo(324, 530); ctx.lineTo(312, 622); ctx.lineTo(244, 620); ctx.closePath();
    strokeFill(ctx, '#a67432', 4.4);
    ctx.beginPath();
    ctx.moveTo(240, 614); ctx.lineTo(328, 612); ctx.quadraticCurveTo(358, 636, 336, 654); ctx.lineTo(234, 650); ctx.closePath();
    strokeFill(ctx, '#5c3d24', 4.8);
    addHatch(ctx, [[252, 570, 306, 574], [250, 594, 304, 598]], 'rgba(30, 18, 10, 0.5)', 2.4);

    // Front leg
    ctx.beginPath();
    ctx.moveTo(358, 424); ctx.lineTo(426, 424); ctx.lineTo(444, 544); ctx.lineTo(380, 544); ctx.closePath();
    strokeFill(ctx, '#5e4532', 4.4);
    // Knee cop
    ctx.beginPath();
    ctx.moveTo(378, 512); ctx.lineTo(446, 508); ctx.lineTo(454, 550); ctx.lineTo(384, 552); ctx.closePath();
    strokeFill(ctx, '#e2b058', 4.4);
    // Greave + boot straps
    ctx.beginPath();
    ctx.moveTo(384, 546); ctx.lineTo(450, 546); ctx.lineTo(448, 628); ctx.lineTo(386, 628); ctx.closePath();
    strokeFill(ctx, '#bd8539', 4.4);
    addHatch(ctx, [[390, 574, 444, 574], [390, 600, 444, 600]], 'rgba(38, 22, 10, 0.5)', 2.4);
    ctx.beginPath();
    ctx.moveTo(382, 622); ctx.lineTo(468, 624); ctx.quadraticCurveTo(506, 646, 486, 666); ctx.lineTo(376, 662); ctx.closePath();
    strokeFill(ctx, '#6b4528', 4.8);

    // 4. Sculpted sandstone-and-brass cuirass torso + verdigris tabard
    ctx.beginPath();
    ctx.moveTo(278, 224);
    ctx.quadraticCurveTo(364, 204, 444, 226);
    ctx.lineTo(428, 412);
    ctx.lineTo(292, 412);
    ctx.closePath();
    const cuirass = ctx.createLinearGradient(280, 215, 445, 415);
    cuirass.addColorStop(0, '#f2c872');
    cuirass.addColorStop(0.5, '#b67b30');
    cuirass.addColorStop(1, '#6f4219');
    strokeFill(ctx, cuirass, 4.8);
    addHatch(ctx, [[304, 250, 344, 266], [300, 286, 338, 300], [388, 254, 428, 244]], 'rgba(42, 22, 10, 0.45)', 2.4);
    ctx.beginPath(); ctx.moveTo(368, 224); ctx.lineTo(368, 392); ctx.strokeStyle = '#583414'; ctx.lineWidth = 3.5; ctx.stroke();

    // Belt with brass buckle & hanging tattered tabard
    ctx.beginPath();
    ctx.moveTo(286, 396); ctx.lineTo(432, 396); ctx.lineTo(436, 430); ctx.lineTo(284, 430); ctx.closePath();
    strokeFill(ctx, '#4f2f19', 4.4);
    ctx.beginPath(); ctx.roundRect(352, 394, 34, 38, 5); strokeFill(ctx, '#e8b454', 3.5);
    ctx.beginPath();
    ctx.moveTo(334, 430); ctx.lineTo(398, 430); ctx.lineTo(408, 544); ctx.lineTo(382, 532); ctx.lineTo(364, 566); ctx.lineTo(344, 536); ctx.lineTo(324, 548); ctx.closePath();
    strokeFill(ctx, '#286c66', 4.4);

    // 5. Layered pauldrons & crested sallet vanguard helmet facing RIGHT
    ctx.beginPath();
    ctx.moveTo(240, 250); ctx.quadraticCurveTo(256, 198, 314, 214); ctx.lineTo(306, 276); ctx.lineTo(246, 278); ctx.closePath();
    strokeFill(ctx, '#d49a45', 4.4);

    ctx.beginPath();
    ctx.moveTo(318, 186); ctx.lineTo(418, 186); ctx.lineTo(428, 226); ctx.lineTo(308, 226); ctx.closePath();
    strokeFill(ctx, '#8a5b24', 4.2);

    ctx.beginPath();
    ctx.moveTo(318, 174);
    ctx.bezierCurveTo(314, 114, 398, 104, 422, 148);
    ctx.lineTo(438, 176);
    ctx.lineTo(422, 206);
    ctx.lineTo(332, 204);
    ctx.closePath();
    const helmG = ctx.createLinearGradient(320, 115, 435, 205);
    helmG.addColorStop(0, '#f6ce74');
    helmG.addColorStop(1, '#966122');
    strokeFill(ctx, helmG, 4.8);
    addRim(ctx, [[334, 128], [372, 118], [410, 138]], 'rgba(255, 246, 210, 0.72)', 2.8);

    // Plume crest
    ctx.beginPath();
    ctx.moveTo(332, 126); ctx.bezierCurveTo(305, 84, 382, 62, 422, 116); ctx.lineTo(378, 132); ctx.closePath();
    strokeFill(ctx, '#d14b24', 4.2);
    // Visor slit & glowing amber eye
    ctx.beginPath();
    ctx.moveTo(368, 162); ctx.lineTo(432, 166); ctx.lineTo(424, 186); ctx.lineTo(366, 182); ctx.closePath();
    strokeFill(ctx, '#1e130e', 3.5);
    ctx.fillStyle = '#ffbe4a';
    ctx.fillRect(386, 169, 28, 7);

    // Front multi-lame brass pauldron
    ctx.beginPath();
    ctx.moveTo(382, 232); ctx.bezierCurveTo(418, 202, 474, 218, 466, 282); ctx.lineTo(392, 286); ctx.closePath();
    strokeFill(ctx, '#e2ac52', 4.8);
    addHatch(ctx, [[398, 250, 460, 246], [396, 268, 462, 264]], 'rgba(60, 34, 12, 0.5)', 2.5);

    // 6. Ornate riveted octagonal brass tower shield held in front right
    ctx.save();
    ctx.translate(486, 392);
    ctx.rotate(-0.05);
    ctx.beginPath();
    ctx.moveTo(-64, -124); ctx.lineTo(62, -124); ctx.lineTo(96, -74);
    ctx.lineTo(96, 82); ctx.lineTo(54, 144); ctx.lineTo(-54, 144);
    ctx.lineTo(-96, 82); ctx.lineTo(-96, -74);
    ctx.closePath();
    const shG = ctx.createLinearGradient(-96, -124, 96, 144);
    shG.addColorStop(0, '#f7d27a');
    shG.addColorStop(0.5, '#b87c30');
    shG.addColorStop(1, '#683f16');
    strokeFill(ctx, shG, 5.2);

    ctx.beginPath();
    ctx.moveTo(-48, -96); ctx.lineTo(48, -96); ctx.lineTo(72, -56);
    ctx.lineTo(72, 68); ctx.lineTo(40, 114); ctx.lineTo(-40, 114);
    ctx.lineTo(-72, 68); ctx.lineTo(-72, -56);
    ctx.closePath();
    strokeFill(ctx, '#4f331c', 4);
    addHatch(ctx, [[-44, -64, 44, -64], [-58, 80, 58, 80], [-20, -90, -20, 108], [20, -90, 20, 108]], 'rgba(20, 12, 8, 0.45)', 2);
    ctx.fillStyle = '#ffdf92';
    for (const [rx, ry] of [[-52,-110],[52,-110],[82,-64],[82,72],[-82,-64],[-82,72],[0,-110],[0,128]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(0, 6, 36, 0, Math.PI * 2); strokeFill(ctx, '#eab454', 4);
    ctx.beginPath(); ctx.arc(0, 6, 16, 0, Math.PI * 2); strokeFill(ctx, '#2b7b75', 3.5);
    addRim(ctx, [[-56, -116], [54, -116], [88, -68]], 'rgba(255, 248, 212, 0.7)', 3);
    ctx.restore();

    return c.toDataURL('image/png');
  }

  function drawRaiderSprite() {
    const S = 768;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);

    // 1. Tattered crimson battle-cloak streaming RIGHT (enemy faces LEFT)
    ctx.beginPath();
    ctx.moveTo(436, 208);
    ctx.bezierCurveTo(532, 198, 618, 268, 648, 358);
    ctx.lineTo(590, 352);
    ctx.lineTo(616, 406);
    ctx.lineTo(548, 384);
    ctx.lineTo(448, 322);
    ctx.closePath();
    const scarfG = ctx.createLinearGradient(440, 208, 635, 395);
    scarfG.addColorStop(0, '#ba2b2b');
    scarfG.addColorStop(1, '#5e1212');
    strokeFill(ctx, scarfG, 4.8);
    addHatch(ctx, [[488, 246, 594, 332], [472, 276, 560, 354]], 'rgba(36, 6, 6, 0.5)', 2.8);

    // 2. Heavy armored legs in wide aggressive stance
    ctx.beginPath();
    ctx.moveTo(318, 434); ctx.lineTo(378, 434); ctx.lineTo(348, 548); ctx.lineTo(292, 540); ctx.closePath();
    strokeFill(ctx, '#353136', 4.4);
    ctx.beginPath();
    ctx.moveTo(294, 536); ctx.lineTo(354, 540); ctx.lineTo(340, 626); ctx.lineTo(282, 622); ctx.closePath();
    strokeFill(ctx, '#4f4a50', 4.4);
    ctx.beginPath();
    ctx.moveTo(250, 622); ctx.lineTo(348, 620); ctx.lineTo(352, 654); ctx.lineTo(234, 652); ctx.quadraticCurveTo(222, 634, 250, 622);
    strokeFill(ctx, '#2b272a', 4.8);

    ctx.beginPath();
    ctx.moveTo(418, 434); ctx.lineTo(484, 434); ctx.lineTo(506, 548); ctx.lineTo(444, 548); ctx.closePath();
    strokeFill(ctx, '#2e2a2e', 4.4);
    ctx.beginPath();
    ctx.moveTo(444, 542); ctx.lineTo(508, 542); ctx.lineTo(516, 626); ctx.lineTo(454, 626); ctx.closePath();
    strokeFill(ctx, '#474248', 4.4);
    ctx.beginPath();
    ctx.moveTo(428, 624); ctx.lineTo(526, 624); ctx.lineTo(530, 656); ctx.lineTo(416, 654); ctx.quadraticCurveTo(408, 636, 428, 624);
    strokeFill(ctx, '#2b272a', 4.8);

    // 3. Hunched jagged dark-iron cuirass + crimson war-kilt
    ctx.beginPath();
    ctx.moveTo(304, 224);
    ctx.quadraticCurveTo(398, 200, 492, 226);
    ctx.lineTo(476, 430);
    ctx.lineTo(318, 430);
    ctx.closePath();
    const chestG = ctx.createLinearGradient(304, 215, 492, 430);
    chestG.addColorStop(0, '#6a656d');
    chestG.addColorStop(0.5, '#3b373d');
    chestG.addColorStop(1, '#1e1b20');
    strokeFill(ctx, chestG, 4.8);
    addHatch(ctx, [[328, 254, 376, 266], [326, 294, 372, 304], [420, 264, 466, 252]], 'rgba(12, 10, 14, 0.55)', 2.4);

    // Leather harness & glowing brass rivets
    ctx.beginPath();
    ctx.moveTo(318, 240); ctx.lineTo(478, 396); ctx.lineTo(464, 414); ctx.lineTo(304, 258); ctx.closePath();
    strokeFill(ctx, '#58341c', 4);
    ctx.fillStyle = '#d49a45';
    for (const [rx, ry] of [[340, 276], [386, 322], [432, 368]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    ctx.beginPath(); ctx.roundRect(312, 404, 172, 30, 6); strokeFill(ctx, '#4e2d18', 4.4);
    ctx.beginPath();
    ctx.moveTo(354, 434); ctx.lineTo(432, 434); ctx.lineTo(426, 560); ctx.lineTo(386, 534); ctx.lineTo(350, 562); ctx.closePath();
    strokeFill(ctx, '#922020', 4.4);

    // 4. Horned dark-iron marauder helmet facing LEFT
    ctx.beginPath();
    ctx.moveTo(324, 176);
    ctx.bezierCurveTo(328, 114, 422, 108, 444, 168);
    ctx.lineTo(434, 214);
    ctx.lineTo(334, 212);
    ctx.closePath();
    strokeFill(ctx, '#565259', 4.8);
    addRim(ctx, [[338, 138], [380, 124], [422, 144]], 'rgba(220, 224, 232, 0.5)', 2.5);

    ctx.beginPath();
    ctx.moveTo(352, 138); ctx.bezierCurveTo(302, 108, 286, 72, 310, 50); ctx.bezierCurveTo(324, 84, 344, 108, 376, 126); ctx.closePath();
    strokeFill(ctx, '#c79c62', 4.4);
    ctx.beginPath();
    ctx.moveTo(418, 138); ctx.bezierCurveTo(468, 108, 488, 74, 468, 52); ctx.bezierCurveTo(452, 84, 432, 108, 400, 126); ctx.closePath();
    strokeFill(ctx, '#c79c62', 4.4);

    ctx.beginPath();
    ctx.moveTo(326, 168); ctx.lineTo(386, 164); ctx.lineTo(384, 188); ctx.lineTo(330, 192); ctx.closePath();
    strokeFill(ctx, '#140f11', 3.5);
    ctx.fillStyle = '#ff5432';
    ctx.fillRect(340, 173, 28, 7);

    // Spiked iron pauldrons
    for (const [px, py, spkX] of [[308, 240, 266], [478, 242, 524]]) {
      ctx.beginPath(); ctx.ellipse(px, py, 44, 32, 0, 0, Math.PI * 2); strokeFill(ctx, '#4d484e', 4.8);
      ctx.beginPath(); ctx.moveTo(px - 10, py - 24); ctx.lineTo(spkX, py - 58); ctx.lineTo(px + 12, py - 22); ctx.closePath();
      strokeFill(ctx, '#8e8890', 4);
    }

    // 5. Heavy notched battle-axe with molten orange edge (held LEFT)
    ctx.save();
    ctx.translate(238, 336);
    ctx.rotate(-0.28);
    ctx.beginPath(); ctx.rect(-10, -160, 20, 410); strokeFill(ctx, '#5c3920', 4.4);
    ctx.beginPath(); ctx.roundRect(-14, -170, 28, 24, 5); strokeFill(ctx, '#4f4a50', 4);
    ctx.beginPath();
    ctx.moveTo(-10, -148);
    ctx.bezierCurveTo(-116, -172, -162, -96, -152, -46);
    ctx.lineTo(-116, -34);
    ctx.lineTo(-136, -4);
    ctx.bezierCurveTo(-124, 48, -68, 60, -10, 30);
    ctx.closePath();
    const axeG = ctx.createLinearGradient(-154, -80, -10, 30);
    axeG.addColorStop(0, '#ff9836');
    axeG.addColorStop(0.2, '#b84822');
    axeG.addColorStop(0.55, '#4c484e');
    axeG.addColorStop(1, '#2b282d');
    strokeFill(ctx, axeG, 5);
    addRim(ctx, [[-132, -130], [-152, -74], [-134, 24]], 'rgba(255, 224, 150, 0.72)', 2.6);
    ctx.restore();

    ctx.beginPath(); ctx.ellipse(246, 342, 24, 20, -0.2, 0, Math.PI * 2); strokeFill(ctx, '#4a454b', 4.4);

    return c.toDataURL('image/png');
  }

  window.__PAINT_RESULTS = {
    'unit-warden.png': drawWardenSprite(),
    'enemy-raider.png': drawRaiderSprite(),
  };
})()`;

async function main() {
  mkdirSync(RAW_DIR, { recursive: true });
  mkdirSync(TMP_PROFILE, { recursive: true });

  const { server, port } = await startBlankServer();
  const cdpPort = 9237;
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
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 200));

    const res = await cdp.send('Runtime.evaluate', {
      expression: `${PAINTER_SCRIPT}; window.__PAINT_RESULTS`,
      returnByValue: true,
    });

    const outputs = res.result?.value;
    if (!outputs) throw new Error('Painter script produced no outputs');

    for (const [filename, dataUrl] of Object.entries(outputs)) {
      const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
      writeFileSync(join(RAW_DIR, filename), buf);
      console.log(`Painted ${filename}: ${(buf.length / 1024).toFixed(1)} KiB`);
    }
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
