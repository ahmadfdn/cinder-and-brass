// HUD renderer: Top Turn Order bar, Tactical Relics & Combat Feed Strip, Bottom Command dock w/ Undo Move,
// 6-Sector Canyon War-Table with 8 Brass Relics & Difficulty, and S-Rank Victory/Defeat summary.

import { CAMPAIGN_STAGES } from '../engine/terrain.js';
import { UNIT_CATALOG } from '../engine/units.js';
import { getEquippedRelics, RELIC_CATALOG } from '../engine/relics.js';
import { getScoreBreakdown } from '../engine/combat.js';

export function renderHud(refs, state) {
  const isBattle = state.screen === 'battle';
  const isCampaign = state.screen === 'campaign';
  const isSummary = state.screen === 'victory' || state.screen === 'defeat';

  refs.topBar.hidden = false;
  refs.tacticalStrip.hidden = !isBattle;
  refs.bottomDock.hidden = !isBattle;
  refs.campaignOverlay.hidden = !isCampaign;
  refs.summaryOverlay.hidden = !isSummary;

  renderTopBar(refs.topBar, state);
  if (isBattle) {
    renderTacticalStrip(refs.tacticalStrip, state);
    renderBottomDock(refs.bottomDock, state);
  }
  if (isCampaign) renderCampaignMap(refs.campaignOverlay, state);
  if (isSummary) renderSummaryScreen(refs.summaryOverlay, state);
}

function renderTopBar(el, state) {
  const { stage, turnNumber, turnOrder, activeUnitId, units, muted, screen, difficulty } = state;
  const diffLabel = difficulty === 'ironclad' ? ' • Ironclad' : '';
  const orderChips = turnOrder
    .map((id) => units.find((u) => u.id === id))
    .filter((u) => u && u.alive)
    .map((u) => {
      const active = u.id === activeUnitId && screen === 'battle';
      const sideCls = u.faction === 'player' ? 'ally' : 'enemy';
      return `
        <button class="turn-chip ${sideCls} ${active ? 'active' : ''}" data-unit-id="${u.id}" title="${escapeHtml(u.name)} (${u.hp}/${u.maxHp} HP)">
          <img src="${u.sprite}" alt="${escapeHtml(u.shortName)}">
          <span class="chip-meta">
            <span class="chip-name">${escapeHtml(u.shortName)}</span>
            <span class="chip-hp">${u.hp} HP</span>
          </span>
        </button>
      `;
    })
    .join('');

  el.innerHTML = `
    <div class="brand-cluster">
      <div class="brand-title">CINDER &amp; BRASS</div>
      <div class="stage-meta">Stage ${stage.number}/${CAMPAIGN_STAGES.length} • ${escapeHtml(stage.name)} • Turn ${turnNumber}${diffLabel}</div>
    </div>
    <div class="turn-order-rail" aria-label="Turn Order">
      ${orderChips || '<span class="rail-empty">Expedition Standby</span>'}
    </div>
    <div class="top-actions">
      <button class="hud-btn" data-action="campaign">${screen === 'campaign' ? 'Resume Battle' : 'Campaign Map'}</button>
      <button class="hud-btn" data-action="restart">Reset</button>
      <button class="hud-btn" data-action="mute">${muted ? 'SFX Off' : 'SFX On'}</button>
    </div>
  `;
}

function renderTacticalStrip(el, state) {
  const relics = getEquippedRelics(state.equippedRelics || []);
  const relicHtml = relics.length > 0
    ? relics.map((r) => `<span class="strip-relic" title="${escapeHtml(r.description)}">⚙ ${escapeHtml(r.name)} (${escapeHtml(r.shortTag)})</span>`).join('')
    : '<span class="strip-relic">No Brass Relics Equipped</span>';

  const feedText = state.combatFeed || 'Select a blue tile to move or hover an enemy/keg to preview damage.';
  el.innerHTML = `
    <div class="strip-relics">${relicHtml}</div>
    <div class="strip-feed">${escapeHtml(feedText)}</div>
  `;
}

function renderBottomDock(el, state) {
  const active = state.units.find((u) => u.id === state.activeUnitId && u.alive);
  if (!active) {
    el.innerHTML = '<div class="dock-wait">Resolving round…</div>';
    return;
  }

  const isPlayerTurn = active.faction === 'player' && !state.aiBusy;
  const movePip = active.hasMoved ? 'done' : 'ready';
  const actPip = active.hasActed ? 'done' : 'ready';
  const canUndo = isPlayerTurn && Boolean(state.moveUndoSnapshot) && !active.hasActed;

  const skillButtons = active.skills
    .map((skill, idx) => {
      const cd = active.cooldowns[skill.id] || 0;
      const selected = state.selectedSkill?.id === skill.id;
      const disabled = !isPlayerTurn || active.hasActed || cd > 0;
      return `
        <button class="skill-btn ${selected ? 'selected' : ''}" data-skill-id="${skill.id}" ${disabled ? 'disabled' : ''}>
          <span class="skill-top">
            <span class="skill-key">[${idx + 1}]</span>
            <span class="skill-name">${escapeHtml(skill.name)}</span>
            ${cd > 0 ? `<span class="skill-cd">CD ${cd}</span>` : ''}
          </span>
          <span class="skill-tag">${escapeHtml(skill.shortTag)}</span>
        </button>
      `;
    })
    .join('');

  el.innerHTML = `
    <div class="active-unit-card">
      <img class="dock-portrait" src="${active.sprite}" alt="${escapeHtml(active.name)}">
      <div class="dock-unit-info">
        <div class="dock-unit-name">${escapeHtml(active.name)}</div>
        <div class="dock-unit-sub">HP ${active.hp}/${active.maxHp} • ${escapeHtml(active.role)}</div>
        <div class="ap-row">
          <span class="ap-pip ${movePip}">Move ${active.hasMoved ? '0/1' : '1/1'}</span>
          <span class="ap-pip ${actPip}">Action ${active.hasActed ? '0/1' : '1/1'}</span>
        </div>
      </div>
    </div>
    <div class="skill-rack">${skillButtons}</div>
    <div class="dock-right">
      <div class="terrain-legend">
        <span class="leg-item leg-high">▲ High +20%</span>
        <span class="leg-item leg-cover">■ Cover -30%</span>
        <span class="leg-item leg-ember">● Ember 8 Burn</span>
        <span class="leg-item leg-chasm">◆ Keg 16 Blast</span>
      </div>
      <button class="hud-btn undo-btn" data-action="undo-move" ${!canUndo ? 'disabled' : ''}>Undo [Z]</button>
      <button class="end-turn-btn" data-action="end-turn" ${!isPlayerTurn ? 'disabled' : ''}>End Turn [Space]</button>
    </div>
  `;
}

function renderCampaignMap(el, state) {
  const stageCards = CAMPAIGN_STAGES.map((st) => {
    const unlocked = state.unlockedStages.includes(st.id);
    const cleared = state.clearedStages.includes(st.id);
    const current = state.stage.id === st.id;
    const statusLabel = cleared ? 'Cleared' : unlocked ? (st.isBossStage ? 'Boss Unlocked' : 'Active') : 'Locked';
    const bossBadge = st.isBossStage
      ? `<img class="stage-boss-thumb" src="./assets/enemy-juggernaut.webp" alt="Furnace Juggernaut">`
      : '';

    return `
      <article class="stage-card ${current ? 'current' : ''} ${unlocked ? '' : 'locked'}">
        <div class="stage-thumb">
          <img class="stage-bg-img" src="${st.backdrop}" alt="${escapeHtml(st.name)}">
          ${bossBadge}
          <span class="stage-thumb-badge ${cleared ? 'cleared' : unlocked ? 'open' : ''}">${statusLabel}</span>
          <span class="stage-par-pill">Par ${st.parTurns}T • +${st.rewardBonus}</span>
        </div>
        <div class="stage-card-body">
          <div class="stage-card-head">
            <span class="stage-num">S${st.number}: ${escapeHtml(st.name)}</span>
            <span class="stage-tag">${st.isBossStage ? 'Boss P2' : st.hasSmelterVents ? 'Vents' : 'Kegs'}</span>
          </div>
          <p class="stage-brief">${escapeHtml(st.briefing)}</p>
          <button class="deploy-btn" data-deploy-stage="${st.id}" ${unlocked ? '' : 'disabled'}>
            ${current ? 'Deploy to Sector' : cleared ? 'Replay' : unlocked ? 'Deploy' : 'Locked'}
          </button>
        </div>
      </article>
    `;
  }).join('');

  const equippedIds = state.equippedRelics || [];
  const relicCards = RELIC_CATALOG.map((r) => {
    const active = equippedIds.includes(r.id);
    return `
      <button class="relic-btn ${active ? 'equipped' : ''}" data-relic-id="${r.id}" title="${escapeHtml(r.description)}">
        <span class="relic-name">⚙ ${escapeHtml(r.name)}</span>
        <span class="relic-tag">${escapeHtml(r.shortTag)}</span>
      </button>
    `;
  }).join('');

  const squadCards = ['warden', 'marksman', 'alchemist']
    .map((key) => UNIT_CATALOG[key])
    .map((u) => `
      <div class="squad-card">
        <img src="${u.sprite}" alt="${escapeHtml(u.name)}">
        <div class="squad-meta">
          <div class="squad-name">${escapeHtml(u.name)}</div>
          <div class="squad-role">${escapeHtml(u.role)} • ${u.maxHp} HP • Move ${u.moveRange}</div>
          <div class="squad-skills">${u.skills.map((s) => `<span class="squad-skill-pill">${escapeHtml(s.name)}</span>`).join('')}</div>
        </div>
      </div>
    `)
    .join('');

  const isIronclad = state.difficulty === 'ironclad';

  el.innerHTML = `
    <div class="modal-panel campaign-panel">
      <div class="panel-header">
        <div>
          <h1>Canyon Expedition War-Table</h1>
          <p class="panel-lead">Advance through ${CAMPAIGN_STAGES.length} fortified sectors to break the Furnace Juggernaut inside Brass Furnace Citadel.</p>
        </div>
        <div class="header-right-controls">
          <div class="diff-toggle" role="group" aria-label="Difficulty">
            <button class="diff-btn ${!isIronclad ? 'active' : ''}" data-difficulty="standard">Standard</button>
            <button class="diff-btn ${isIronclad ? 'active' : ''}" data-difficulty="ironclad">Ironclad (+20% HP)</button>
          </div>
          <div class="campaign-progress">Sectors Cleared: ${state.clearedStages.length} / ${CAMPAIGN_STAGES.length} • Total Score: ${state.campaignScore}</div>
        </div>
      </div>
      <div class="stage-track">${stageCards}</div>
      <div class="armory-row">
        <span class="armory-label">Brass Relics (${equippedIds.length}/2):</span>
        <div class="armory-pills">${relicCards}</div>
      </div>
      <h2 class="squad-heading">Vanguard Squad</h2>
      <div class="squad-row">${squadCards}</div>
    </div>
  `;
}

function renderSummaryScreen(el, state) {
  const isVictory = state.screen === 'victory';
  const survivors = state.units.filter((u) => u.faction === 'player' && u.alive);
  const totalShots = state.stats.shotsFired;
  const landedShots = state.stats.shotsHit + state.stats.shotsGrazed;
  const accuracy = totalShots > 0 ? Math.round((landedShots / totalShots) * 100) : 100;
  const isFinalClear = isVictory && state.stage.number === CAMPAIGN_STAGES.length;
  const title = isVictory
    ? (isFinalClear ? 'Expedition Complete — Citadel Broken' : `${state.stage.name} Cleared`)
    : 'Squad Overrun — Sector Lost';

  const rankLabel = isVictory
    ? (state.stats.turnsTaken <= state.stage.parTurns && survivors.length === 3 ? 'S-RANK TACTICIAN' : 'A-RANK VICTORY')
    : 'REDEPLOY';

  const relicsText = getEquippedRelics(state.equippedRelics || []).map((r) => r.name).join(' + ') || 'None';
  const breakdown = getScoreBreakdown(state.stats, state.units, state.stage);
  const directOnly = Math.max(0, state.stats.damageDealt - state.stats.hazardDamage);
  const totalDmg = Math.max(1, state.stats.damageDealt);
  const hazardPct = Math.round((state.stats.hazardDamage / totalDmg) * 100);
  const directPct = 100 - hazardPct;
  const ledgerItems = breakdown.items
    .filter((i) => i.value > 0)
    .map((i) => `<span class="ledger-item">${escapeHtml(i.label)} <b>+${i.value}</b></span>`)
    .join('');

  const survivorChips = survivors
    .map((u) => {
      const pct = Math.max(0, Math.min(100, Math.round((u.hp / u.maxHp) * 100)));
      return `
        <div class="survivor-chip">
          <img src="${u.sprite}" alt="${escapeHtml(u.name)}">
          <div class="surv-info">
            <div class="surv-name">${escapeHtml(u.name)}</div>
            <div class="surv-hp">${u.hp}/${u.maxHp} HP Remaining</div>
            <div class="surv-hp-track"><div class="surv-hp-fill" style="width:${pct}%"></div></div>
          </div>
        </div>
      `;
    })
    .join('');

  const nextStage = CAMPAIGN_STAGES.find((s) => s.number === state.stage.number + 1);

  el.innerHTML = `
    <div class="modal-panel summary-panel ${isVictory ? 'win' : 'loss'}">
      <div class="summary-top-badges">
        <span class="summary-banner">${isVictory ? 'VICTORY' : 'DEFEAT'}</span>
        <span class="summary-rank">${rankLabel}</span>
      </div>
      <h1>${escapeHtml(title)}</h1>
      <p class="panel-lead">${isVictory
        ? `Hostile garrison neutralized in ${state.stats.turnsTaken} turns (Par ${state.stage.parTurns}) • Relics: ${escapeHtml(relicsText)}.`
        : 'Regroup at the expedition camp and redeploy your vanguard.'}</p>
      <div class="stat-grid">
        <div class="stat-box"><span>Expedition Score</span><strong>${state.stats.score}</strong></div>
        <div class="stat-box"><span>Enemies Defeated</span><strong>${state.stats.enemiesDefeated}</strong></div>
        <div class="stat-box"><span>Damage Dealt</span><strong>${state.stats.damageDealt}</strong></div>
        <div class="stat-box"><span>Hazard &amp; Keg DMG</span><strong>${state.stats.hazardDamage}</strong></div>
        <div class="stat-box"><span>Pushes &amp; Blasts</span><strong>${state.stats.pushesLanded}P / ${state.stats.chainBlasts || 0}K</strong></div>
        <div class="stat-box"><span>Hit Rate</span><strong>${accuracy}% (${landedShots}/${totalShots})</strong></div>
      </div>
      <div class="editorial-ledger">
        <div class="dmg-comp-head">
          <span>Damage Mix: <b>Direct ${directOnly}</b> (${directPct}%) vs <b>Hazard &amp; Keg ${state.stats.hazardDamage}</b> (${hazardPct}%)</span>
          <span>Reconciled Total: <b>${state.stats.damageDealt} DMG</b></span>
        </div>
        <div class="dmg-comp-bar">
          <div class="dmg-seg-direct" style="width:${directPct}%"></div>
          <div class="dmg-seg-hazard" style="width:${hazardPct}%"></div>
        </div>
        <div class="ledger-row">${ledgerItems}<span class="ledger-total">= ${breakdown.total} PTS</span></div>
      </div>
      <div class="survivors-row">${survivorChips || '<div class="none-left">No surviving squad members</div>'}</div>
      <div class="summary-actions">
        ${isVictory && nextStage ? `<button class="deploy-btn" data-deploy-stage="${nextStage.id}">Advance to ${escapeHtml(nextStage.name)}</button>` : ''}
        <button class="hud-btn" data-action="campaign">Campaign Map</button>
        <button class="hud-btn" data-action="restart">Replay Stage</button>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
