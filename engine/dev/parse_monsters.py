"""Parse SRD 5.2.1 monster stat blocks from column-split text into JSON."""
import re, json, sys

src = open(sys.argv[1], encoding='utf-8').read().split('\n')
SIZE = r'(Tiny|Small|Medium|Large|Huge|Gargantuan)'
TYPE_RE = re.compile(rf'^{SIZE}( or {SIZE})?( Swarm of Tiny)? [A-Z][A-Za-z]+.*,\s*[A-Za-z ]+$')

# 1. clean lines
lines = []
for l in src:
    l = l.strip()
    if not l or l.startswith('@@PAGE') or re.match(r'^\d+ System Reference Document 5\.2\.1$', l):
        continue
    if l == 'MOD SAVE MOD SAVE MOD SAVE':
        continue
    lines.append(l.replace('−', '-').replace('–', '-').replace('’', "'"))

# 2. find block starts (name line followed by type line then AC)
starts = [i - 1 for i in range(1, len(lines) - 1)
          if TYPE_RE.match(lines[i]) and lines[i + 1].startswith('AC ')]

def is_header(l):
    return len(l) < 40 and not re.search(r'[.:;,)]$', l) and l[0].isupper() and not re.search(r'\d', l)

def join(ls):
    out = ''
    for l in ls:
        if out.endswith('-') and l[:1].islower():
            out = out[:-1] + l
        else:
            out = (out + ' ' + l) if out else l
    return out

WORDNUM = {'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6}
ABIL = {'Strength': 'str', 'Dexterity': 'dex', 'Constitution': 'con', 'Intelligence': 'int', 'Wisdom': 'wis', 'Charisma': 'cha'}
DMG_RE = re.compile(r'(\d+) \((\d+d\d+(?: ?[+-] ?\d+)?)\) ([A-Z][a-z]+) damage(?: if ([^.]*?)(?=[.,—]| plus|$))?')
SMALL = {'of', 'the', 'and', 'or', 'a', 'an', 'to', 'in', 'on', 'with', 'from', 'for', 'at', 'by'}
ENTRY_RE = re.compile(r"^([A-Z][A-Za-z'\-]*(?: [A-Za-z'\-]+)*?)(?: \(([^)]*)\))?\. ?(.*)$")

def entry_start(l):
    m = ENTRY_RE.match(l)
    if not m: return None
    words = m.group(1).split(' ')
    if len(words) > 6: return None
    if not all(w[0].isupper() or w in SMALL for w in words): return None
    return m

def parse_dice(s):
    return s.replace(' ', '')

def parse_entry(name, tag, text):
    e = {'name': name, 'text': text}
    if tag:
        e['tag'] = tag
        m = re.match(r'Recharge (\d)(?:-(\d))?', tag)
        if m: e['recharge'] = int(m.group(1))
        m = re.match(r'(\d+)/Day', tag)
        if m: e['perDay'] = int(m.group(1))
    m = re.search(r'(Melee or Ranged|Melee|Ranged) Attack Roll: ([+-]\d+)', text)
    if m:
        e['kind'] = {'Melee': 'melee', 'Ranged': 'ranged', 'Melee or Ranged': 'melee_or_ranged'}[m.group(1)]
        e['toHit'] = int(m.group(2))
        r = re.search(r'reach (\d+) ft', text)
        if r: e['reach'] = int(r.group(1))
        r = re.search(r'range (\d+)(?:/(\d+))? ft', text)
        if r: e['range'] = [int(r.group(1)), int(r.group(2) or r.group(1))]
        hit = text.split('Hit:', 1)[1] if 'Hit:' in text else ''
        dmg = []
        hp = hit.split('Miss:')[0]
        for d in DMG_RE.finditer(hp):
            item = {'avg': int(d.group(1)), 'dice': parse_dice(d.group(2)), 'type': d.group(3).lower()}
            if d.group(4): item['if'] = d.group(4).strip()
            if re.search(r'\bor $', hp[:d.start()]): item['alt'] = True
            dmg.append(item)
        if not dmg:
            f = re.match(r'\s*(\d+) ([A-Z][a-z]+) damage', hp)
            if f: dmg.append({'avg': int(f.group(1)), 'dice': f.group(1), 'type': f.group(2).lower()})
        if dmg: e['damage'] = dmg
    m = re.search(r'(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw: DC (\d+)', text)
    if m and 'kind' not in e:
        e['kind'] = 'save'
        e['save'] = {'abil': ABIL[m.group(1)], 'dc': int(m.group(2))}
        fail = re.search(r'Failure:(.*?)(?:Success:|Failure or Success:|$)', text)
        dmg = []
        if fail:
            for d in DMG_RE.finditer(fail.group(1)):
                dmg.append({'avg': int(d.group(1)), 'dice': parse_dice(d.group(2)), 'type': d.group(3).lower()})
        if dmg: e['damage'] = dmg
        if re.search(r'Success: Half damage', text): e['save']['half'] = True
        conds = re.findall(r'has the ([A-Z][a-z]+) condition', fail.group(1) if fail else '')
        if conds: e['conditions'] = sorted(set(c.lower() for c in conds))
    elif m:
        e['save'] = {'abil': ABIL[m.group(1)], 'dc': int(m.group(2))}
    if 'kind' in e and e['kind'] != 'save':
        hit = text.split('Hit:', 1)[1] if 'Hit:' in text else ''
        # rider = what the hit does beyond damage
        rider = re.sub(r'^\s*\d+ \([^)]*\) [A-Z][a-z]+ damage((?:,? |—)(plus|or) \d+ \([^)]*\) [A-Z][a-z]+ damage( if [^.,—]*)?)*\.?\s*', '', hit).strip()
        rider = re.sub(r'^\s*\d+ [A-Z][a-z]+ damage\.?\s*', '', rider).strip()
        if rider: e['onHit'] = rider
        sv = re.search(r'(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw: DC (\d+)', hit)
        conds = []
        if sv:
            e['onHitSave'] = {'abil': ABIL[sv.group(1)], 'dc': int(sv.group(2))}
            e.pop('save', None)
            fail = re.search(r'(?:First )?Failure:(.*?)(?:Second Failure|Subsequent Failure|Success:|Failure or Success:|$)', hit)
            if fail and not re.search(r'\bor (the |have )', fail.group(1)):
                conds = re.findall(r'has the ([A-Z][a-z]+) condition', fail.group(1))
        else:
            simple = re.sub(r'If the target is an? (?:(?:Huge|Large|Medium) or smaller )?creature,?', '', rider)
            if not re.search(r'\bif\b|\bor (the |have )|\bchoice\b|\bunless\b', simple, re.I):
                conds = re.findall(r'has the ([A-Z][a-z]+) condition', simple)
            m2 = re.search(r'escape DC (\d+)', rider)
            if m2: e['escapeDC'] = int(m2.group(1))
        if conds: e['conditions'] = sorted(set(c.lower() for c in conds))
        if conds and re.search(r"until the end of (?:its|the target's) next turn", rider): e['condTurns'] = 1
    if name == 'Multiattack':
        m = re.search(r'makes (one|two|three|four|five|six) ', text)
        if m: e['count'] = WORDNUM[m.group(1)]
    return e

SECTIONS = {'Traits': 'traits', 'Actions': 'actions', 'Bonus Actions': 'bonusActions', 'Reactions': 'reactions', 'Legendary Actions': 'legendaryActions'}
monsters = []
for bi, s in enumerate(starts):
    end = starts[bi + 1] if bi + 1 < len(starts) else len(lines)
    blk = lines[s:end]
    # drop trailing group headers (e.g. "Gold Dragons", "Animals")
    while len(blk) > 3 and is_header(blk[-1]) and blk[-1] not in SECTIONS:
        blk.pop()
    m = {'name': blk[0]}
    tl = blk[1]
    m['size'] = tl.split(' ')[0]
    typ, align = tl.rsplit(',', 1)
    m['type'] = re.sub(rf'^{SIZE}( or {SIZE})? ', '', typ).strip()
    m['alignment'] = align.strip()
    i = 2
    head = []
    while i < len(blk) and blk[i] not in SECTIONS:
        head.append(blk[i]); i += 1
    # merge wrapped header lines
    keys = ('AC ', 'HP ', 'Speed ', 'Str ', 'Int ', 'Skills ', 'Gear ', 'Senses ', 'Languages ', 'CR ', 'Resistances ', 'Immunities ', 'Vulnerabilities ', 'Saving ')
    merged = []
    for h in head:
        if merged and not h.startswith(keys): merged[-1] += ' ' + h
        else: merged.append(h)
    stats, saves = {}, {}
    for h in merged:
        if h.startswith('AC '):
            r = re.match(r'AC (\d+)(?:.*?Initiative ([+-]\d+))?', h)
            m['ac'] = int(r.group(1))
            if r.group(2): m['initBonus'] = int(r.group(2))
        elif h.startswith('HP '):
            r = re.match(r'HP (\d+)(?: \(([^)]*)\))?', h)
            m['hp'] = int(r.group(1)); m['hpDice'] = parse_dice(r.group(2) or '')
        elif h.startswith('Speed '):
            sp = {}
            for part in h[6:].split(','):
                r = re.match(r'\s*(?:([A-Za-z]+) )?(\d+) ft\.?(.*)', part)
                if r: sp[(r.group(1) or 'walk').lower()] = int(r.group(2));
                if r and 'hover' in (r.group(3) or '').lower(): sp['hover'] = True
            m['speed'] = sp
        elif re.match(r'^(Str|Int) ', h):
            for r in re.finditer(r'(Str|Dex|Con|Int|WIS|Wis|Cha) (\d+) ([+-]\d+) ([+-]?\d+)', h):
                k = r.group(1).lower(); stats[k] = int(r.group(2))
                if int(r.group(4)) != int(r.group(3)): saves[k] = int(r.group(4))
        elif h.startswith('Skills '):
            m['skills'] = {r.group(1).strip().lower(): int(r.group(2)) for r in re.finditer(r"([A-Za-z' ]+) ([+-]\d+)", h[7:])}
        elif h.startswith('Resistances '):
            m['resist'] = [x.strip().lower() for x in re.split(r'[,;]', h[12:]) if x.strip()]
        elif h.startswith('Vulnerabilities '):
            m['vuln'] = [x.strip().lower() for x in h[16:].split(',') if x.strip()]
        elif h.startswith('Immunities '):
            parts = h[11:].split(';')
            dmgTypes = {'acid','bludgeoning','cold','fire','force','lightning','necrotic','piercing','poison','psychic','radiant','slashing','thunder'}
            imm, cimm = [], []
            for x in re.split(r'[,;]', h[11:]):
                x = x.strip().lower()
                if x: (imm if x in dmgTypes else cimm).append(x)
            if imm: m['immune'] = imm
            if cimm: m['conditionImmune'] = cimm
        elif h.startswith('Senses '):
            m['senses'] = h[7:]
            r = re.search(r'Passive Perception (\d+)', h)
            if r: m['passivePerception'] = int(r.group(1))
        elif h.startswith('Languages '):
            m['languages'] = h[10:]
        elif h.startswith('Gear '):
            m['gear'] = h[5:]
        elif h.startswith('CR '):
            r = re.match(r'CR ([\d/]+)(?: \((?:XP )?([\d,]+)(?: XP)?(?:, or [^;]*)?; PB \+(\d+)\))?', h)
            if r:
                m['cr'] = r.group(1)
                if r.group(2): m['xp'] = int(r.group(2).replace(',', ''))
                if r.group(3): m['pb'] = int(r.group(3))
    m['abilities'] = stats
    if saves: m['saves'] = saves
    # sections
    sec, cur, out = None, None, {}
    def flush():
        if cur and sec:
            out.setdefault(sec, []).append(parse_entry(cur[0], cur[1], join(cur[2])))
    for l in blk[i:]:
        if l in SECTIONS:
            flush(); cur = None; sec = SECTIONS[l]; continue
        st = entry_start(l)
        if st and not (cur and cur[2] and not re.search(r'[.:)]$', cur[2][-1])):
            flush(); cur = [st.group(1), st.group(2), [st.group(3)] if st.group(3) else []]
        elif cur:
            cur[2].append(l)
        elif sec == 'legendaryActions':
            out.setdefault('legendaryIntro', []).append(l)
    flush()
    if 'legendaryIntro' in out:
        intro = ' '.join(out.pop('legendaryIntro'))
        r = re.search(r'Uses: (\d+)', intro)
        if r: m['legendaryUses'] = int(r.group(1))
    for k, v in out.items():
        if k == 'legendaryActions' and v and v[0]['name'].startswith('Legendary Action Uses'):
            r = re.search(r'(\d+)', v[0].get('text', '') + v[0]['name'])
            m['legendaryUses'] = int(re.search(r'\d+', v[0]['text']).group(0)) if re.search(r'\d+', v[0]['text']) else 3
            v = v[1:]
        m[k] = v
    monsters.append(m)

def slug(n): return re.sub(r'[^a-z0-9]+', '-', n.lower()).strip('-')
res = {}
for m in monsters:
    res[slug(m['name'])] = m
json.dump(res, open(sys.argv[2], 'w'), indent=None, ensure_ascii=False)
print(len(res), 'monsters')
