// 9x6 tactical grid geometry, BFS movement reachability, range targeting, cover checks, and push physics.

import { getTileMeta } from './terrain.js';

export const GRID_COLS = 9;
export const GRID_ROWS = 6;

const CARDINAL_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function inBounds(col, row) {
  return col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS;
}

export function manhattanDist(aCol, aRow, bCol, bRow) {
  return Math.abs(aCol - bCol) + Math.abs(aRow - bRow);
}

export function tileKey(col, row) {
  return `${col},${row}`;
}

export function getBoardMetrics(viewW = 1280, viewH = 720) {
  const topReserved = 100;
  const bottomReserved = 158;
  const sideMargin = 108;
  const availW = viewW - sideMargin * 2;
  const availH = viewH - topReserved - bottomReserved;
  const tileW = Math.floor(Math.min(availW / GRID_COLS, (availH / GRID_ROWS) * 1.44));
  const tileH = Math.floor(tileW / 1.44);
  const boardW = tileW * GRID_COLS;
  const boardH = tileH * GRID_ROWS;
  const originX = Math.round((viewW - boardW) * 0.5);
  const originY = Math.round(topReserved + (availH - boardH) * 0.5);
  return { originX, originY, tileW, tileH, boardW, boardH };
}

export function tileToScreen(col, row, metrics) {
  return {
    x: metrics.originX + col * metrics.tileW,
    y: metrics.originY + row * metrics.tileH,
    cx: metrics.originX + (col + 0.5) * metrics.tileW,
    cy: metrics.originY + (row + 0.5) * metrics.tileH,
  };
}

export function screenToTile(px, py, metrics) {
  const col = Math.floor((px - metrics.originX) / metrics.tileW);
  const row = Math.floor((py - metrics.originY) / metrics.tileH);
  if (!inBounds(col, row)) return null;
  return { col, row };
}

export function getUnitAt(units, col, row) {
  return units.find((u) => u.alive && u.col === col && u.row === row) ?? null;
}

export function computeReachableMoves(grid, units, unit, moveBonus = 0) {
  const reachable = new Map();
  if (!unit || !unit.alive || unit.hasMoved) return reachable;

  const maxMove = unit.moveRange + moveBonus;
  const queue = [{ col: unit.col, row: unit.row, dist: 0, path: [] }];
  const bestDist = new Map([[tileKey(unit.col, unit.row), 0]]);

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.dist >= maxMove) continue;

    for (const [dc, dr] of CARDINAL_DIRS) {
      const nc = cur.col + dc;
      const nr = cur.row + dr;
      if (!inBounds(nc, nr)) continue;

      const tile = grid[nr][nc];
      const meta = getTileMeta(tile.terrain);
      if (!meta.passable) continue;

      const occupant = getUnitAt(units, nc, nr);
      if (occupant && occupant.faction !== unit.faction) continue;

      const nextDist = cur.dist + meta.moveCost;
      if (nextDist > maxMove) continue;

      const key = tileKey(nc, nr);
      if (bestDist.has(key) && bestDist.get(key) <= nextDist) continue;
      bestDist.set(key, nextDist);

      const nextPath = [...cur.path, { col: nc, row: nr }];
      queue.push({ col: nc, row: nr, dist: nextDist, path: nextPath });

      if (!occupant) {
        reachable.set(key, { col: nc, row: nr, dist: nextDist, path: nextPath, terrain: tile.terrain });
      }
    }
  }

  return reachable;
}

export function getEffectiveRange(grid, unit, skill) {
  const tile = grid[unit.row]?.[unit.col];
  const bonus = tile && skill.maxRange > 0 ? getTileMeta(tile.terrain).rangeBonus : 0;
  return {
    minRange: skill.minRange,
    maxRange: skill.maxRange + bonus,
    highGroundBonus: bonus > 0,
  };
}

export function computeAttackTargets(grid, units, unit, skill) {
  const result = {
    inRangeTiles: new Set(),
    targetableTiles: new Set(),
    minRange: 0,
    maxRange: 0,
    highGroundBonus: false,
  };
  if (!unit || !unit.alive || !skill || unit.hasActed) return result;

  const rangeInfo = getEffectiveRange(grid, unit, skill);
  result.minRange = rangeInfo.minRange;
  result.maxRange = rangeInfo.maxRange;
  result.highGroundBonus = rangeInfo.highGroundBonus;

  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const d = manhattanDist(unit.col, unit.row, col, row);
      if (d < rangeInfo.minRange || d > rangeInfo.maxRange) continue;
      if (grid[row][col].terrain === 'chasm' && skill.aoeRadius === 0) continue;

      const key = tileKey(col, row);
      result.inRangeTiles.add(key);

      const occupant = getUnitAt(units, col, row);
      const isKeg = grid[row][col].terrain === 'keg';
      if (skill.targetType === 'self' && col === unit.col && row === unit.row) {
        result.targetableTiles.add(key);
      } else if (skill.targetType === 'ally' && occupant && occupant.faction === unit.faction) {
        result.targetableTiles.add(key);
      } else if (skill.targetType === 'enemy') {
        if ((occupant && occupant.faction !== unit.faction) || isKeg) {
          result.targetableTiles.add(key);
        } else if (skill.aoeRadius > 0) {
          // AoE skills can target any passable tile catching an enemy or Cinder Keg
          const hitsTarget = units.some(
            (other) =>
              other.alive &&
              other.faction !== unit.faction &&
              Math.max(Math.abs(other.col - col), Math.abs(other.row - row)) <= skill.aoeRadius
          ) || getAoeFootprint(col, row, skill.aoeRadius).some((t) => grid[t.row][t.col].terrain === 'keg');
          if (hitsTarget) result.targetableTiles.add(key);
        }
      }
    }
  }

  return result;
}

export function getAoeFootprint(centerCol, centerRow, radius) {
  const tiles = [];
  for (let dr = -radius; dr <= radius; dr++) {
    for (let dc = -radius; dc <= radius; dc++) {
      const col = centerCol + dc;
      const row = centerRow + dr;
      if (inBounds(col, row)) tiles.push({ col, row });
    }
  }
  return tiles;
}

export function hasCoverProtection(grid, attacker, defender, skill) {
  if (!attacker || !defender || skill?.ignoresCover || skill?.kind !== 'ranged') {
    return false;
  }
  const dx = defender.col - attacker.col;
  const dy = defender.row - attacker.row;
  const stepC = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0;
  const stepR = Math.abs(dy) > Math.abs(dx) ? Math.sign(dy) : 0;

  // Protected if a Stone Cover barricade sits between the attacker and defender
  // or directly flanks the defender on the attacker's approach axis.
  const frontCol = defender.col - stepC;
  const frontRow = defender.row - stepR;
  if (inBounds(frontCol, frontRow) && grid[frontRow][frontCol].terrain === 'cover') {
    return true;
  }

  for (const [dc, dr] of CARDINAL_DIRS) {
    const nc = defender.col + dc;
    const nr = defender.row + dr;
    if (!inBounds(nc, nr)) continue;
    if (grid[nr][nc].terrain !== 'cover') continue;
    const towardAttacker = dc * (attacker.col - defender.col) + dr * (attacker.row - defender.row);
    if (towardAttacker > 0) return true;
  }
  return false;
}

export function isFlankingTarget(units, attacker, defender) {
  if (!attacker || !defender || attacker.faction === defender.faction) return false;
  return units.some(
    (ally) =>
      ally.alive &&
      ally.id !== attacker.id &&
      ally.faction === attacker.faction &&
      manhattanDist(ally.col, ally.row, defender.col, defender.row) === 1
  );
}

export function computeKegChain(grid, seedCoords) {
  const kegs = [];
  const seenKegs = new Set();
  const queue = [];
  const links = [];

  for (const seed of seedCoords) {
    if (!inBounds(seed.col, seed.row) || grid[seed.row][seed.col].terrain !== 'keg') continue;
    const k = tileKey(seed.col, seed.row);
    if (!seenKegs.has(k)) {
      seenKegs.add(k);
      const node = { col: seed.col, row: seed.row };
      kegs.push(node);
      queue.push(node);
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift();
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dc === 0 && dr === 0) continue;
        const nc = cur.col + dc;
        const nr = cur.row + dr;
        if (!inBounds(nc, nr) || grid[nr][nc].terrain !== 'keg') continue;
        const nk = tileKey(nc, nr);
        if (!seenKegs.has(nk)) {
          seenKegs.add(nk);
          const nextNode = { col: nc, row: nr };
          kegs.push(nextNode);
          queue.push(nextNode);
          links.push({ fromCol: cur.col, fromRow: cur.row, toCol: nc, toRow: nr });
        }
      }
    }
  }

  const blastMap = new Map();
  for (const keg of kegs) {
    for (const tile of getAoeFootprint(keg.col, keg.row, 1)) {
      blastMap.set(tileKey(tile.col, tile.row), tile);
    }
  }
  return { kegs, blastTiles: Array.from(blastMap.values()), links };
}

export function computePushOutcome(grid, units, originCol, originRow, targetUnit, distance) {
  if (!targetUnit || distance <= 0) return null;
  const dCol = targetUnit.col - originCol;
  const dRow = targetUnit.row - originRow;
  if (dCol === 0 && dRow === 0) return null;

  let stepC = 0;
  let stepR = 0;
  if (Math.abs(dCol) >= Math.abs(dRow)) {
    stepC = Math.sign(dCol);
  } else {
    stepR = Math.sign(dRow);
  }

  let curCol = targetUnit.col;
  let curRow = targetUnit.row;

  for (let i = 0; i < distance; i++) {
    const nextCol = curCol + stepC;
    const nextRow = curRow + stepR;

    if (!inBounds(nextCol, nextRow)) {
      return {
        fromCol: targetUnit.col,
        fromRow: targetUnit.row,
        toCol: curCol,
        toRow: curRow,
        dirCol: stepC,
        dirRow: stepR,
        effect: 'chasm',
        hazardDamage: getTileMeta('chasm').hazardDamage,
        label: 'CLIFF FALL!',
        landsOnErupting: Boolean(grid[curRow][curCol].erupting),
      };
    }

    const nextTerrain = grid[nextRow][nextCol].terrain;
    if (nextTerrain === 'chasm') {
      return {
        fromCol: targetUnit.col,
        fromRow: targetUnit.row,
        toCol: curCol,
        toRow: curRow,
        dirCol: stepC,
        dirRow: stepR,
        effect: 'chasm',
        hazardDamage: getTileMeta('chasm').hazardDamage,
        label: 'CLIFF FALL!',
        landsOnErupting: Boolean(grid[curRow][curCol].erupting),
      };
    }

    if (nextTerrain === 'keg') {
      return {
        fromCol: targetUnit.col,
        fromRow: targetUnit.row,
        toCol: curCol,
        toRow: curRow,
        dirCol: stepC,
        dirRow: stepR,
        effect: 'keg',
        kegCol: nextCol,
        kegRow: nextRow,
        hazardDamage: getTileMeta('keg').hazardDamage,
        label: 'KEG BLAST!',
        landsOnErupting: Boolean(grid[curRow][curCol].erupting),
      };
    }

    const blocker = getUnitAt(units, nextCol, nextRow);
    if (nextTerrain === 'cover' || blocker) {
      return {
        fromCol: targetUnit.col,
        fromRow: targetUnit.row,
        toCol: curCol,
        toRow: curRow,
        dirCol: stepC,
        dirRow: stepR,
        effect: 'collision',
        collisionUnit: blocker,
        hazardDamage: 6,
        label: 'SLAMMED!',
        landsOnErupting: Boolean(grid[curRow][curCol].erupting),
      };
    }

    curCol = nextCol;
    curRow = nextRow;

    if (nextTerrain === 'ember') {
      return {
        fromCol: targetUnit.col,
        fromRow: targetUnit.row,
        toCol: curCol,
        toRow: curRow,
        dirCol: stepC,
        dirRow: stepR,
        effect: 'ember',
        hazardDamage: getTileMeta('ember').hazardDamage,
        label: 'BURN!',
        landsOnErupting: Boolean(grid[curRow][curCol].erupting),
      };
    }
  }

  return {
    fromCol: targetUnit.col,
    fromRow: targetUnit.row,
    toCol: curCol,
    toRow: curRow,
    dirCol: stepC,
    dirRow: stepR,
    effect: 'clear',
    hazardDamage: 0,
    label: 'SHIELD PUSH!',
    landsOnErupting: Boolean(grid[curRow][curCol].erupting),
  };
}
