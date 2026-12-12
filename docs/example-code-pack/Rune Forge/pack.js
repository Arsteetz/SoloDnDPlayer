// The code half of the Rune Forge pack. The site runs each handler under "on" at that moment, alongside every other
// pack's handler. x.itemData(item) is this pack's own storage on an inventory item: no other pack can touch it by accident.
const RUNES = {
  Ember: { dice: '1d4', type: 'fire' },
  Frost: { dice: '1d4', type: 'cold' },
  Storm: { dice: '1d4', type: 'lightning' },
  Venom: { dice: '1d4', type: 'poison' }
};
SRDEngine.content.code('rune-forge', {
  on: {
    // a "Rune" picker on every weapon in the inventory
    itemControls(x) {
      if (!x.isWeapon) return [];
      const mine = x.itemData(x.item);
      return [{ label: 'Rune', value: mine.rune, options: Object.keys(RUNES), set(v) { mine.rune = v; } }];
    },
    // a hit with a weapon that carries a rune: the rune's damage on top
    hit(x) {
      const rune = x.item && RUNES[x.itemData(x.item).rune];
      if (rune) x.add(rune.dice, rune.type, `${x.itemData(x.item).rune} rune`);
    },
    rest(x) { if (x.kind === 'long') x.say('Rune Forge: you can carve different runes into your weapons.'); }
  }
});
