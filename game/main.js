// Main tactical game loop, Undo Move, Keg/Eruption VFX, AI sequencer, and deterministic shot staging.

import { CAMPAIGN_STAGES, createBoardGrid, getStageById, telegraphSmelterEruptions } from './engine/terrain.js';
import { createUnitInstance } from './engine/units.js';
import { getRelicModifiers } from './engine/relics.js';
import {
  computeAttackTargets,
  computeReachableMoves,
  getBoardMetrics,
  getUnitAt,
  screenToTile,
  tileKey,
} from './engine/grid.js';
import {
  applyTileEntryHazard,
  buildTurnOrder,
  checkBattleOutcome,
  computeCombatPreview,
  computeExpeditionScore,
  createRng,
  processTurnStartEffects,
  resolveRoundEruptions,
  resolveSkillAction,
} from './engine/combat.js';
import { chooseEnemyAction, computeEnemyIntents } from './engine/ai.js';
import {
  isMuted,
  playBossOverheat,
  playBurnSizzle,
  playCliffFall,
  playCoverMiss,
  playEmberFlask,
  playImpactHit,
  playKegBlast,
  playMoveStep,
  playShieldBash,
  playTurnChime,
  playVictoryFanfare,
  playVoltShot,
  toggleMute,
} from './audio/sfx.js';
import { renderBattlefield } from './ui/board.js';
import { renderPreviewCard } from './ui/preview.js';
import { renderHud } from './ui/hud.js';

const ASSET_PATHS = [
  './assets/bg-sandstone-outpost.webp',
  './assets/bg-brass-citadel.webp',
  './assets/unit-warden.webp',
  './assets/unit-marksman.webp',
  './assets/unit-alchemist.webp',
  './assets/enemy-raider.webp',
  './assets/enemy-arbalest.webp',
  './assets/enemy-juggernaut.webp',
];

const canvas = document.getElementById('battle-canvas');
const ctx = canvas.getContext('2d');
const previewCardEl = document.getElementById('preview-card');
const hudRefs = {
  topBar: document.getElementById('top-bar'),
  tacticalStrip: document.getElementById('tactical-strip'),
  bottomDock: document.getElementById('bottom-dock'),
  campaignOverlay: document.getElementById('campaign-overlay'),
  summaryOverlay: document.getElementById('summary-overlay'),
};

const assets = new Map();

function preloadAssets() {
  return Promise.all(
    ASSET_PATHS.map(
      (src) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            assets.set(src, img);
            resolve();
          };
          img.onerror = () => {
            assets.set(src, img);
            resolve();
          };
          img.src = src;
        })
    )
  );
}

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const seedParam = Number(params.get('seed') || 42);

const state = {
  screen: 'battle',
  stage: getStageById('stage-1'),
  grid: [],
  units: [],
  turnOrder: [],
  activeUnitId: null,
  selectedSkill: null,
  reachableMoves: new Map(),
  attackTargets: null,
  hoverTile: null,
  hoverUnit: null,
  hoverPreview: null,
  turnNumber: 1,
  aiBusy: false,
  muted: isMuted(),
  difficulty: 'standard',
  equippedRelics: ['sunstone-lens', 'bellows-gauntlet'],
  enemyIntents: {},
  moveUndoSnapshot: null,
  combatFeed: '',
  unlockedStages: ['stage-1'],
  clearedStages: [],
  campaignScore: 0,
  stats: {
    turnsTaken: 1,
    damageDealt: 0,
    hazardDamage: 0,
    pushesLanded: 0,
    chainBlasts: 0,
    shotsFired: 0,
    shotsHit: 0,
    shotsMissed: 0,
    shotsGrazed: 0,
    enemiesDefeated: 0,
    score: 0,
  },
  vfx: [],
  callouts: [],
  rng: createRng(seedParam),
};

function startStage(stageId, options = {}) {
  const stage = getStageById(stageId);
  state.stage = stage;
  state.screen = options.screen ?? 'battle';
  state.grid = createBoardGrid(stage);
  state.units = [
    ...stage.playerSpawns.map((s, idx) => createUnitInstance(s, `ally-${s.classId}-${idx}`)),
    ...stage.enemySpawns.map((s, idx) => createUnitInstance(s, `enemy-${s.classId}-${idx}`)),
  ];

  if (state.difficulty === 'ironclad') {
    for (const u of state.units) {
      if (u.faction === 'enemy') {
        u.maxHp = Math.round(u.maxHp * 1.2);
        u.hp = u.maxHp;
      }
    }
  }

  const relicMods = getRelicModifiers(state.equippedRelics);
  if (relicMods.startingWardenShield > 0) {
    const warden = state.units.find((u) => u.classId === 'warden');
    if (warden) warden.shieldTurns = relicMods.startingWardenShield;
  }

  state.turnOrder = buildTurnOrder(state.units);
  state.turnNumber = 1;
  state.aiBusy = false;
  state.hoverTile = null;
  state.hoverUnit = null;
  state.hoverPreview = null;
  state.moveUndoSnapshot = null;
  state.vfx = [];
  state.callouts = [];
  state.rng = createRng(seedParam);

  if (stage.hasSmelterVents) {
    telegraphSmelterEruptions(state.grid, state.units, state.rng, 2);
  }

  state.combatFeed = `${stage.name} deployed — inspect enemy intents, kegs, and terrain modifiers.`;
  state.stats = {
    turnsTaken: 1,
    damageDealt: 0,
    hazardDamage: 0,
    pushesLanded: 0,
    chainBlasts: 0,
    shotsFired: 0,
    shotsHit: 0,
    shotsMissed: 0,
    shotsGrazed: 0,
    enemiesDefeated: 0,
    score: 0,
  };
  state.enemyIntents = computeEnemyIntents(state);
  activateUnit(state.turnOrder[0], false);
  syncAllUi();
}

function getActiveUnit() {
  return state.units.find((u) => u.id === state.activeUnitId && u.alive) ?? null;
}

function activateUnit(unitId, playAudio = true) {
  state.activeUnitId = unitId;
  state.moveUndoSnapshot = null;
  const unit = getActiveUnit();
  if (!unit) return;

  unit.hasMoved = false;
  unit.hasActed = false;
  const startEvents = processTurnStartEffects(state, unit);
  emitCombatEvents(startEvents);

  if (!unit.alive) {
    if (handleOutcomeCheck()) return;
    advanceToNextTurn();
    return;
  }

  const availableSkill = unit.skills.find((s) => !(unit.cooldowns[s.id] > 0)) ?? unit.skills[0];
  state.selectedSkill = unit.faction === 'player' ? availableSkill : null;
  recomputeActiveOverlays();
  if (playAudio) playTurnChime(unit.faction === 'player');
  syncAllUi();

  if (unit.faction === 'enemy' && state.screen === 'battle' && !shotParam) {
    runEnemyTurn(unit);
  }
}

function recomputeActiveOverlays() {
  const unit = getActiveUnit();
  if (!unit || unit.faction !== 'player' || state.aiBusy || state.screen !== 'battle') {
    state.reachableMoves = new Map();
    state.attackTargets = null;
    state.enemyIntents = computeEnemyIntents(state);
    return;
  }
  const relicMods = getRelicModifiers(state.equippedRelics);
  const moveBonus = state.turnNumber === 1 ? relicMods.turnOneMoveBonus : 0;
  state.reachableMoves = computeReachableMoves(state.grid, state.units, unit, moveBonus);
  state.attackTargets = state.selectedSkill && !unit.hasActed
    ? computeAttackTargets(state.grid, state.units, unit, state.selectedSkill)
    : null;
  state.enemyIntents = computeEnemyIntents(state);
  updateHoverState();
}

function updateHoverState() {
  const active = getActiveUnit();
  if (!state.hoverTile || state.screen !== 'battle') {
    state.hoverUnit = null;
    state.hoverPreview = null;
    return;
  }
  const { col, row } = state.hoverTile;
  state.hoverUnit = getUnitAt(state.units, col, row);
  const key = tileKey(col, row);
  if (
    active &&
    active.faction === 'player' &&
    state.selectedSkill &&
    state.attackTargets &&
    state.attackTargets.targetableTiles.has(key)
  ) {
    state.hoverPreview = computeCombatPreview(state, active, state.selectedSkill, col, row);
  } else {
    state.hoverPreview = null;
  }
}

function emitCombatEvents(events, sticky = false) {
  const perTileCount = new Map();
  for (const ev of events) {
    const key = tileKey(ev.col, ev.row);
    const idx = perTileCount.get(key) ?? 0;
    perTileCount.set(key, idx + 1);
    state.callouts.push({
      col: ev.col,
      row: ev.row,
      text: ev.text,
      color: ev.color,
      offsetY: idx * 23,
      life: 1.5,
      maxLife: 1.5,
      sticky,
    });
  }
}

function addSkillVfx(attacker, skill, targetCol, targetRow, detonatedKegs = [], sticky = false) {
  const life = sticky ? 999 : 0.36;
  if (skill.id === 'voltaic-shot' || skill.id === 'arc-piercer' || skill.id === 'overcharge-rail') {
    state.vfx.push({
      kind: 'beam',
      fromCol: attacker.col,
      fromRow: attacker.row,
      toCol: targetCol,
      toRow: targetRow,
      color: '#6ce2ff',
      width: 4,
      life,
    });
  } else if (skill.id === 'cinder-flask' || skill.id === 'concussive-mortar' || skill.id === 'smelter-vent') {
    state.vfx.push({ kind: 'ring', col: targetCol, row: targetRow, color: '#ff9638', radius: 46, life });
  } else {
    state.vfx.push({ kind: 'ring', col: targetCol, row: targetRow, color: '#ffd166', radius: 36, life });
  }
  for (const keg of detonatedKegs) {
    state.vfx.push({ kind: 'ring', col: keg.col, row: keg.row, color: '#ff7b29', radius: 52, life: sticky ? 999 : 0.48 });
  }
}

function playSkillSound(skill, events, detonatedKegs = []) {
  if (skill.id === 'bulwark-bash' || skill.id === 'piston-slam') playShieldBash();
  else if (skill.kind === 'ranged' && (skill.id === 'cinder-flask' || skill.id === 'concussive-mortar')) playEmberFlask();
  else if (skill.kind === 'ranged') playVoltShot();
  else playImpactHit();

  if (detonatedKegs.length > 0) playKegBlast();
  if (events.some((e) => e.type === 'boss-phase')) playBossOverheat();
  if (events.some((e) => e.type === 'miss')) playCoverMiss();
  if (events.some((e) => e.type === 'burn')) playBurnSizzle();
  if (events.some((e) => e.type === 'chasm')) playCliffFall();
}

function handleOutcomeCheck() {
  const outcome = checkBattleOutcome(state.units);
  if (outcome === 'ongoing') return false;
  state.screen = outcome;
  state.hoverTile = null;
  state.hoverPreview = null;
  state.moveUndoSnapshot = null;
  if (outcome === 'victory') {
    if (!state.clearedStages.includes(state.stage.id)) {
      state.clearedStages.push(state.stage.id);
      state.campaignScore += state.stats.score + state.stage.rewardBonus;
    }
    const nextStage = CAMPAIGN_STAGES.find((s) => s.number === state.stage.number + 1);
    if (nextStage && !state.unlockedStages.includes(nextStage.id)) {
      state.unlockedStages.push(nextStage.id);
    }
    playVictoryFanfare();
  }
  syncAllUi();
  return true;
}

function advanceToNextTurn() {
  const living = buildTurnOrder(state.units);
  if (living.length === 0) return;

  const prevOrder = state.turnOrder;
  const prevIdx = prevOrder.indexOf(state.activeUnitId);
  let nextId = null;

  for (let i = prevIdx + 1; i < prevOrder.length; i++) {
    if (living.includes(prevOrder[i])) {
      nextId = prevOrder[i];
      break;
    }
  }

  if (!nextId) {
    const { events, eruptedTiles } = resolveRoundEruptions(state);
    if (eruptedTiles.length > 0) {
      for (const et of eruptedTiles) {
        state.vfx.push({ kind: 'ring', col: et.col, row: et.row, color: '#ff6f38', radius: 44, life: 0.45 });
      }
      playKegBlast();
    }
    if (events.length > 0) {
      emitCombatEvents(events);
      state.combatFeed = `Smelter Eruption: ${events.map((e) => e.text).join(' • ')}`;
      if (handleOutcomeCheck()) return;
    }

    state.turnNumber += 1;
    state.stats.turnsTaken = state.turnNumber;
    const afterRoundLiving = buildTurnOrder(state.units);
    if (afterRoundLiving.length === 0) return;
    state.turnOrder = afterRoundLiving;
    nextId = afterRoundLiving[0];
  } else {
    state.turnOrder = living;
  }

  activateUnit(nextId, true);
}

function undoLastMove() {
  const active = getActiveUnit();
  const snap = state.moveUndoSnapshot;
  if (!active || !snap || snap.unitId !== active.id || active.hasActed || state.aiBusy || state.screen !== 'battle') {
    return false;
  }
  active.col = snap.col;
  active.row = snap.row;
  active.facing = snap.facing;
  active.hp = snap.hp;
  active.burnTurns = snap.burnTurns;
  active.hasMoved = false;
  state.stats = { ...snap.stats };
  state.moveUndoSnapshot = null;
  state.combatFeed = `${active.name} rewound move [Undo].`;
  playMoveStep();
  recomputeActiveOverlays();
  syncAllUi();
  return true;
}

async function runEnemyTurn(enemy) {
  state.aiBusy = true;
  recomputeActiveOverlays();
  syncAllUi();

  await sleep(360);
  if (state.screen !== 'battle' || !enemy.alive) {
    state.aiBusy = false;
    return;
  }

  const plan = chooseEnemyAction(state, enemy);
  if (plan && (plan.moveCol !== enemy.col || plan.moveRow !== enemy.row)) {
    enemy.facing = plan.moveCol === enemy.col ? enemy.facing : Math.sign(plan.moveCol - enemy.col);
    enemy.col = plan.moveCol;
    enemy.row = plan.moveRow;
    enemy.hasMoved = true;
    playMoveStep();
    const hazardEvents = [];
    applyTileEntryHazard(state, enemy, hazardEvents);
    emitCombatEvents(hazardEvents);
    syncAllUi();
    if (handleOutcomeCheck()) {
      state.aiBusy = false;
      return;
    }
    await sleep(320);
  }

  if (enemy.alive && plan?.skill && plan.targetCol !== null) {
    const { events, detonatedKegs } = resolveSkillAction(state, enemy, plan.skill, plan.targetCol, plan.targetRow, state.rng);
    state.combatFeed = `${enemy.name} used ${plan.skill.name}: ${events.map((e) => e.text).join(' • ') || 'Resolved'}`;
    addSkillVfx(enemy, plan.skill, plan.targetCol, plan.targetRow, detonatedKegs);
    emitCombatEvents(events);
    playSkillSound(plan.skill, events, detonatedKegs);
    syncAllUi();
    if (handleOutcomeCheck()) {
      state.aiBusy = false;
      return;
    }
    await sleep(420);
  }

  state.aiBusy = false;
  advanceToNextTurn();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function syncAllUi() {
  state.activeUnit = getActiveUnit();
  state.muted = isMuted();
  renderHud(hudRefs, state);
  renderPreviewCard(previewCardEl, state, canvas.width, canvas.height);
}

function handleCanvasPointerMove(evt) {
  if (state.screen !== 'battle' || state.aiBusy) return;
  const rect = canvas.getBoundingClientRect();
  const px = ((evt.clientX - rect.left) / rect.width) * canvas.width;
  const py = ((evt.clientY - rect.top) / rect.height) * canvas.height;
  const tile = screenToTile(px, py, getBoardMetrics(canvas.width, canvas.height));
  const changed = tile?.col !== state.hoverTile?.col || tile?.row !== state.hoverTile?.row;
  if (!changed) return;
  state.hoverTile = tile;
  updateHoverState();
  renderPreviewCard(previewCardEl, state, canvas.width, canvas.height);
}

function handleCanvasClick(evt) {
  if (state.screen !== 'battle' || state.aiBusy) return;
  const active = getActiveUnit();
  if (!active || active.faction !== 'player') return;

  const rect = canvas.getBoundingClientRect();
  const px = ((evt.clientX - rect.left) / rect.width) * canvas.width;
  const py = ((evt.clientY - rect.top) / rect.height) * canvas.height;
  const tile = screenToTile(px, py, getBoardMetrics(canvas.width, canvas.height));
  if (!tile) return;

  const key = tileKey(tile.col, tile.row);

  if (state.selectedSkill && !active.hasActed && state.attackTargets?.targetableTiles.has(key)) {
    state.moveUndoSnapshot = null;
    const { events, detonatedKegs } = resolveSkillAction(state, active, state.selectedSkill, tile.col, tile.row, state.rng);
    state.combatFeed = `${active.name} → ${state.selectedSkill.name}: ${events.map((e) => e.text).join(' • ') || 'Resolved'}`;
    addSkillVfx(active, state.selectedSkill, tile.col, tile.row, detonatedKegs);
    emitCombatEvents(events);
    playSkillSound(state.selectedSkill, events, detonatedKegs);
    recomputeActiveOverlays();
    syncAllUi();
    if (!handleOutcomeCheck() && active.hasMoved && active.hasActed) {
      setTimeout(() => {
        if (state.screen === 'battle' && state.activeUnitId === active.id) advanceToNextTurn();
      }, 450);
    }
    return;
  }

  if (!active.hasMoved && state.reachableMoves.has(key)) {
    state.moveUndoSnapshot = {
      unitId: active.id,
      col: active.col,
      row: active.row,
      facing: active.facing,
      hp: active.hp,
      burnTurns: active.burnTurns,
      stats: { ...state.stats },
    };
    active.facing = tile.col === active.col ? active.facing : Math.sign(tile.col - active.col);
    active.col = tile.col;
    active.row = tile.row;
    active.hasMoved = true;
    state.combatFeed = `${active.name} moved to (${tile.col + 1},${tile.row + 1}) — [Z] to Undo before attacking.`;
    playMoveStep();
    const hazardEvents = [];
    applyTileEntryHazard(state, active, hazardEvents);
    emitCombatEvents(hazardEvents);
    recomputeActiveOverlays();
    syncAllUi();
    if (!handleOutcomeCheck() && !active.alive) {
      advanceToNextTurn();
    }
  }
}

function wireEvents() {
  canvas.addEventListener('mousemove', handleCanvasPointerMove);
  canvas.addEventListener('click', handleCanvasClick);
  canvas.addEventListener('contextmenu', (evt) => {
    evt.preventDefault();
    if (state.screen === 'battle') {
      state.hoverTile = null;
      updateHoverState();
      syncAllUi();
    }
  });

  document.addEventListener('click', (evt) => {
    const btn = evt.target.closest('button');
    if (!btn) return;
    const action = btn.dataset.action;
    const skillId = btn.dataset.skillId;
    const deployStage = btn.dataset.deployStage;
    const relicId = btn.dataset.relicId;
    const difficulty = btn.dataset.difficulty;

    if (action === 'campaign') {
      state.screen = state.screen === 'campaign' ? 'battle' : 'campaign';
      syncAllUi();
    } else if (action === 'restart') {
      startStage(state.stage.id, { screen: 'battle' });
    } else if (action === 'mute') {
      toggleMute();
      syncAllUi();
    } else if (action === 'undo-move') {
      undoLastMove();
    } else if (action === 'end-turn') {
      const active = getActiveUnit();
      if (active && active.faction === 'player' && !state.aiBusy) advanceToNextTurn();
    } else if (skillId) {
      const active = getActiveUnit();
      const found = active?.skills.find((s) => s.id === skillId);
      if (found && !active.hasActed && !(active.cooldowns[found.id] > 0)) {
        state.selectedSkill = found;
        recomputeActiveOverlays();
        syncAllUi();
      }
    } else if (deployStage) {
      startStage(deployStage, { screen: 'battle' });
    } else if (relicId) {
      const idx = state.equippedRelics.indexOf(relicId);
      if (idx !== -1) {
        state.equippedRelics.splice(idx, 1);
      } else {
        if (state.equippedRelics.length >= 2) state.equippedRelics.shift();
        state.equippedRelics.push(relicId);
      }
      syncAllUi();
    } else if (difficulty) {
      state.difficulty = difficulty;
      syncAllUi();
    }
  });

  window.addEventListener('keydown', (evt) => {
    if (evt.key === '1' || evt.key === '2' || evt.key === '3') {
      const active = getActiveUnit();
      const skill = active?.skills[Number(evt.key) - 1];
      if (skill && !active.hasActed && !(active.cooldowns[skill.id] > 0)) {
        state.selectedSkill = skill;
        recomputeActiveOverlays();
        syncAllUi();
      }
    } else if (evt.key.toLowerCase() === 'z') {
      undoLastMove();
    } else if (evt.key === ' ' || evt.key === 'Enter') {
      if (state.screen === 'battle' && !state.aiBusy) {
        const active = getActiveUnit();
        if (active?.faction === 'player') {
          evt.preventDefault();
          advanceToNextTurn();
        }
      }
    } else if (evt.key === 'Tab') {
      evt.preventDefault();
      state.screen = state.screen === 'campaign' ? 'battle' : 'campaign';
      syncAllUi();
    } else if (evt.key.toLowerCase() === 'r') {
      startStage(state.stage.id, { screen: 'battle' });
    } else if (evt.key.toLowerCase() === 'm') {
      toggleMute();
      syncAllUi();
    } else if (evt.key === 'Escape' && state.screen === 'campaign') {
      state.screen = 'battle';
      syncAllUi();
    }
  });
}

function applyShotStage(shot) {
  if (shot === 'combat-preview') {
    // Shot 1 (Cover): Signature twist immediately legible — Marksman High Ground Overcharge Push into KEG 16
    state.equippedRelics = ['sunstone-lens', 'alchemical-fuse'];
    state.difficulty = 'standard';
    startStage('stage-1', { screen: 'battle' });
    state.turnNumber = 2;
    state.stats.turnsTaken = 2;
    const warden = state.units.find((u) => u.classId === 'warden');
    const marksman = state.units.find((u) => u.classId === 'marksman');
    const alchemist = state.units.find((u) => u.classId === 'alchemist');
    const raiderA = state.units.find((u) => u.id === 'enemy-raider-0');
    const raiderB = state.units.find((u) => u.id === 'enemy-raider-1');
    const arbalest = state.units.find((u) => u.classId === 'arbalest');

    warden.col = 3; warden.row = 3; warden.hp = 56; warden.shieldTurns = 1;
    marksman.col = 1; marksman.row = 1; marksman.hp = 48;
    alchemist.col = 1; alchemist.row = 4; alchemist.hp = 46;
    raiderA.col = 4; raiderA.row = 3; raiderA.hp = 44; raiderA.burnTurns = 2;
    raiderB.col = 5; raiderB.row = 4; raiderB.hp = 46;
    arbalest.col = 7; arbalest.row = 3; arbalest.hp = 30;

    state.activeUnitId = marksman.id;
    state.selectedSkill = marksman.skills[2]; // Overcharge (Push 1) -> pushes flanked Raider into (5,3) KEG 16!
    state.combatFeed = 'Flanked Iron Raider aligns with KEG 16 — Overcharge push triggers 3x3 blast onto 2 hostiles.';
    recomputeActiveOverlays();
    state.hoverTile = { col: 4, row: 3 };
    updateHoverState();
    syncAllUi();
  } else if (shot === 'tactics-combo') {
    // Shot 2: Stage 6 Boss Citadel — Warden Shield Push into Twin Cinder Keg Chain Blast -> Boss Phase 2 Overheat + Eruptions!
    state.equippedRelics = ['sunstone-lens', 'bellows-gauntlet'];
    state.difficulty = 'standard';
    startStage('stage-6', { screen: 'battle' });
    state.turnNumber = 3;
    state.stats.turnsTaken = 3;
    const warden = state.units.find((u) => u.classId === 'warden');
    const marksman = state.units.find((u) => u.classId === 'marksman');
    const alchemist = state.units.find((u) => u.classId === 'alchemist');
    const juggernaut = state.units.find((u) => u.isBoss);
    const guard = state.units.find((u) => u.classId === 'raider');
    const arbalest = state.units.find((u) => u.classId === 'arbalest');

    warden.col = 2; warden.row = 1; warden.hp = 60; warden.shieldTurns = 1;
    marksman.col = 0; marksman.row = 2; marksman.hp = 48;
    alchemist.col = 1; alchemist.row = 5; alchemist.hp = 52;
    juggernaut.col = 5; juggernaut.row = 2; juggernaut.hp = 64;
    guard.col = 3; guard.row = 1; guard.hp = 38;
    arbalest.col = 7; arbalest.row = 0; arbalest.hp = 32;

    state.enemyIntents = computeEnemyIntents(state);
    state.activeUnitId = warden.id;
    const bash = warden.skills[1]; // Bulwark Bash pushes Crucible Guard into (4,1) Cinder Keg -> chains (4,2) -> Boss P2!
    const { events, detonatedKegs } = resolveSkillAction(state, warden, bash, guard.col, guard.row, createRng(19), 'hit');
    addSkillVfx(warden, bash, guard.col, guard.row, detonatedKegs, true);
    state.vfx.push({ kind: 'push', fromCol: 3, fromRow: 1, toCol: 4, toRow: 1, life: 999 });
    emitCombatEvents(events, true);

    emitCombatEvents([
      { type: 'miss', col: marksman.col, row: marksman.row, text: 'MISSED (COVER)', color: '#d4dce6' },
    ], true);

    state.combatFeed = 'Bulwark Bash → CHAIN BLAST x2! Furnace Juggernaut entered PHASE 2: OVERHEAT (ERUPT 1T armed).';
    state.selectedSkill = warden.skills[0];
    state.hoverTile = null;
    recomputeActiveOverlays();
    syncAllUi();
  } else if (shot === 'campaign-map') {
    state.equippedRelics = ['sunstone-lens', 'bellows-gauntlet'];
    state.difficulty = 'standard';
    startStage('stage-6', { screen: 'campaign' });
    state.clearedStages = ['stage-1', 'stage-2', 'stage-3', 'stage-4', 'stage-5'];
    state.unlockedStages = ['stage-1', 'stage-2', 'stage-3', 'stage-4', 'stage-5', 'stage-6'];
    state.campaignScore = 2460;
    syncAllUi();
  } else if (shot === 'victory') {
    state.equippedRelics = ['sunstone-lens', 'bellows-gauntlet'];
    state.difficulty = 'standard';
    startStage('stage-6', { screen: 'battle' });
    state.turnNumber = 6;
    state.stats = {
      turnsTaken: 6,
      damageDealt: 248,
      hazardDamage: 88,
      pushesLanded: 3,
      chainBlasts: 2,
      shotsFired: 9,
      shotsHit: 8,
      shotsMissed: 1,
      shotsGrazed: 0,
      enemiesDefeated: 3,
      score: 0,
    };
    const warden = state.units.find((u) => u.classId === 'warden');
    const marksman = state.units.find((u) => u.classId === 'marksman');
    const alchemist = state.units.find((u) => u.classId === 'alchemist');
    warden.hp = 42;
    marksman.hp = 36;
    alchemist.hp = 44;
    for (const u of state.units) {
      if (u.faction === 'enemy') {
        u.hp = 0;
        u.alive = false;
      }
    }
    state.stats.score = computeExpeditionScore(state.stats, state.units, state.stage);
    state.screen = 'victory';
    syncAllUi();
  } else if (shot === 'worst') {
    state.equippedRelics = ['voltaic-capacitor', 'alchemical-fuse'];
    state.difficulty = 'ironclad';
    startStage('stage-6', { screen: 'battle' });
    state.turnNumber = 42;
    state.stats.turnsTaken = 42;
    const marksman = state.units.find((u) => u.classId === 'marksman');
    marksman.col = 8;
    marksman.row = 0;
    marksman.hp = 1284;
    marksman.maxHp = 1284;
    marksman.burnTurns = 9;
    marksman.shieldTurns = 4;
    const jugg = state.units.find((u) => u.isBoss);
    jugg.col = 7;
    jugg.row = 0;
    jugg.hp = 9999;
    jugg.maxHp = 9999;
    jugg.phaseTwo = true;
    state.activeUnitId = marksman.id;
    state.selectedSkill = marksman.skills[0];
    state.combatFeed = 'Stress-test feed: Volt Marksman engaged Phase 2 Furnace Juggernaut with 1284 HP and extreme stacks.';
    recomputeActiveOverlays();
    state.hoverTile = { col: 7, row: 0 };
    updateHoverState();
    syncAllUi();
  }
}

let lastTime = performance.now();
let clock = 0;

function tick(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  clock += dt;

  for (let i = state.vfx.length - 1; i >= 0; i--) {
    state.vfx[i].life -= dt;
    if (state.vfx[i].life <= 0) state.vfx.splice(i, 1);
  }
  for (let i = state.callouts.length - 1; i >= 0; i--) {
    if (state.callouts[i].sticky) continue;
    state.callouts[i].life -= dt;
    state.callouts[i].offsetY += dt * 16;
    if (state.callouts[i].life <= 0) state.callouts.splice(i, 1);
  }

  renderBattlefield(ctx, canvas.width, canvas.height, state, assets, clock);
  requestAnimationFrame(tick);
}

async function boot() {
  await preloadAssets();
  wireEvents();
  if (shotParam) {
    applyShotStage(shotParam);
  } else {
    startStage('stage-1', { screen: 'battle' });
  }
  renderBattlefield(ctx, canvas.width, canvas.height, state, assets, 0.4);
  window.__CINDER_READY = true;
  requestAnimationFrame(tick);
}

boot();
