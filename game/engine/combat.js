// Deterministic turn order, combat preview, skill resolution, Cinder Keg chains, Boss Phase 2, and eruptions.

import { ERUPTION_BASE_DAMAGE, getTileMeta, igniteTileToEmber, telegraphSmelterEruptions } from './terrain.js';
import { getRelicModifiers } from './relics.js';
import {
  computeKegChain,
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

export function getScoreBreakdown(stats, units, stage = null) {
  const survivors = units.filter((u) => u.faction === 'player' && u.alive).length;
  const items = [
    { label: 'Kills', value: stats.enemiesDefeated * 100 },
    { label: 'Pushes', value: stats.pushesLanded * 45 },
    { label: 'Keg Blasts', value: (stats.chainBlasts || 0) * 60 },
    { label: 'Hazard', value: stats.hazardDamage * 2 },
    { label: 'Damage', value: stats.damageDealt },
    { label: 'Survivors', value: survivors * 80 },
    { label: 'Par', value: stage && stats.turnsTaken <= stage.parTurns ? 120 : 0 },
  ];
  const total = items.reduce((sum, item) => sum + item.value, 0);
  return { items, total };
}

export function computeExpeditionScore(stats, units, stage = null) {
  return getScoreBreakdown(stats, units, stage).total;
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
      summaryLine: skill.kind === 'heal' ? `+${heal} HP • 100% HIT` : `+${heal} HP • GUARD`,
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

  // Direct Cinder Keg targeting preview
  if (!targetUnit && targetTile.terrain === 'keg') {
    const kegChain = computeKegChain(grid, [{ col: targetCol, row: targetRow }]);
    const perKeg = getTileMeta('keg').hazardDamage + relicMods.pushHazardBonus + relicMods.kegBlastBonus;
    const blastSet = new Set(kegChain.blastTiles.map((t) => `${t.col},${t.row}`));
    const targetsHitCount = units.filter(
      (u) => u.alive && u.faction !== attacker.faction && blastSet.has(`${u.col},${u.row}`)
    ).length;
    const totalDmg = perKeg * kegChain.kegs.length;
    const modifiers = [{ label: `Keg Blast ${perKeg}`, tone: 'combo' }];
    if (kegChain.kegs.length > 1) {
      modifiers.push({ label: `CHAIN x${kegChain.kegs.length}!`, tone: 'combo' });
    }
    if (relicMods.kegCardinalsIgnite > 0) {
      modifiers.push({ label: 'Ignites Cross', tone: 'combo' });
    }
    return {
      kind: skill.kind,
      skillName: skill.name,
      targetUnit: null,
      minDmg: totalDmg,
      maxDmg: totalDmg,
      directMinDmg: 0,
      directMaxDmg: 0,
      bonusHazardDmg: totalDmg,
      expectedDmg: totalDmg,
      hitChance: 100,
      grazeChance: 0,
      critChance: 0,
      modifiers,
      summaryLine: `${totalDmg} BLAST • 100% HIT`,
      projectedHpMin: 0,
      projectedHpMax: 0,
      isLethalLikely: targetsHitCount > 0,
      aoeTiles: kegChain.blastTiles,
      chainTiles: kegChain.blastTiles,
      kegChain,
      targetsHitCount,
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
      hitChance -= Math.max(0, 15 - relicMods.coverHitNegation);
      modifiers.push({ label: '-30% Cover', tone: 'negative' });
      if (relicMods.coverHitNegation > 0) {
        modifiers.push({ label: `+${relicMods.coverHitNegation}% Cover Hit`, tone: 'positive' });
      }
    } else if (skill.ignoresCover && skill.kind === 'ranged') {
      modifiers.push({ label: 'Ignores Cover', tone: 'info' });
    }

    isFlanked = isFlankingTarget(units, attacker, primaryTarget);
    if (isFlanked) {
      const flankBonus = 0.15 + relicMods.flankDmgBonus;
      dmgMult += flankBonus;
      hitChance += 10;
      modifiers.push({ label: `+${Math.round(flankBonus * 100)}% Flank`, tone: 'positive' });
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
  let kegChain = null;
  let chainTiles = null;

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
      } else if (pushOutcome.effect === 'keg') {
        kegChain = computeKegChain(grid, [{ col: pushOutcome.kegCol, row: pushOutcome.kegRow }]);
        const perKeg = pushOutcome.hazardDamage + relicPush + relicMods.kegBlastBonus;
        const hitsOnTarget = kegChain.kegs.filter(
          (k) => Math.max(Math.abs(k.col - pushOutcome.toCol), Math.abs(k.row - pushOutcome.toRow)) <= 1
        ).length;
        bonusHazardDmg = perKeg * Math.max(1, hitsOnTarget);
        chainTiles = kegChain.blastTiles;
        modifiers.push({ label: `+${bonusHazardDmg} Keg Blast`, tone: 'combo' });
        if (kegChain.kegs.length > 1) {
          modifiers.push({ label: `CHAIN x${kegChain.kegs.length}!`, tone: 'combo' });
        }
      } else if (pushOutcome.effect === 'collision') {
        bonusHazardDmg = pushOutcome.hazardDamage + relicPush;
        modifiers.push({ label: `+${bonusHazardDmg} Slam`, tone: 'combo' });
      } else {
        modifiers.push({ label: `Push ${skill.push} Tile`, tone: 'info' });
      }

      if (pushOutcome.landsOnErupting) {
        modifiers.push({ label: `Erupt Zone (+${ERUPTION_BASE_DAMAGE})`, tone: 'combo' });
      }

      const enemyIntent = state.enemyIntents?.[primaryTarget.id];
      if (enemyIntent && enemyIntent.kind === 'melee') {
        breaksIntent = true;
        modifiers.push({ label: 'Breaks Intent!', tone: 'combo' });
      }
    }
  }

  if (skill.aoeRadius > 0 && !kegChain) {
    const aoeKegs = aoeTiles.filter((t) => grid[t.row][t.col].terrain === 'keg');
    if (aoeKegs.length > 0) {
      kegChain = computeKegChain(grid, aoeKegs);
      chainTiles = kegChain.blastTiles;
      modifiers.push({ label: `Detonates ${kegChain.kegs.length} Keg${kegChain.kegs.length > 1 ? 's' : ''}!`, tone: 'combo' });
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
    chainTiles,
    kegChain,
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

function applyFurnaceSiphon(attacker, relicMods, events) {
  if (!attacker || attacker.faction !== 'player' || !attacker.alive || relicMods.hazardKillHeal <= 0) return;
  const healed = Math.min(attacker.maxHp - attacker.hp, relicMods.hazardKillHeal);
  if (healed > 0) {
    attacker.hp += healed;
    events.push({
      type: 'heal',
      col: attacker.col,
      row: attacker.row,
      text: `SIPHON +${healed}`,
      color: '#6ce39b',
    });
  }
}

export function checkBossPhaseTransition(state, unit, events) {
  if (!unit || !unit.isBoss || !unit.alive || unit.phaseTwo) return false;
  if (unit.hp > Math.floor(unit.maxHp * 0.5)) return false;
  unit.phaseTwo = true;
  unit.shieldTurns = Math.max(unit.shieldTurns, 1);
  unit.cooldowns['smelter-vent'] = 0;
  telegraphSmelterEruptions(state.grid, state.units, state.rng || createRng(42), 2);
  events.push({
    type: 'boss-phase',
    col: unit.col,
    row: unit.row,
    text: 'PHASE 2: OVERHEAT!',
    color: '#ffae42',
  });
  return true;
}

export function resolveKegChain(state, seedCoords, attacker, relicMods, events) {
  const kegChain = computeKegChain(state.grid, seedCoords);
  if (kegChain.kegs.length === 0) return null;

  state.stats.chainBlasts = (state.stats.chainBlasts || 0) + kegChain.kegs.length;

  for (const keg of kegChain.kegs) {
    state.grid[keg.row][keg.col].terrain = 'ember';
    if (relicMods.kegCardinalsIgnite > 0) {
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        igniteTileToEmber(state.grid, keg.col + dc, keg.row + dr);
      }
    }
  }

  const perKeg =
    getTileMeta('keg').hazardDamage +
    (attacker?.faction === 'player' ? relicMods.pushHazardBonus + relicMods.kegBlastBonus : 0);

  for (const unit of state.units) {
    if (!unit.alive) continue;
    const hitKegs = kegChain.kegs.filter(
      (k) => Math.max(Math.abs(k.col - unit.col), Math.abs(k.row - unit.row)) <= 1
    ).length;
    if (hitKegs <= 0) continue;

    const dealt = applyDamageToUnit(state, unit, perKeg * hitKegs, true);
    unit.burnTurns = Math.max(unit.burnTurns, 2);
    events.push({
      type: 'keg',
      col: unit.col,
      row: unit.row,
      text: `${hitKegs > 1 ? 'CHAIN BLAST!' : 'KEG BLAST!'} -${dealt}`,
      color: '#ff9638',
    });

    if (!unit.alive) {
      events.push({
        type: 'defeat',
        col: unit.col,
        row: unit.row,
        text: 'DEFEATED!',
        color: '#ff5247',
      });
      if (unit.faction === 'enemy') applyFurnaceSiphon(attacker, relicMods, events);
    } else {
      checkBossPhaseTransition(state, unit, events);
    }
  }

  return kegChain;
}

export function resolveRoundEruptions(state) {
  const events = [];
  const eruptedTiles = [];
  const relicMods = getRelicModifiers(state.equippedRelics || []);

  for (let row = 0; row < state.grid.length; row++) {
    for (let col = 0; col < state.grid[row].length; col++) {
      const tile = state.grid[row][col];
      if (!tile.erupting) continue;
      tile.erupting = false;
      eruptedTiles.push({ col, row });
      igniteTileToEmber(state.grid, col, row);

      const unit = getUnitAt(state.units, col, row);
      if (unit && unit.alive) {
        const dmg = ERUPTION_BASE_DAMAGE + (unit.faction === 'enemy' ? relicMods.pushHazardBonus : 0);
        const dealt = applyDamageToUnit(state, unit, dmg, true);
        unit.burnTurns = Math.max(unit.burnTurns, 2);
        events.push({
          type: 'eruption',
          col: unit.col,
          row: unit.row,
          text: `ERUPTION! -${dealt}`,
          color: '#ff6f38',
        });
        if (!unit.alive) {
          events.push({
            type: 'defeat',
            col: unit.col,
            row: unit.row,
            text: 'DEFEATED!',
            color: '#ff5247',
          });
        } else {
          checkBossPhaseTransition(state, unit, events);
        }
      }
    }
  }

  if (state.stage?.hasSmelterVents) {
    telegraphSmelterEruptions(state.grid, state.units, state.rng || createRng(42), 2);
  }

  state.stats.score = computeExpeditionScore(state.stats, state.units, state.stage);
  return { events, eruptedTiles };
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
  checkBossPhaseTransition(state, unit, events);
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
    } else {
      checkBossPhaseTransition(state, unit, events);
    }
  }
  return events;
}

export function resolveSkillAction(state, attacker, skill, targetCol, targetRow, rng, forcedOutcome = null) {
  const preview = computeCombatPreview(state, attacker, skill, targetCol, targetRow);
  const events = [];
  const detonatedKegs = [];
  if (!preview) return { events, preview: null, detonatedKegs };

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
    return { events, preview, detonatedKegs };
  }

  // Direct shot onto a volatile Cinder Keg
  const targetTile = state.grid[targetRow]?.[targetCol];
  if (!getUnitAt(state.units, targetCol, targetRow) && targetTile?.terrain === 'keg') {
    if (attacker.faction === 'player') {
      state.stats.shotsFired += 1;
      state.stats.shotsHit += 1;
    }
    const kc = resolveKegChain(state, [{ col: targetCol, row: targetRow }], attacker, relicMods, events);
    if (kc) detonatedKegs.push(...kc.kegs);
    state.stats.score = computeExpeditionScore(state.stats, state.units, state.stage);
    return { events, preview, detonatedKegs };
  }

  const affectedUnits = [];
  const aoeKegs = [];
  if (skill.aoeRadius > 0) {
    for (const tile of preview.aoeTiles) {
      const u = getUnitAt(state.units, tile.col, tile.row);
      if (u && u.faction !== attacker.faction) affectedUnits.push(u);
      if (state.grid[tile.row]?.[tile.col]?.terrain === 'keg') aoeKegs.push(tile);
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
      const critMult = 1.35 + (isPlayerShot ? relicMods.critDmgBonus : 0);
      finalDmg = Math.round(rawRoll * critMult);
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

    if (defender.alive) {
      checkBossPhaseTransition(state, defender, events);
    }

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
        if (pushRes.effect === 'keg') {
          const kc = resolveKegChain(state, [{ col: pushRes.kegCol, row: pushRes.kegRow }], attacker, relicMods, events);
          if (kc) detonatedKegs.push(...kc.kegs);
        } else if (pushRes.effect === 'ember') {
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

        if (pushRes.effect !== 'keg') {
          if (!defender.alive && defender.faction === 'enemy' && pushRes.effect !== 'clear') {
            applyFurnaceSiphon(attacker, relicMods, events);
          } else if (defender.alive) {
            checkBossPhaseTransition(state, defender, events);
          }
        }
      }
    }

    if (!defender.alive && !events.some((e) => e.type === 'defeat' && e.col === defender.col && e.row === defender.row)) {
      events.push({
        type: 'defeat',
        col: defender.col,
        row: defender.row,
        text: 'DEFEATED!',
        color: '#ff5247',
      });
    }
  }

  if (aoeKegs.length > 0) {
    const kc = resolveKegChain(state, aoeKegs, attacker, relicMods, events);
    if (kc) detonatedKegs.push(...kc.kegs);
  }

  state.stats.score = computeExpeditionScore(state.stats, state.units, state.stage);
  return { events, preview, detonatedKegs };
}

export function checkBattleOutcome(units) {
  const playersAlive = units.some((u) => u.faction === 'player' && u.alive);
  const enemiesAlive = units.some((u) => u.faction === 'enemy' && u.alive);
  if (!enemiesAlive) return 'victory';
  if (!playersAlive) return 'defeat';
  return 'ongoing';
}
