// Brass-alchemy expedition relics (equip up to 2) granting build-defining tactical bonuses.

export const RELIC_CATALOG = [
  {
    id: 'sunstone-lens',
    name: 'Sunstone Lens',
    shortTag: '+10% High DMG • +10% Crit',
    description: 'High Ground attacks deal +10% extra damage and gain +10% critical hit chance.',
    highGroundDmgBonus: 0.1,
    critBonus: 10,
    pushHazardBonus: 0,
    burnDotBonus: 0,
    burnComboBonus: 0,
    startingWardenShield: 0,
  },
  {
    id: 'bellows-gauntlet',
    name: 'Bellows Gauntlet',
    shortTag: '+4 Push & Hazard DMG',
    description: 'Shield pushes and knockback collisions into Ember, Chasm, or Cover deal +4 bonus damage.',
    highGroundDmgBonus: 0,
    critBonus: 0,
    pushHazardBonus: 4,
    burnDotBonus: 0,
    burnComboBonus: 0,
    startingWardenShield: 0,
  },
  {
    id: 'cinder-bandolier',
    name: 'Cinder Bandolier',
    shortTag: '+2 Burn DoT • +10% Burn Combo',
    description: 'Burning enemies suffer +2 damage per tick and take +10% bonus damage from Voltaic combos.',
    highGroundDmgBonus: 0,
    critBonus: 0,
    pushHazardBonus: 0,
    burnDotBonus: 2,
    burnComboBonus: 0.1,
    startingWardenShield: 0,
  },
  {
    id: 'aegis-rivets',
    name: 'Aegis Rivet Plate',
    shortTag: 'Warden Starts w/ 2T Guard',
    description: 'Bastion Warden deploys into every sector protected by 2 turns of Aegis Guard (-35% DMG taken).',
    highGroundDmgBonus: 0,
    critBonus: 0,
    pushHazardBonus: 0,
    burnDotBonus: 0,
    burnComboBonus: 0,
    startingWardenShield: 2,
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
  };
  for (const relic of getEquippedRelics(equippedIds)) {
    mods.highGroundDmgBonus += relic.highGroundDmgBonus;
    mods.critBonus += relic.critBonus;
    mods.pushHazardBonus += relic.pushHazardBonus;
    mods.burnDotBonus += relic.burnDotBonus;
    mods.burnComboBonus += relic.burnComboBonus;
    mods.startingWardenShield = Math.max(mods.startingWardenShield, relic.startingWardenShield);
  }
  return mods;
}
