// Floating live Combat Preview card & Terrain Inspection tooltip with viewport collision clamping.

import { getBoardMetrics, tileToScreen } from '../engine/grid.js';
import { getTileMeta } from '../engine/terrain.js';

export function renderPreviewCard(containerEl, state, viewW = 1280, viewH = 720) {
  const { hoverTile, hoverPreview, hoverUnit, screen } = state;
  if (screen !== 'battle' || !hoverTile) {
    containerEl.hidden = true;
    return;
  }

  const metrics = getBoardMetrics(viewW, viewH);
  const { x, y, cx } = tileToScreen(hoverTile.col, hoverTile.row, metrics);
  const tileMeta = getTileMeta(state.grid[hoverTile.row][hoverTile.col].terrain);

  let html = '';
  if (hoverPreview) {
    const modBadges = hoverPreview.modifiers
      .map((m) => `<span class="mod-pill mod-${m.tone}">${escapeHtml(m.label)}</span>`)
      .join('');
    const targetName = hoverPreview.targetUnit ? hoverPreview.targetUnit.name : 'Area Strike';
    const hpInfo = hoverPreview.targetUnit
      ? `<div class="preview-hp">
           <span>${escapeHtml(targetName)}</span>
           <strong>HP ${hoverPreview.targetUnit.hp} → ${hoverPreview.projectedHpMin}${hoverPreview.projectedHpMax !== hoverPreview.projectedHpMin ? `–${hoverPreview.projectedHpMax}` : ''}</strong>
         </div>`
      : `<div class="preview-hp"><span>${escapeHtml(targetName)}</span><strong>AoE Zone</strong></div>`;

    html = `
      <div class="preview-kicker">${escapeHtml(hoverPreview.skillName)}</div>
      <div class="preview-headline">${escapeHtml(hoverPreview.summaryLine)}</div>
      ${hpInfo}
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

  // Smart positioning beside the hovered tile without overlapping top Turn Order bar, Bottom Dock, or aim arc
  const cardW = 264;
  const cardH = hoverPreview ? 132 : 84;
  let left = hoverTile.col >= 6 ? x - cardW - 14 : x + metrics.tileW + 14;
  left = Math.max(18, Math.min(viewW - cardW - 18, left));
  let top = Math.max(92, Math.min(viewH - 146 - cardH, y + 6));

  containerEl.style.left = `${Math.round(left)}px`;
  containerEl.style.top = `${Math.round(top)}px`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
