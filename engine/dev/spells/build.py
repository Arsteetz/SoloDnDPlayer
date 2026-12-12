import json, re
S = json.load(open('/tmp/spells/raw.json'))
ABIL = {'Strength':'str','Dexterity':'dex','Constitution':'con','Intelligence':'int','Wisdom':'wis','Charisma':'cha'}
def slug(n): return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', n.lower().replace('’','').replace("'", '')))
# Hand-written effects (engine effect mods). turns = rounds.
EFFECTS = {
 'Bless': {'mods': {'attackBonusDice': '1d4', 'saveBonusDice': '1d4'}, 'turns': 10, 'targets': 3, 'upcastTargets': 1, 'who': 'allies'},
 'Bane': {'mods': {'attackBonusDice': '-1d4', 'saveBonusDice': '-1d4'}, 'turns': 10, 'targets': 3, 'upcastTargets': 1, 'who': 'foes', 'anyone': True},   # anyone: "creatures of your choice", so a party member can be picked too (js/battle.js)
 'Shield of Faith': {'mods': {'acBonus': 2}, 'turns': 100, 'targets': 1, 'who': 'allies'},
 'Shield': {'mods': {'acBonus': 5}, 'turns': 1, 'targets': 1, 'who': 'self'},
 'Guidance': {'mods': {'checkBonusDice': '1d4'}, 'turns': 10, 'targets': 1, 'who': 'allies'},
 'Mage Armor': {'mods': {'acBase': 13}, 'turns': 4800, 'targets': 1, 'who': 'allies'},
 'Heroism': {'mods': {'immune': ['frightened'], 'tempHpEachTurn': 'mod'}, 'turns': 10, 'targets': 1, 'upcastTargets': 1, 'who': 'allies'},
 'Faerie Fire': {'mods': {'attackersAdv': True}, 'turns': 10, 'who': 'foes'},
 "Hunter's Mark": {'mods': {'targetDamageDice': '1d6'}, 'turns': 600, 'targets': 1, 'who': 'foes'},
 'Hex': {'mods': {'targetDamageDice': '1d6'}, 'turns': 600, 'targets': 1, 'who': 'foes'},
 'Blur': {'mods': {'attackersDis': True}, 'turns': 10, 'who': 'self'},
 'Haste': {'mods': {'acBonus': 2, 'advSaves': ['dex']}, 'turns': 10, 'targets': 1, 'who': 'allies'},
 'Protection from Evil and Good': {'mods': {}, 'turns': 100, 'targets': 1, 'who': 'allies'},
 'Aid': {'mods': {'maxHp': 5}, 'turns': 4800, 'targets': 3, 'who': 'allies'},
 'Resistance': {'mods': {}, 'turns': 10, 'targets': 1, 'who': 'allies'},
 'Barkskin': {'mods': {'acMin': 17}, 'turns': 600, 'targets': 1, 'who': 'allies'},
 'Longstrider': {'mods': {'speedBonus': 10}, 'turns': 600, 'targets': 1, 'who': 'allies'},
}
CONDS = ['Blinded','Charmed','Deafened','Frightened','Grappled','Incapacitated','Invisible','Paralyzed','Petrified','Poisoned','Prone','Restrained','Stunned','Unconscious']
out = {}
for name, s in S.items():
    t = s['text']; m = s['meta']
    ctraw = m['Casting Time']
    ct = 'bonus' if ctraw.startswith('Bonus Action') else 'reaction' if ctraw.startswith('Reaction') else 'action' if ctraw.startswith('Action') else ctraw.split(' or ')[0].lower()
    d = dict(name=name, level=s['level'], school=s['school'], classes=s['classes'], castTime=ct, castTimeText=ctraw,
             ritual='Ritual' in ctraw, range=m['Range'], components=re.sub(r'(\w) ?- ([a-z])', r'\1\2', m['Components']), duration=m['Duration'].replace('Concentration, ', ''),
             concentration=m['Duration'].startswith('Concentration'))
    # attack / save
    am = re.search(r'\b(melee|ranged) spell attack', t, re.I)
    if am: d['attack'] = am.group(1).lower()
    sm = re.search(r'(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw', t)
    if sm and not am: d['save'] = ABIL[sm.group(1)]
    if d.get('save') and re.search(r'half as much damage', t): d['saveHalf'] = True
    # damage (first sentence mentioning damage dice); take dice+type pairs
    dmg = re.findall(r'(\d+d\d+(?: ?\+ ?\d+)?) (Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder) damage', t)
    if dmg:
        seen = []; 
        for dice, typ in dmg:
            dice = dice.replace(' ', '')
            if (dice, typ) not in seen: seen.append((dice, typ))
        d['damage'] = [{'dice': a, 'type': b} for a, b in seen[:2]]
    if not dmg:
        em = re.search(r'(\w+) damage equal to (\d+d\d+) plus your spellcasting ability modifier', t)
        em2 = re.search(r'(\d+d\d+) plus your spellcasting ability modifier[^.]*?(Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder) damage', t)
        if em: d['damage'] = [{'dice': em.group(2), 'type': em.group(1), 'addMod': True}]
        elif em2: d['damage'] = [{'dice': em2.group(1), 'type': em2.group(2), 'addMod': True}]
    hm = re.search(r'regains? (?:a number of )?Hit Points equal to (\d+d\d+|\d+)( plus your spellcasting ability modifier)?', t)
    if hm: d['heal'] = {'dice': hm.group(1), 'addMod': bool(hm.group(2))}
    elif re.search(r'restoring (\d+) Hit Points', t): d['heal'] = {'dice': re.search(r'restoring (\d+) Hit Points', t).group(1), 'addMod': False}
    if s['level'] == 0 and re.search(r'increases by \d*d\d+ when you reach levels? 5', t): d['cantripScale'] = True
    if s['level'] == 0 and name == 'Eldritch Blast': d['cantripBeams'] = True
    um = re.search(r'(?:damage|healing)[^.]*? increases by (\d+d\d+|\d+) for (?:each|every) (?:spell )?slot level above (\d)', t)
    if um: d['upcast'] = {'dice': um.group(1), 'per': 1}
    tm = re.search(r'up to (two|three|four|five|six) creatures', t)
    if tm: d['targets'] = ['two','three','four','five','six'].index(tm.group(1)) + 2
    if re.search(r'one additional (?:creature|Humanoid|Beast) for each (?:spell )?slot level', t): d['upcastTargets'] = 1   # Hold Person: "one additional Humanoid", Animal Friendship: "...Beast"
    if re.search(r'\b(Sphere|Cone|Cube|Line|Emanation|Cylinder)\b', t) and (d.get('save') or d.get('damage')): d['area'] = True
    cm = re.search(r'(?:on a failed save|fails?[^.]*?save|saving throw or)[^.]*?(?:has|have|gains?) the (' + '|'.join(CONDS) + r') condition', t, re.I)
    if cm: d['condition'] = cm.group(1).lower()
    if name in EFFECTS: d['effect'] = EFFECTS[name]
    t = re.sub(r'(\w)- ([a-z])', r'\1\2', t)   # words split across PDF lines
    d['text'] = t
    out[slug(name)] = d
# corrections for a few spells the text patterns miss
fix = {
 'magic-missile': {'damage': [{'dice': '1d4+1', 'type': 'Force'}], 'darts': 3, 'autoHit': True, 'upcast': {'darts': 1}},
 'eldritch-blast': {'damage': [{'dice': '1d10', 'type': 'Force'}], 'attack': 'ranged'},
 'cure-wounds': {'heal': {'dice': '2d8', 'addMod': True}, 'upcast': {'dice': '2d8', 'per': 1}},
 'healing-word': {'heal': {'dice': '2d4', 'addMod': True}, 'upcast': {'dice': '2d4', 'per': 1}},
 'mass-healing-word': {'targets': 6},
 'scorching-ray': {'rays': 3, 'damage': [{'dice': '2d6', 'type': 'Fire'}]},
 'guiding-bolt': {'nextAttackAdv': True},
 'chill-touch': {'attack': 'melee', 'castTime': 'action', 'castTimeText': 'Action', 'range': 'Touch'},
 'spare-the-dying': {'stabilize': True},
 'sleep': {'save': 'wis', 'condition': 'incapacitated'},
 'mass-cure-wounds': {'heal': {'dice': '5d8', 'addMod': True}, 'targets': 6, 'upcast': {'dice': '1d8', 'per': 1}},
 'spiritual-weapon': {'repeat': 'bonus', 'upcast': {'dice': '1d8', 'per': 1}},
 'flaming-sphere': {'repeat': 'bonus'},
 'moonbeam': {'repeat': 'action'},
 'call-lightning': {'repeat': 'action'},
 # audit batch 10: the parts these spells left to the player
 'vampiric-touch': {'drain': 0.5, 'repeat': 'action'},
 'conjure-fey': {'condition': 'frightened', 'condTurn': True, 'repeat': 'bonus'},
 'arcane-hand': {'upcast': {'dice': '2d8', 'per': 1}, 'repeat': 'bonus'},
 'bestow-curse': {'concUpTo': 4},
 'prayer-of-healing': {'heal': {'dice': '2d8', 'addMod': True}, 'targets': 5, 'maxTargets': 5, 'upcast': {'dice': '1d8', 'per': 1}},
 'chromatic-orb': {'damage': [{'dice': '3d8', 'type': 'Acid/Cold/Fire/Lightning/Poison/Thunder'}], 'upcast': {'dice': '1d8', 'per': 1}},
}
for k, v in fix.items():
    if k in out: out[k].update(v)
    else: print('missing fix target', k)
# what happens when the spell is cast (spell damage fixes): drop damage that only comes from a mishap or later, split the rest
ALL6 = ['str', 'dex', 'con', 'int', 'wis', 'cha']
DROP = {k: ['damage'] for k in ['dimension-door', 'teleport', 'fire-shield', 'wish', 'meld-into-stone', 'giant-insect', 'divine-favor', 'bestow-curse', 'geas', 'web', 'dream']}
DROP['contact-other-plane'] = ['damage', 'save', 'condition']
DROP['holy-aura'] = ['save', 'condition']
DROP['storm-of-vengeance'] = ['saveHalf']
DROP['prismatic-spray'] = ['condition']
DROP['ice-knife'] = ['upcast']
DROP['disintegrate'] = ['area']
# damage that comes on later turns, not when cast (js/spellrules.js batch 7 rolls it): the hound's bite, the pack, the phantasm
DROP['faithful-hound'] = ['damage', 'save']
DROP['conjure-animals'] = ['damage', 'save', 'upcast']
DROP['phantasmal-force'] = ['damage']
SET = {
 'holy-aura': {'effect': {'mods': {'advSaves': ALL6, 'attackersDis': True}, 'turns': 10, 'who': 'allies'}},
 'heat-metal': {'saveRider': True},
 'searing-smite': {'saveRider': True},
 'power-word-kill': {'killAt': 100},
 'acid-arrow': {'damage': [{'dice': '4d4', 'type': 'Acid'}], 'later': {'dice': '2d4', 'type': 'Acid', 'upcast': True}, 'missHalf': True},
 'vitriolic-sphere': {'damage': [{'dice': '10d4', 'type': 'Acid'}], 'later': {'dice': '5d4', 'type': 'Acid'}, 'saveHalf': True},
 'ice-knife': {'damage': [{'dice': '1d10', 'type': 'Piercing'}], 'burst': {'save': 'dex', 'dice': '2d6', 'type': 'Cold', 'upcast': '1d6'}},
 'spirit-guardians': {'damage': [{'dice': '3d8', 'type': 'Radiant', 'evilType': 'Necrotic'}]},
 'weird': {'damage': [{'dice': '10d10', 'type': 'Psychic'}], 'repeatDamage': {'dice': '5d10', 'type': 'Psychic'}},
 'tsunami': {'damage': [{'dice': '6d10', 'type': 'Bludgeoning'}]},
 'storm-of-vengeance': {'damage': [{'dice': '2d6', 'type': 'Thunder'}]},
 'prismatic-spray': {'damage': [{'dice': '12d6', 'type': 'Fire'}], 'saveHalf': True, 'rays': None, 'prismatic': ['Fire', 'Acid', 'Lightning', 'Poison', 'Cold', 'restrained', 'blinded']},
}
# "creature(s) of your choice" in a harmful spell: foes by default, a party member can be picked too (js/battle.js; Bane has it in its effect).
# A party member makes the repeated saves of Sleep, Weird, Slow and Hideous Laughter at the end of their turns (js/spellrules.js).
for k in ['compulsion', 'dissonant-whispers', 'enthrall', 'sleep', 'weird', 'slow', 'hideous-laughter', 'eyebite', 'divine-word']: SET.setdefault(k, {})['anyone'] = True
for k, ks in DROP.items():
    for f in ks: out[k].pop(f, None)
for k, v in SET.items():
    for f, x in v.items():
        if x is None: out[k].pop(f, None)
        else: out[k][f] = x
js = '// SRD 5.2.1 spells (CC-BY-4.0, Wizards of the Coast), parsed from the SRD by engine/dev (see engine/README.md).\n' \
     '// SRDEngine.SPELLS[slug] = { name, level, school, classes, castTime: action|bonus|reaction|..., range, duration, concentration,\n' \
     '//   ritual, attack: melee|ranged, save: str|dex|..., saveHalf, damage: [{dice, type}], heal: {dice, addMod}, cantripScale,\n' \
     '//   upcast: {dice, per}, targets, upcastTargets, area, condition, effect: {mods, turns, targets, who, anyone}, anyone, text,\n' \
     '//   saveRider (the damage lands whatever the save), killAt (Power Word Kill), later {dice, type, upcast} (on a hit or failed save, at the\n' \
     '//   end of the target\'s next turn), burst {save, dice, type, upcast} (Ice Knife), evilType (Spirit Guardians), repeatDamage (Weird),\n' \
     '//   prismatic (Prismatic Spray\'s rays) }\n' \
     '(function (root) {\n  const E = root.SRDEngine = root.SRDEngine || {};\n  E.SPELLS = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n' \
     "  // Player's Handbook names for spells the SRD lists under a shorter name: both names find the same spell.\n" \
     '  E.SPELL_ALIASES = { "bigbys-hand": "arcane-hand", "drawmijs-instant-summons": "instant-summons", "evards-black-tentacles": "black-tentacles", "leomunds-secret-chest": "secret-chest",\n' \
     '    "leomunds-tiny-hut": "tiny-hut", "melfs-acid-arrow": "acid-arrow", "mordenkainens-faithful-hound": "faithful-hound", "mordenkainens-magnificent-mansion": "magnificent-mansion",\n' \
     '    "mordenkainens-private-sanctum": "private-sanctum", "mordenkainens-sword": "arcane-sword", "nystuls-magic-aura": "arcanists-magic-aura", "otilukes-freezing-sphere": "freezing-sphere",\n' \
     '    "otilukes-resilient-sphere": "resilient-sphere", "ottos-irresistible-dance": "irresistible-dance", "rarys-telepathic-bond": "telepathic-bond", "tashas-hideous-laughter": "hideous-laughter",\n' \
     '    "tensers-floating-disk": "floating-disk" };\n' \
     '  E.spellSlug = n => { const k = String(n || "").toLowerCase().replace(/[’\']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); return E.SPELLS[k] ? k : E.SPELL_ALIASES[k] || k; };\n' \
     '  E.findSpell = n => E.SPELLS[E.spellSlug(n)] || null;\n' \
     '  E.spellsFor = (cls, maxLevel = 9) => Object.entries(E.SPELLS).filter(([k, s]) => s.classes.includes(cls) && s.level <= maxLevel).map(([k, s]) => ({ slug: k, ...s }));\n' \
     '})(typeof window !== "undefined" ? window : globalThis);\n'
open('/tmp/spells/spells.js', 'w').write(js)
print(len(out), 'spells', len(js)//1024, 'KB')
for k in ['healing-word','bless','sacred-flame','fire-bolt','burning-hands','cure-wounds','guiding-bolt','thunderwave','shield','hold-person','fireball','inflict-wounds','ray-of-frost','spiritual-weapon','shatter','command']:
    v = dict(out[k]); v.pop('text'); v.pop('classes'); print(k, json.dumps(v, ensure_ascii=False))
