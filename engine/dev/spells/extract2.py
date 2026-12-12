import pdfplumber
from pdfplumber.utils import extract_words
def fixwords(pg):
    # Bold/italic Cambria report a 'top' ~21pt off their real line, and small caps sit lower than capitals:
    # give every char the same 10pt box on its text baseline (matrix f) so lines group by baseline.
    H = pg.height; cs = []
    for c in pg.chars:
        c = dict(c); b = H - c['matrix'][5]
        c['top'] = b - 10; c['bottom'] = b; c['doctop'] = pg.initial_doctop + c['top']; c['y0'] = H - b; c['y1'] = H - c['top']
        cs.append(c)
    return extract_words(cs, extra_attrs=['size', 'fontname'], keep_blank_chars=False, use_text_flow=False)
def join(ws):
    # words split only by a font/size change (italic name then '.', small caps) touch: no space between them.
    # Real spaces are 2pt+; an italic word's overhang leaves ~0.6pt before ')'.
    t = ''
    for i, x in enumerate(ws):
        touch = i > 0 and x['x0'] - ws[i-1]['x1'] < 1
        if touch and '-SC' in x['fontname'] and x['size'] < ws[i-1]['size']:  # small caps: full-size capital + small lowercase ('A'+'cid', 'd'+'ex')
            p = ws[i-1]['text']; t = t[:len(t) - len(p)] + p.upper() + x['text'].lower()
        else: t += (' ' if i and not touch else '') + x['text']
    return t
out = []
with pdfplumber.open('/mnt/project-files/SRD_CC_v5.2.1.pdf') as pdf:
    for pn in range(100, 185):
        pg = pdf.pages[pn]; w = pg.width
        ws = fixwords(pg)
        for col in (0, 1):
            allw = [x for x in ws if (x['x0'] < w/2) == (col == 0)]
            cw = [x for x in allw if 'BoldItalic' not in x['fontname']]
            bi = sorted([x for x in allw if 'BoldItalic' in x['fontname']], key=lambda x: (round(x['top']), x['x0']))
            labels = []
            for x in bi:
                if labels and abs(labels[-1]['top'] - x['top']) < 3: labels[-1]['t'] += ' ' + x['text']; labels[-1]['x1'] = x['x1']
                else: labels.append({'top': x['top'], 't': x['text'], 'x0': x['x0'], 'x1': x['x1']})
            cw.sort(key=lambda x: (round(x['top']), x['x0']))
            lines = []
            for x in cw:
                if lines and abs(lines[-1]['top'] - x['top']) < 3:
                    lines[-1]['words'].append(x)
                else:
                    lines.append({'top': x['top'], 'words': [x]})
            for lb in labels:
                cand = [i for i in range(len(lines)) if abs(lines[i]['top'] - lb['top']) < 6 and min(x['x0'] for x in lines[i]['words']) > lb['x1'] - 2]
                k = min(cand, key=lambda i: abs(lines[i]['top'] - lb['top'])) if cand else (min(range(len(lines)), key=lambda i: abs(lines[i]['top'] - lb['top'])) if lines else None)
                if k is not None: lines[k].setdefault('labels', []).append(lb['t'])
            for l in lines:
                for t in l.get('labels', []): out.append('##LABEL ' + t)
                ws_ = sorted(l['words'], key=lambda x: x['x0'])
                text = join(ws_)
                isname = all('GillSans-SemiBold' in x['fontname'] for x in ws_) and round(max(x['size'] for x in ws_)) == 12
                out.append(('##NAME ' if isname else '') + text)
open('cols2.txt', 'w').write('\n'.join(out))
