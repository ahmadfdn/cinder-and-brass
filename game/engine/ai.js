// Tactical enemy AI evaluating High Ground, Cover, hazard avoidance, and push opportunities.

import { computeAttackTargets, computeReachableMoves, inBounds, manhattanDist } from './grid.js';
import { computeCombatPreview } from './combat.js';
import { getTileMeta } from './terrain.js';

export function chooseEnemyAction(state, enemy) {
  const { grid, units } = state;
  const players = units.filter((u) => u.faction === 'player' && u.alive);
  if (!enemy || !enemy.alive || players.length === 0) return null;

  const reachable = computeReachableMoves(grid, units, enemy);
  const candidatePositions = [
    { col: enemy.col, row: enemy.row, path: [], terrain: grid[enemy.row][enemy.col].terrain },
    ...Array.from(reachable.values()),
  ];

  const availableSkills = enemy.skills.filter((s) => !(enemy.cooldowns[s.id] > 0));
  let bestPlan = null;

  for (const pos of candidatePositions) {
    const tileScore = evaluateTilePosition(grid, pos, enemy, players);

    for (const skill of availableSkills) {
      const simUnit = { ...enemy, col: pos.col, row: pos.row };
      const targets = computeAttackTargets(grid, units, simUnit, skill);

      for (const key of targets.targetableTiles) {
        const [tCol, tRow] = key.split(',').map(Number);
        const preview = computeCombatPreview(state, simUnit, skill, tCol, tRow);
        if (!preview || !preview.targetUnit) continue;

        let score = tileScore + preview.expectedDmg * (preview.hitChance / 100) * 1.4;
        if (preview.isLethalLikely) score += 60;
        if (preview.bonusHazardDmg > 0) score += preview.bonusHazardDmg * 1.5;

        if (!bestPlan || score > bestPlan.score) {
          bestPlan = {
            moveCol: pos.col,
            moveRow: pos.row,
            path: pos.path,
            skill,
            targetCol: tCol,
            targetRow: tRow,
            score,
          };
        }
      }
    }

    // Fallback: advance toward nearest player unit if no target is in attack range
    let nearestDist = Infinity;
    for (const p of players) {
      const d = manhattanDist(pos.col, pos.row, p.col, p.row);
      if (d < nearestDist) nearestDist = d;
    }
    const moveOnlyScore = tileScore - nearestDist * 4;
    if (!bestPlan || (!bestPlan.skill && moveOnlyScore > bestPlan.score)) {
      bestPlan = {
        moveCol: pos.col,
        moveRow: pos.row,
        path: pos.path,
        skill: null,
        targetCol: null,
        targetRow: null,
        score: moveOnlyScore,
      };
    }
  }

  return bestPlan;
}

export function computeEnemyIntents(state) {
  const intents = {};
  for (const enemy of state.units) {
    if (!enemy.alive || enemy.faction !== 'enemy') continue;
    const plan = chooseEnemyAction(state, enemy);
    if (!plan || !plan.skill || plan.targetCol === null) continue;
    const target = state.units.find(
      (u) => u.alive && u.col === plan.targetCol && u.row === plan.targetRow
    );
    const simUnit = { ...enemy, col: plan.moveCol, row: plan.moveRow };
    const preview = computeCombatPreview(state, simUnit, plan.skill, plan.targetCol, plan.targetRow);
    const icon = enemy.phaseTwo ? '🔥' : plan.skill.kind === 'melee' ? (plan.skill.push > 0 ? '🔨' : '⚔') : '🏹';
    intents[enemy.id] = {
      enemyId: enemy.id,
      skillName: plan.skill.name,
      kind: plan.skill.kind,
      push: plan.skill.push || 0,
      targetUnitId: target?.id ?? null,
      targetCol: plan.targetCol,
      targetRow: plan.targetRow,
      minDmg: preview ? preview.minDmg : plan.skill.minDmg,
      maxDmg: preview ? preview.maxDmg : plan.skill.maxDmg,
      aoe: plan.skill.aoeRadius > 0,
      shortTag: `${icon} ${preview ? preview.minDmg : plan.skill.minDmg}–${preview ? preview.maxDmg : plan.skill.maxDmg}`,
    };
  }
  return intents;
}

function evaluateTilePosition(grid, pos, enemy, players) {
  let score = 0;
  const meta = getTileMeta(pos.terrain);
  if (pos.terrain === 'ember') score -= 35;
  if (grid[pos.row]?.[pos.col]?.erupting) score -= 40;
  if (pos.terrain === 'high_ground') score += 16;

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dc === 0 && dr === 0) continue;
      const nc = pos.col + dc;
      const nr = pos.row + dr;
      if (inBounds(nc, nr) && grid[nr][nc].terrain === 'keg') {
        score -= 14;
      }
    }
  }

  const isRanged = enemy.skills.some((s) => s.kind === 'ranged');
  if (isRanged) {
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = pos.col + dc;
      const nr = pos.row + dr;
      if (grid[nr]?.[nc]?.terrain === 'cover') score += 12;
    }
    const minPlayerDist = Math.min(...players.map((p) => manhattanDist(pos.col, pos.row, p.col, p.row)));
    if (minPlayerDist <= 1) score -= 18;
  }
  return score + meta.dmgMod * 10;
}
