# Converts text to SVG outlines (font units scaled to `size`), with kerning-free advances + tracking.
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

def outline(font_path, text, size, tracking=0.0):
    f = TTFont(font_path); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    s = size / upm; x = 0.0; glyphs = []
    hmtx = f['hmtx']
    for ch in text:
        if ch == ' ':
            x += hmtx[cmap[ord(' ')]][0] * s + tracking; continue
        gname = cmap[ord(ch)]
        pen = SVGPathPen(gs)
        tp = TransformPen(pen, (s, 0, 0, -s, x, 0))  # flip y: baseline at 0
        gs[gname].draw(tp)
        bp = BoundsPen(gs); gs[gname].draw(bp)
        glyphs.append({'ch': ch, 'd': pen.getCommands(), 'x': round(x, 2)})
        x += hmtx[gname][0] * s + tracking
    asc = f['hhea'].ascent * s; desc = f['hhea'].descent * s
    capH = getattr(f['OS/2'], 'sCapHeight', 0) * s
    return {'glyphs': glyphs, 'width': round(x - tracking, 2), 'capHeight': round(capH, 2), 'ascent': round(asc, 2), 'descent': round(desc, 2)}

out = {
  'word': outline('/usr/share/fonts/opentype/inter/InterDisplay-BlackItalic.otf', 'Cheskys', 100),
  'tag': outline('/usr/share/fonts/opentype/inter/InterDisplay-Medium.otf', 'PLAY', 20, 4),
  'tag2': outline('/usr/share/fonts/opentype/inter/InterDisplay-Medium.otf', 'CHALLENGE', 20, 4),
  'tag3': outline('/usr/share/fonts/opentype/inter/InterDisplay-Medium.otf', 'IMPROVE', 20, 4),
  'more': outline('/usr/share/fonts/opentype/inter/InterDisplay-Medium.otf', 'MORE THAN CHESS', 20, 4),
}
json.dump(out, open(sys.argv[1], 'w'))
for k, v in out.items(): print(k, v['width'], v['capHeight'], len(''.join(g['d'] for g in v['glyphs'])))
