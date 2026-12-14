// Automated mathematical consistency & rules verification for Cinder & Brass v4 engine modules.

import assert from 'node:assert/strict';
import {
  CAMPAIGN_STAGES,
  createBoardGrid,
  ERUPTION_BASE_DAMAGE,
  getStageById,
  getTileMeta,
  telegraphSmelterEruptions,
} from '../game/engine/terrain.js';
import { createUnitInstance } from '../game/engine/units.js';
import { getRelicModifiers, RELIC_CATALOG } from '../game/engine/relics.js';
import {
  computeAttackTargets,
  computeKegChain,
  computePushOutcome,
  computeReachableMoves,
  hasCoverProtection,
  isFlankingTarget,
} from '../game/engine/grid.js';
import {
  computeCombatPreview,
  computeExpeditionScore,
  createRng,
  getScoreBreakdown,
  processTurnStartEffects,
  resolveRoundEruptions,
  resolveSkillAction,
} from '../game/engine/combat.js';
import { computeEnemyIntents } from '../game/engine/ai.js';

function makeState(stageId = 'stage-1', relics = []) {
  const stage = getStageById(stageId);
  return {
    stage,
    equippedRelics: relics,
    enemyIntents: {},
    grid: createBoardGrid(stage),
    rng: createRng(42),
    units: [
      ...stage.playerSpawns.map((s, idx) => createUnitInstance(s, `ally-${idx}`)),
      ...stage.enemySpawns.map((s, idx) => createUnitInstance(s, `enemy-${idx}`)),
    ],
    stats: {
      turnsTaken: 2,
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
  };
}

// 1. Validate all 6 stages & 8 relics geometry/spawns
assert.equal(CAMPAIGN_STAGES.length, 6, 'Expected 6 campaign stages');
assert.equal(RELIC_CATALOG.length, 8, 'Expected 8 Brass Relics');
for (const st of CAMPAIGN_STAGES) {
  assert.equal(st.layout.length, 6, `${st.id} must have 6 rows`);
  for (const row of st.layout) assert.equal(row.length, 9, `${st.id} rows must be 9 cols`);
  const g = createBoardGrid(st);
  for (const sp of [...st.playerSpawns, ...st.enemySpawns]) {
    assert.ok(getTileMeta(g[sp.row][sp.col].terrain).passable, `${st.id} spawn (${sp.col},${sp.row}) must be passable`);
  }
}

// 2. High Ground, Sunstone Lens, Stone Cover & Voltaic Capacitor (-10% Cover Hit penalty negation +12% Crit DMG)
{
  const state = makeState('stage-1', ['sunstone-lens', 'voltaic-capacitor']);
  const marksman = state.units.find((u) => u.classId === 'marksman');
  const arbalest = state.units.find((u) => u.classId === 'arbalest');
  marksman.col = 1; marksman.row = 0; // High Ground
  arbalest.col = 5; arbalest.row = 0; // Behind Stone Cover at (4,0)

  const shot = marksman.skills[0];
  const targets = computeAttackTargets(state.grid, state.units, marksman, shot);
  assert.equal(targets.maxRange, 5, 'High Ground grants +1 range');
  assert.ok(hasCoverProtection(state.grid, marksman, arbalest, shot));

  const preview = computeCombatPreview(state, marksman, shot, 5, 0);
  // Cover hit penalty (-15) mitigated by Voltaic Capacitor (+10) -> 90 - 5 = 85% HIT
  assert.equal(preview.directMinDmg, 14);
  assert.equal(preview.directMaxDmg, 18);
  assert.equal(preview.hitChance, 85);
  assert.equal(preview.critChance, 30);

  const { events } = resolveSkillAction(state, marksman, shot, 5, 0, createRng(1), 'miss');
  assert.ok(events.some((e) => e.text === 'MISSED (COVER)'));
}

// 3. Flanking + Flank Compass (+10% Extra Flank DMG & +1 Move on Turn 1)
{
  const state = makeState('stage-1', ['flank-compass']);
  const marksman = state.units.find((u) => u.classId === 'marksman');
  const warden = state.units.find((u) => u.classId === 'warden');
  const raider = state.units.find((u) => u.classId === 'raider');
  marksman.col = 2; marksman.row = 2;
  warden.col = 5; warden.row = 2;
  raider.col = 6; raider.row = 2;

  const mods = getRelicModifiers(state.equippedRelics);
  const moves = computeReachableMoves(state.grid, state.units, warden, mods.turnOneMoveBonus);
  assert.ok(moves.has('2,5') === false && moves.has('2,1'), 'Move computation valid');
  assert.ok(isFlankingTarget(state.units, marksman, raider));

  const preview = computeCombatPreview(state, marksman, marksman.skills[0], 6, 2);
  assert.equal(preview.directMinDmg, Math.round(14 * 1.25));
  assert.equal(preview.hitChance, 100);
  assert.ok(preview.modifiers.some((m) => m.label === '+25% Flank'));
}

// 4. Twin Cinder Keg Chain Detonation, Boss Phase 2 Overheat, Furnace Siphon, & Alchemical Fuse
{
  const state = makeState('stage-6', ['bellows-gauntlet', 'alchemical-fuse', 'furnace-siphon']);
  const warden = state.units.find((u) => u.classId === 'warden');
  const jugg = state.units.find((u) => u.isBoss);
  const guard = state.units.find((u) => u.classId === 'raider');

  warden.col = 2; warden.row = 1; warden.hp = 55;
  guard.col = 3; guard.row = 1; guard.hp = 38;
  jugg.col = 5; jugg.row = 2; jugg.hp = 64;

  state.enemyIntents = computeEnemyIntents(state);
  const kc = computeKegChain(state.grid, [{ col: 4, row: 1 }]);
  assert.equal(kc.kegs.length, 2, 'Twin kegs (4,1) & (4,2) must chain');

  const bash = warden.skills[1];
  const prev = computeCombatPreview(state, warden, bash, guard.col, guard.row);
  assert.equal(prev.kegChain.kegs.length, 2);
  assert.ok(prev.modifiers.some((m) => m.label === 'CHAIN x2!'));

  const { events, detonatedKegs } = resolveSkillAction(state, warden, bash, guard.col, guard.row, createRng(19), 'hit');
  assert.equal(detonatedKegs.length, 2);
  assert.equal(state.stats.chainBlasts, 2);
  assert.equal(state.grid[1][4].terrain, 'ember', 'Detonated keg turns into Ember');
  assert.equal(state.grid[2][4].terrain, 'ember', 'Chained keg turns into Ember');
  assert.ok(!guard.alive, 'Crucible Guard defeated by twin keg chain');
  assert.equal(warden.hp, 60, 'Furnace Siphon heals +5 HP on hazard/keg kill');
  assert.equal(jugg.phaseTwo, true, 'Juggernaut below 50% HP enters Phase 2 Overheat');
  assert.ok(events.some((e) => e.text === 'INTENT BROKEN!'));
  assert.ok(events.some((e) => e.text === 'PHASE 2: OVERHEAT!'));
}

// 5. Direct shot onto Cinder Keg + Smelter Eruption round resolution
{
  const state = makeState('stage-4', ['bellows-gauntlet']);
  const marksman = state.units.find((u) => u.classId === 'marksman');
  const raider = state.units.find((u) => u.classId === 'raider');
  marksman.col = 1; marksman.row = 1;
  raider.col = 5; raider.row = 1; // Adjacent to (4,1) Keg in stage-4!

  const { detonatedKegs } = resolveSkillAction(state, marksman, marksman.skills[0], 4, 1, createRng(3));
  assert.equal(detonatedKegs.length, 1);
  assert.equal(state.stats.shotsFired, 1);
  assert.equal(state.stats.shotsHit, 1);
  assert.equal(raider.burnTurns, 2);

  // Telegraph & detonate Smelter Eruption at round rollover
  state.grid[1][5].erupting = true;
  const prevHp = raider.hp;
  const { events: erEvents } = resolveRoundEruptions(state);
  assert.equal(state.grid[1][5].erupting, false);
  assert.equal(prevHp - raider.hp, ERUPTION_BASE_DAMAGE + 4);
  assert.ok(erEvents.some((e) => e.text === `ERUPTION! -${ERUPTION_BASE_DAMAGE + 4}`));
  const armed = state.grid.flat().filter((t) => t.erupting).length;
  assert.equal(armed, 2, 'Stage 4 re-arms 2 Smelter Eruptions each round');
}

// 6. Verify v4.1 Expedition Score & getScoreBreakdown reconciliation
{
  const state = makeState('stage-6');
  state.stats.turnsTaken = 6;
  state.stats.damageDealt = 248;
  state.stats.hazardDamage = 88;
  state.stats.pushesLanded = 3;
  state.stats.chainBlasts = 2;
  state.stats.enemiesDefeated = 3;
  const expected = 3 * 100 + 3 * 45 + 2 * 60 + 88 * 2 + 248 + 3 * 80 + 120;
  const breakdown = getScoreBreakdown(state.stats, state.units, state.stage);
  assert.equal(breakdown.items.reduce((s, i) => s + i.value, 0), breakdown.total);
  assert.equal(computeExpeditionScore(state.stats, state.units, state.stage), expected);
}

console.log('verify-math: all v4 tactical math, 6 stages, 8 relics, keg chains, Boss P2, eruptions & score invariants passed.');
