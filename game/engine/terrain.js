// Terrain types, tactical modifiers, Cinder Kegs, Smelter Eruptions, and 6 campaign battlefields.

export const ERUPTION_BASE_DAMAGE = 14;

export const TERRAIN_TYPES = {
  sandstone: {
    id: 'sandstone',
    name: 'Sandstone Flag',
    shortLabel: 'Open',
    moveCost: 1,
    passable: true,
    dmgMod: 0,
    rangeBonus: 0,
    rangedDmgMod: 0,
    rangedHitMod: 0,
    hazardDamage: 0,
    summary: 'Firm canyon stone. Clear footing with no modifiers.',
  },
  high_ground: {
    id: 'high_ground',
    name: 'High Ground',
    shortLabel: '+20% DMG / +1 RNG',
    moveCost: 1,
    passable: true,
    dmgMod: 0.2,
    rangeBonus: 1,
    rangedDmgMod: 0,
    rangedHitMod: 0,
    hazardDamage: 0,
    summary: 'Elevated mesa terrace. Grants +20% attack damage and +1 range.',
  },
  cover: {
    id: 'cover',
    name: 'Stone Cover',
    shortLabel: '-30% Ranged',
    moveCost: 1,
    passable: false,
    blocksLine: true,
    dmgMod: 0,
    rangeBonus: 0,
    rangedDmgMod: -0.3,
    rangedHitMod: -15,
    hazardDamage: 0,
    summary: 'Carved barricade. Adjacent defenders gain -30% incoming ranged DMG and -15% enemy hit.',
  },
  ember: {
    id: 'ember',
    name: 'Ember Oil',
    shortLabel: '8 Burn + DoT',
    moveCost: 1,
    passable: true,
    dmgMod: 0,
    rangeBonus: 0,
    rangedDmgMod: 0,
    rangedHitMod: 0,
    hazardDamage: 8,
    burnDamage: 5,
    burnTurns: 2,
    summary: 'Ignited alchemy oil. Entering or being pushed here deals 8 Burn DMG and applies Burning (5/turn).',
  },
  chasm: {
    id: 'chasm',
    name: 'Canyon Chasm',
    shortLabel: '24 Fall Hazard',
    moveCost: 99,
    passable: false,
    dmgMod: 0,
    rangeBonus: 0,
    rangedDmgMod: 0,
    rangedHitMod: 0,
    hazardDamage: 24,
    summary: 'Sheer cliff drop. Impassable on foot; pushing a foe onto the edge inflicts 24 heavy Fall DMG.',
  },
  keg: {
    id: 'keg',
    name: 'Cinder Keg',
    shortLabel: '16 Chain Blast',
    moveCost: 99,
    passable: false,
    blocksLine: false,
    dmgMod: 0,
    rangeBonus: 0,
    rangedDmgMod: 0,
    rangedHitMod: 0,
    hazardDamage: 16,
    blastRadius: 1,
    summary: 'Volatile brass keg. Shoot or push a foe into it for 16 3x3 Chain Blast DMG & Burn.',
  },
};

const CHAR_TO_TERRAIN = {
  '.': 'sandstone',
  'H': 'high_ground',
  'C': 'cover',
  'E': 'ember',
  'X': 'chasm',
  'K': 'keg',
};

export const CAMPAIGN_STAGES = [
  {
    id: 'stage-1',
    number: 1,
    name: 'Sunspire Outpost',
    subtitle: 'Outer Canyon Perimeter',
    backdrop: './assets/bg-sandstone-outpost.webp',
    theme: 'sandstone',
    briefing: 'Hold the elevated western terrace, trigger the center Cinder Keg, and push raiders over the east gorge.',
    rewardBonus: 180,
    parTurns: 5,
    layout: [
      '.H..C...X',
      '.H..E..CX',
      '....C....',
      '.H..EK..X',
      '....C..EX',
      '.H......X',
    ],
    playerSpawns: [
      { classId: 'warden', col: 2, row: 2 },
      { classId: 'marksman', col: 1, row: 0 },
      { classId: 'alchemist', col: 1, row: 4 },
    ],
    enemySpawns: [
      { classId: 'raider', col: 5, row: 1, name: 'Iron Raider' },
      { classId: 'raider', col: 6, row: 4, name: 'Iron Raider II' },
      { classId: 'arbalest', col: 7, row: 2, name: 'Rift Arbalest' },
    ],
  },
  {
    id: 'stage-2',
    number: 2,
    name: 'Ashen Causeway',
    subtitle: 'Smelter Bridge Approach',
    backdrop: './assets/bg-sandstone-outpost.webp',
    theme: 'sandstone',
    briefing: 'Cross the twin mesa bridge under arbalest fire and detonate flank kegs along the bottleneck.',
    rewardBonus: 240,
    parTurns: 6,
    layout: [
      'X.H.C.H.X',
      'X...EK..X',
      '..C.E.C..',
      '....E..K.',
      'X.H.C.H.X',
      'X.......X',
    ],
    playerSpawns: [
      { classId: 'warden', col: 2, row: 3 },
      { classId: 'marksman', col: 2, row: 0 },
      { classId: 'alchemist', col: 1, row: 4 },
    ],
    enemySpawns: [
      { classId: 'raider', col: 5, row: 2, name: 'Cinder Brute' },
      { classId: 'raider', col: 5, row: 4, name: 'Forge Marauder' },
      { classId: 'arbalest', col: 6, row: 0, name: 'Rift Arbalest' },
      { classId: 'arbalest', col: 7, row: 2, name: 'Siege Arbalest' },
    ],
  },
  {
    id: 'stage-3',
    number: 3,
    name: 'Cinder Sluice',
    subtitle: 'Alchemy Powder Basin',
    backdrop: './assets/bg-sandstone-outpost.webp',
    theme: 'sandstone',
    briefing: 'Crack paired Cinder Kegs across the sunken oil sluice to chain-blast heavy raiders in one turn.',
    rewardBonus: 300,
    parTurns: 6,
    layout: [
      '.H..C.H.X',
      '....KE..X',
      '.C..K..C.',
      '.H..E...X',
      '....C.K.X',
      '.H......X',
    ],
    playerSpawns: [
      { classId: 'warden', col: 2, row: 2 },
      { classId: 'marksman', col: 1, row: 0 },
      { classId: 'alchemist', col: 1, row: 4 },
    ],
    enemySpawns: [
      { classId: 'raider', col: 5, row: 2, name: 'Sluice Reaver' },
      { classId: 'raider', col: 5, row: 3, name: 'Powder Guard' },
      { classId: 'arbalest', col: 6, row: 0, name: 'Canyon Arbalest' },
      { classId: 'arbalest', col: 7, row: 3, name: 'Rift Arbalest' },
    ],
  },
  {
    id: 'stage-4',
    number: 4,
    name: 'Slag Conduit',
    subtitle: 'Active Smelter Vents',
    backdrop: './assets/bg-brass-citadel.webp',
    theme: 'citadel',
    hasSmelterVents: true,
    briefing: 'Shove hostiles onto telegraphed ERUPT 1T grates before end-of-round magma surges detonate.',
    rewardBonus: 360,
    parTurns: 6,
    layout: [
      '.H.C..H.X',
      '...EK...X',
      '.C..E.C..',
      '.H..K..CX',
      '....E...X',
      '.H..C...X',
    ],
    playerSpawns: [
      { classId: 'warden', col: 2, row: 2 },
      { classId: 'marksman', col: 1, row: 0 },
      { classId: 'alchemist', col: 1, row: 5 },
    ],
    enemySpawns: [
      { classId: 'raider', col: 5, row: 2, name: 'Slag Warden' },
      { classId: 'raider', col: 5, row: 4, name: 'Kiln Breaker' },
      { classId: 'arbalest', col: 6, row: 0, name: 'Vent Arbalest' },
      { classId: 'arbalest', col: 6, row: 3, name: 'Citadel Marksman' },
    ],
  },
  {
    id: 'stage-5',
    number: 5,
    name: 'Iron Bastion Gate',
    subtitle: 'Fortified Inner Redoubt',
    backdrop: './assets/bg-brass-citadel.webp',
    theme: 'citadel',
    hasSmelterVents: true,
    briefing: 'Breach dual barricades guarding the inner gate using Arc Piercer, High Ground, and timed eruptions.',
    rewardBonus: 420,
    parTurns: 7,
    layout: [
      '.H..C.H.X',
      '..C.EK..X',
      '....C....',
      '.H.K..C.X',
      '..C.E...X',
      '.H..C..KX',
    ],
    playerSpawns: [
      { classId: 'warden', col: 2, row: 2 },
      { classId: 'marksman', col: 1, row: 0 },
      { classId: 'alchemist', col: 1, row: 5 },
    ],
    enemySpawns: [
      { classId: 'raider', col: 5, row: 2, name: 'Bastion Crusher' },
      { classId: 'raider', col: 5, row: 4, name: 'Gate Enforcer' },
      { classId: 'arbalest', col: 6, row: 0, name: 'Tower Arbalest' },
      { classId: 'arbalest', col: 7, row: 3, name: 'Gate Arbalest' },
    ],
  },
  {
    id: 'stage-6',
    number: 6,
    name: 'Brass Furnace Citadel',
    subtitle: 'Boss: Furnace Juggernaut',
    backdrop: './assets/bg-brass-citadel.webp',
    theme: 'citadel',
    isBossStage: true,
    hasSmelterVents: true,
    briefing: 'Chain twin kegs into Furnace Juggernaut and survive Phase 2 Overheat vents to break the Citadel.',
    rewardBonus: 550,
    parTurns: 7,
    layout: [
      '.H..C..HX',
      '....K...X',
      '.C..K.C..',
      '.H..E.C.X',
      '....E...X',
      '.H..C...X',
    ],
    playerSpawns: [
      { classId: 'warden', col: 2, row: 2 },
      { classId: 'marksman', col: 1, row: 0 },
      { classId: 'alchemist', col: 1, row: 5 },
    ],
    enemySpawns: [
      { classId: 'juggernaut', col: 5, row: 2, name: 'Furnace Juggernaut' },
      { classId: 'raider', col: 5, row: 4, name: 'Crucible Guard' },
      { classId: 'arbalest', col: 7, row: 0, name: 'Citadel Arbalest' },
    ],
  },
];

export function getStageById(stageId) {
  return CAMPAIGN_STAGES.find((stage) => stage.id === stageId) ?? CAMPAIGN_STAGES[0];
}

export function getTileMeta(terrainId) {
  return TERRAIN_TYPES[terrainId] ?? TERRAIN_TYPES.sandstone;
}

export function createBoardGrid(stage) {
  return stage.layout.map((rowStr, row) =>
    rowStr.split('').map((ch, col) => ({
      col,
      row,
      terrain: CHAR_TO_TERRAIN[ch] ?? 'sandstone',
      erupting: false,
    }))
  );
}

export function igniteTileToEmber(grid, col, row) {
  const tile = grid[row]?.[col];
  if (!tile) return false;
  if (tile.terrain === 'sandstone') {
    tile.terrain = 'ember';
    return true;
  }
  return false;
}

export function telegraphSmelterEruptions(grid, units, rng, count = 2) {
  const nearUnits = [];
  const otherTiles = [];
  for (let row = 0; row < grid.length; row++) {
    for (let col = 0; col < grid[row].length; col++) {
      const tile = grid[row][col];
      if (tile.erupting) continue;
      if (tile.terrain !== 'sandstone' && tile.terrain !== 'ember') continue;
      const close = units.some(
        (u) => u.alive && Math.abs(u.col - col) + Math.abs(u.row - row) <= 2
      );
      if (close) nearUnits.push(tile);
      else otherTiles.push(tile);
    }
  }
  const pool = [...nearUnits, ...otherTiles];
  const chosen = [];
  while (chosen.length < count && pool.length > 0) {
    const idx = Math.floor(rng() * Math.min(pool.length, nearUnits.length || pool.length));
    const picked = pool.splice(idx, 1)[0];
    picked.erupting = true;
    chosen.push({ col: picked.col, row: picked.row });
  }
  return chosen;
}
