// =====================================================================
// SRD MAGIC ITEMS (starter set): from the System Reference Document 5.2.1
// (CC-BY-4.0), summarized. A content pack in the format of engine/content.js.
// "+1 Longsword", "+2 Chain Mail" and "+1 Shield" work by name and need no entry here.
// More items can be added in this file or in a pack of your own.
// themes: the DMG's magic item tables a Common or Uncommon item is on; a Bastion facility crafts from its own (js/bastion.js).
// =====================================================================
SRDEngine.content.register({
  id: 'srd-items', name: 'SRD 5.2.1 magic items', version: 1, license: 'CC-BY-4.0',
  items: {
    // ---------- Potions ----------
    'potion-of-healing': { name: 'Potion of Healing', type: 'potion', rarity: 'common', themes: ['implements', 'relics'], use: { heal: '2d4+2', consumable: true }, text: 'Drink it (Bonus Action) to regain 2d4 + 2 HP.' },
    'potion-of-healing-greater': { name: 'Potion of Greater Healing', type: 'potion', rarity: 'uncommon', themes: ['implements', 'relics'], use: { heal: '4d4+4', consumable: true }, text: 'Regain 4d4 + 4 HP.' },
    'potion-of-healing-superior': { name: 'Potion of Superior Healing', type: 'potion', rarity: 'rare', use: { heal: '8d4+8', consumable: true }, text: 'Regain 8d4 + 8 HP.' },
    'potion-of-healing-supreme': { name: 'Potion of Supreme Healing', type: 'potion', rarity: 'very rare', use: { heal: '10d4+20', consumable: true }, text: 'Regain 10d4 + 20 HP.' },
    'potion-of-heroism': { name: 'Potion of Heroism', type: 'potion', rarity: 'rare', use: { tempHp: 10, consumable: true, self: { name: 'Potion of Heroism', mods: { attackBonusDice: '1d4', saveBonusDice: '1d4' }, rounds: 600 } }, text: '10 Temporary HP for 1 hour, and Bless for the same time without Concentration. Applied automatically.' },
    // ---------- Protection ----------
    'cloak-of-protection': { name: 'Cloak of Protection', type: 'wondrous', rarity: 'uncommon', themes: ['arcana', 'implements'], attune: true, mods: { acBonus: 1, saveBonus: 1 }, text: '+1 to AC and saving throws while you wear it. Applied automatically.' },
    'ring-of-protection': { name: 'Ring of Protection', type: 'ring', rarity: 'rare', attune: true, mods: { acBonus: 1, saveBonus: 1 }, text: '+1 to AC and saving throws while you wear it. Applied automatically.' },
    'bracers-of-defense': { name: 'Bracers of Defense', type: 'wondrous', rarity: 'rare', attune: true, fx: [{ type: 'ac', value: 2, when: 'noArmorNoShield' }], text: '+2 AC while you wear no armor and use no Shield. Applied automatically.' },
    'brooch-of-shielding': { name: 'Brooch of Shielding', type: 'wondrous', rarity: 'uncommon', themes: ['arcana'], attune: true, mods: { resist: ['force'] }, text: 'Resistance to Force damage, and immunity to Magic Missile. Applied automatically (the resistance).' },
    'sentinel-shield': { name: 'Sentinel Shield', type: 'shield', rarity: 'uncommon', themes: ['armaments'], fx: [{ type: 'adv', target: 'initiative' }, { type: 'adv', target: 'skill_perception' }], text: 'While you hold it: Advantage on Initiative and Wisdom (Perception) checks. Applied automatically.' },
    'necklace-of-adaptation': { name: 'Necklace of Adaptation', type: 'wondrous', rarity: 'uncommon', themes: ['arcana'], attune: true, fx: [{ type: 'adv', target: 'save_vs_poisoned' }], text: 'Breathe normally in any environment; Advantage on saves to avoid or end Poisoned.' },
    'periapt-of-health': { name: 'Periapt of Health', type: 'wondrous', rarity: 'uncommon', themes: ['arcana', 'relics'], attune: true, charges: 1, recharge: 'dawn', fx: [{ type: 'adv', target: 'save_vs_poisoned' }], use: { heal: '2d4+2' }, text: 'Magic action: regain 2d4 + 2 HP, once per dawn. Advantage on saves to avoid or end Poisoned.' },
    'periapt-of-wound-closure': { name: 'Periapt of Wound Closure', type: 'wondrous', rarity: 'uncommon', themes: ['relics'], attune: true, text: 'A Death Saving Throw of 9 or lower counts as a 10. Hit Point Dice you roll to heal restore double.' },
    'stone-of-good-luck': { name: 'Stone of Good Luck', type: 'wondrous', rarity: 'uncommon', themes: ['implements'], attune: true, mods: { saveBonus: 1 }, text: '+1 to ability checks and saving throws while it\'s on you (saves applied automatically; add +1 to checks yourself).' },
    'cloak-of-elvenkind': { name: 'Cloak of Elvenkind', type: 'wondrous', rarity: 'uncommon', themes: ['implements'], attune: true, mods: { advSkills: ['stealth'] }, text: 'Advantage on Dexterity (Stealth) checks, and Perception checks to see you have Disadvantage.' },
    'boots-of-elvenkind': { name: 'Boots of Elvenkind', type: 'wondrous', rarity: 'uncommon', themes: ['implements'], mods: { advSkills: ['stealth'] }, text: 'Your steps make no sound; Advantage on Dexterity (Stealth) checks.' },
    'ring-of-free-action': { name: 'Ring of Free Action', type: 'ring', rarity: 'rare', attune: true, fx: [{ type: 'condImmune', value: ['paralyzed', 'restrained'] }], text: 'Difficult Terrain costs no extra movement; magic can\'t reduce your Speed or make you Paralyzed or Restrained.' },
    'adamantine-armor': { name: 'Adamantine Armor', type: 'armor', rarity: 'uncommon', themes: ['armaments'], text: 'Medium or heavy armor: any Critical Hit against you becomes a normal hit.' },
    // ---------- Weapons (name the weapon on your sheet after the item, e.g. "Frost Brand Longsword") ----------
    'dagger-of-venom': { name: 'Dagger of Venom', type: 'weapon', rarity: 'rare', bonus: 1, weapon: { base: 'Dagger' }, text: '+1 dagger. Once per dawn, a Bonus Action coats it with poison: the next creature hit makes a DC 15 CON save or takes 2d10 Poison and is Poisoned for 1 minute.' },
    'dragon-slayer': { name: 'Dragon Slayer', type: 'weapon', rarity: 'rare', bonus: 1, weapon: { extraDamage: [{ dice: '3d6', type: 'weapon', vs: ['dragon'] }] }, text: '+1 weapon; +3d6 damage of its type against Dragons. Applied automatically.' },
    'giant-slayer': { name: 'Giant Slayer', type: 'weapon', rarity: 'rare', bonus: 1, weapon: { extraDamage: [{ dice: '2d6', type: 'weapon', vs: ['giant'] }] }, text: '+1 weapon; against Giants +2d6 damage and a DC 15 STR save or Prone (damage applied automatically).' },
    'frost-brand': { name: 'Frost Brand', type: 'weapon', rarity: 'very rare', attune: true, held: true, mods: { resist: ['fire'] }, weapon: { extraDamage: [{ dice: '1d6', type: 'cold' }] }, text: '+1d6 Cold damage on a hit; Resistance to Fire while you hold it. Applied automatically.' },
    'mace-of-disruption': { name: 'Mace of Disruption', type: 'weapon', rarity: 'rare', attune: true, weapon: { base: 'Mace', extraDamage: [{ dice: '2d6', type: 'radiant', vs: ['fiend', 'undead'] }] }, text: '+2d6 Radiant against Fiends and Undead; at 25 HP or fewer they make a DC 15 WIS save or are destroyed.' },
    'sword-of-wounding': { name: 'Sword of Wounding', type: 'weapon', rarity: 'rare', attune: true, weapon: { extraDamage: [{ dice: '2d6', type: 'necrotic' }] }, text: '+2d6 Necrotic on a hit, and a DC 15 CON save or the target can\'t regain HP for 1 hour.' },
    'vicious-weapon': { name: 'Vicious Weapon', type: 'weapon', rarity: 'rare', weapon: { extraDamage: [{ dice: '2d6', type: 'weapon' }] }, text: '+2d6 damage of the weapon\'s type to any creature it hits. Applied automatically.' },
    'berserker-axe': { name: 'Berserker Axe', type: 'weapon', rarity: 'rare', attune: true, bonus: 1, fx: [{ type: 'hp', value: 'level' }], text: '+1 axe; Max HP +1 per level while attuned (applied automatically). Cursed: see the SRD.' }
  }
});
