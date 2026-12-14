// Deterministic turn order, combat math preview, skill resolution, flanking, relics, hazards, and score.

import { getTileMeta, igniteTileToEmber } from './terrain.js';
import { getRelicModifiers } from './relics.js';
import {
  computePushOutcome,
  getAoeFootprint,
  getEffectiveRange,
  getUnitAt,
  hasCoverProtection,
  isFlankingTarget,
} from './grid.js';

export function createRng(seed = 42) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildTurnOrder(units) {
  return [...units]
    .filter((u) => u.alive)
    .sort((a, b) => {
      if (b.initiative !== a.initiative) return b.initiative - a.initiative;
      if (a.faction !== b.faction) return a.faction === 'player' ? -1 : 1;
      return a.id.localeCompare(b.id);
    })
    .map((u) => u.id);
}

export function computeExpeditionScore(stats, units, stage = null) {
  const survivors = units.filter((u) => u.faction === 'player' && u.alive).length;
  const parBonus = stage && stats.turnsTaken <= stage.parTurns ? 120 : 0;
  return (
    stats.enemiesDefeated * 100 +
    stats.pushesLanded * 45 +
    stats.hazardDamage * 2 +
    stats.damageDealt +
    survivors * 80 +
    parBonus
  );
}

export function computeCombatPreview(state, attacker, skill, targetCol, targetRow) {
  const { grid, units } = state;
  const targetTile = grid[targetRow]?.[targetCol];
  if (!attacker || !skill || !targetTile) return null;

  const targetUnit = getUnitAt(units, targetCol, targetRow);
  const attackerTile = grid[attacker.row]?.[attacker.col];
  const attackerTerrain = getTileMeta(attackerTile?.terrain);
  const rangeInfo = getEffectiveRange(grid, attacker, skill);
  const relicMods = attacker.faction === 'player'
    ? getRelicModifiers(state.equippedRelics || [])
    : getRelicModifiers([]);

  if (skill.kind === 'buff' || skill.kind === 'heal') {
    const recipient = targetUnit ?? attacker;
    const heal = skill.healAmount ?? 0;
    const modifiers = [];
    if (heal > 0) modifiers.push({ label: `Heal +${heal} HP`, tone: 'positive' });
    if (skill.shieldTurns) modifiers.push({ label: `-35% DMG (${skill.shieldTurns}T)`, tone: 'positive' });
    if (skill.cleansesBurn && recipient.burnTurns > 0) {
      modifiers.push({ label: 'Cleanse Burn', tone: 'positive' });
    }
    return {
      kind: skill.kind,
      skillName: skill.name,
      targetUnit: recipient,
      minDmg: 0,
      maxDmg: 0,
      expectedDmg: 0,
      healAmount: heal,
      hitChance: 100,
      grazeChance: 0,
      critChance: 0,
      modifiers,
      summaryLine: skill.kind === 'heal'
        ? `+${heal} HP • 100% HIT`
        : `+${heal} HP • GUARD`,
      projectedHpMin: Math.min(recipient.maxHp, recipient.hp + heal),
      projectedHpMax: Math.min(recipient.maxHp, recipient.hp + heal),
      aoeTiles: [{ col: recipient.col, row: recipient.row }],
      pushOutcome: null,
      inCover: false,
      isFlanked: false,
      breaksIntent: false,
      highGroundBonus: false,
    };
  }

  const primaryTarget = targetUnit;
  const aoeTiles = skill.aoeRadius > 0
    ? getAoeFootprint(targetCol, targetRow, skill.aoeRadius)
    : [{ col: targetCol, row: targetRow }];

  let dmgMult = 1;
  let hitChance = skill.baseHit;
  let critChance = skill.critChance ?? 10;
  const modifiers = [];

  if (attackerTerrain.dmgMod > 0) {
    dmgMult += attackerTerrain.dmgMod;
    modifiers.push({ label: '+20% High Ground', tone: 'positive' });
    if (relicMods.highGroundDmgBonus > 0) {
      dmgMult += relicMods.highGroundDmgBonus;
      modifiers.push({ label: '+10% Sunstone Lens', tone: 'positive' });
    }
    if (relicMods.critBonus > 0) {
      critChance += relicMods.critBonus;
    }
  }
  if (rangeInfo.highGroundBonus) {
    modifiers.push({ label: '+1 Range (High)', tone: 'positive' });
  }

  let inCover = false;
  let isFlanked = false;
  if (primaryTarget) {
    inCover = hasCoverProtection(grid, attacker, primaryTarget, skill);
    if (inCover) {
      dmgMult -= 0.3;
      hitChance -= 15;
      modifiers.push({ label: '-30% Cover', tone: 'negative' });
    } else if (skill.ignoresCover && skill.kind === 'ranged') {
      modifiers.push({ label: 'Ignores Cover', tone: 'info' });
    }

    isFlanked = isFlankingTarget(units, attacker, primaryTarget);
    if (isFlanked) {
      dmgMult += 0.15;
      hitChance += 10;
      modifiers.push({ label: '+15% Flank', tone: 'positive' });
    }

    if (skill.burningComboBonus && primaryTarget.burnTurns > 0) {
      const comboBonus = skill.burningComboBonus + relicMods.burnComboBonus;
      dmgMult += comboBonus;
      modifiers.push({ label: `+${Math.round(comboBonus * 100)}% Burn Combo`, tone: 'combo' });
    }

    if (primaryTarget.shieldTurns > 0) {
      dmgMult -= 0.35;
      modifiers.push({ label: '-35% Aegis Shield', tone: 'negative' });
    }
  }

  dmgMult = Math.max(0.35, dmgMult);
  hitChance = Math.max(15, Math.min(100, Math.round(hitChance)));
  const grazeChance = Math.min(20, Math.max(8, 100 - hitChance > 0 ? 12 : 8));
  const minDmg = Math.max(1, Math.round(skill.minDmg * dmgMult));
  const maxDmg = Math.max(minDmg, Math.round(skill.maxDmg * dmgMult));

  let pushOutcome = null;
  let bonusHazardDmg = 0;
  let breaksIntent = false;
  if (skill.push > 0 && primaryTarget) {
    const pushOriginCol = skill.aoeRadius > 0 ? targetCol : attacker.col;
    const pushOriginRow = skill.aoeRadius > 0 ? targetRow : attacker.row;
    pushOutcome = computePushOutcome(grid, units, pushOriginCol, pushOriginRow, primaryTarget, skill.push);
    if (pushOutcome) {
      const relicPush = attacker.faction === 'player' ? relicMods.pushHazardBonus : 0;
      if (pushOutcome.effect === 'ember') {
        bonusHazardDmg = pushOutcome.hazardDamage + relicPush;
        modifiers.push({ label: `+${bonusHazardDmg} Ember Burn`, tone: 'combo' });
      } else if (pushOutcome.effect === 'chasm') {
        bonusHazardDmg = pushOutcome.hazardDamage + relicPush;
        modifiers.push({ label: `+${bonusHazardDmg} Cliff Fall`, tone: 'combo' });
      } else if (pushOutcome.effect === 'collision') {
        bonusHazardDmg = pushOutcome.hazardDamage + relicPush;
        modifiers.push({ label: `+${bonusHazardDmg} Slam`, tone: 'combo' });
      } else {
        modifiers.push({ label: `Push ${skill.push} Tile`, tone: 'info' });
      }

      const enemyIntent = state.enemyIntents?.[primaryTarget.id];
      if (enemyIntent && enemyIntent.kind === 'melee') {
        breaksIntent = true;
        modifiers.push({ label: 'Breaks Intent!', tone: 'combo' });
      }
    }
  }

  if (skill.ignitesTile) {
    modifiers.push({ label: 'Ignites Ember', tone: 'combo' });
  }

  const totalMin = minDmg + bonusHazardDmg;
  const totalMax = maxDmg + bonusHazardDmg;
  const currentHp = primaryTarget ? primaryTarget.hp : 0;

  return {
    kind: skill.kind,
    skillName: skill.name,
    targetUnit: primaryTarget,
    minDmg: totalMin,
    maxDmg: totalMax,
    directMinDmg: minDmg,
    directMaxDmg: maxDmg,
    bonusHazardDmg,
    expectedDmg: Math.round((totalMin + totalMax) * 0.5),
    hitChance,
    grazeChance,
    critChance,
    modifiers,
    summaryLine: `${totalMin === totalMax ? totalMin : `${totalMin}–${totalMax}`} DMG • ${hitChance}% HIT`,
    projectedHpMin: primaryTarget ? Math.max(0, currentHp - totalMax) : 0,
    projectedHpMax: primaryTarget ? Math.max(0, currentHp - totalMin) : 0,
    isLethalLikely: Boolean(primaryTarget && totalMin >= currentHp),
    aoeTiles,
    pushOutcome,
    inCover,
    isFlanked,
    breaksIntent,
    highGroundBonus: attackerTerrain.dmgMod > 0 || rangeInfo.highGroundBonus,
  };
}

function applyDamageToUnit(state, target, amount, isHazard = false) {
  if (!target || !target.alive || amount <= 0) return 0;
  const dealt = Math.min(target.hp, amount);
  target.hp -= dealt;
  if (target.faction === 'enemy') {
    state.stats.damageDealt += dealt;
    if (isHazard) state.stats.hazardDamage += dealt;
  }
  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    if (target.faction === 'enemy') {
      state.stats.enemiesDefeated += 1;
    }
  }
  return dealt;
}

export function applyTileEntryHazard(state, unit, events) {
  const tile = state.grid[unit.row]?.[unit.col];
  if (!tile || tile.terrain !== 'ember' || !unit.alive) return;
  const emberMeta = getTileMeta('ember');
  const relicMods = unit.faction === 'enemy'
    ? getRelicModifiers(state.equippedRelics || [])
    : getRelicModifiers([]);
  const dmg = applyDamageToUnit(state, unit, emberMeta.hazardDamage + relicMods.pushHazardBonus, true);
  unit.burnTurns = Math.max(unit.burnTurns, emberMeta.burnTurns);
  events.push({
    type: 'burn',
    col: unit.col,
    row: unit.row,
    text: `BURN! -${dmg}`,
    color: '#ff8e3c',
  });
}

export function processTurnStartEffects(state, unit) {
  const events = [];
  if (!unit || !unit.alive) return events;

  for (const key of Object.keys(unit.cooldowns)) {
    if (unit.cooldowns[key] > 0) unit.cooldowns[key] -= 1;
  }

  if (unit.shieldTurns > 0) {
    unit.shieldTurns -= 1;
  }

  if (unit.burnTurns > 0) {
    const relicMods = unit.faction === 'enemy'
      ? getRelicModifiers(state.equippedRelics || [])
      : getRelicModifiers([]);
    const burnDmg = getTileMeta('ember').burnDamage + relicMods.burnDotBonus;
    const dealt = applyDamageToUnit(state, unit, burnDmg, true);
    unit.burnTurns -= 1;
    events.push({
      type: 'burn',
      col: unit.col,
      row: unit.row,
      text: `BURN! -${dealt}`,
      color: '#ff9642',
    });
    if (!unit.alive) {
      events.push({
        type: 'defeat',
        col: unit.col,
        row: unit.row,
        text: 'DEFEATED!',
        color: '#ff5247',
      });
    }
  }
  return events;
}

export function resolveSkillAction(state, attacker, skill, targetCol, targetRow, rng, forcedOutcome = null) {
  const preview = computeCombatPreview(state, attacker, skill, targetCol, targetRow);
  const events = [];
  if (!preview) return { events, preview: null };

  const relicMods = attacker.faction === 'player'
    ? getRelicModifiers(state.equippedRelics || [])
    : getRelicModifiers([]);

  attacker.facing = targetCol === attacker.col ? attacker.facing : Math.sign(targetCol - attacker.col);
  attacker.hasActed = true;
  if (skill.cooldown > 0) {
    attacker.cooldowns[skill.id] = skill.cooldown + 1;
  }

  if (skill.kind === 'buff' || skill.kind === 'heal') {
    const recipient = getUnitAt(state.units, targetCol, targetRow) ?? attacker;
    if (skill.healAmount) {
      const healed = Math.min(recipient.maxHp - recipient.hp, skill.healAmount);
      recipient.hp += healed;
      events.push({
        type: 'heal',
        col: recipient.col,
        row: recipient.row,
        text: `HEAL +${healed}`,
        color: '#6ce39b',
      });
    }
    if (skill.shieldTurns) {
      recipient.shieldTurns = skill.shieldTurns;
      events.push({
        type: 'buff',
        col: recipient.col,
        row: recipient.row,
        text: 'AEGIS GUARD!',
        color: '#f2c15a',
      });
    }
    if (skill.cleansesBurn && recipient.burnTurns > 0) {
      recipient.burnTurns = 0;
      events.push({
        type: 'buff',
        col: recipient.col,
        row: recipient.row,
        text: 'BURN CLEANSED',
        color: '#7cd8ff',
      });
    }
    state.stats.score = computeExpeditionScore(state.stats, state.units, state.stage);
    return { events, preview };
  }

  const affectedUnits = [];
  if (skill.aoeRadius > 0) {
    for (const tile of preview.aoeTiles) {
      const u = getUnitAt(state.units, tile.col, tile.row);
      if (u && u.faction !== attacker.faction) affectedUnits.push(u);
      if (skill.ignitesTile) igniteTileToEmber(state.grid, tile.col, tile.row);
    }
  } else {
    const u = getUnitAt(state.units, targetCol, targetRow);
    if (u && u.faction !== attacker.faction) affectedUnits.push(u);
    if (skill.ignitesTile) igniteTileToEmber(state.grid, targetCol, targetRow);
  }

  for (const defender of affectedUnits) {
    const targetPreview = computeCombatPreview(state, attacker, skill, defender.col, defender.row);
    const hitRoll = rng() * 100;
    const isPlayerShot = attacker.faction === 'player';
    if (isPlayerShot) state.stats.shotsFired += 1;

    let outcome = forcedOutcome;
    if (!outcome) {
      if (hitRoll <= targetPreview.hitChance) {
        const critRoll = rng() * 100;
        outcome = critRoll <= targetPreview.critChance ? 'crit' : 'hit';
      } else if (hitRoll <= targetPreview.hitChance + targetPreview.grazeChance) {
        outcome = 'graze';
      } else {
        outcome = 'miss';
      }
    }

    if (outcome === 'miss') {
      if (isPlayerShot) state.stats.shotsMissed += 1;
      events.push({
        type: 'miss',
        col: defender.col,
        row: defender.row,
        text: targetPreview.inCover ? 'MISSED (COVER)' : 'MISSED!',
        color: '#d4dce6',
      });
      continue;
    }

    const rawRoll = targetPreview.directMinDmg +
      Math.floor(rng() * (targetPreview.directMaxDmg - targetPreview.directMinDmg + 1));
    let finalDmg = rawRoll;

    if (outcome === 'graze') {
      finalDmg = Math.max(1, Math.round(rawRoll * 0.5));
      if (isPlayerShot) state.stats.shotsGrazed += 1;
    } else if (outcome === 'crit') {
      finalDmg = Math.round(rawRoll * 1.35);
      if (isPlayerShot) state.stats.shotsHit += 1;
    } else if (isPlayerShot) {
      state.stats.shotsHit += 1;
    }

    const dealt = applyDamageToUnit(state, defender, finalDmg, false);
    const labelPrefix = outcome === 'crit' ? 'CRIT! ' : outcome === 'graze' ? 'GRAZED ' : '';
    events.push({
      type: outcome,
      col: defender.col,
      row: defender.row,
      text: `${labelPrefix}-${dealt}`,
      color: outcome === 'crit' ? '#ffe066' : outcome === 'graze' ? '#cbd5e1' : '#ff6b57',
    });

    if (skill.appliesBurn && defender.alive) {
      defender.burnTurns = Math.max(defender.burnTurns, 2);
      events.push({
        type: 'burn',
        col: defender.col,
        row: defender.row,
        text: 'IGNITED!',
        color: '#ff9642',
      });
    }

    if (skill.push > 0 && defender.alive) {
      const originC = skill.aoeRadius > 0 ? targetCol : attacker.col;
      const originR = skill.aoeRadius > 0 ? targetRow : attacker.row;
      const pushRes = computePushOutcome(state.grid, state.units, originC, originR, defender, skill.push);
      if (pushRes) {
        if (attacker.faction === 'player') state.stats.pushesLanded += 1;
        const brokenIntent = targetPreview.breaksIntent;
        defender.col = pushRes.toCol;
        defender.row = pushRes.toRow;
        events.push({
          type: 'push',
          col: defender.col,
          row: defender.row,
          text: brokenIntent ? 'INTENT BROKEN!' : 'SHIELD PUSH!',
          color: '#73d9ff',
        });

        const relicPush = attacker.faction === 'player' ? relicMods.pushHazardBonus : 0;
        if (pushRes.effect === 'ember') {
          const burnDealt = applyDamageToUnit(state, defender, pushRes.hazardDamage + relicPush, true);
          defender.burnTurns = Math.max(defender.burnTurns, 2);
          events.push({
            type: 'burn',
            col: defender.col,
            row: defender.row,
            text: `BURN! -${burnDealt}`,
            color: '#ff8a2b',
          });
        } else if (pushRes.effect === 'chasm') {
          const fallDealt = applyDamageToUnit(state, defender, pushRes.hazardDamage + relicPush, true);
          events.push({
            type: 'chasm',
            col: defender.col,
            row: defender.row,
            text: `CLIFF FALL! -${fallDealt}`,
            color: '#ff4f4f',
          });
        } else if (pushRes.effect === 'collision') {
          const slamDealt = applyDamageToUnit(state, defender, pushRes.hazardDamage + relicPush, true);
          events.push({
            type: 'collision',
            col: defender.col,
            row: defender.row,
            text: `SLAM! -${slamDealt}`,
            color: '#ffc857',
          });
        }
      }
    }

    if (!defender.alive) {
      events.push({
        type: 'defeat',
        col: defender.col,
        row: defender.row,
        text: 'DEFEATED!',
        color: '#ff5247',
      });
    }
  }

  state.stats.score = computeExpeditionScore(state.stats, state.units, state.stage);
  return { events, preview };
}

export function checkBattleOutcome(units) {
  const playersAlive = units.some((u) => u.faction === 'player' && u.alive);
  const enemiesAlive = units.some((u) => u.faction === 'enemy' && u.alive);
  if (!enemiesAlive) return 'victory';
  if (!playersAlive) return 'defeat';
  return 'ongoing';
}
