import re, json
L = open('/tmp/spells/cols2.txt', encoding='utf-8').read().split('\n')
start = next(i for i,l in enumerate(L) if l.strip()=='Spell Descriptions')
lines = []
for l in L[start+1:]:
    t = l.strip()
    if t == 'Rules Glossary': break  # end of the spell chapter
    if t.startswith('##LABEL'): continue
    if re.fullmatch(r'(\d{1,3} )?System Reference Document 5\.2\.1( \d{1,3})?', t) or re.fullmatch(r'\d{1,3}', t): continue
    lines.append(t)
    if t == '##NAME Zone of Truth': pass
HDR = re.compile(r'^(Level (\d) (\w+)|(\w+) Cantrip) \((.*)$')
hdrs = [i for i,t in enumerate(lines) if HDR.match(t)]
# stop at the end of the spell chapter: first header after Zone of Truth's
spells = {}
items = []
for k, hi in enumerate(hdrs):
    ni = hi - 1
    while ni >= 0 and not lines[ni].startswith('##NAME'): ni -= 1
    if hi - ni > 6: print('far name', lines[hi], lines[ni]); 
    items.append((ni, hi))
for k, (ni, hi) in enumerate(items):
    name = lines[ni][7:].strip()
    m = HDR.match(lines[hi]); level = int(m.group(2)) if m.group(2) else 0
    school = m.group(3) or m.group(4); cls = m.group(5); h = hi
    while not cls.endswith(')'): h += 1; cls += ' ' + lines[h]
    classes = [c.strip() for c in cls.rstrip(')').split(',')]
    end = items[k+1][0] if k+1 < len(items) else len(lines)
    body = [x for x in lines[h+1:end] if not x.startswith('##NAME')]
    # lines between this spell's name and its header that belong to the previous spell are dropped (they were the previous text's tail)
    hb = []; bi = 0
    while bi < len(body):
        hb.append(body[bi]); bi += 1
        if hb[-1].startswith('Duration:'): break
    head = ' '.join(hb)
    meta = {}
    for key in ['Casting Time','Range','Components?','Duration']:
        mm = re.search(key + r': (.*?)(?= (?:Casting Time|Range|Components?|Duration):|$)', head)
        if mm: meta[key.replace('?','')] = mm.group(1).strip()
    text = ''
    for t in body[bi:]:
        if text.endswith('-') and t and t[0].islower(): text = text[:-1] + t
        else: text += (' ' if text else '') + t
    spells[name] = dict(name=name, level=level, school=school, classes=classes, meta=meta, text=text.strip())
    if name == 'Zone of Truth': break
# tails: text after a name line but before its header belongs to the previous spell
prev = None
for k, (ni, hi) in enumerate(items):
    name = lines[ni][7:].strip()
    if prev and name in spells:
        tail = [x for x in lines[ni+1:hi] if not x.startswith('##')]
        if tail: spells[prev]['text'] += ' ' + ' '.join(tail)
    prev = name
    if name == 'Zone of Truth': break
json.dump(spells, open('/tmp/spells/raw.json','w'), indent=1, ensure_ascii=False)
print(len(spells))
print('bad meta', [n for n,s in spells.items() if set(s['meta']) != {'Casting Time','Range','Components','Duration'}])
print(json.dumps(spells['Bless'], ensure_ascii=False)); print(json.dumps(spells['Sacred Flame'], ensure_ascii=False)); print(json.dumps(spells['Counterspell'], ensure_ascii=False))
