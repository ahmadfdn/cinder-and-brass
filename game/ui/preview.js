// Floating live Combat Preview card with projected HP bar, dynamic height clamp & Terrain Tooltip.

import { getBoardMetrics, tileToScreen } from '../engine/grid.js';
import { getTileMeta } from '../engine/terrain.js';

export function renderPreviewCard(containerEl, state, viewW = 1280, viewH = 720) {
  const { hoverTile, hoverPreview, hoverUnit, screen } = state;
  if (screen !== 'battle' || !hoverTile) {
    containerEl.hidden = true;
    return;
  }

  const metrics = getBoardMetrics(viewW, viewH);
  const { x, y } = tileToScreen(hoverTile.col, hoverTile.row, metrics);
  const tileMeta = getTileMeta(state.grid[hoverTile.row][hoverTile.col].terrain);

  let html = '';
  if (hoverPreview) {
    const modBadges = hoverPreview.modifiers
      .map((m) => `<span class="mod-pill mod-${m.tone}">${escapeHtml(m.label)}</span>`)
      .join('');
    const target = hoverPreview.targetUnit;
    const lethalTag = hoverPreview.isLethalLikely ? '<span class="lethal-badge">LETHAL</span>' : '';

    let hpBlock = `<div class="preview-hp"><span>Area Strike</span><strong>AoE Zone</strong></div>`;
    if (hoverPreview.kegChain && !target) {
      const kc = hoverPreview.kegChain;
      const foes = hoverPreview.targetsHitCount || 0;
      hpBlock = `<div class="preview-hp"><span>Chain Detonation</span><strong>${kc.kegs.length} Keg${kc.kegs.length > 1 ? 's' : ''} • ${foes} Foe${foes === 1 ? '' : 's'}</strong></div>`;
    } else if (target) {
      const remPct = Math.max(0, Math.min(100, (hoverPreview.projectedHpMin / target.maxHp) * 100));
      const dmgPct = Math.max(0, Math.min(100 - remPct, ((target.hp - hoverPreview.projectedHpMin) / target.maxHp) * 100));
      hpBlock = `
        <div class="preview-hp">
          <span>${escapeHtml(target.name)}</span>
          <strong>HP ${target.hp} → ${hoverPreview.projectedHpMin}${hoverPreview.projectedHpMax !== hoverPreview.projectedHpMin ? `–${hoverPreview.projectedHpMax}` : ''}</strong>
        </div>
        <div class="preview-hp-track">
          <div class="preview-hp-rem" style="width:${remPct.toFixed(1)}%"></div>
          <div class="preview-hp-dmg" style="width:${dmgPct.toFixed(1)}%"></div>
        </div>
      `;
    }

    html = `
      <div class="preview-top-row">
        <span class="preview-kicker">${escapeHtml(hoverPreview.skillName)}</span>
        ${lethalTag}
      </div>
      <div class="preview-headline">${escapeHtml(hoverPreview.summaryLine)}</div>
      ${hpBlock}
      <div class="preview-mods">${modBadges || '<span class="mod-pill mod-info">Clear Shot</span>'}</div>
    `;
  } else if (hoverUnit) {
    html = `
      <div class="preview-kicker">${escapeHtml(hoverUnit.role)}</div>
      <div class="preview-headline">${escapeHtml(hoverUnit.name)} • ${hoverUnit.hp}/${hoverUnit.maxHp} HP</div>
      <div class="preview-sub">${escapeHtml(tileMeta.name)} — ${escapeHtml(tileMeta.shortLabel)}</div>
    `;
  } else {
    html = `
      <div class="preview-kicker">Terrain</div>
      <div class="preview-headline">${escapeHtml(tileMeta.name)}</div>
      <div class="preview-sub">${escapeHtml(tileMeta.summary)}</div>
    `;
  }

  containerEl.innerHTML = html;
  containerEl.hidden = false;

  const cardW = 268;
  const cardH = containerEl.offsetHeight || (hoverPreview ? 176 : 84);
  let left = hoverTile.col >= 6 ? x - cardW - 14 : x + metrics.tileW + 14;
  left = Math.max(18, Math.min(viewW - cardW - 18, left));
  const preferAbovePush = hoverPreview?.pushOutcome?.dirCol > 0 && hoverTile.row >= 2 && hoverTile.col < 6;
  const rawTop = preferAbovePush ? y - cardH - 4 : y + 6;
  const top = Math.max(88, Math.min(viewH - 156 - cardH, rawTop));

  containerEl.style.left = `${Math.round(left)}px`;
  containerEl.style.top = `${Math.round(top)}px`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
