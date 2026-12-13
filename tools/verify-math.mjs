// Automated mathematical consistency & rules verification for Cinder & Brass engine modules.

import assert from 'node:assert/strict';
import { createBoardGrid, getStageById } from '../game/engine/terrain.js';
import { createUnitInstance } from '../game/engine/units.js';
import { computeAttackTargets, computePushOutcome, hasCoverProtection } from '../game/engine/grid.js';
import {
  computeCombatPreview,
  computeExpeditionScore,
  createRng,
  resolveSkillAction,
} from '../game/engine/combat.js';

function makeState(stageId = 'stage-1') {
  const stage = getStageById(stageId);
  return {
    stage,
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

// 1. Verify High Ground grants +1 range & +20% DMG, and Stone Cover applies -30% DMG & -15% HIT
{
  const state = makeState('stage-1');
  const marksman = state.units.find((u) => u.classId === 'marksman');
  const arbalest = state.units.find((u) => u.classId === 'arbalest');
  marksman.col = 1; marksman.row = 0; // High Ground ('H')
  arbalest.col = 5; arbalest.row = 0; // Directly behind Stone Cover at (4,0)

  const shot = marksman.skills[0]; // Voltaic Shot (range 2..4, 14..18 DMG, 90% hit)
  const targets = computeAttackTargets(state.grid, state.units, marksman, shot);
  assert.equal(targets.maxRange, 5, 'High Ground should increase range by +1');
  assert.equal(targets.highGroundBonus, true);
  assert.ok(hasCoverProtection(state.grid, marksman, arbalest, shot), 'Cover at (4,0) should protect (5,0)');

  const preview = computeCombatPreview(state, marksman, shot, 5, 0);
  // Net DMG multiplier = 1 + 0.2 (High Ground) - 0.3 (Cover) = 0.9
  assert.equal(preview.directMinDmg, Math.round(14 * 0.9));
  assert.equal(preview.directMaxDmg, Math.round(18 * 0.9));
  assert.equal(preview.hitChance, 90 - 15);
  assert.ok(preview.modifiers.some((m) => m.label === '+20% High Ground'));
  assert.ok(preview.modifiers.some((m) => m.label === '-30% Cover'));

  // Forced miss in cover must report MISSED (COVER) and increment shotsMissed
  const { events } = resolveSkillAction(state, marksman, shot, 5, 0, createRng(1), 'miss');
  assert.equal(state.stats.shotsFired, 1);
  assert.equal(state.stats.shotsMissed, 1);
  assert.ok(events.some((e) => e.text === 'MISSED (COVER)'));
}

// 2. Verify Push into Ember deals 8 Burn DMG + applies Burning, and Push into Chasm deals 24 Fall DMG
{
  const state = makeState('stage-2');
  const warden = state.units.find((u) => u.classId === 'warden');
  const raider = state.units.find((u) => u.classId === 'raider');
  warden.col = 2; warden.row = 1;
  raider.col = 3; raider.row = 1; // East push goes to (4,1) Ember in Stage 2

  const pushEmber = computePushOutcome(state.grid, state.units, warden.col, warden.row, raider, 1);
  assert.equal(pushEmber.effect, 'ember');
  assert.equal(pushEmber.hazardDamage, 8);

  const bash = warden.skills[1];
  const prevHp = raider.hp;
  const { events } = resolveSkillAction(state, warden, bash, 3, 1, createRng(7), 'hit');
  assert.equal(raider.col, 4);
  assert.equal(raider.row, 1);
  assert.equal(raider.burnTurns, 2);
  assert.equal(state.stats.pushesLanded, 1);
  assert.equal(state.stats.hazardDamage, 8);
  assert.equal(prevHp - raider.hp, state.stats.damageDealt);
  assert.ok(events.some((e) => e.text === 'SHIELD PUSH!'));
  assert.ok(events.some((e) => e.text === 'BURN! -8'));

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

// 3. Verify Victory Score consistency with computeExpeditionScore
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
    120; // Par 7 bonus
  assert.equal(computeExpeditionScore(state.stats, state.units, state.stage), expected);
}

console.log('verify-math: all tactical math, cover, hazard, and score invariants passed.');
