"""The six Kurdish figures, after the carved set in public/kurdish/pieces. All face +z; feet at y = 0.
Run:  python figures.py [k q b n r p]     (numpy, scipy, scikit-image, fast-simplification)"""
import sys, os
from concurrent.futures import ProcessPoolExecutor
from clay import *

sin, cos, pi = np.sin, np.cos, np.pi
def pleats(n, amp, lo, hi, seed=0.0):
    """Cloth that hangs: folds grow from nothing at `hi` to full depth at `lo`."""
    def f(th, y):
        t = 1 - step(lo, hi, y)
        a = sin(n * th + seed + 1.3 * sin(2 * th + seed)) * .6 + .4 * sin((2 * n + 1) * th + 2.1 * seed)
        return amp * t * (np.abs(a) ** .8 * np.sign(a))
    return f

def face(c, y, z=0.0, s=1.0, beard=0, moustache=True, woman=False):
    """A carved head: s=1 is 0.15 tall."""
    q = lambda x, yy, zz: (x * s, y + yy * s, z + zz * s)
    c.focus.append((q(0, .02, .01), .125 * s, 2.3))
    c.add(ball(q(0, .012, -.006), (.060 * s, .078 * s, .066 * s)), .01)
    c.add(ball(q(0, -.034, .018), (.044 * s, .046 * s, .046 * s)), .02 * s)             # jaw
    for a in (-1, 1):
        c.add(ball(q(a * .035, -.014, .036), (.019 * s, .017 * s, .019 * s)), .014 * s)   # cheek
        c.cut(ball(q(a * .026, .010, .073), (.0175 * s, .0115 * s, .0165 * s)), .005 * s)    # socket
        c.add(ball(q(a * .026, .008, .0545), (.0125 * s, .0085 * s, .0095 * s)), .001)       # eye
        c.carve(q(a * .026 - .015, .004, .045), q(a * .026 + .015, .012, .08), lambda X, Y, Z: .003 * s * band(Y, y + .0072 * s, .0006, .0016))
        c.add(rope([q(a * .007, .022, .066), q(a * .025, .030, .063), q(a * .046, .022, .046)], (.006 if not woman else .004) * s, .003 * s, 6), .004 * s)  # brow
        c.add(ball(q(a * .062, .000, -.002), (.009 * s, .02 * s, .014 * s)), .003)          # ear
    c.add(limb(q(0, .022, .061), q(0, -.010, .0755), .0052 * s, .0078 * s), .005 * s)       # nose
    for a in (-1, 1): c.add(ball(q(a * .0075, -.0135, .069), .0052 * s), .003 * s)
    c.add(limb(q(-.010, -.033, .0605), q(.010, -.033, .0605), .0062 * s), .002)          # lips
    if not woman: c.carve(q(-.02, -.038, .045), q(.02, -.028, .08), lambda X, Y, Z: .004 * s * band(Y, y - .033 * s, .0007, .0018))
    if woman:
        c.add(ball(q(0, -.0365, .0635), (.0095 * s, .0045 * s, .006 * s)), .002)
        c.carve(q(-.014, -.036, .05), q(.014, -.030, .08), lambda X, Y, Z: .0025 * s * band(Y, y - .0335 * s, .0004, .0014))
    c.add(ball(q(0, -.060, .047), (.016 * s, .012 * s, .013 * s)), .008 * s)
    if moustache and not woman:
        for a in (-1, 1): c.add(rope([q(a * .001, -.0225, .0715), q(a * .017, -.0265, .067), q(a * .036, -.042, .052), q(a * .043, -.040, .047)], .0085 * s, .0035 * s), .002)
    if beard:
        L = beard * s
        c.add(ball(q(0, -.052 - .3 * beard, .036), (.05 * s, .030 * s + L * .5, .032 * s)), .008 * s)
        for i in range(-4, 5):
            x = i * .0112
            c.add(rope([q(x * 1.18, -.040 + abs(i) * .006, .060 - abs(i) * .0065), q(x * 1.0, -.055 - beard * .45, .073 - abs(i) * .007), q(x * .5, -.055 - beard * (1.1 - abs(i) * .1), .060 - abs(i) * .003)], .0085 * s, .003 * s), .0012)

def turban(c, y, z=0.0, s=1.0, wraps=5, seed=0):
    """Cloth wound round the head: bands crossing at the brow, a cap showing on top."""
    y += .064 * s / 1.05
    c.add(ball((0, y + .03 * s, z - .008 * s), (.083 * s, .056 * s, .087 * s)), .004)
    for i in range(wraps):
        t = i / (wraps - 1)
        a = (.30 - .1 * t) * (1 if (i + seed) % 2 else -1)
        c.add(hoop((0, y + (.0 + .066 * t) * s, z - .006 * s), (.077 - .021 * t * t) * s, (.0185 - .003 * t) * s, (.12, a), 1.06), .003)
    c.add(ball((0, y + .078 * s, z - .008 * s), (.045 * s, .03 * s, .047 * s)), .006)
    # the weave: fine creases along the bands
    c.carve((-.13 * s, y - .04 * s, z - .13 * s), (.13 * s, y + .13 * s, z + .13 * s), lambda X, Y, Z: .0013 * s * sin((Y - y) / s * 520 + X / s * 90))

def hand(c, p, r=.021, grip='y'):
    x, y, z = p
    c.add(ball(p, (r, r * 1.05, r)), .006)
    for i in range(4):
        o = (i - 1.5) * r * .55
        a, b = ((x - r * .8, y + o, z + r * .55), (x + r * .75, y + o, z + r * .75)) if grip == 'y' else ((x + o, y - r * .5, z + r * .8), (x + o, y + r * .7, z + r * .7))
        c.add(limb(a, b, r * .33), .0025)

def sleeve(c, sh, el, ha, r0=.05, r1=.043, r2=.04, cuff=True, k=.014):
    c.add(limb(sh, el, r0, r1), k); c.add(limb(el, ha, r1, r2), .012)
    a, b = np.array(el, F), np.array(ha, F); d = (b - a) / np.linalg.norm(b - a)
    lo, hi = np.minimum(a, b) - .06, np.maximum(a, b) + .06
    c.carve(lo, hi, lambda X, Y, Z: .003 * np.maximum(0, sin(((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2]) * 210)) * (np.sqrt((X - a[0]) ** 2 + (Y - a[1]) ** 2 + (Z - a[2]) ** 2) < np.linalg.norm(b - a) * .75))
    if cuff:
        e = b - d * .012
        c.add(limb(tuple(e - d * .012), tuple(e), r2 + .004), .002, .9)

def sash(c, y, r, az, h=.075, z=0.0, tail=True):
    c.add(turn([(y - h / 2, r), (y - h * .3, r + .012), (y + h * .3, r + .012), (y + h / 2, r)], az, (0, z)), .005)
    c.carve((-.3, y - h * .55, -.3), (.3, y + h * .55, .3), lambda X, Y, Z: .0045 * np.maximum(0, sin((Y - y + .03 * X) * 2 * pi / (h / 4))))
    if tail: # knot and hanging end
        c.add(ball((-.045, y, z + (r + .012) * az), (.022, .024, .016)), .004)
        c.add(rope([(-.05, y - .01, z + (r + .014) * az), (-.062, y - .09, z + (r + .03) * az), (-.058, y - .17, z + (r + .034) * az)], .015, .019), .003)
        c.add(limb((-.061, y - .162, z + (r + .034) * az), (-.058, y - .172, z + (r + .034) * az), .0205), .002, 1)

def boots(c, gap=.066, z=.035):
    for a in (-1, 1):
        c.add(limb((a * gap, .03, z - .045), (a * (gap + .012), .026, z + .045), .033, .026), .012)
        c.add(limb((a * (gap + .012), .026, z + .045), (a * (gap + .014), .042, z + .075), .02, .008), .008)
        c.add(limb((a * gap, .04, z - .045), (a * gap, .16, z - .045), .037, .042), .01)
        c.add(hoop((a * gap, .15, z - .045), .04, .008), .003, .8)

def hang(c, prof, az, keep_front, thick=.014, folds=None, z=0.0):
    """A cloak or veil: the skin of a draped body, open at the front."""
    c.add(shell(turn(prof, az, (0, z), folds), thick, lambda X, Y, Z: (Z - z) - keep_front(Y, X)), .006)

# ------------------------------------------------------------------------------------------ king
def king():
    c = Clay((-.34, -.01, -.27), (.34, 1.32, .27))
    boots(c)
    for a in (-1, 1): c.add(limb((a * .064, .15, -.01), (a * .07, .36, 0), .055, .07), .02)
    fold = pleats(9, .013, .17, .46)
    c.add(turn([(.165, .205), (.19, .206), (.33, .178), (.48, .142), (.60, .158), (.71, .176), (.775, .165), (.82, .1), (.85, .05)], .74, (0, 0), fold), .012)
    # the coat falls open below the sash
    c.cut((lambda X, Y, Z: np.maximum(np.maximum(np.abs(X) - .008 - .12 * np.clip(.44 - Y, 0, 1), .07 - Z), Y - .45), v(-.06, .15, .07), v(.06, .45, .25)), .006)
    edge = lambda Y: .012 + .12 * np.clip(.44 - Y, 0, 1)
    c.gild((-.09, .16, .08), (.09, .45, .26), lambda X, Y, Z: band(np.abs(X), edge(Y) + .012, .008), .003)
    c.gild((-.26, .165, -.26), (.26, .215, .26), lambda X, Y, Z: band(Y, .192, .013) * (.55 + .45 * np.sign(sin(np.arctan2(X, Z) * 40))), .003)
    # chest: a crossed placket with braid
    c.gild((-.06, .55, .06), (.06, .82, .2), lambda X, Y, Z: np.maximum(band(np.abs(X), .021, .006), band((Y * 24) % 1, .5, .13, .06) * (np.abs(X) < .05)), .0035)
    for a in (-1, 1):
        c.add(ball((a * .152, .765, 0), (.062, .05, .064)), .016)
        c.gild((a * .20 - .065, .64, -.1), (a * .20 + .065, .74, .12), lambda X, Y, Z: band(Y + .35 * (np.abs(X) - .19), .69, .010) * (np.abs(X) > .158), .003)
    sleeve(c, (-.17, .755, .0), (-.232, .595, .0), (-.247, .625, .105))
    sleeve(c, (.17, .755, .0), (.236, .60, -.005), (.135, .535, .125))
    # cloak down the back
    cf = lambda Y, X: .02 - .10 * step(.80, .55, Y) + 0 * X
    hang(c, [(.05, .285), (.10, .28), (.30, .245), (.55, .205), (.72, .205), (.80, .165), (.85, .085)], .82, cf, .016, pleats(8, .02, .05, .80, 1.0), -.012)
    c.gild((-.34, .045, -.27), (.34, .11, .1), lambda X, Y, Z: band(Y, .083, .013) * (Z < .03), .003)
    # an embroidered sun on the cloak
    sun = lambda X, Y: (lambda r, t: np.maximum(band(r, .034, .008), band(r, .064, .02) * (cos(t * 21) > .0)) + (r < .02))(np.sqrt(X ** 2 + (Y - .5) ** 2), np.arctan2(X, Y - .5))
    c.gild((-.1, .4, -.27), (.1, .6, -.08), lambda X, Y, Z: sun(X, Y), .003)
    sash(c, .485, .146, .76)
    # khanjar in the belt
    c.add(rope([(.055, .515, .135), (.10, .47, .145), (.15, .41, .135), (.205, .375, .10)], .019, .010), .003, 1)
    c.add(limb((.05, .52, .135), (.02, .575, .138), .011, .016), .003, 1); c.add(ball((.017, .583, .138), .018), .003, 1)
    hand(c, (.10, .545, .148), .024, 'x')
    c.add(limb((0, .80, -.01), (0, .87, 0), .047), .014)
    # neck cloth falling from the turban to the shoulders
    hang(c, [(.80, .135), (.86, .114), (.95, .104), (1.04, .100)], .95, lambda Y, X: .02 + 0 * Y, .014, pleats(7, .006, .78, 1.0), -.004)
    face(c, .962, .014, 1.36, beard=.05)
    turban(c, .962, .006, 1.40, 5)
    c.add(ball((0, 1.095, .122), (.021, .027, .014)), .002, 1)
    for i, (dx, h) in enumerate(((0, .15), (-.013, .115), (.013, .115))):
        c.add(rope([(0, 1.115, .118), (dx * 1.5, 1.115 + h * .6, .105), (dx * 3.4, 1.115 + h, .075 - .01 * i)], .015, .006), .004)
    # sceptre
    x, z = -.262, .125
    c.add(limb((x, .012, z), (x, 1.02, z), .0105), .002, 1)
    for y in (.30, .52, .74, .95): c.add(hoop((x, y, z), .009, .007), .002, 1)
    c.add(ball((x, 1.045, z), (.03, .034, .03)), .004, 1); c.add(limb((x, 1.07, z), (x, 1.115, z), .012, .003), .004, 1)
    for i in range(5): a = i / 5 * 2 * pi; c.add(rope([(x + .012 * cos(a), 1.02, z + .012 * sin(a)), (x + .036 * cos(a), 1.055, z + .036 * sin(a)), (x + .027 * cos(a), 1.09, z + .027 * sin(a))], .007, .004, 5), .003, 1)
    hand(c, (x + .004, .635, z + .002), .025)
    return c, 1.33

# ----------------------------------------------------------------------------------------- queen
def queen():
    c = Clay((-.34, -.01, -.29), (.34, 1.24, .29))
    c.add(turn([(0, .235), (.03, .24), (.2, .215), (.42, .165), (.56, .124), (.66, .138), (.735, .142), (.79, .118), (.83, .055), (.86, .042)], .80, (0, 0), pleats(11, .014, 0, .5)), .01)
    c.add(ball((-.048, .70, .072), (.05, .046, .044)), .03); c.add(ball((.048, .70, .072), (.05, .046, .044)), .03)
    # open overcoat (kewa) with gold edges
    op = lambda Y: .03 + .085 * np.clip(.56 - Y, 0, 1)
    c.add(shell(turn([(.02, .27), (.05, .27), (.22, .238), (.44, .182), (.56, .138), (.66, .15), (.745, .152), (.80, .11)], .82, (0, 0), pleats(8, .012, 0, .52, 2)), .016, lambda X, Y, Z: np.minimum(op(Y) - np.abs(X), Z)), .004)
    c.gild((-.14, .02, .04), (.14, .79, .29), lambda X, Y, Z: band(np.abs(X), op(Y) + .014, .009), .003)
    c.gild((-.34, .02, -.29), (.34, .12, .29), lambda X, Y, Z: np.maximum(band(Y, .045, .012), band(Y, .085, .012) * (sin(np.arctan2(X, Z) * 34) > 0)) * ((np.abs(X) > op(Y)) | (Z < 0)), .003)
    c.gild((-.1, .0, .08), (.1, .1, .29), lambda X, Y, Z: band(Y, .03, .012) * (np.abs(X) < op(Y)), .002)
    # belt of coins
    c.add(turn([(.535, .128), (.548, .142), (.578, .142), (.59, .128)], .84), .003, 1)
    c.add(ball((0, .562, .122), (.03, .028, .012)), .003, 1)
    # arms with hanging sleeves, hands folded
    for a in (-1, 1):
        c.add(ball((a * .135, .75, 0), (.05, .046, .055)), .016)
        c.add(limb((a * .145, .745, 0), (a * .205, .575, .02), .045, .043), .014)
        c.add(limb((a * .205, .575, .02), (a * .06, .512, .15), .042, .034), .012)
        c.gild((a * .18 - .07, .62, -.08), (a * .18 + .07, .72, .1), lambda X, Y, Z: band(Y + .3 * (np.abs(X) - .17), .672, .009) * (np.abs(X) > .134), .003)
        # the long open sleeve
        c.add(rope([(a * .16, .535, .09), (a * .185, .44, .075), (a * .20, .33, .05)], .04, .05), .012)
        c.carve((a * .19 - .09, .27, -.02), (a * .19 + .09, .52, .15), lambda X, Y, Z: .006 * np.maximum(0, sin((X * a + .5 * Z) * 190)) * step(.52, .38, Y))
        c.add(limb((a * .199, .322, .049), (a * .200, .306, .046), .0525), .002, 1)
    hand(c, (-.022, .515, .172), .021, 'x'); hand(c, (.02, .522, .18), .021, 'x')
    # neck, necklaces
    c.add(limb((0, .80, -.005), (0, .89, .004), .034), .012)
    for i, (r, y, t) in enumerate(((.062, .825, .5), (.086, .81, .62), (.110, .79, .72))):
        n = int(r * 2.5 / .0205)
        for j in range(n):
            th = (j / (n - 1) - .5) * 2.5
            x, yy = r * sin(th) * 1.05, y + .035 - r * cos(th) * .95
            zz = c.front(x, yy)
            if zz is not None and zz > .03: c.add(ball((x, yy, zz + .002), .0098), .001, 1)
    c.add(ball((0, .655, .135), (.02, .024, .011)), .003, 1)
    # veil over the head, falling to the knees behind
    hang(c, [(.13, .262), (.2, .258), (.45, .215), (.66, .19), (.76, .176), (.84, .132), (.92, .113), (1.02, .110), (1.08, .092), (1.115, .03)], .92, lambda Y, X: .035 - .11 * step(.88, .70, Y), .014, pleats(9, .017, .10, .92, .6), -.014)
    c.gild((-.3, .12, -.29), (.3, .19, 0), lambda X, Y, Z: band(Y, .162, .013), .003)
    c.gild((-.3, .2, -.29), (.3, .85, -.02), lambda X, Y, Z: step(.70, .80, sin(np.arctan2(X, Z) * 14 + np.floor(Y * 16) * 1.571) * sin(Y * 16 * pi) ** 2) * (Y < .80), .003)
    face(c, .955, .016, 1.2, woman=True)
    # headdress: a stiff cap, two rows of coins, a jewel, a finial
    c.add(turn([(1.005, .092), (1.02, .100), (1.08, .101), (1.108, .090), (1.135, .056), (1.148, .012)], 1.04), .004)
    for r, y, n, s in ((.102, 1.018, 22, .0125), (.104, 1.049, 22, .0115), (.102, 1.078, 22, .0105)):
        for j in range(n):
            a = (j + .5 * (abs(y - 1.049) < .01)) / n * 2 * pi
            c.add(ball((r * sin(a), y, r * 1.04 * cos(a)), s), .001, 1)
    c.add(hoop((0, 1.103, 0), .092, .007, sz=1.04), .002, 1)
    c.add(ball((0, 1.056, .118), (.021, .027, .012)), .002, 1)
    c.add(ball((0, 1.160, 0), .021), .003, 1); c.add(limb((0, 1.165, 0), (0, 1.205, 0), .010, .003), .003, 1)
    for a in (-1, 1): # earrings
        for i in range(3): c.add(ball((a * .082, .925 - i * .021, .03), .0105 - i * .001), .001, 1)
    return c, 1.31

# ---------------------------------------------------------------------------------------- bishop
def bishop():
    c = Clay((-.31, -.01, -.27), (.31, 1.24, .27))
    c.add(turn([(0, .185), (.2, .172), (.5, .15), (.68, .158), (.75, .15), (.80, .09), (.83, .045)], .80, (0, .012), pleats(10, .010, 0, .5)), .01)
    op = lambda Y: .034 + .05 * np.clip(.7 - Y, 0, 1)
    # wide outer robe (aba)
    c.add(shell(turn([(.015, .262), (.05, .262), (.25, .238), (.5, .2), (.68, .19), (.755, .172), (.81, .1), (.835, .055)], .84, (0, 0), pleats(7, .021, 0, .72, .4)), .02, lambda X, Y, Z: np.minimum(op(Y) - np.abs(X), Z)), .005)
    c.gild((-.12, .02, .05), (.12, .80, .27), lambda X, Y, Z: band(np.abs(X), op(Y) + .011, .0075), .003)
    c.gild((-.31, .02, -.27), (.31, .08, .27), lambda X, Y, Z: band(Y, .05, .010) * ((np.abs(X) > op(Y)) | (Z < 0)), .003)
    # yoke across the back
    c.gild((-.2, .6, -.27), (.2, .8, -.05), lambda X, Y, Z: band(Y - .35 * np.abs(X), .655, .008), .003)
    c.add(turn([(.40, .150), (.415, .166), (.47, .166), (.485, .15)], .84, (0, .012)), .004)
    c.carve((-.2, .39, -.1), (.2, .49, .25), lambda X, Y, Z: .004 * np.maximum(0, sin(Y * 330)))
    c.add(rope([(.03, .42, .15), (.04, .32, .165), (.036, .23, .172)], .011, .014), .003, .8)
    for a in (-1, 1):
        c.add(ball((a * .15, .735, 0), (.06, .05, .066)), .016)
        c.add(limb((a * .16, .73, 0), (a * .222, .56, .025), .054, .058), .014)
        c.add(limb((a * .222, .56, .025), (a * .118, .60, .16), .056, .05), .012)
        c.add(rope([(a * .20, .52, .06), (a * .20, .44, .065)], .045, .04), .014)
        c.carve((a * .19 - .09, .38, -.03), (a * .19 + .09, .66, .2), lambda X, Y, Z: .005 * np.maximum(0, sin((X * a * .7 + Y * .55) * 200)))
        hand(c, (a * .088, .605, .187), .022)
    # open scroll with lines of writing
    c.add(slab((0, .60, .20), (.074, .098, .005), .003, (-.06, 0, 0)), .002)
    for y, z in ((.705, .197), (.495, .206)):
        c.add(limb((-.082, y, z), (.082, y, z), .0165), .002); c.add(limb((-.098, y, z), (.098, y, z), .0075), .002, 1)
    c.gild((-.06, .52, .19), (.06, .69, .23), lambda X, Y, Z: band((Y * 44) % 1, .5, .16, .05) * (np.abs(X) < .05 - .016 * (np.floor(Y * 44) % 3)), .002)
    c.add(limb((0, .78, 0), (0, .85, .004), .04), .012)
    face(c, .925, .014, 1.3, beard=.105)
    turban(c, .925, .006, 1.34, 5, 1)
    # the turban's tail over the shoulder
    c.add(rope([(.05, 1.0, -.09), (.085, .88, -.10), (.088, .76, -.14), (.08, .62, -.18)], .02, .027), .006)
    return c, 1.30

# ------------------------------------------------------------------------------------------ rook
def rook():
    c = Clay((-.34, -.01, -.34), (.34, .95, .34), .0034)
    R = lambda y: np.interp(y, [0, .06, .12, .55, .66, .72, .78, .95], [.285, .272, .258, .226, .224, .262, .272, .272])
    c.add(turn([(0, .285), (.06, .272), (.12, .258), (.55, .226), (.655, .224), (.715, .262), (.775, .272), (.80, .272)], 1), .004)
    # corbels under the parapet
    for i in range(20):
        a = (i + .5) / 20 * 2 * pi
        c.add(limb((.228 * sin(a), .655, .228 * cos(a)), (.255 * sin(a), .715, .255 * cos(a)), .014, .017), .004)
    c.cut(turn([(.765, .215), (.95, .215)], 1), .004)
    # merlons
    n = 9
    def teeth(X, Y, Z):
        rho = np.sqrt(X * X + Z * Z); th = np.arctan2(X, Z) + pi / n
        t = np.abs(((th * n / (2 * pi)) % 1) - .5) * 2 * pi / n * .25
        return np.maximum(np.maximum(np.maximum(rho - .274, .212 - rho), t * 1 - .054), np.maximum(.78 - Y, Y - (.878 + .0 * Y)))
    c.add((teeth, v(-.28, .77, -.28), v(.28, .89, .28)), .003)
    # stone courses, each block a little proud or shy of its neighbours
    H = .052
    def stones(X, Y, Z):
        row = np.floor(Y / H); th = np.arctan2(X, Z) / (2 * pi) * 22 + .5 * (row % 2)
        cell = np.floor(th) % 22
        rnd = np.modf(np.abs(sin(cell * 12.9898 + row * 78.233) * 43758.5453))[0]
        fy = np.abs((Y / H) % 1 - .5) * H; fx = np.abs(th % 1 - .5) * (2 * pi * .24 / 22)
        gap = np.maximum(step(H * .5 - .0062, H * .5 - .0015, fy), step(.0343 - .0062, .0343 - .0015, fx))
        rough = .0012 * sin(X * 170 + 3 * rnd) * sin(Y * 190) * sin(Z * 160)
        return np.where(np.sqrt(X * X + Z * Z) > .19, gap * .0085 + (rnd - .5) * .007 + rough, 0)
    c.carve((-.34, 0, -.34), (.34, .95, .34), stones)
    def arch(w, h, y0, depth, ang):
        def f(X, Y, Z):
            x, z = cos(ang) * X - sin(ang) * Z, sin(ang) * X + cos(ang) * Z
            y = Y - y0; d = np.where(y > h, np.sqrt(x * x + (y - h) ** 2) - w, np.maximum(np.abs(x) - w, -y))
            return np.maximum(d, depth - z)
        e = .32; return f, v(-e, y0 - .02, -e), v(e, y0 + h + w + .03, e)
    # door: dressed stone arch, planks, iron studs, a ring
    c.add((lambda X, Y, Z: np.maximum(arch(.098, .15, 0, .1, 0)[0](X, Y, Z), np.sqrt(X * X + Z * Z) - .292), v(-.12, 0, .1), v(.12, .26, .31)), .003)
    c.carve((-.12, 0, .15), (.12, .27, .34), lambda X, Y, Z: .006 * (np.abs(((np.arctan2(X, Y - .15)) / .36) % 1 - .5) > .42) * (np.sqrt(X * X + np.maximum(Y - .15, 0) ** 2) > .068))
    c.cut(arch(.068, .15, 0, .245, 0), .002)
    c.carve((-.066, 0, .2), (.066, .215, .26), lambda X, Y, Z: .005 * (np.abs((X / .0265) % 1 - .5) > .4))
    for y in (.05, .125): c.add(limb((-.062, y, .247), (.062, y, .247), .006), .001, 1)
    for a in (-1, 1): c.add(ball((a * .018, .095, .25), .009), .001, 1)
    for ang, y in ((0, .42), (.95, .30), (-.95, .30), (1.9, .44), (-1.9, .44), (pi, .30), (pi, .50), (.6, .52), (-.6, .52)):
        c.add((lambda X, Y, Z, q=arch(.036, .062, y - .012, .1, ang)[0]: np.maximum(q(X, Y, Z), np.sqrt(X * X + Z * Z) - R(y) - .004), v(-.3, y - .02, -.3), v(.3, y + .12, .3)), .002)
        c.cut(arch(.021, .056, y, .15, ang), .002)
    return c, 1.27

# ------------------------------------------------------------------------------------------ pawn
def pawn():
    c = Clay((-.31, -.01, -.24), (.33, 1.24, .27))
    boots(c, .07)
    for a in (-1, 1): # shalwar: full at the thigh, gathered at the shin
        c.add(turn([(.12, .045), (.15, .075), (.24, .098), (.36, .097), (.45, .07)], .95, (a * .074, .0), pleats(7, .009, .1, .46, a)), .016)
    c.add(ball((0, .42, 0), (.135, .085, .1)), .03)
    c.add(turn([(.395, .158), (.43, .155), (.50, .134), (.62, .158), (.70, .166), (.76, .148), (.80, .08), (.825, .044)], .76, (0, 0), pleats(8, .006, .38, .50)), .012)
    c.gild((-.2, .39, -.2), (.2, .43, .2), lambda X, Y, Z: band(Y, .413, .009), .003)
    # crossed front of the jacket
    for a in (-1, 1): c.gild((-.14, .56, .02), (.14, .8, .2), lambda X, Y, Z: band(X * a - (Y - .60) * .55, .0, .009), .004)
    # crossed bandolier at the back
    for a in (-1, 1): c.gild((-.17, .54, -.2), (.17, .79, -.03), lambda X, Y, Z: band(X * a - (Y - .67) * 1.1, .0, .011), .004)
    sash(c, .495, .142, .80, .095)
    for a in (-1, 1): c.add(ball((a * .148, .735, 0), (.055, .05, .06)), .016)
    sleeve(c, (-.162, .73, 0), (-.222, .575, .0), (-.225, .60, .10), .048, .042, .038)
    sleeve(c, (.162, .73, 0), (.232, .57, .01), (.20, .50, .115), .048, .042, .038)
    # spear
    x, z = -.238, .12
    c.add(limb((x, .01, z), (x, .96, z), .0105), .002, .85)
    c.add(ball((x, 1.03, z), (.024, .068, .009)), .003, 1); c.add(ball((x, .955, z), .016), .003, 1)
    hand(c, (x + .004, .61, z + .002), .024)
    # round shield with the sun
    sc, yaw, pit = (.205, .47, .165), .32, -.05
    c.add(disc(sc, .128, .008, yaw, pit, .03), .003)
    def rays(X, Y, Z):
        x, y, zz = X - sc[0], Y - sc[1], Z - sc[2]; x = cos(yaw) * x - sin(yaw) * zz
        r, t = np.sqrt(x * x + y * y), np.arctan2(x, y)
        return np.maximum(np.maximum(band(r, .117, .009), band(r, .036, .008)), ((r > .046) & (r < .098) & (np.abs(((t * 12 / (2 * pi)) % 1) - .5) < .30 * (1 - (r - .046) / .056))) * 1.0) * (Z > .12)
    c.gild((.05, .32, .12), (.33, .62, .27), rays, .004)
    c.add(ball((sc[0] + .012, sc[1], sc[2] + .035), (.025, .025, .017)), .003, 1)
    c.add(limb((0, .78, 0), (0, .85, .004), .04), .012)
    face(c, .925, .014, 1.32)
    turban(c, .925, .006, 1.34, 4)
    c.add(rope([(-.05, 1.0, -.09), (-.08, .89, -.105), (-.075, .77, -.14)], .018, .024), .006)
    return c, 1.03

# ---------------------------------------------------------------------------------------- knight
def knight():
    c = Clay((-.27, -.01, -.41), (.29, 1.22, .43))
    # horse: barrel, quarters, chest
    c.add(limb((0, .455, -.10), (0, .56, .10), .118, .108), .02); c.add(ball((0, .435, -.135), (.112, .118, .115)), .03)
    for a in (-1, 1): c.add(ball((a * .05, .44, -.15), (.075, .115, .095)), .03); c.add(ball((a * .05, .56, .13), (.06, .10, .075)), .03)
    # hind legs, planted
    for a, dz, dy in ((-1, .0, 0), (1, -.055, .0)):
        x = a * .066
        c.add(limb((x, .40, -.15), (x * 1.08, .285, -.10 + dz * .5), .088, .057), .03)
        c.add(limb((x * 1.08, .285, -.10 + dz * .5), (x, .165, -.195 + dz), .052, .029), .016)
        c.add(ball((x, .165, -.20 + dz), (.027, .032, .034)), .01)
        c.add(limb((x, .165, -.195 + dz), (x, .055, -.165 + dz), .0265, .022), .008)
        c.add(ball((x, .052, -.163 + dz), .0265), .008)
        c.add(limb((x, .035, -.15 + dz), (x, .008, -.13 + dz), .027, .036), .006)
    # forelegs, raised
    for a, kn, fe in ((-1, (.49, .315), (.365, .30)), (1, (.425, .285), (.30, .235))):
        x = a * .058
        c.add(limb((x, .55, .14), (x, kn[0], kn[1]), .062, .034), .024); c.add(ball((x, kn[0], kn[1]), .034), .008)
        c.add(limb((x, kn[0], kn[1]), (x, fe[0], fe[1]), .027, .0205), .008); c.add(ball((x, fe[0], fe[1]), .025), .006)
        c.add(limb((x, fe[0] - .012, fe[1]), (x, fe[0] - .045, fe[1] - .012), .024, .032), .005)
    # neck, arched
    c.add(rope([(0, .57, .10), (0, .69, .185), (0, .80, .225), (0, .865, .245)], .086, .046), .03)
    c.add(rope([(0, .52, .15), (0, .64, .225), (0, .75, .262)], .066, .040), .03)
    # head: poll, cheek, long nose, muzzle
    c.focus.append(((0, .83, .30), .13, 1.8))
    c.add(limb((0, .868, .25), (0, .775, .358), .050, .033), .014); c.add(ball((0, .83, .272), (.043, .05, .052)), .014)
    c.add(ball((0, .752, .375), (.031, .032, .034)), .01); c.add(limb((0, .80, .295), (0, .742, .355), .032, .02), .012)
    for a in (-1, 1):
        c.add(limb((a * .024, .895, .232), (a * .032, .955, .238), .016, .004), .006)
        c.cut(ball((a * .046, .848, .300), (.008, .012, .014)), .005); c.add(ball((a * .040, .847, .300), (.0085, .0095, .0105)), .002)
        c.add(limb((a * .036, .862, .290), (a * .036, .856, .310), .0055, .004), .004)
        c.cut(ball((a * .026, .757, .402), (.008, .009, .009)), .004)
    c.carve((-.05, .725, .33), (.05, .76, .42), lambda X, Y, Z: .005 * band(Y + .35 * (Z - .37), .737, .0015, .003))
    # mane: locks falling over the crest
    crest = np.array([[0, .915, .222], [0, .865, .172], [0, .800, .146], [0, .735, .102], [0, .675, .045]])
    for i in range(17):
        t = i / 16 * 4; j = min(int(t), 3); b = crest[j] + (crest[j + 1] - crest[j]) * (t - j)
        for a in (-1, 1):
            c.add(rope([b, b + [a * .034, .010, .004], b + [a * (.058 + .006 * t), -.040, .022 + .006 * sin(i * 1.7)], b + [a * (.062 + .008 * t), -.095 - .014 * sin(i * 2.3), .020]], .0155, .005, 6), .0025)
    c.add(rope([(0, .915, .235), (.010, .905, .285), (-.006, .862, .328)], .015, .005), .003)
    # tail
    for i in range(7):
        a = (i - 3) * .012
        c.add(rope([(0, .485, -.235), (a, .47, -.305 - .006 * (i % 3)), (a * 1.8, .34, -.352 + .01 * (i % 2)), (a * 2.4, .20, -.338 + .012 * (i % 3)), (a * 1.6, .11 + .015 * (i % 3), -.30)], .023, .009), .008)
    # bridle, breast strap with tassels, saddle cloth
    c.gild((-.07, .72, .22), (.07, .92, .42), lambda X, Y, Z: np.maximum(band((Z - .25) - (.868 - Y) * 1.15 + .0, .075, .0065) * 0 + band((.868 - Y) + (Z - .25) * .9, .145, .007), band((.868 - Y) + (Z - .25) * .9, .035, .006)), .003)
    for a in (-1, 1): c.add(rope([(a * .032, .765, .35), (a * .06, .70, .25), (a * .055, .69, .12), (a * .03, .70, .07)], .006, .006), .002, 1)
    c.gild((-.14, .45, .02), (.14, .70, .27), lambda X, Y, Z: band(Y + 1.05 * (Z - .12), .60, .0115), .004)
    for i in range(-4, 5): c.add(ball((i * .024, .558 - .002 * abs(i), .222 - .0035 * i * i), (.009, .016, .009)), .002, 1)
    cloth = lambda X, Y, Z: np.maximum(np.abs((Z + .03) + .35 * (Y - .5)) - .108, .40 - Y)
    sl, X, Y, Z = c.box((-.16, .39, -.2), (.16, .7, .14), 0)
    m = (cloth(X, Y, Z) < 0) & (np.abs(X) > .02); c.D[sl] -= (m * .011).astype(F)
    c.gild((-.17, .38, -.2), (.17, .7, .14), lambda X, Y, Z: np.maximum(band(cloth(X, Y, Z), -.013, .008), (cloth(X, Y, Z) < -.035) * step(.25, .45, sin((Y + Z) * 100) * sin((Y - Z) * 100))) * (np.abs(X) > .05), .002)
    # rider
    c.add(turn([(.565, .125), (.60, .128), (.66, .108), (.75, .125), (.83, .128), (.875, .1), (.905, .05), (.925, .04)], .78, (0, -.025), pleats(7, .007, .55, .68)), .014)
    for a in (-1, 1):
        c.add(limb((a * .07, .615, -.02), (a * .135, .505, .085), .062, .05), .018)
        c.add(limb((a * .135, .505, .085), (a * .142, .385, .035), .043, .032), .012)
        c.add(limb((a * .142, .37, .02), (a * .148, .355, .085), .027, .02), .008); c.add(limb((a * .148, .355, .085), (a * .15, .366, .108), .014, .006), .006)
        c.add(limb((a * .142, .335, .04), (a * .148, .335, .075), .012), .003, 1)
        c.add(ball((a * .118, .84, -.025), (.05, .046, .054)), .014)
    c.add(turn([(.635, .11), (.645, .122), (.69, .122), (.70, .11)], .80, (0, -.025)), .003)
    c.carve((-.14, .63, -.14), (.14, .705, .1), lambda X, Y, Z: .004 * np.maximum(0, sin(Y * 340)))
    c.gild((-.12, .70, .0), (.12, .89, .1), lambda X, Y, Z: np.maximum(band(np.abs(X), .012, .006), step(.3, .5, sin(X * 150) * sin(Y * 150))), .002)
    # right arm with the spear, left behind the shield
    sleeve(c, (-.128, .835, -.03), (-.185, .70, -.05), (-.168, .725, .06), .041, .036, .032)
    sleeve(c, (.128, .835, -.03), (.188, .72, -.02), (.175, .70, .06), .041, .036, .032)
    c.add(limb((-.178, .46, .105), (-.172, 1.09, .02), .0095), .002, .85)
    c.add(ball((-.1712, 1.135, .013), (.020, .054, .008)), .003, 1); c.add(ball((-.172, 1.085, .02), .0135), .003, 1)
    hand(c, (-.174, .735, .068), .0215)
    sc, yaw = (.212, .72, .035), 1.25
    c.add(disc(sc, .118, .008, yaw, 0, .03), .003)
    def rays(X, Y, Z):
        x, y, zz = X - sc[0], Y - sc[1], Z - sc[2]; q = cos(yaw) * x - sin(yaw) * zz
        out = sin(yaw) * x + cos(yaw) * zz
        r, t = np.sqrt(q * q + y * y), np.arctan2(q, y)
        return np.maximum(np.maximum(band(r, .108, .008), band(r, .034, .008)), ((r > .043) & (r < .092) & (np.abs(((t * 12 / (2 * pi)) % 1) - .5) < .30 * (1 - (r - .043) / .054))) * 1.0) * (out > 0)
    c.gild((.12, .58, -.11), (.29, .86, .18), rays, .004)
    c.add(ball((sc[0] + .034, sc[1], sc[2] + .011), (.016, .023, .023)), .003, 1)
    # cape on the wind
    def cape(X, Y, Z):
        t = np.clip((.86 - Y) / .36, 0, 1.2)
        zc = -.105 - .135 * t ** 1.3 + .012 * sin(X * 55 + 2.5 * t) * t
        return np.maximum(np.maximum(np.abs(Z - zc) * .82 - .0085, np.abs(X) - (.10 + .055 * t)), np.maximum(Y - .875, .505 + .02 * sin(X * 40) - Y))
    c.add((cape, v(-.17, .48, -.29), v(.17, .88, -.07)), .008)
    c.gild((-.18, .48, -.31), (.18, .56, -.1), lambda X, Y, Z: band(Y, .533, .009), .003)
    # head: helmet with a mail curtain
    c.add(limb((0, .89, -.022), (0, .94, -.02), .036), .01)
    hang(c, [(.885, .105), (.93, .084), (.99, .078), (1.03, .076)], .98, lambda Y, X: .022 + 0 * Y, .012, None, -.022)
    c.carve((-.12, .87, -.14), (.12, 1.0, .02), lambda X, Y, Z: .003 * (sin(np.arctan2(X, Z + .022) * 34) * sin(Y * 320) > .1))
    face(c, .975, -.008, 1.0, beard=.035)
    c.add(turn([(1.018, .080), (1.030, .083), (1.07, .075), (1.108, .047), (1.132, .015), (1.142, .008)], 1.05, (0, -.018)), .003)
    c.carve((-.1, 1.04, -.12), (.1, 1.14, .09), lambda X, Y, Z: .0025 * (np.abs(((np.arctan2(X, Z + .018) * 10 / (2 * pi)) % 1) - .5) > .42))
    c.add(hoop((0, 1.026, -.018), .082, .010, sz=1.05), .002, 1)
    c.add(limb((0, 1.135, -.018), (0, 1.185, -.018), .010, .003), .003, 1); c.add(ball((0, 1.146, -.018), .0145), .003, 1)
    return c, 1.15

FIGURES = dict(k=king, q=queen, b=bishop, n=knight, r=rook, p=pawn)
PLINTH_TOP = 0.16
FULL = dict(k=24000, q=24000, b=20000, n=26000, r=20000, p=13000)
LIGHT = dict(k=6500, q=7800, b=5500, n=7500, r=5500, p=3600)     # phones and the low quality level
def make(t):
    c, s = FIGURES[t]()
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/kurdish/figures')
    os.makedirs(out, exist_ok=True); msg = []
    for name, m in zip((t, t + '-light'), c.meshes((FULL[t], LIGHT[t]), s, PLINTH_TOP - 0.004)):
        data = pack(m); open(f'{out}/{name}.bin', 'wb').write(data)
        lo, hi = m['p'].min(0), m['p'].max(0)
        msg.append(f"{name}: {len(m['t'])} triangles, {len(data) // 1024} KB, x {lo[0]:.2f}..{hi[0]:.2f}  y ..{hi[1]:.2f}  z {lo[2]:.2f}..{hi[2]:.2f}")
    return '\n'.join(msg)
if __name__ == '__main__':
    with ProcessPoolExecutor(3) as ex:
        for line in ex.map(make, sys.argv[1:] or list(FIGURES)): print(line)
