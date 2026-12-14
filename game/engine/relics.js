// Brass-alchemy expedition relics (equip up to 2) granting build-defining tactical bonuses.

export const RELIC_CATALOG = [
  {
    id: 'sunstone-lens',
    name: 'Sunstone Lens',
    shortTag: '+10% High DMG • +10% Crit',
    description: 'High Ground attacks deal +10% extra damage and gain +10% critical hit chance.',
    highGroundDmgBonus: 0.1,
    critBonus: 10,
  },
  {
    id: 'bellows-gauntlet',
    name: 'Bellows Gauntlet',
    shortTag: '+4 Push & Hazard DMG',
    description: 'Push collisions, Ember, Chasm, and Eruption triggers deal +4 bonus damage.',
    pushHazardBonus: 4,
  },
  {
    id: 'cinder-bandolier',
    name: 'Cinder Bandolier',
    shortTag: '+2 Burn DoT • +10% Burn Combo',
    description: 'Burning enemies suffer +2 damage per tick and take +10% bonus damage from Voltaic combos.',
    burnDotBonus: 2,
    burnComboBonus: 0.1,
  },
  {
    id: 'aegis-rivets',
    name: 'Aegis Rivet Plate',
    shortTag: 'Warden Starts w/ 2T Guard',
    description: 'Bastion Warden deploys into every sector protected by 2 turns of Aegis Guard (-35% DMG taken).',
    startingWardenShield: 2,
  },
  {
    id: 'flank-compass',
    name: 'Flank Compass',
    shortTag: '+10% Flank DMG • +1 Move T1',
    description: 'Flanking attacks gain +10% extra damage (+25% total) and squad units gain +1 Move on Turn 1.',
    flankDmgBonus: 0.1,
    turnOneMoveBonus: 1,
  },
  {
    id: 'alchemical-fuse',
    name: 'Alchemical Fuse',
    shortTag: '+4 Keg Blast • Ignites Cross',
    description: 'Cinder Keg blasts deal +4 DMG and ignite cardinal sandstone tiles around each detonated keg.',
    kegBlastBonus: 4,
    kegCardinalsIgnite: 1,
  },
  {
    id: 'voltaic-capacitor',
    name: 'Voltaic Capacitor',
    shortTag: '+12% Crit DMG • +10% Cover Hit',
    description: 'Critical strikes deal +12% extra damage and ranged shots negate 10% Stone Cover hit penalty.',
    critDmgBonus: 0.12,
    coverHitNegation: 10,
  },
  {
    id: 'furnace-siphon',
    name: 'Furnace Siphon',
    shortTag: 'Heal +5 on Hazard/Keg Kill',
    description: 'Whenever an enemy dies to Ember, Chasm, Eruption, Push, or Cinder Keg blast, attacker heals 5 HP.',
    hazardKillHeal: 5,
  },
];

export function getRelicById(id) {
  return RELIC_CATALOG.find((r) => r.id === id) ?? null;
}

export function getEquippedRelics(equippedIds = []) {
  return equippedIds.map(getRelicById).filter(Boolean);
}

export function getRelicModifiers(equippedIds = []) {
  const mods = {
    highGroundDmgBonus: 0,
    critBonus: 0,
    pushHazardBonus: 0,
    burnDotBonus: 0,
    burnComboBonus: 0,
    startingWardenShield: 0,
    flankDmgBonus: 0,
    turnOneMoveBonus: 0,
    kegBlastBonus: 0,
    kegCardinalsIgnite: 0,
    critDmgBonus: 0,
    coverHitNegation: 0,
    hazardKillHeal: 0,
  };
  for (const relic of getEquippedRelics(equippedIds)) {
    mods.highGroundDmgBonus += relic.highGroundDmgBonus || 0;
    mods.critBonus += relic.critBonus || 0;
    mods.pushHazardBonus += relic.pushHazardBonus || 0;
    mods.burnDotBonus += relic.burnDotBonus || 0;
    mods.burnComboBonus += relic.burnComboBonus || 0;
    mods.startingWardenShield = Math.max(mods.startingWardenShield, relic.startingWardenShield || 0);
    mods.flankDmgBonus += relic.flankDmgBonus || 0;
    mods.turnOneMoveBonus += relic.turnOneMoveBonus || 0;
    mods.kegBlastBonus += relic.kegBlastBonus || 0;
    mods.kegCardinalsIgnite = Math.max(mods.kegCardinalsIgnite, relic.kegCardinalsIgnite || 0);
    mods.critDmgBonus += relic.critDmgBonus || 0;
    mods.coverHitNegation += relic.coverHitNegation || 0;
    mods.hazardKillHeal += relic.hazardKillHeal || 0;
  }
  return mods;
}
