// High-craft painterly Canvas 2D generator for cohesive hand-painted backdrops and anatomical ink-shaded sprites
// matching the style, proportions, and warm sandstone/brass palette of the Nano Banana sprites.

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
  function rngSeed(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function paintStoneTexture(ctx, w, h, baseR, baseG, baseB, seed) {
    const rnd = rngSeed(seed);
    // Soft organic mineral mottling & weathered brush strokes (zero boxy grid interference)
    for (let i = 0; i < 420; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const rx = 24 + rnd() * 95;
      const ry = 12 + rnd() * 44;
      const delta = (rnd() - 0.5) * 34;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((rnd() - 0.5) * 0.45);
      ctx.fillStyle = \`rgba(\${Math.max(0, Math.min(255, baseR + delta))|0}, \${Math.max(0, Math.min(255, baseG + delta * 0.8))|0}, \${Math.max(0, Math.min(255, baseB + delta * 0.6))|0}, 0.14)\`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Fine desert grit & hairline fractures
    for (let i = 0; i < 120; i++) {
      let x = rnd() * w;
      let y = rnd() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        x += (rnd() - 0.35) * 36;
        y += (rnd() - 0.5) * 18;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = \`rgba(32, 18, 10, \${0.08 + rnd() * 0.12})\`;
      ctx.lineWidth = 1 + rnd() * 1.4;
      ctx.stroke();
    }
  }

  function drawSandstoneOutpost() {
    const W = 1280, H = 720;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const rnd = rngSeed(101);

    // Warm canyon sky gradient & sun haze
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#4c2c1d');
    sky.addColorStop(0.24, '#a66235');
    sky.addColorStop(0.55, '#6e3f24');
    sky.addColorStop(1, '#26140c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Layered canyon buttes & sunlit sandstone cliffs in distance
    const mesas = [
      { y: 112, color: '#6b3b23', pts: [[0,112],[90,72],[220,76],[290,104],[450,64],[640,68],[780,98],[940,52],[1120,68],[1280,88]] },
      { y: 132, color: '#472515', pts: [[0,134],[140,104],[320,114],[510,92],[690,118],[880,94],[1060,112],[1280,102]] },
    ];
    for (const m of mesas) {
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.moveTo(0, 220);
      for (const [px, py] of m.pts) ctx.lineTo(px, py);
      ctx.lineTo(W, 220);
      ctx.closePath();
      ctx.fill();
    }

    // Deep canyon chasm abyss along right & bottom-right periphery
    const abyss = ctx.createLinearGradient(960, 90, 1280, 680);
    abyss.addColorStop(0, '#3a1f14');
    abyss.addColorStop(0.5, '#1d0f0a');
    abyss.addColorStop(1, '#0e0705');
    ctx.fillStyle = abyss;
    ctx.fillRect(960, 80, 320, 640);

    // Main sculpted sandstone plateau courtyard
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(32, 92);
    ctx.lineTo(1062, 88);
    ctx.bezierCurveTo(1105, 190, 1068, 360, 1094, 520);
    ctx.lineTo(1068, 654);
    ctx.lineTo(32, 656);
    ctx.closePath();
    const deckGrad = ctx.createLinearGradient(60, 80, 1080, 660);
    deckGrad.addColorStop(0, '#b57f49');
    deckGrad.addColorStop(0.45, '#966335');
    deckGrad.addColorStop(1, '#633c1e');
    ctx.fillStyle = deckGrad;
    ctx.fill();
    ctx.clip();

    paintStoneTexture(ctx, W, H, 155, 102, 56, 404);

    // Subtle worn sandstone strata bands & weathered ruin inlay ring (non-grid)
    ctx.strokeStyle = 'rgba(232, 186, 120, 0.14)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(540, 370, 360, 190, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(42, 22, 12, 0.25)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Carved sandstone parapet pillars & brass braziers along outer corners
    for (const [bx, by] of [[78, 126], [1028, 126], [78, 616], [1028, 616]]) {
      ctx.fillStyle = '#382215';
      ctx.beginPath(); ctx.arc(bx, by, 26, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c88c42';
      ctx.lineWidth = 4;
      ctx.stroke();
      const ember = ctx.createRadialGradient(bx, by, 2, bx, by, 22);
      ember.addColorStop(0, '#ffd470');
      ember.addColorStop(0.5, '#e86820');
      ember.addColorStop(1, 'rgba(120, 30, 8, 0)');
      ctx.fillStyle = ember;
      ctx.beginPath(); ctx.arc(bx, by, 22, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // Rocky stratified cliff wall drop-off along east edge
    ctx.fillStyle = '#472817';
    ctx.beginPath();
    ctx.moveTo(1062, 88);
    ctx.bezierCurveTo(1105, 190, 1068, 360, 1094, 520);
    ctx.lineTo(1068, 654);
    ctx.lineTo(1118, 684);
    ctx.lineTo(1142, 518);
    ctx.lineTo(1114, 340);
    ctx.lineTo(1134, 180);
    ctx.lineTo(1096, 104);
    ctx.closePath();
    ctx.fill();

    // Warm golden rim light & canyon dust haze
    const sun = ctx.createRadialGradient(220, 120, 40, 480, 300, 840);
    sun.addColorStop(0, 'rgba(255, 222, 152, 0.28)');
    sun.addColorStop(1, 'rgba(255, 150, 60, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);

    // Scattered cliff pebbles outside plateau
    for (let i = 0; i < 36; i++) {
      ctx.fillStyle = 'rgba(28, 16, 10, 0.45)';
      ctx.beginPath();
      ctx.ellipse(1120 + rnd() * 140, 120 + rnd() * 540, 6 + rnd() * 14, 4 + rnd() * 9, rnd() * 2, 0, Math.PI * 2);
      ctx.fill();
    }

    return c.toDataURL('image/png');
  }

  function drawBrassCitadel() {
    const W = 1280, H = 720;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');

    // Deep smoky bronze furnace vault background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1a110e');
    bg.addColorStop(0.45, '#2b1b15');
    bg.addColorStop(1, '#120b09');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Monumental brass furnace pipes & arched smelter alcoves along upper wall
    for (let x = 80; x < 1200; x += 210) {
      // Alcove glow
      const glow = ctx.createRadialGradient(x + 90, 56, 6, x + 90, 56, 86);
      glow.addColorStop(0, 'rgba(255, 186, 72, 0.85)');
      glow.addColorStop(0.55, 'rgba(220, 86, 20, 0.35)');
      glow.addColorStop(1, 'rgba(120, 30, 10, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x, 0, 180, 110);

      // Bronze pillar + copper pipe conduit
      const pil = ctx.createLinearGradient(x, 0, x + 46, 0);
      pil.addColorStop(0, '#3a2719');
      pil.addColorStop(0.5, '#7a5430');
      pil.addColorStop(1, '#2b1b12');
      ctx.fillStyle = pil;
      ctx.fillRect(x, 0, 44, 104);
      ctx.strokeStyle = '#c48f48';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, 0, 44, 104);
    }

    // Horizontal brass conduit manifold along top perimeter
    ctx.fillStyle = '#6c4928';
    ctx.fillRect(0, 74, W, 14);
    ctx.strokeStyle = '#d39d52';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 74, W, 14);

    // Main forged dark-bronze & basalt citadel arena deck
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(44, 88, 1084, 570, 12);
    const floorGrad = ctx.createLinearGradient(60, 90, 1120, 660);
    floorGrad.addColorStop(0, '#4f3a2b');
    floorGrad.addColorStop(0.5, '#3b2b20');
    floorGrad.addColorStop(1, '#251914');
    ctx.fillStyle = floorGrad;
    ctx.fill();
    ctx.clip();

    paintStoneTexture(ctx, W, H, 68, 49, 38, 707);

    // Giant central brass alchemy astrolabe seal etched into floor (subtle atmospheric focal point)
    ctx.strokeStyle = 'rgba(218, 162, 78, 0.2)';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(586, 372, 210, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(586, 372, 168, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(586, 372, 92, 0, Math.PI * 2); ctx.stroke();
    for (let a = 0; a < 8; a++) {
      const ang = (a * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(586 + Math.cos(ang) * 92, 372 + Math.sin(ang) * 92);
      ctx.lineTo(586 + Math.cos(ang) * 210, 372 + Math.sin(ang) * 210);
      ctx.stroke();
    }
    ctx.restore();

    // Brass border frame around smelter floor
    ctx.strokeStyle = '#c48d46';
    ctx.lineWidth = 4;
    ctx.strokeRect(44, 88, 1084, 570);

    // Molten brass chasm gorge on the east side
    const molten = ctx.createLinearGradient(1128, 90, 1280, 680);
    molten.addColorStop(0, '#5c1a0a');
    molten.addColorStop(0.45, '#d95d18');
    molten.addColorStop(0.8, '#ff9f38');
    molten.addColorStop(1, '#661d0c');
    ctx.fillStyle = molten;
    ctx.fillRect(1130, 88, 150, 570);

    const rimGlow = ctx.createRadialGradient(1130, 370, 30, 1130, 370, 260);
    rimGlow.addColorStop(0, 'rgba(255, 162, 52, 0.36)');
    rimGlow.addColorStop(1, 'rgba(255, 90, 20, 0)');
    ctx.fillStyle = rimGlow;
    ctx.fillRect(860, 88, 300, 570);

    return c.toDataURL('image/png');
  }

  function strokeFill(ctx, fillStyle, lineW = 4.5) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1b1410';
    ctx.lineWidth = lineW;
    ctx.stroke();
  }

  function drawWardenSprite() {
    const S = 768;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);

    // 1. Flowing verdigris-teal cloak billowing behind (to the left; hero faces RIGHT)
    ctx.beginPath();
    ctx.moveTo(286, 208);
    ctx.bezierCurveTo(210, 270, 136, 410, 108, 560);
    ctx.bezierCurveTo(170, 588, 224, 562, 265, 535);
    ctx.lineTo(318, 558);
    ctx.lineTo(356, 240);
    ctx.closePath();
    const cloakG = ctx.createLinearGradient(110, 210, 320, 570);
    cloakG.addColorStop(0, '#3a8c84');
    cloakG.addColorStop(0.6, '#235e5a');
    cloakG.addColorStop(1, '#143b39');
    strokeFill(ctx, cloakG, 5);
    // Cloak fold shadow lines
    ctx.beginPath();
    ctx.moveTo(240, 290); ctx.quadraticCurveTo(190, 420, 152, 548);
    ctx.moveTo(276, 310); ctx.quadraticCurveTo(235, 440, 218, 538);
    ctx.strokeStyle = 'rgba(12, 34, 34, 0.55)';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // 2. Tall ember-tipped brass halberd angled dynamically behind shoulder
    ctx.save();
    ctx.translate(454, 345);
    ctx.rotate(0.16);
    ctx.beginPath();
    ctx.rect(-7, -265, 14, 560);
    strokeFill(ctx, '#6b4423', 4.5);
    // Brass socket collar
    ctx.beginPath(); ctx.roundRect(-11, -185, 22, 36, 4); strokeFill(ctx, '#d49a45', 4);
    // Halberd crescent axe head & spear spike
    ctx.beginPath();
    ctx.moveTo(0, -295); ctx.lineTo(18, -210);
    ctx.bezierCurveTo(74, -205, 86, -135, 36, -116);
    ctx.lineTo(8, -142); ctx.lineTo(-28, -158); ctx.lineTo(-10, -210);
    ctx.closePath();
    const hGrad = ctx.createLinearGradient(-15, -295, 78, -120);
    hGrad.addColorStop(0, '#f5d47a');
    hGrad.addColorStop(0.55, '#bd8030');
    hGrad.addColorStop(1, '#ff7824');
    strokeFill(ctx, hGrad, 5);
    ctx.restore();

    // 3. Back leg & front leg in dynamic 3/4 braced stance
    // Rear left leg
    ctx.beginPath();
    ctx.moveTo(286, 425); ctx.lineTo(342, 425); ctx.lineTo(318, 545); ctx.lineTo(254, 540); ctx.closePath();
    strokeFill(ctx, '#4d3a2c', 4.5);
    ctx.beginPath();
    ctx.moveTo(256, 526); ctx.lineTo(324, 532); ctx.lineTo(312, 622); ctx.lineTo(244, 620); ctx.closePath();
    strokeFill(ctx, '#a67432', 4.5);
    ctx.beginPath();
    ctx.moveTo(240, 616); ctx.lineTo(328, 614); ctx.quadraticCurveTo(356, 636, 336, 654); ctx.lineTo(234, 650); ctx.closePath();
    strokeFill(ctx, '#5c3d24', 5);

    // Front right leg
    ctx.beginPath();
    ctx.moveTo(358, 425); ctx.lineTo(426, 425); ctx.lineTo(444, 545); ctx.lineTo(380, 545); ctx.closePath();
    strokeFill(ctx, '#5e4532', 4.5);
    // Knee cop
    ctx.beginPath();
    ctx.moveTo(378, 514); ctx.lineTo(446, 510); ctx.lineTo(454, 550); ctx.lineTo(384, 552); ctx.closePath();
    strokeFill(ctx, '#dfaa52', 4.5);
    // Lower greave & boot
    ctx.beginPath();
    ctx.moveTo(384, 546); ctx.lineTo(450, 546); ctx.lineTo(448, 628); ctx.lineTo(386, 628); ctx.closePath();
    strokeFill(ctx, '#bd8539', 4.5);
    ctx.beginPath();
    ctx.moveTo(382, 622); ctx.lineTo(468, 624); ctx.quadraticCurveTo(506, 646, 486, 666); ctx.lineTo(376, 662); ctx.closePath();
    strokeFill(ctx, '#6b4528', 5);

    // 4. Sculpted sandstone-and-brass cuirass torso + verdigris tabard
    ctx.beginPath();
    ctx.moveTo(278, 224);
    ctx.quadraticCurveTo(364, 204, 444, 226);
    ctx.lineTo(428, 412);
    ctx.lineTo(292, 412);
    ctx.closePath();
    const cuirass = ctx.createLinearGradient(280, 215, 445, 415);
    cuirass.addColorStop(0, '#f0c46c');
    cuirass.addColorStop(0.5, '#ba7e32');
    cuirass.addColorStop(1, '#75481d');
    strokeFill(ctx, cuirass, 5);
    // Chest center ridge
    ctx.beginPath(); ctx.moveTo(368, 226); ctx.lineTo(368, 392); ctx.strokeStyle = '#583414'; ctx.lineWidth = 3.5; ctx.stroke();

    // Heavy leather belt & buckle + hanging tabard
    ctx.beginPath();
    ctx.moveTo(286, 396); ctx.lineTo(432, 396); ctx.lineTo(436, 430); ctx.lineTo(284, 430); ctx.closePath();
    strokeFill(ctx, '#4f2f19', 4.5);
    ctx.beginPath();
    ctx.moveTo(334, 430); ctx.lineTo(398, 430); ctx.lineTo(408, 548); ctx.lineTo(366, 566); ctx.lineTo(324, 548); ctx.closePath();
    strokeFill(ctx, '#286c66', 4.5);

    // 5. Rear pauldron & crested sallet vanguard helmet facing RIGHT
    ctx.beginPath();
    ctx.moveTo(240, 250); ctx.quadraticCurveTo(256, 198, 314, 214); ctx.lineTo(306, 276); ctx.lineTo(246, 278); ctx.closePath();
    strokeFill(ctx, '#d49a45', 4.5);

    // Helmet neck gorget & main helm
    ctx.beginPath();
    ctx.moveTo(318, 186); ctx.lineTo(418, 186); ctx.lineTo(428, 226); ctx.lineTo(308, 226); ctx.closePath();
    strokeFill(ctx, '#8a5b24', 4.5);

    ctx.beginPath();
    ctx.moveTo(318, 174);
    ctx.bezierCurveTo(314, 114, 398, 104, 422, 148);
    ctx.lineTo(438, 176);
    ctx.lineTo(422, 206);
    ctx.lineTo(332, 204);
    ctx.closePath();
    const helmG = ctx.createLinearGradient(320, 115, 435, 205);
    helmG.addColorStop(0, '#f3c76e');
    helmG.addColorStop(1, '#9c6626');
    strokeFill(ctx, helmG, 5);
    // Crimson/ember horsehair plume crest
    ctx.beginPath();
    ctx.moveTo(332, 126); ctx.bezierCurveTo(305, 86, 378, 64, 420, 116); ctx.lineTo(378, 132); ctx.closePath();
    strokeFill(ctx, '#d14b24', 4.5);
    // Visor slit & glowing amber eye
    ctx.beginPath();
    ctx.moveTo(368, 162); ctx.lineTo(432, 166); ctx.lineTo(424, 186); ctx.lineTo(366, 182); ctx.closePath();
    strokeFill(ctx, '#1e130e', 3.5);
    ctx.fillStyle = '#ffbe4a';
    ctx.fillRect(386, 169, 28, 7);

    // Front brass pauldron
    ctx.beginPath();
    ctx.moveTo(382, 232); ctx.bezierCurveTo(418, 202, 474, 218, 466, 282); ctx.lineTo(392, 286); ctx.closePath();
    strokeFill(ctx, '#e2ac52', 5);

    // 6. Ornate octagonal brass tower shield held in front right
    ctx.save();
    ctx.translate(486, 392);
    ctx.rotate(-0.05);
    ctx.beginPath();
    ctx.moveTo(-64, -124); ctx.lineTo(62, -124); ctx.lineTo(96, -74);
    ctx.lineTo(96, 82); ctx.lineTo(54, 144); ctx.lineTo(-54, 144);
    ctx.lineTo(-96, 82); ctx.lineTo(-96, -74);
    ctx.closePath();
    const shG = ctx.createLinearGradient(-96, -124, 96, 144);
    shG.addColorStop(0, '#f5cd74');
    shG.addColorStop(0.5, '#ba7e32');
    shG.addColorStop(1, '#6f4419');
    strokeFill(ctx, shG, 5.5);

    // Shield recessed inner face & gear boss
    ctx.beginPath();
    ctx.moveTo(-48, -96); ctx.lineTo(48, -96); ctx.lineTo(72, -56);
    ctx.lineTo(72, 68); ctx.lineTo(40, 114); ctx.lineTo(-40, 114);
    ctx.lineTo(-72, 68); ctx.lineTo(-72, -56);
    ctx.closePath();
    strokeFill(ctx, '#4f331c', 4);
    // Brass rivets on rim
    ctx.fillStyle = '#ffdf92';
    for (const [rx, ry] of [[-52,-110],[52,-110],[82,-64],[82,72],[-82,-64],[-82,72]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    // Central sun-gear emblem
    ctx.beginPath(); ctx.arc(0, 6, 36, 0, Math.PI * 2); strokeFill(ctx, '#eab454', 4);
    ctx.beginPath(); ctx.arc(0, 6, 16, 0, Math.PI * 2); strokeFill(ctx, '#2b7b75', 3.5);
    ctx.restore();

    return c.toDataURL('image/png');
  }

  function drawAlchemistSprite() {
    const S = 768;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);

    // 1. Leather alchemy backpack & brass tank on back (left side; facing RIGHT)
    ctx.beginPath();
    ctx.moveTo(206, 240); ctx.lineTo(298, 232); ctx.lineTo(294, 396); ctx.lineTo(198, 386); ctx.closePath();
    strokeFill(ctx, '#5c361e', 5);
    // Brass pressure cylinder + glowing flasks
    ctx.beginPath(); ctx.roundRect(184, 250, 44, 118, 12); strokeFill(ctx, '#b87f35', 4.5);
    for (const [vx, vy, rot] of [[228, 206, -0.22], [258, 198, -0.04]]) {
      ctx.save(); ctx.translate(vx, vy); ctx.rotate(rot);
      ctx.beginPath(); ctx.roundRect(-11, 0, 22, 46, 8); strokeFill(ctx, '#ffab38', 3.8);
      ctx.restore();
    }

    // 2. Striding boots & trousers
    ctx.beginPath();
    ctx.moveTo(290, 470); ctx.lineTo(346, 470); ctx.lineTo(324, 608); ctx.lineTo(268, 604); ctx.closePath();
    strokeFill(ctx, '#3e291b', 4.5);
    ctx.beginPath();
    ctx.moveTo(264, 598); ctx.lineTo(334, 598); ctx.quadraticCurveTo(358, 622, 336, 636); ctx.lineTo(256, 632); ctx.closePath();
    strokeFill(ctx, '#5c3a22', 5);

    ctx.beginPath();
    ctx.moveTo(378, 470); ctx.lineTo(438, 470); ctx.lineTo(450, 608); ctx.lineTo(394, 608); ctx.closePath();
    strokeFill(ctx, '#4f3320', 4.5);
    ctx.beginPath();
    ctx.moveTo(392, 600); ctx.lineTo(468, 602); ctx.quadraticCurveTo(498, 626, 474, 642); ctx.lineTo(384, 638); ctx.closePath();
    strokeFill(ctx, '#6e4529', 5);

    // 3. Layered burnt-sienna cloak & coat tail flowing dynamically
    ctx.beginPath();
    ctx.moveTo(266, 226);
    ctx.bezierCurveTo(240, 320, 195, 450, 178, 536);
    ctx.bezierCurveTo(262, 548, 354, 544, 468, 520);
    ctx.bezierCurveTo(462, 420, 448, 300, 434, 232);
    ctx.closePath();
    const coatG = ctx.createLinearGradient(180, 226, 468, 540);
    coatG.addColorStop(0, '#cf5d2a');
    coatG.addColorStop(0.55, '#993a1a');
    coatG.addColorStop(1, '#581f10');
    strokeFill(ctx, coatG, 5);
    // Cloak fold lines & brass hem trim
    ctx.beginPath();
    ctx.moveTo(288, 285); ctx.quadraticCurveTo(268, 410, 246, 528);
    ctx.moveTo(352, 295); ctx.quadraticCurveTo(358, 420, 368, 526);
    ctx.strokeStyle = 'rgba(42, 14, 8, 0.55)'; ctx.lineWidth = 3.5; ctx.stroke();

    // 4. Bandolier belt with 3 corked glowing ember flasks
    ctx.beginPath();
    ctx.moveTo(276, 244); ctx.lineTo(438, 396); ctx.lineTo(422, 422); ctx.lineTo(262, 270); ctx.closePath();
    strokeFill(ctx, '#59331a', 4);
    for (const [fx, fy] of [[308, 286], [344, 322], [382, 358]]) {
      ctx.beginPath(); ctx.arc(fx, fy, 15, 0, Math.PI * 2); strokeFill(ctx, '#ffb83c', 3.8);
      ctx.fillStyle = '#fff5b8'; ctx.beginPath(); ctx.arc(fx - 4, fy - 4, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    // 5. Pointed canyon hood, scarf mask, and glowing brass goggles facing RIGHT
    ctx.beginPath();
    ctx.moveTo(264, 214);
    ctx.bezierCurveTo(276, 108, 362, 92, 422, 134);
    ctx.lineTo(432, 174);
    ctx.lineTo(418, 234);
    ctx.lineTo(286, 240);
    ctx.closePath();
    strokeFill(ctx, '#b9481f', 5);
    // Deep hood cowl face shadow
    ctx.beginPath();
    ctx.ellipse(390, 178, 32, 36, 0, 0, Math.PI * 2);
    strokeFill(ctx, '#261712', 4);
    // Brass goggle rim & luminous amber lens
    ctx.beginPath(); ctx.arc(412, 168, 17, 0, Math.PI * 2); strokeFill(ctx, '#d49a45', 4);
    ctx.beginPath(); ctx.arc(414, 168, 10, 0, Math.PI * 2); strokeFill(ctx, '#ffe478', 2.5);
    // Desert scarf collar
    ctx.beginPath();
    ctx.moveTo(304, 206); ctx.quadraticCurveTo(368, 224, 426, 202); ctx.lineTo(420, 242); ctx.lineTo(300, 244); ctx.closePath();
    strokeFill(ctx, '#b48c58', 4);

    // 6. Forearm & riveted Brass Mortar-Censer held forward to RIGHT with alchemy flame
    ctx.beginPath();
    ctx.moveTo(354, 290); ctx.lineTo(454, 304); ctx.lineTo(448, 344); ctx.lineTo(348, 332); ctx.closePath();
    strokeFill(ctx, '#8b391b', 4.5);

    ctx.save();
    ctx.translate(508, 296);
    ctx.rotate(-0.24);
    // Mortar body
    ctx.beginPath();
    ctx.moveTo(-62, -32); ctx.lineTo(74, -46); ctx.lineTo(74, 46); ctx.lineTo(-62, 32); ctx.closePath();
    const mGrad = ctx.createLinearGradient(-50, -45, 70, 45);
    mGrad.addColorStop(0, '#f3c66c');
    mGrad.addColorStop(0.55, '#b6792c');
    mGrad.addColorStop(1, '#6e4419');
    strokeFill(ctx, mGrad, 5);
    // Brass muzzle ring
    ctx.beginPath(); ctx.roundRect(62, -52, 22, 104, 6); strokeFill(ctx, '#eab555', 4.5);
    // Roaring alchemy flame plume
    ctx.beginPath();
    ctx.moveTo(84, -34);
    ctx.bezierCurveTo(148, -76, 172, -16, 146, 6);
    ctx.bezierCurveTo(176, 36, 128, 66, 84, 32);
    ctx.closePath();
    const flG = ctx.createRadialGradient(118, 0, 8, 122, 0, 62);
    flG.addColorStop(0, '#fff7ba');
    flG.addColorStop(0.45, '#ff9829');
    flG.addColorStop(1, '#d43612');
    strokeFill(ctx, flG, 4);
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

    // 1. Tattered crimson battle-cloak / scarf streaming RIGHT (unit faces LEFT)
    ctx.beginPath();
    ctx.moveTo(436, 208);
    ctx.bezierCurveTo(530, 198, 616, 268, 646, 358);
    ctx.lineTo(590, 352);
    ctx.lineTo(614, 404);
    ctx.lineTo(548, 384);
    ctx.lineTo(448, 322);
    ctx.closePath();
    const scarfG = ctx.createLinearGradient(440, 208, 635, 395);
    scarfG.addColorStop(0, '#b32828');
    scarfG.addColorStop(1, '#661414');
    strokeFill(ctx, scarfG, 5);

    // 2. Muscular armored legs in wide aggressive combat stance (facing LEFT)
    // Left forward leg
    ctx.beginPath();
    ctx.moveTo(318, 434); ctx.lineTo(378, 434); ctx.lineTo(348, 548); ctx.lineTo(292, 540); ctx.closePath();
    strokeFill(ctx, '#353136', 4.5);
    ctx.beginPath();
    ctx.moveTo(294, 536); ctx.lineTo(354, 540); ctx.lineTo(340, 626); ctx.lineTo(282, 622); ctx.closePath();
    strokeFill(ctx, '#4f4a50', 4.5);
    ctx.beginPath();
    ctx.moveTo(250, 622); ctx.lineTo(348, 620); ctx.lineTo(352, 654); ctx.lineTo(234, 652); ctx.quadraticCurveTo(222, 634, 250, 622);
    strokeFill(ctx, '#2b272a', 5);

    // Right rear leg
    ctx.beginPath();
    ctx.moveTo(418, 434); ctx.lineTo(484, 434); ctx.lineTo(506, 548); ctx.lineTo(444, 548); ctx.closePath();
    strokeFill(ctx, '#2e2a2e', 4.5);
    ctx.beginPath();
    ctx.moveTo(444, 542); ctx.lineTo(508, 542); ctx.lineTo(516, 626); ctx.lineTo(454, 626); ctx.closePath();
    strokeFill(ctx, '#474248', 4.5);
    ctx.beginPath();
    ctx.moveTo(428, 624); ctx.lineTo(526, 624); ctx.lineTo(530, 656); ctx.lineTo(416, 654); ctx.quadraticCurveTo(408, 636, 428, 624);
    strokeFill(ctx, '#2b272a', 5);

    // 3. Hunched heavy iron torso plate + crimson war-kilt
    ctx.beginPath();
    ctx.moveTo(304, 224);
    ctx.quadraticCurveTo(398, 200, 492, 226);
    ctx.lineTo(476, 430);
    ctx.lineTo(318, 430);
    ctx.closePath();
    const chestG = ctx.createLinearGradient(304, 215, 492, 430);
    chestG.addColorStop(0, '#625e64');
    chestG.addColorStop(0.55, '#3b373d');
    chestG.addColorStop(1, '#201d21');
    strokeFill(ctx, chestG, 5);
    // Studded iron chest straps
    ctx.beginPath();
    ctx.moveTo(318, 240); ctx.lineTo(478, 396); ctx.lineTo(464, 414); ctx.lineTo(304, 258); ctx.closePath();
    strokeFill(ctx, '#58341c', 4);

    // Belt & tattered crimson loincloth
    ctx.beginPath(); ctx.roundRect(312, 404, 172, 30, 6); strokeFill(ctx, '#4e2d18', 4.5);
    ctx.beginPath();
    ctx.moveTo(354, 434); ctx.lineTo(432, 434); ctx.lineTo(426, 560); ctx.lineTo(386, 534); ctx.lineTo(350, 562); ctx.closePath();
    strokeFill(ctx, '#922020', 4.5);

    // 4. Horned dark-iron marauder helmet facing LEFT
    ctx.beginPath();
    ctx.moveTo(324, 176);
    ctx.bezierCurveTo(328, 114, 422, 108, 444, 168);
    ctx.lineTo(434, 214);
    ctx.lineTo(334, 212);
    ctx.closePath();
    strokeFill(ctx, '#524e54', 5);
    // Curved bone/brass horns
    ctx.beginPath();
    ctx.moveTo(352, 138); ctx.bezierCurveTo(302, 108, 286, 72, 310, 50); ctx.bezierCurveTo(324, 84, 344, 108, 376, 126); ctx.closePath();
    strokeFill(ctx, '#c79c62', 4.5);
    ctx.beginPath();
    ctx.moveTo(418, 138); ctx.bezierCurveTo(468, 108, 488, 74, 468, 52); ctx.bezierCurveTo(452, 84, 432, 108, 400, 126); ctx.closePath();
    strokeFill(ctx, '#c79c62', 4.5);
    // Visor slit & glowing red eyes
    ctx.beginPath();
    ctx.moveTo(326, 168); ctx.lineTo(386, 164); ctx.lineTo(384, 188); ctx.lineTo(330, 192); ctx.closePath();
    strokeFill(ctx, '#140f11', 3.5);
    ctx.fillStyle = '#ff5432';
    ctx.fillRect(340, 173, 28, 7);

    // Spiked shoulder pauldrons
    for (const [px, py, spkX] of [[308, 240, 266], [478, 242, 524]]) {
      ctx.beginPath(); ctx.ellipse(px, py, 44, 32, 0, 0, Math.PI * 2); strokeFill(ctx, '#4d484e', 5);
      ctx.beginPath(); ctx.moveTo(px - 10, py - 24); ctx.lineTo(spkX, py - 58); ctx.lineTo(px + 12, py - 22); ctx.closePath();
      strokeFill(ctx, '#8e8890', 4);
    }

    // 5. Forearm gripping heavy notched battle-axe glowing hot along edge (held to LEFT)
    ctx.save();
    ctx.translate(238, 336);
    ctx.rotate(-0.28);
    ctx.beginPath(); ctx.rect(-10, -160, 20, 410); strokeFill(ctx, '#5c3920', 4.5);
    // Iron pommel & collar
    ctx.beginPath(); ctx.roundRect(-14, -170, 28, 24, 5); strokeFill(ctx, '#4f4a50', 4);
    // Sweeping notched axe blade
    ctx.beginPath();
    ctx.moveTo(-10, -148);
    ctx.bezierCurveTo(-116, -172, -162, -96, -152, -46);
    ctx.lineTo(-116, -34);
    ctx.lineTo(-136, -4);
    ctx.bezierCurveTo(-124, 48, -68, 60, -10, 30);
    ctx.closePath();
    const axeG = ctx.createLinearGradient(-154, -80, -10, 30);
    axeG.addColorStop(0, '#ff8e2b');
    axeG.addColorStop(0.22, '#b04824');
    axeG.addColorStop(0.55, '#4c484e');
    axeG.addColorStop(1, '#2b282d');
    strokeFill(ctx, axeG, 5.5);
    ctx.restore();

    // Front iron gauntlet gripping axe shaft
    ctx.beginPath(); ctx.ellipse(246, 342, 24, 20, -0.2, 0, Math.PI * 2); strokeFill(ctx, '#4a454b', 4.5);

    return c.toDataURL('image/png');
  }

  window.__PAINT_RESULTS = {
    'bg-sandstone-outpost.png': drawSandstoneOutpost(),
    'bg-brass-citadel.png': drawBrassCitadel(),
    'unit-warden.png': drawWardenSprite(),
    'unit-alchemist.png': drawAlchemistSprite(),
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
