// Crisp HTML5 Canvas 2D battlefield renderer: terrain tiles, overlays, transparent sprites, HP bars, VFX, and floating callouts.

import { getBoardMetrics, getUnitAt, tileKey, tileToScreen } from '../engine/grid.js';
import { getTileMeta } from '../engine/terrain.js';

export function renderBattlefield(ctx, viewW, viewH, state, assets, clock) {
  const metrics = getBoardMetrics(viewW, viewH);

  // 1. Backdrop illustration
  const bgImg = assets.get(state.stage.backdrop);
  ctx.save();
  ctx.fillStyle = '#1d1510';
  ctx.fillRect(0, 0, viewW, viewH);
  if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
    const scale = Math.max(viewW / bgImg.naturalWidth, viewH / bgImg.naturalHeight);
    const dw = bgImg.naturalWidth * scale;
    const dh = bgImg.naturalHeight * scale;
    ctx.drawImage(bgImg, (viewW - dw) * 0.5, (viewH - dh) * 0.5, dw, dh);
  }
  // Soft atmospheric vignette keeping center arena bright and readable
  const vig = ctx.createRadialGradient(
    viewW * 0.5,
    viewH * 0.5,
    metrics.boardW * 0.25,
    viewW * 0.5,
    viewH * 0.5,
    viewW * 0.72
  );
  vig.addColorStop(0, 'rgba(20, 14, 10, 0.14)');
  vig.addColorStop(1, 'rgba(14, 9, 7, 0.56)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.restore();

  // 2. Ambient canyon dust / furnace sparks
  drawAmbientMotes(ctx, viewW, viewH, state.stage.theme, clock);

  // 3. Tactical 9x6 grid tiles & terrain details
  drawGridTiles(ctx, metrics, state, clock);

  // 4. Translucent Move (blue) & Attack (amber/red) overlays that keep terrain readable
  drawRangeOverlays(ctx, metrics, state, clock);

  // 5. Hover trajectory, AoE blast zone, & push destination indicator
  drawHoverTargeting(ctx, metrics, state, clock);

  // 6. Units sorted back-to-front by row so depth & HP bars never clip awkwardly
  drawUnits(ctx, metrics, state, assets, clock);

  // 7. Active projectile / burst VFX
  drawVfx(ctx, metrics, state, clock);

  // 8. Floating combat text callouts (damage, SHIELD PUSH!, BURN!, MISSED (COVER), GRAZED)
  drawFloatingCallouts(ctx, metrics, state);
}

function drawAmbientMotes(ctx, viewW, viewH, theme, clock) {
  ctx.save();
  const count = 24;
  for (let i = 0; i < count; i++) {
    const px = ((i * 197 + clock * (12 + (i % 4) * 5)) % (viewW + 40)) - 20;
    const py = ((i * 113 - clock * (18 + (i % 3) * 8)) % viewH + viewH) % viewH;
    const r = 1.2 + (i % 3) * 0.7;
    ctx.fillStyle = theme === 'citadel'
      ? `rgba(255, 166, 72, ${0.22 + (i % 3) * 0.1})`
      : `rgba(255, 224, 165, ${0.14 + (i % 3) * 0.08})`;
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
  // Subtle stone-brass frame around the 9x6 tactical court
  ctx.strokeStyle = 'rgba(240, 198, 130, 0.36)';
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
          ? 'rgba(28, 22, 17, 0.24)'
          : 'rgba(38, 29, 21, 0.31)';
        ctx.fillRect(rx, ry, rw, rh);
      } else if (tile.terrain === 'high_ground') {
        // Elevated brass-rimmed sandstone terrace
        ctx.fillStyle = 'rgba(182, 132, 62, 0.42)';
        ctx.fillRect(rx, ry - 4, rw, rh + 2);
        ctx.fillStyle = 'rgba(245, 200, 118, 0.22)';
        ctx.fillRect(rx + 3, ry - 1, rw - 6, rh - 6);
        ctx.strokeStyle = 'rgba(255, 214, 135, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(rx + 1, ry - 3, rw - 2, rh);
        // Only draw ground-level High Ground label when tile is empty; occupied tiles show it in drawUnits foreground
        if (!getUnitAt(state.units, col, row)) {
          ctx.fillStyle = 'rgba(28, 20, 12, 0.78)';
          ctx.fillRect(rx + 4, ry, 40, 15);
          ctx.fillStyle = '#ffd57e';
          ctx.font = 'bold 10px system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText('▲ +20%', rx + 7, ry + 7.5);
        }
      } else if (tile.terrain === 'cover') {
        ctx.fillStyle = 'rgba(34, 28, 24, 0.44)';
        ctx.fillRect(rx, ry, rw, rh);
        // Sculpted sandstone & brass barricade block
        const bw = rw * 0.68;
        const bh = rh * 0.42;
        const bx = cx - bw * 0.5;
        const by = cy - bh * 0.42;
        ctx.fillStyle = '#5a4a3a';
        ctx.fillRect(bx, by + 4, bw, bh);
        ctx.fillStyle = '#8b7358';
        ctx.fillRect(bx, by, bw, bh - 6);
        ctx.strokeStyle = '#d4aa6a';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, bw, bh - 6);
        // Brass rivets on barricade
        ctx.fillStyle = '#e7bd74';
        ctx.fillRect(bx + 6, by + 5, 4, 4);
        ctx.fillRect(bx + bw - 10, by + 5, 4, 4);
        ctx.fillStyle = 'rgba(20, 16, 12, 0.82)';
        ctx.fillRect(cx - 22, by + bh - 3, 44, 14);
        ctx.fillStyle = '#cfe8ff';
        ctx.font = 'bold 9.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('COVER', cx, by + bh + 4);
      } else if (tile.terrain === 'ember') {
        const pulse = 0.75 + 0.25 * Math.sin(clock * 4.2 + col * 0.9 + row);
        ctx.fillStyle = 'rgba(44, 18, 10, 0.55)';
        ctx.fillRect(rx, ry, rw, rh);
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw * 0.48);
        grad.addColorStop(0, `rgba(255, 198, 76, ${0.72 * pulse})`);
        grad.addColorStop(0.55, `rgba(242, 92, 28, ${0.58 * pulse})`);
        grad.addColorStop(1, 'rgba(130, 30, 10, 0.15)');
        ctx.fillStyle = grad;
        ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
        ctx.strokeStyle = `rgba(255, 146, 56, ${0.75 * pulse})`;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);
        ctx.fillStyle = 'rgba(26, 12, 8, 0.8)';
        ctx.fillRect(rx + 4, ry + 3, 42, 14);
        ctx.fillStyle = '#ffb36b';
        ctx.font = 'bold 9.5px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('EMBER', rx + 8, ry + 10);
      } else if (tile.terrain === 'chasm') {
        ctx.fillStyle = 'rgba(10, 8, 12, 0.84)';
        ctx.fillRect(rx, ry, rw, rh);
        // Diagonal hazard hash indicating lethal cliff edge
        ctx.strokeStyle = 'rgba(220, 88, 68, 0.34)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rx + 6, ry + rh - 6);
        ctx.lineTo(rx + rw - 6, ry + 6);
        ctx.moveTo(rx + 6, ry + rh * 0.5);
        ctx.lineTo(rx + rw * 0.5, ry + 6);
        ctx.moveTo(rx + rw * 0.5, ry + rh - 6);
        ctx.lineTo(rx + rw - 6, ry + rh * 0.5);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(244, 114, 88, 0.55)';
        ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
        ctx.fillStyle = '#f29b8a';
        ctx.font = 'bold 9.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CHASM', cx, cy);
      }

      // Crisp 1px grid separation
      ctx.strokeStyle = 'rgba(248, 219, 165, 0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, tileW, tileH);
    }
  }
  ctx.restore();
}

function drawRangeOverlays(ctx, metrics, state, clock) {
  const { reachableMoves, attackTargets, selectedSkill } = state;
  const { tileW, tileH } = metrics;
  const pulse = 0.82 + 0.18 * Math.sin(clock * 4);

  ctx.save();
  // Translucent blue movement overlay (never covers terrain details)
  if (reachableMoves) {
    for (const move of reachableMoves.values()) {
      const { x, y } = tileToScreen(move.col, move.row, metrics);
      ctx.fillStyle = 'rgba(56, 152, 236, 0.2)';
      ctx.fillRect(x + 3, y + 3, tileW - 6, tileH - 6);
      ctx.strokeStyle = 'rgba(116, 198, 255, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 3, y + 3, tileW - 6, tileH - 6);
    }
  }

  // Translucent amber/red attack range overlay
  if (attackTargets && selectedSkill) {
    const isHealOrBuff = selectedSkill.kind === 'heal' || selectedSkill.kind === 'buff';
    for (const key of attackTargets.inRangeTiles) {
      const [col, row] = key.split(',').map(Number);
      const { x, y } = tileToScreen(col, row, metrics);
      const isTargetable = attackTargets.targetableTiles.has(key);

      if (isHealOrBuff) {
        ctx.fillStyle = isTargetable ? `rgba(74, 214, 146, ${0.26 * pulse})` : 'rgba(74, 214, 146, 0.1)';
        ctx.fillRect(x + 4, y + 4, tileW - 8, tileH - 8);
        ctx.strokeStyle = isTargetable ? 'rgba(130, 245, 184, 0.9)' : 'rgba(110, 214, 160, 0.4)';
      } else {
        ctx.fillStyle = isTargetable ? `rgba(244, 108, 46, ${0.28 * pulse})` : 'rgba(235, 134, 48, 0.12)';
        ctx.fillRect(x + 4, y + 4, tileW - 8, tileH - 8);
        ctx.strokeStyle = isTargetable ? 'rgba(255, 168, 88, 0.92)' : 'rgba(245, 148, 66, 0.44)';
      }
      ctx.lineWidth = isTargetable ? 2 : 1;
      ctx.strokeRect(x + 4, y + 4, tileW - 8, tileH - 8);

      if (isTargetable) {
        // Crisp targeting corner ticks on valid enemy/ally targets
        const t = 9;
        ctx.strokeStyle = isHealOrBuff ? '#9ffad0' : '#ffcf70';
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

function drawHoverTargeting(ctx, metrics, state, clock) {
  const { hoverTile, activeUnit, selectedSkill, hoverPreview, reachableMoves } = state;
  if (!hoverTile || !activeUnit || activeUnit.faction !== 'player') return;

  const { col, row } = hoverTile;
  const key = tileKey(col, row);
  const { x, y, cx, cy } = tileToScreen(col, row, metrics);
  const { tileW, tileH } = metrics;

  ctx.save();
  // Hover tile highlight frame
  ctx.strokeStyle = 'rgba(255, 240, 198, 0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 2, tileW - 4, tileH - 4);

  // Move path preview line
  if (reachableMoves && reachableMoves.has(key) && !hoverPreview) {
    const move = reachableMoves.get(key);
    ctx.strokeStyle = 'rgba(135, 214, 255, 0.9)';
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

  // Attack arc, AoE footprint, and push arrow
  if (hoverPreview && selectedSkill) {
    for (const aoe of hoverPreview.aoeTiles) {
      const pt = tileToScreen(aoe.col, aoe.row, metrics);
      ctx.fillStyle = 'rgba(255, 118, 48, 0.24)';
      ctx.fillRect(pt.x + 5, pt.y + 5, tileW - 10, tileH - 10);
    }

    const from = tileToScreen(activeUnit.col, activeUnit.row, metrics);
    ctx.strokeStyle = selectedSkill.kind === 'heal' ? '#7ff5b4' : '#ffcf6e';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -clock * 28;
    ctx.beginPath();
    ctx.moveTo(from.cx, from.cy - 16);
    ctx.quadraticCurveTo((from.cx + cx) * 0.5, Math.min(from.cy, cy) - 42, cx, cy - 12);
    ctx.stroke();
    ctx.setLineDash([]);

    if (hoverPreview.pushOutcome) {
      const po = hoverPreview.pushOutcome;
      const pushFrom = tileToScreen(po.fromCol, po.fromRow, metrics);
      const pushTo = tileToScreen(
        po.fromCol + po.dirCol,
        po.fromRow + po.dirRow,
        metrics
      );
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
    const liftY = isHighGround ? -6 : 0;

    ctx.save();
    // Ground contact shadow + faction ring
    ctx.fillStyle = 'rgba(10, 7, 5, 0.56)';
    ctx.beginPath();
    ctx.ellipse(cx, y + tileH * 0.78 + liftY, tileW * 0.28, tileH * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isActive) {
      const pulse = 1 + 0.06 * Math.sin(clock * 5.5);
      ctx.strokeStyle = '#ffd56a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(cx, y + tileH * 0.78 + liftY, tileW * 0.34 * pulse, tileH * 0.14 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = unit.faction === 'player' ? 'rgba(92, 198, 245, 0.8)' : 'rgba(244, 92, 74, 0.8)';
      ctx.lineWidth = isHovered ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.ellipse(cx, y + tileH * 0.78 + liftY, tileW * 0.31, tileH * 0.12, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Transparent WebP unit sprite
    const img = assets.get(unit.sprite);
    const spriteSize = unit.isBoss ? tileH * 1.24 : tileH * 1.04;
    const drawX = cx - spriteSize * 0.5;
    const drawY = y + tileH * 0.82 - spriteSize + liftY;
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, drawX, drawY, spriteSize, spriteSize);
    } else {
      ctx.fillStyle = unit.accent;
      ctx.beginPath();
      ctx.arc(cx, y + tileH * 0.5 + liftY, 18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Compact, unobstructed HP bar anchored at bottom edge of tile (never covered by head/weapon)
    const barW = Math.round(tileW * 0.76);
    const barH = 8;
    const bx = Math.round(cx - barW * 0.5);
    const by = Math.round(y + tileH - 13);
    const hpRatio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));

    ctx.fillStyle = 'rgba(15, 11, 9, 0.9)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = unit.faction === 'player' ? '#49c88a' : unit.isBoss ? '#ff9438' : '#e05344';
    ctx.fillRect(bx, by, Math.round(barW * hpRatio), barH);
    ctx.strokeStyle = 'rgba(255, 232, 188, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);

    // Numeric HP pill to top-right of unit tile
    const hpText = `${unit.hp}`;
    ctx.font = 'bold 11px system-ui, sans-serif';
    const pillW = Math.max(24, ctx.measureText(hpText).width + 10);
    ctx.fillStyle = 'rgba(18, 13, 10, 0.88)';
    ctx.fillRect(x + tileW - pillW - 4, y + 3, pillW, 16);
    ctx.strokeStyle = unit.faction === 'player' ? 'rgba(92, 198, 245, 0.75)' : 'rgba(244, 92, 74, 0.75)';
    ctx.strokeRect(x + tileW - pillW - 4, y + 3, pillW, 16);
    ctx.fillStyle = '#fff5e1';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hpText, x + tileW - pillW * 0.5 - 4, y + 11.5);

    // Status & High Ground badges (drawn above sprite so never occluded)
    let badgeX = x + 4;
    if (isHighGround) {
      ctx.fillStyle = 'rgba(28, 20, 12, 0.9)';
      ctx.fillRect(badgeX, y + 3, 40, 15);
      ctx.strokeStyle = 'rgba(255, 214, 135, 0.7)';
      ctx.lineWidth = 1;
      ctx.strokeRect(badgeX, y + 3, 40, 15);
      ctx.fillStyle = '#ffd57e';
      ctx.font = 'bold 9.5px system-ui, sans-serif';
      ctx.fillText('▲ +20%', badgeX + 20, y + 10.5);
      badgeX += 43;
    }
    if (unit.burnTurns > 0) {
      ctx.fillStyle = 'rgba(180, 56, 14, 0.94)';
      ctx.fillRect(badgeX, y + 3, 34, 15);
      ctx.fillStyle = '#ffd59c';
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.fillText('BURN', badgeX + 17, y + 10.5);
      badgeX += 37;
    }
    if (unit.shieldTurns > 0) {
      ctx.fillStyle = 'rgba(34, 92, 132, 0.94)';
      ctx.fillRect(badgeX, y + 3, 38, 15);
      ctx.fillStyle = '#bae6ff';
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.fillText('GUARD', badgeX + 19, y + 10.5);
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
      ctx.strokeStyle = fx.color || '#6ae2ff';
      ctx.lineWidth = fx.width || 4;
      ctx.beginPath();
      ctx.moveTo(a.cx, a.cy - 18);
      ctx.lineTo(b.cx, b.cy - 18);
      ctx.stroke();
    } else if (fx.kind === 'ring') {
      const pt = tileToScreen(fx.col, fx.row, metrics);
      ctx.strokeStyle = fx.color || '#ff9b42';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, fx.radius || 38, 0, Math.PI * 2);
      ctx.stroke();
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
    const py = pt.y - 12 - (c.offsetY || 0);
    ctx.globalAlpha = alpha;
    ctx.font = '800 16px system-ui, sans-serif';

    const textW = ctx.measureText(c.text).width;
    const boxW = textW + 16;
    ctx.fillStyle = 'rgba(18, 12, 9, 0.88)';
    ctx.fillRect(pt.cx - boxW * 0.5, py - 12, boxW, 24);
    ctx.strokeStyle = c.color || '#ffd56a';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(pt.cx - boxW * 0.5, py - 12, boxW, 24);

    ctx.fillStyle = c.color || '#fff3d6';
    ctx.fillText(c.text, pt.cx, py + 0.5);
  }
  ctx.restore();
}
