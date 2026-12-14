// Rich Canvas 2D battlefield renderer: sculpted 3D terrain, translucent grid/overlays,
// large transparent WebP unit silhouettes, unobstructed HP bars, combat VFX, and floating callouts.

import { getBoardMetrics, getUnitAt, tileKey, tileToScreen } from '../engine/grid.js';

export function renderBattlefield(ctx, viewW, viewH, state, assets, clock) {
  const metrics = getBoardMetrics(viewW, viewH);

  // 1. Hand-painted Nano Banana backdrop
  const bgImg = assets.get(state.stage.backdrop);
  ctx.save();
  ctx.fillStyle = '#18110d';
  ctx.fillRect(0, 0, viewW, viewH);
  if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
    const scale = Math.max(viewW / bgImg.naturalWidth, viewH / bgImg.naturalHeight);
    const dw = bgImg.naturalWidth * scale;
    const dh = bgImg.naturalHeight * scale;
    ctx.drawImage(bgImg, (viewW - dw) * 0.5, (viewH - dh) * 0.5, dw, dh);
  }
  const vig = ctx.createRadialGradient(
    viewW * 0.5,
    viewH * 0.48,
    metrics.boardW * 0.28,
    viewW * 0.5,
    viewH * 0.5,
    viewW * 0.74
  );
  vig.addColorStop(0, 'rgba(18, 12, 8, 0.08)');
  vig.addColorStop(1, 'rgba(12, 8, 6, 0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.restore();

  // 2. Atmospheric canyon dust / citadel furnace embers
  drawAmbientMotes(ctx, viewW, viewH, state.stage.theme, clock);

  // 3. Tactical 9x6 grid tiles & sculpted 3D terrain
  drawGridTiles(ctx, metrics, state, clock);

  // 4. Translucent Move (blue) & Attack (amber/red) overlays that keep terrain crisp
  drawRangeOverlays(ctx, metrics, state, clock);

  // 5. Enemy Intent Telegraphs (subtle threat lines showing upcoming enemy attacks)
  drawEnemyIntents(ctx, metrics, state);

  // 6. Hover trajectory, AoE blast zone, flanking link, & knockback push arrow
  drawHoverTargeting(ctx, metrics, state, clock);

  // 6. Units sorted back-to-front by row
  drawUnits(ctx, metrics, state, assets, clock);

  // 7. Combat VFX (beams, shield shockwaves, ember bursts, ricochet sparks)
  drawVfx(ctx, metrics, state, clock);

  // 8. Floating combat text callouts (damage, SHIELD PUSH!, BURN!, CLIFF FALL!, MISSED (COVER))
  drawFloatingCallouts(ctx, metrics, state);
}

function drawAmbientMotes(ctx, viewW, viewH, theme, clock) {
  ctx.save();
  const count = 34;
  for (let i = 0; i < count; i++) {
    const px = ((i * 197 + clock * (14 + (i % 4) * 5)) % (viewW + 40)) - 20;
    const py = ((i * 113 - clock * (22 + (i % 3) * 9)) % viewH + viewH) % viewH;
    const r = 1.3 + (i % 3) * 0.8;
    ctx.fillStyle = theme === 'citadel'
      ? `rgba(255, 168, 68, ${0.28 + (i % 3) * 0.14})`
      : `rgba(255, 224, 162, ${0.18 + (i % 3) * 0.1})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGridTiles(ctx, metrics, state, clock) {
  const { grid } = state;
  const { tileW, tileH, originX, originY, boardW, boardH } = metrics;

  ctx.save();
  // Outer brass tactical frame
  ctx.strokeStyle = 'rgba(244, 198, 120, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(originX - 2, originY - 2, boardW + 4, boardH + 4);

  for (let row = 0; row < grid.length; row++) {
    for (let col = 0; col < grid[row].length; col++) {
      const tile = grid[row][col];
      const { x, y, cx, cy } = tileToScreen(col, row, metrics);
      const pad = 2;
      const rx = x + pad;
      const ry = y + pad;
      const rw = tileW - pad * 2;
      const rh = tileH - pad * 2;

      if (tile.terrain === 'sandstone') {
        ctx.fillStyle = (row + col) % 2 === 0
          ? 'rgba(24, 17, 12, 0.12)'
          : 'rgba(36, 26, 18, 0.19)';
        ctx.fillRect(rx, ry, rw, rh);
      } else if (tile.terrain === 'high_ground') {
        // Soft drop shadow onto lower court
        ctx.fillStyle = 'rgba(10, 6, 4, 0.44)';
        ctx.fillRect(rx + 2, ry + 3, rw - 2, rh + 1);
        // Sculpted 8px front cliff lip
        ctx.fillStyle = '#5e3f21';
        ctx.fillRect(rx, ry + rh - 9, rw, 9);
        ctx.strokeStyle = '#332010';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(rx, ry + rh - 9, rw, 9);
        // Elevated top terrace deck
        const hgGrad = ctx.createLinearGradient(rx, ry - 6, rx + rw, ry + rh - 8);
        hgGrad.addColorStop(0, 'rgba(232, 182, 98, 0.52)');
        hgGrad.addColorStop(1, 'rgba(176, 124, 54, 0.42)');
        ctx.fillStyle = hgGrad;
        ctx.fillRect(rx, ry - 6, rw, rh - 2);
        ctx.strokeStyle = 'rgba(255, 224, 148, 0.92)';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(rx + 1, ry - 5, rw - 2, rh - 4);

        if (!getUnitAt(state.units, col, row)) {
          ctx.fillStyle = 'rgba(22, 15, 9, 0.86)';
          ctx.fillRect(rx + 4, ry - 2, 42, 15);
          ctx.fillStyle = '#ffe08a';
          ctx.font = 'bold 10px system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText('▲ +20%', rx + 7, ry + 5.5);
        }
      } else if (tile.terrain === 'cover') {
        ctx.fillStyle = 'rgba(24, 18, 14, 0.36)';
        ctx.fillRect(rx, ry, rw, rh);
        // Sculpted weathered sandstone & bronze-riveted tactical barricade
        const bw = rw * 0.78;
        const bh = rh * 0.46;
        const bx = cx - bw * 0.5;
        const by = cy - bh * 0.44;
        ctx.fillStyle = 'rgba(8, 5, 4, 0.58)';
        ctx.fillRect(bx + 3, by + 6, bw, bh);
        ctx.fillStyle = '#473628';
        ctx.fillRect(bx, by + 5, bw, bh - 3);
        const capG = ctx.createLinearGradient(bx, by, bx, by + bh - 8);
        capG.addColorStop(0, '#a68766');
        capG.addColorStop(0.55, '#82674c');
        capG.addColorStop(1, '#5e4934');
        ctx.fillStyle = capG;
        ctx.fillRect(bx, by, bw, bh - 8);
        ctx.strokeStyle = '#dfb572';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(bx, by, bw, bh - 8);
        // Stone masonry seam, chip crack & hammered bronze corner plates
        ctx.strokeStyle = 'rgba(30, 20, 12, 0.62)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx - 2, by + 1); ctx.lineTo(cx, by + bh - 8);
        ctx.moveTo(bx + 12, by + 2); ctx.lineTo(bx + 17, by + 9);
        ctx.stroke();
        ctx.fillStyle = '#d29c4c';
        ctx.fillRect(bx + 2, by + 2, 10, bh - 12);
        ctx.fillRect(bx + bw - 12, by + 2, 10, bh - 12);
        ctx.fillStyle = '#ffe196';
        for (const rxp of [bx + 7, bx + bw - 7]) {
          ctx.beginPath(); ctx.arc(rxp, by + 6, 1.8, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(rxp, by + bh - 13, 1.8, 0, Math.PI * 2); ctx.fill();
        }

        ctx.fillStyle = 'rgba(18, 14, 10, 0.92)';
        ctx.fillRect(cx - 32, by + bh - 3, 64, 15);
        ctx.strokeStyle = 'rgba(164, 212, 255, 0.48)';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - 32, by + bh - 3, 64, 15);
        ctx.fillStyle = '#cde8ff';
        ctx.font = 'bold 9.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('COVER -30%', cx, by + bh + 4.5);
      } else if (tile.terrain === 'ember') {
        const pulse = 0.78 + 0.22 * Math.sin(clock * 4.4 + col * 1.1 + row);
        ctx.fillStyle = 'rgba(36, 13, 7, 0.65)';
        ctx.fillRect(rx, ry, rw, rh);
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw * 0.52);
        grad.addColorStop(0, `rgba(255, 220, 108, ${0.82 * pulse})`);
        grad.addColorStop(0.45, `rgba(244, 102, 28, ${0.72 * pulse})`);
        grad.addColorStop(1, 'rgba(110, 22, 8, 0.25)');
        ctx.fillStyle = grad;
        ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
        // Glowing molten cracks
        ctx.strokeStyle = `rgba(255, 232, 138, ${0.65 * pulse})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - 22, cy + 8); ctx.lineTo(cx - 4, cy - 2); ctx.lineTo(cx + 18, cy + 10);
        ctx.moveTo(cx - 6, cy - 2); ctx.lineTo(cx + 6, cy - 14);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 148, 54, ${0.85 * pulse})`;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);
        ctx.fillStyle = 'rgba(24, 10, 6, 0.88)';
        ctx.fillRect(rx + 4, ry + 3, 44, 14);
        ctx.fillStyle = '#ffb86e';
        ctx.font = 'bold 9.5px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('EMBER', rx + 8, ry + 10);
      } else if (tile.terrain === 'chasm') {
        const voidG = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
        voidG.addColorStop(0, 'rgba(14, 9, 12, 0.88)');
        voidG.addColorStop(1, 'rgba(7, 4, 7, 0.94)');
        ctx.fillStyle = voidG;
        ctx.fillRect(rx, ry, rw, rh);
        // Jagged cliff rim on inner border
        ctx.strokeStyle = 'rgba(232, 92, 68, 0.42)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rx + 8, ry + rh - 8); ctx.lineTo(rx + rw - 8, ry + 8);
        ctx.moveTo(rx + 8, ry + rh * 0.45); ctx.lineTo(rx + rw * 0.45, ry + 8);
        ctx.moveTo(rx + rw * 0.55, ry + rh - 8); ctx.lineTo(rx + rw - 8, ry + rh * 0.55);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(244, 114, 88, 0.6)';
        ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
        ctx.fillStyle = '#f5a190';
        ctx.font = 'bold 9.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CHASM 24', cx, cy);
      } else if (tile.terrain === 'keg') {
        const pulse = 0.82 + 0.18 * Math.sin(clock * 5.2 + col + row);
        ctx.fillStyle = 'rgba(28, 16, 10, 0.34)';
        ctx.fillRect(rx, ry, rw, rh);
        // Sculpted curved brass-hooped Cinder Keg barrel with amber fuse halo
        ctx.fillStyle = 'rgba(8, 5, 4, 0.58)';
        ctx.beginPath();
        ctx.ellipse(cx + 2, cy + 12, 17, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        const barrelG = ctx.createLinearGradient(cx - 16, cy, cx + 16, cy);
        barrelG.addColorStop(0, '#5a3114');
        barrelG.addColorStop(0.35, '#b87634');
        barrelG.addColorStop(0.65, '#8f5220');
        barrelG.addColorStop(1, '#4d2810');
        ctx.fillStyle = barrelG;
        ctx.beginPath();
        ctx.moveTo(cx - 11, cy - 14);
        ctx.quadraticCurveTo(cx - 17, cy - 1, cx - 11, cy + 11);
        ctx.lineTo(cx + 11, cy + 11);
        ctx.quadraticCurveTo(cx + 17, cy - 1, cx + 11, cy - 14);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f2bf6c';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // Top oval brass cap & forged hoop bands
        ctx.fillStyle = '#d49d4c';
        ctx.beginPath();
        ctx.ellipse(cx, cy - 14, 11, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#f6cc7a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx - 13, cy - 6); ctx.quadraticCurveTo(cx, cy - 3, cx + 13, cy - 6);
        ctx.moveTo(cx - 13, cy + 4); ctx.quadraticCurveTo(cx, cy + 7, cx + 13, cy + 4);
        ctx.stroke();
        // Glowing ember seal & spark fuse
        const fuseG = ctx.createRadialGradient(cx, cy - 16, 1, cx, cy - 16, 11);
        fuseG.addColorStop(0, `rgba(255, 240, 150, ${0.95 * pulse})`);
        fuseG.addColorStop(1, 'rgba(255, 110, 24, 0)');
        ctx.fillStyle = fuseG;
        ctx.beginPath(); ctx.arc(cx, cy - 16, 11, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(255, 134, 38, ${0.9 * pulse})`;
        ctx.beginPath(); ctx.arc(cx, cy, 4.2, 0, Math.PI * 2); ctx.fill();

        ctx.fillStyle = 'rgba(22, 12, 7, 0.92)';
        ctx.fillRect(cx - 24, ry + rh - 15, 48, 13);
        ctx.strokeStyle = 'rgba(255, 164, 72, 0.72)';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - 24, ry + rh - 15, 48, 13);
        ctx.fillStyle = '#ffd18a';
        ctx.font = 'bold 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('KEG 16', cx, ry + rh - 8.5);
      }

      if (tile.erupting) {
        const ep = 0.72 + 0.28 * Math.sin(clock * 6.4 + col * 0.9 + row);
        ctx.strokeStyle = `rgba(255, 108, 38, ${0.9 * ep})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 2, rw * 0.34, rh * 0.24, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(255, 86, 24, ${0.22 * ep})`;
        ctx.fill();
        if (!getUnitAt(state.units, col, row)) {
          ctx.fillStyle = 'rgba(72, 18, 8, 0.94)';
          ctx.fillRect(cx - 27, cy - 8, 54, 14);
          ctx.strokeStyle = '#ff8e42';
          ctx.lineWidth = 1;
          ctx.strokeRect(cx - 27, cy - 8, 54, 14);
          ctx.fillStyle = '#ffd6a1';
          ctx.font = 'bold 9px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('ERUPT 1T', cx, cy - 1);
        }
      }

      // Crisp dark-etched + warm brass grid separator so tiles stay clear on sunlit stone
      ctx.strokeStyle = 'rgba(26, 16, 10, 0.36)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x, y, tileW, tileH);
      ctx.strokeStyle = 'rgba(255, 224, 155, 0.24)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(x + 1, y + 1, tileW - 2, tileH - 2);
    }
  }
  ctx.restore();
}

function drawRangeOverlays(ctx, metrics, state, clock) {
  const { reachableMoves, attackTargets, selectedSkill } = state;
  const { tileW, tileH } = metrics;
  const pulse = 0.84 + 0.16 * Math.sin(clock * 4);

  ctx.save();
  if (reachableMoves) {
    for (const move of reachableMoves.values()) {
      const { x, y } = tileToScreen(move.col, move.row, metrics);
      ctx.fillStyle = 'rgba(34, 134, 236, 0.26)';
      ctx.fillRect(x + 3, y + 3, tileW - 6, tileH - 6);
      ctx.strokeStyle = 'rgba(130, 212, 255, 0.88)';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(x + 3, y + 3, tileW - 6, tileH - 6);
    }
  }

  if (attackTargets && selectedSkill) {
    const isHealOrBuff = selectedSkill.kind === 'heal' || selectedSkill.kind === 'buff';
    for (const key of attackTargets.inRangeTiles) {
      const [col, row] = key.split(',').map(Number);
      const { x, y } = tileToScreen(col, row, metrics);
      const isTargetable = attackTargets.targetableTiles.has(key);

      if (isHealOrBuff) {
        ctx.fillStyle = isTargetable ? `rgba(74, 214, 146, ${0.28 * pulse})` : 'rgba(74, 214, 146, 0.12)';
        ctx.fillRect(x + 4, y + 4, tileW - 8, tileH - 8);
        ctx.strokeStyle = isTargetable ? 'rgba(130, 245, 184, 0.94)' : 'rgba(110, 214, 160, 0.44)';
      } else {
        ctx.fillStyle = isTargetable ? `rgba(238, 92, 34, ${0.32 * pulse})` : 'rgba(235, 128, 42, 0.16)';
        ctx.fillRect(x + 4, y + 4, tileW - 8, tileH - 8);
        ctx.strokeStyle = isTargetable ? 'rgba(255, 178, 92, 0.96)' : 'rgba(245, 148, 66, 0.5)';
      }
      ctx.lineWidth = isTargetable ? 2 : 1;
      ctx.strokeRect(x + 4, y + 4, tileW - 8, tileH - 8);

      if (isTargetable) {
        const t = 10;
        ctx.strokeStyle = isHealOrBuff ? '#9ffad0' : '#ffd275';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x + 6, y + 6 + t); ctx.lineTo(x + 6, y + 6); ctx.lineTo(x + 6 + t, y + 6);
        ctx.moveTo(x + tileW - 6 - t, y + 6); ctx.lineTo(x + tileW - 6, y + 6); ctx.lineTo(x + tileW - 6, y + 6 + t);
        ctx.moveTo(x + 6, y + tileH - 6 - t); ctx.lineTo(x + 6, y + tileH - 6); ctx.lineTo(x + 6 + t, y + tileH - 6);
        ctx.moveTo(x + tileW - 6 - t, y + tileH - 6); ctx.lineTo(x + tileW - 6, y + tileH - 6); ctx.lineTo(x + tileW - 6, y + tileH - 6 - t);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawEnemyIntents(ctx, metrics, state) {
  const intents = state.enemyIntents;
  if (!intents) return;
  ctx.save();
  for (const unit of state.units) {
    if (!unit.alive || unit.faction !== 'enemy') continue;
    const intent = intents[unit.id];
    if (!intent) continue;
    const from = tileToScreen(unit.col, unit.row, metrics);
    const to = tileToScreen(intent.targetCol, intent.targetRow, metrics);
    ctx.strokeStyle = 'rgba(236, 88, 72, 0.34)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(from.cx, from.cy);
    ctx.quadraticCurveTo((from.cx + to.cx) * 0.5, Math.min(from.cy, to.cy) - 22, to.cx, to.cy);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function drawHoverTargeting(ctx, metrics, state, clock) {
  const { hoverTile, activeUnit, selectedSkill, hoverPreview, reachableMoves } = state;
  if (!hoverTile || !activeUnit || activeUnit.faction !== 'player') return;

  const { col, row } = hoverTile;
  const key = tileKey(col, row);
  const { x, y, cx, cy } = tileToScreen(col, row, metrics);
  const { tileW, tileH } = metrics;

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 240, 198, 0.88)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 2, tileW - 4, tileH - 4);

  if (reachableMoves && reachableMoves.has(key) && !hoverPreview) {
    const move = reachableMoves.get(key);
    ctx.strokeStyle = 'rgba(135, 214, 255, 0.92)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    const start = tileToScreen(activeUnit.col, activeUnit.row, metrics);
    ctx.moveTo(start.cx, start.cy);
    for (const step of move.path) {
      const pt = tileToScreen(step.col, step.row, metrics);
      ctx.lineTo(pt.cx, pt.cy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (hoverPreview && selectedSkill) {
    for (const aoe of hoverPreview.aoeTiles) {
      const pt = tileToScreen(aoe.col, aoe.row, metrics);
      ctx.fillStyle = 'rgba(255, 118, 48, 0.24)';
      ctx.fillRect(pt.x + 5, pt.y + 5, tileW - 10, tileH - 10);
    }

    if (hoverPreview.chainTiles && hoverPreview.chainTiles.length > 0) {
      for (const ct of hoverPreview.chainTiles) {
        const pt = tileToScreen(ct.col, ct.row, metrics);
        ctx.fillStyle = 'rgba(255, 138, 44, 0.24)';
        ctx.fillRect(pt.x + 4, pt.y + 4, tileW - 8, tileH - 8);
        ctx.strokeStyle = 'rgba(255, 186, 86, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(pt.x + 4, pt.y + 4, tileW - 8, tileH - 8);
      }
      for (const link of hoverPreview.kegChain?.links || []) {
        const a = tileToScreen(link.fromCol, link.fromRow, metrics);
        const b = tileToScreen(link.toCol, link.toRow, metrics);
        ctx.strokeStyle = '#ffd16e';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(a.cx, a.cy);
        ctx.lineTo(b.cx, b.cy);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    const from = tileToScreen(activeUnit.col, activeUnit.row, metrics);
    const arcColor = selectedSkill.kind === 'heal' ? '#7ff5b4' : '#ffd16e';
    ctx.strokeStyle = selectedSkill.kind === 'heal' ? 'rgba(127, 245, 180, 0.35)' : 'rgba(255, 194, 86, 0.35)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(from.cx, from.cy - 18);
    ctx.quadraticCurveTo((from.cx + cx) * 0.5, Math.min(from.cy, cy) - 46, cx, cy - 14);
    ctx.stroke();

    ctx.strokeStyle = arcColor;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([8, 5]);
    ctx.lineDashOffset = -clock * 28;
    ctx.beginPath();
    ctx.moveTo(from.cx, from.cy - 18);
    ctx.quadraticCurveTo((from.cx + cx) * 0.5, Math.min(from.cy, cy) - 46, cx, cy - 14);
    ctx.stroke();
    ctx.setLineDash([]);

    // Target lock reticle ring
    ctx.strokeStyle = arcColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy - 4, 22, 0, Math.PI * 2);
    ctx.stroke();

    if (hoverPreview.isFlanked && hoverPreview.targetUnit) {
      const target = hoverPreview.targetUnit;
      for (const ally of state.units) {
        if (!ally.alive || ally.id === activeUnit.id || ally.faction !== activeUnit.faction) continue;
        if (Math.abs(ally.col - target.col) + Math.abs(ally.row - target.row) === 1) {
          const ap = tileToScreen(ally.col, ally.row, metrics);
          ctx.strokeStyle = 'rgba(116, 238, 174, 0.86)';
          ctx.lineWidth = 2.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(ap.cx, ap.cy);
          ctx.lineTo(cx, cy);
          ctx.stroke();
          ctx.setLineDash([]);
          break;
        }
      }
    }

    if (hoverPreview.pushOutcome) {
      const po = hoverPreview.pushOutcome;
      const pushFrom = tileToScreen(po.fromCol, po.fromRow, metrics);
      const pushTo = tileToScreen(po.fromCol + po.dirCol, po.fromRow + po.dirRow, metrics);
      ctx.strokeStyle = po.effect === 'ember' || po.effect === 'chasm' ? '#ff6942' : '#73d9ff';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(pushFrom.cx, pushFrom.cy);
      ctx.lineTo(pushTo.cx, pushTo.cy);
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.arc(pushTo.cx, pushTo.cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawUnits(ctx, metrics, state, assets, clock) {
  const { units, activeUnitId, hoverTile } = state;
  const { tileW, tileH } = metrics;
  const sorted = [...units].filter((u) => u.alive).sort((a, b) => a.row - b.row || a.col - b.col);

  for (const unit of sorted) {
    const { x, y, cx } = tileToScreen(unit.col, unit.row, metrics);
    const isActive = unit.id === activeUnitId;
    const isHovered = hoverTile && hoverTile.col === unit.col && hoverTile.row === unit.row;
    const isHighGround = state.grid[unit.row]?.[unit.col]?.terrain === 'high_ground';
    const liftY = isHighGround ? -5 : 0;

    ctx.save();
    // Contact shadow & Boss molten floor aura
    if (unit.isBoss) {
      const glowMult = unit.phaseTwo ? 0.72 : 0.5;
      const bossGlow = ctx.createRadialGradient(cx, y + tileH * 0.72 + liftY, 4, cx, y + tileH * 0.72 + liftY, tileW * 0.5);
      bossGlow.addColorStop(0, `rgba(255, 128, 36, ${glowMult})`);
      bossGlow.addColorStop(1, 'rgba(255, 80, 20, 0)');
      ctx.fillStyle = bossGlow;
      ctx.beginPath();
      ctx.ellipse(cx, y + tileH * 0.72 + liftY, tileW * 0.5, tileH * 0.23, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(10, 6, 4, 0.62)';
    ctx.beginPath();
    ctx.ellipse(cx, y + tileH * 0.76 + liftY, tileW * (unit.isBoss ? 0.36 : 0.3), tileH * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isActive) {
      const pulse = 1 + 0.06 * Math.sin(clock * 5.5);
      ctx.strokeStyle = '#ffd56a';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(cx, y + tileH * 0.76 + liftY, tileW * 0.36 * pulse, tileH * 0.15 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = unit.faction === 'player'
        ? 'rgba(92, 198, 245, 0.85)'
        : unit.isBoss ? 'rgba(255, 148, 52, 0.95)' : 'rgba(244, 92, 74, 0.85)';
      ctx.lineWidth = isHovered || unit.isBoss ? 2.4 : 1.7;
      ctx.beginPath();
      ctx.ellipse(cx, y + tileH * 0.76 + liftY, tileW * (unit.isBoss ? 0.38 : 0.32), tileH * 0.13, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Large crisp transparent WebP unit sprite
    const img = assets.get(unit.sprite);
    const spriteSize = unit.isBoss ? tileH * 1.42 : tileH * 1.12;
    const drawX = cx - spriteSize * 0.5;
    const drawY = y + tileH * 0.86 - spriteSize + liftY;
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, drawX, drawY, spriteSize, spriteSize);
    } else {
      ctx.fillStyle = unit.accent;
      ctx.beginPath();
      ctx.arc(cx, y + tileH * 0.5 + liftY, 18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Unobstructed HP bar anchored at bottom edge of tile
    const barW = Math.round(tileW * 0.78);
    const barH = 8;
    const bx = Math.round(cx - barW * 0.5);
    const by = Math.round(y + tileH - 12);
    const hpRatio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));

    ctx.fillStyle = 'rgba(14, 10, 8, 0.92)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = unit.faction === 'player' ? '#49c88a' : unit.isBoss ? '#ff9438' : '#e05344';
    ctx.fillRect(bx, by, Math.round(barW * hpRatio), barH);
    ctx.strokeStyle = 'rgba(255, 232, 188, 0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);

    // Numeric HP pill to top-right
    const hpText = unit.isBoss ? (unit.phaseTwo ? `BOSS P2 ${unit.hp}` : `BOSS ${unit.hp}`) : `${unit.hp}`;
    ctx.font = 'bold 10.5px system-ui, sans-serif';
    const pillW = Math.max(26, ctx.measureText(hpText).width + 10);
    const pillLeft = x + tileW - pillW - 4;
    ctx.fillStyle = 'rgba(16, 11, 8, 0.92)';
    ctx.fillRect(pillLeft, y + 3, pillW, 16);
    ctx.strokeStyle = unit.faction === 'player'
      ? 'rgba(92, 198, 245, 0.8)'
      : unit.isBoss ? 'rgba(255, 168, 64, 0.95)' : 'rgba(244, 92, 74, 0.8)';
    ctx.strokeRect(pillLeft, y + 3, pillW, 16);
    ctx.fillStyle = unit.isBoss ? '#ffd98a' : '#fff5e1';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hpText, pillLeft + pillW * 0.5, y + 11.5);

    // Auto-wrapping foreground status badges so they never overlap the HP pill
    let badgeX = x + 4;
    let badgeY = y + 3;
    const drawBadge = (label, w, bg, fg, border = null) => {
      if (badgeY === y + 3 && badgeX + w > pillLeft - 3) {
        badgeX = x + 4;
        badgeY += 17;
      }
      ctx.fillStyle = bg;
      ctx.fillRect(badgeX, badgeY, w, 15);
      if (border) {
        ctx.strokeStyle = border;
        ctx.lineWidth = 1;
        ctx.strokeRect(badgeX, badgeY, w, 15);
      }
      ctx.fillStyle = fg;
      ctx.fillText(label, badgeX + w * 0.5, badgeY + 7.5);
      badgeX += w + 3;
    };

    ctx.font = 'bold 9.5px system-ui, sans-serif';
    if (isHighGround) drawBadge('▲ +20%', 40, 'rgba(26, 18, 11, 0.92)', '#ffd57e', 'rgba(255, 214, 135, 0.75)');
    ctx.font = 'bold 9px system-ui, sans-serif';
    if (unit.burnTurns > 0) drawBadge('BURN', 34, 'rgba(182, 54, 14, 0.95)', '#ffd59c');
    if (unit.shieldTurns > 0) drawBadge('GUARD', 38, 'rgba(34, 92, 132, 0.95)', '#bae6ff');

    const intent = unit.faction === 'enemy' ? state.enemyIntents?.[unit.id] : null;
    let iy = null;
    let iw = 0;
    if (intent) {
      iy = badgeX > x + 4 || badgeY > y + 3 ? badgeY + 17 : y + 3;
      ctx.font = 'bold 9.5px system-ui, sans-serif';
      iw = Math.max(40, ctx.measureText(intent.shortTag).width + 10);
      ctx.fillStyle = 'rgba(64, 16, 14, 0.92)';
      ctx.fillRect(x + 4, iy, iw, 15);
      ctx.strokeStyle = 'rgba(248, 118, 98, 0.85)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 4, iy, iw, 15);
      ctx.fillStyle = '#ffd6ce';
      ctx.fillText(intent.shortTag, x + 4 + iw * 0.5, iy + 7.5);
    }

    if (state.grid[unit.row]?.[unit.col]?.erupting) {
      const ew = 50;
      const ex = x + tileW - ew - 4;
      const shareIntentRow = iy !== null && iy > y + 19 && 4 + iw + 3 <= tileW - ew - 4;
      const ey = shareIntentRow ? iy : by - 17;
      ctx.fillStyle = 'rgba(72, 18, 8, 0.94)';
      ctx.fillRect(ex, ey, ew, 15);
      ctx.strokeStyle = '#ff8e42';
      ctx.lineWidth = 1;
      ctx.strokeRect(ex, ey, ew, 15);
      ctx.fillStyle = '#ffd6a1';
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.fillText('ERUPT 1T', ex + ew * 0.5, ey + 7.5);
    }

    ctx.restore();
  }
}

function drawVfx(ctx, metrics, state) {
  if (!state.vfx || state.vfx.length === 0) return;
  ctx.save();
  for (const fx of state.vfx) {
    if (fx.kind === 'beam') {
      const a = tileToScreen(fx.fromCol, fx.fromRow, metrics);
      const b = tileToScreen(fx.toCol, fx.toRow, metrics);
      ctx.strokeStyle = 'rgba(108, 226, 255, 0.38)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(a.cx, a.cy - 18);
      ctx.lineTo(b.cx, b.cy - 18);
      ctx.stroke();

      ctx.strokeStyle = fx.color || '#6ae2ff';
      ctx.lineWidth = fx.width || 4;
      ctx.beginPath();
      ctx.moveTo(a.cx, a.cy - 18);
      ctx.lineTo(b.cx, b.cy - 18);
      ctx.stroke();
    } else if (fx.kind === 'ring') {
      const pt = tileToScreen(fx.col, fx.row, metrics);
      ctx.strokeStyle = fx.color || '#ff9b42';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, fx.radius || 40, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 224, 146, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, (fx.radius || 40) + 11, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'push') {
      const a = tileToScreen(fx.fromCol, fx.fromRow, metrics);
      const b = tileToScreen(fx.toCol, fx.toRow, metrics);
      ctx.strokeStyle = '#73d9ff';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      ctx.moveTo(a.cx, a.cy);
      ctx.lineTo(b.cx, b.cy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#73d9ff';
      ctx.beginPath();
      ctx.arc(b.cx, b.cy, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'spark') {
      const pt = tileToScreen(fx.col, fx.row, metrics);
      ctx.fillStyle = fx.color || '#ffc56b';
      ctx.beginPath();
      ctx.arc(pt.cx + (fx.ox || 0), pt.cy + (fx.oy || 0), fx.r || 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawFloatingCallouts(ctx, metrics, state) {
  if (!state.callouts || state.callouts.length === 0) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const c of state.callouts) {
    const pt = tileToScreen(c.col, c.row, metrics);
    const alpha = c.sticky ? 1 : Math.max(0, Math.min(1, c.life / c.maxLife));
    const py = Math.max(92, pt.y - 10 - (c.offsetY || 0));
    ctx.globalAlpha = alpha;
    ctx.font = '800 15.5px system-ui, sans-serif';

    const textW = ctx.measureText(c.text).width;
    const boxW = textW + 16;
    ctx.fillStyle = 'rgba(16, 11, 8, 0.92)';
    ctx.fillRect(pt.cx - boxW * 0.5, py - 12, boxW, 24);
    ctx.strokeStyle = c.color || '#ffd56a';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(pt.cx - boxW * 0.5, py - 12, boxW, 24);

    ctx.fillStyle = c.color || '#fff3d6';
    ctx.fillText(c.text, pt.cx, py + 0.5);
  }
  ctx.restore();
}
