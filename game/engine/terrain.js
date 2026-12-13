// Terrain types, tactical tile modifiers, and the 3 handcrafted 9x6 campaign battlefields.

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
};

const CHAR_TO_TERRAIN = {
  '.': 'sandstone',
  'H': 'high_ground',
  'C': 'cover',
  'E': 'ember',
  'X': 'chasm',
};

export const CAMPAIGN_STAGES = [
  {
    id: 'stage-1',
    number: 1,
    name: 'Sunspire Outpost',
    subtitle: 'Outer Canyon Perimeter',
    backdrop: './assets/bg-sandstone-outpost.webp',
    theme: 'sandstone',
    briefing: 'Hold the elevated western terrace, shield-bash raiders into oil pools or the east gorge, and break the patrol.',
    rewardBonus: 180,
    parTurns: 5,
    layout: [
      '.H..C...X',
      '.H..E..CX',
      '....C....',
      '.H..E...X',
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
    briefing: 'Cross the twin mesa bridge under arbalest crossfire. Use stone barricades to blunt bolts and ignite the center trench.',
    rewardBonus: 260,
    parTurns: 6,
    layout: [
      'X.H.C.H.X',
      'X...E...X',
      '..C.E.C..',
      '....E....',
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
      { classId: 'arbalest', col: 7, row: 3, name: 'Siege Arbalest' },
    ],
  },
  {
    id: 'stage-3',
    number: 3,
    name: 'Brass Furnace Citadel',
    subtitle: 'Boss Encounter: Furnace Juggernaut',
    backdrop: './assets/bg-brass-citadel.webp',
    theme: 'citadel',
    isBossStage: true,
    briefing: 'Storm the molten smelter court. Leverage bronze gantries and combine Burn + Voltaic combos to topple the Furnace Juggernaut.',
    rewardBonus: 420,
    parTurns: 7,
    layout: [
      '.H..C..HX',
      '....E...X',
      '.C..E.C..',
      '.H....C.X',
      '....E...X',
      '.H..C...X',
    ],
    playerSpawns: [
      { classId: 'warden', col: 2, row: 2 },
      { classId: 'marksman', col: 1, row: 0 },
      { classId: 'alchemist', col: 1, row: 5 },
    ],
    enemySpawns: [
      { classId: 'juggernaut', col: 6, row: 2, name: 'Furnace Juggernaut' },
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
    }))
  );
}

export function igniteTileToEmber(grid, col, row) {
  if (!grid[row] || !grid[row][col]) return false;
  const tile = grid[row][col];
  if (tile.terrain === 'sandstone') {
    tile.terrain = 'ember';
    return true;
  }
  return false;
}
