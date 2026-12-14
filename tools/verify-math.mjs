// Automated mathematical consistency & rules verification for Cinder & Brass v3 engine modules.

import assert from 'node:assert/strict';
import { createBoardGrid, getStageById } from '../game/engine/terrain.js';
import { createUnitInstance } from '../game/engine/units.js';
import { computeAttackTargets, computePushOutcome, hasCoverProtection, isFlankingTarget } from '../game/engine/grid.js';
import {
  computeCombatPreview,
  computeExpeditionScore,
  createRng,
  processTurnStartEffects,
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
    units: [
      ...stage.playerSpawns.map((s, idx) => createUnitInstance(s, `ally-${idx}`)),
      ...stage.enemySpawns.map((s, idx) => createUnitInstance(s, `enemy-${idx}`)),
    ],
    stats: {
      turnsTaken: 2,
      damageDealt: 0,
      hazardDamage: 0,
      pushesLanded: 0,
      shotsFired: 0,
      shotsHit: 0,
      shotsMissed: 0,
      shotsGrazed: 0,
      enemiesDefeated: 0,
      score: 0,
    },
  };
}

// 1. Verify High Ground (+20% DMG, +1 RNG), Sunstone Lens (+10% High DMG), and Stone Cover (-30% DMG, -15% HIT)
{
  const state = makeState('stage-1', ['sunstone-lens']);
  const marksman = state.units.find((u) => u.classId === 'marksman');
  const arbalest = state.units.find((u) => u.classId === 'arbalest');
  marksman.col = 1; marksman.row = 0; // High Ground ('H')
  arbalest.col = 5; arbalest.row = 0; // Behind Stone Cover at (4,0)

  const shot = marksman.skills[0];
  const targets = computeAttackTargets(state.grid, state.units, marksman, shot);
  assert.equal(targets.maxRange, 5, 'High Ground should increase range by +1');
  assert.ok(hasCoverProtection(state.grid, marksman, arbalest, shot));

  const preview = computeCombatPreview(state, marksman, shot, 5, 0);
  // Net DMG multiplier = 1 + 0.2 (High Ground) + 0.1 (Sunstone Lens) - 0.3 (Cover) = 1.0
  assert.equal(preview.directMinDmg, 14);
  assert.equal(preview.directMaxDmg, 18);
  assert.equal(preview.hitChance, 90 - 15);
  assert.equal(preview.critChance, 20 + 10);
  assert.ok(preview.modifiers.some((m) => m.label === '+20% High Ground'));
  assert.ok(preview.modifiers.some((m) => m.label === '+10% Sunstone Lens'));
  assert.ok(preview.modifiers.some((m) => m.label === '-30% Cover'));

  const { events } = resolveSkillAction(state, marksman, shot, 5, 0, createRng(1), 'miss');
  assert.equal(state.stats.shotsFired, 1);
  assert.equal(state.stats.shotsMissed, 1);
  assert.ok(events.some((e) => e.text === 'MISSED (COVER)'));
}

// 2. Verify Flanking (+15% DMG, +10% HIT)
{
  const state = makeState('stage-1');
  const marksman = state.units.find((u) => u.classId === 'marksman');
  const warden = state.units.find((u) => u.classId === 'warden');
  const raider = state.units.find((u) => u.classId === 'raider');
  marksman.col = 2; marksman.row = 2;
  warden.col = 5; warden.row = 2;
  raider.col = 6; raider.row = 2; // Orthogonal to Warden -> Flanked!

  assert.ok(isFlankingTarget(state.units, marksman, raider));
  const preview = computeCombatPreview(state, marksman, marksman.skills[0], 6, 2);
  assert.equal(preview.isFlanked, true);
  assert.equal(preview.directMinDmg, Math.round(14 * 1.15));
  assert.equal(preview.hitChance, 100); // 90 + 10 = 100
  assert.ok(preview.modifiers.some((m) => m.label === '+15% Flank'));
}

// 3. Verify Bellows Gauntlet (+4 Push Hazard), Intent Breaking, Ember Burn, & Chasm Fall
{
  const state = makeState('stage-3', ['bellows-gauntlet', 'cinder-bandolier']);
  const warden = state.units.find((u) => u.classId === 'warden');
  const guard = state.units.find((u) => u.classId === 'raider');
  warden.col = 2; warden.row = 1;
  guard.col = 3; guard.row = 1; // East push hits (4,1) Ember in Stage 3

  state.enemyIntents = computeEnemyIntents(state);
  assert.ok(state.enemyIntents[guard.id], 'Guard should telegraph an intent');
  assert.equal(state.enemyIntents[guard.id].kind, 'melee');

  const pushEmber = computePushOutcome(state.grid, state.units, warden.col, warden.row, guard, 1);
  assert.equal(pushEmber.effect, 'ember');
  assert.equal(pushEmber.hazardDamage, 8);

  const bash = warden.skills[1];
  const prevHp = guard.hp;
  const { events } = resolveSkillAction(state, warden, bash, 3, 1, createRng(7), 'hit');
  assert.equal(guard.col, 4);
  assert.equal(guard.row, 1);
  assert.equal(guard.burnTurns, 2);
  assert.equal(state.stats.pushesLanded, 1);
  assert.equal(state.stats.hazardDamage, 12); // 8 Ember + 4 Bellows Gauntlet
  assert.equal(prevHp - guard.hp, state.stats.damageDealt);
  assert.ok(events.some((e) => e.text === 'INTENT BROKEN!'));
  assert.ok(events.some((e) => e.text === 'BURN! -12'));

  // Cinder Bandolier (+2 Burn DoT) on turn start
  const dotEvents = processTurnStartEffects(state, guard);
  assert.ok(dotEvents.some((e) => e.text === 'BURN! -7')); // 5 base + 2 Cinder Bandolier

  // Chasm edge push check (Stage 1 east border col 8 is 'X' chasm)
  const chasmState = makeState('stage-1');
  const w2 = chasmState.units.find((u) => u.classId === 'warden');
  const r2 = chasmState.units.find((u) => u.classId === 'raider');
  w2.col = 6; w2.row = 0;
  r2.col = 7; r2.row = 0;
  const pushChasm = computePushOutcome(chasmState.grid, chasmState.units, w2.col, w2.row, r2, 1);
  assert.equal(pushChasm.effect, 'chasm');
  assert.equal(pushChasm.hazardDamage, 24);
}

// 4. Verify Victory Score consistency with computeExpeditionScore
{
  const state = makeState('stage-3');
  state.stats.turnsTaken = 6;
  state.stats.damageDealt = 196;
  state.stats.hazardDamage = 48;
  state.stats.pushesLanded = 3;
  state.stats.enemiesDefeated = 3;
  const expected =
    3 * 100 +
    3 * 45 +
    48 * 2 +
    196 +
    3 * 80 +
    120;
  assert.equal(computeExpeditionScore(state.stats, state.units, state.stage), expected);
}

console.log('verify-math: all v3 tactical math, flanking, relics, intents, hazard, and score invariants passed.');
