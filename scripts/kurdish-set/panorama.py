"""The view from the terrace: a 360 degree panorama of folded Zagros ridges, rendered from a height
field into public/kurdish/zagros-{day,night}[-small].webp.   python panorama.py [day night] [--draft]"""
import sys, os
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy import ndimage
from PIL import Image

F = np.float32
N, CELL = 3072, 16.0                     # 49 km across
LO, HI = -26.0, 38.0                     # degrees of elevation covered (terrace.ts uses the same)
DRAFT = '--draft' in sys.argv
W, H = (2048, 384) if DRAFT else (6144, 1152)
SS = 1 if DRAFT else 2
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/kurdish')

def hash2(i, j, seed):
    h = (i.astype(np.uint32) * np.uint32(374761393) + j.astype(np.uint32) * np.uint32(668265263) + np.uint32(seed * 1013904223 & 0xffffffff))
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177); return ((h ^ (h >> np.uint32(16))) & np.uint32(0xffffff)).astype(F) / F(0xffffff)
def noise(x, y, seed, grad=False):
    i, j = np.floor(x), np.floor(y); u, v = (x - i).astype(F), (y - j).astype(F); i, j = i.astype(np.int32), j.astype(np.int32)
    a, b, c, d = hash2(i, j, seed), hash2(i + 1, j, seed), hash2(i, j + 1, seed), hash2(i + 1, j + 1, seed)
    U, V = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10)
    n = a + (b - a) * U + (c - a) * V + (a - b - c + d) * U * V
    if not grad: return n
    dU, dV = 30 * u * u * (u * (u - 2) + 1), 30 * v * v * (v * (v - 2) + 1)
    return n, dU * ((b - a) + (a - b - c + d) * V), dV * ((c - a) + (a - b - c + d) * U)
def fbm(x, y, seed, o=5): return sum(noise(x * 2 ** k, y * 2 ** k, seed + k) * .5 ** (k + 1) for k in range(o)) / (1 - .5 ** o)

def strip(rows):
    y, x = np.meshgrid((np.arange(*rows, dtype=F) - N / 2) * CELL / 1000, (np.arange(N, dtype=F) - N / 2) * CELL / 1000, indexing='ij')
    # long parallel folds running north-west to south-east, bent by a slow warp
    wx, wy = fbm(x * .11, y * .11, 3, 3) - .5, fbm(x * .11 + 9, y * .11 + 4, 5, 3) - .5
    a = np.radians(28); u = np.cos(a) * x + np.sin(a) * y + 5.5 * wx; v = -np.sin(a) * x + np.cos(a) * y + 5.5 * wy
    fold = 1 - (np.sin(np.pi * (v / 6.4 + .02)) ** 2 + .004) ** .72
    fold = fold * (.55 + .75 * fbm(u * .16, v * .3, 21, 3))
    # eroded detail: octaves die out on slopes, which leaves sharp crests and smooth valley floors
    s = np.zeros_like(x); gx = np.zeros_like(x); gy = np.zeros_like(x); amp, fr = 1.0, .42
    px, py = u + .35 * wx, v * 1.15
    for k in range(10):
        n, dx, dy = noise(px * fr + 17 * k, py * fr - 11 * k, 40 + k, True)
        r = 1 - np.abs(2 * n - 1); m = 2 * n - 1; sg = -m / np.sqrt(m * m + .03)
        gx += dx * sg * amp * 1.1; gy += dy * sg * amp * 1.1
        s += amp * r * r / (1 + .55 * (gx * gx + gy * gy)); amp *= .5; fr *= 2.03
        px, py = .8 * px - .6 * py, .6 * px + .8 * py; gx, gy = .8 * gx - .6 * gy, .6 * gx + .8 * gy
    h = 1750 * np.maximum(fold, 0) ** 1.15 * (.62 + .42 * s) + 360 * s
    R = np.sqrt(x * x + y * y)
    h += 700 * np.clip((R - 9) / 13, 0, 1) ** 1.3 * (.5 + .8 * fold)                      # higher ranges behind
    basin = np.exp(-((v + .9) / 2.3) ** 2) * np.exp(-(R / 11) ** 4)                # the valley under the terrace
    return h * (1 - .72 * basin)

def shade(args):
    mood, c0, c1 = args
    G = {k: np.load(f'{TMP}/{k}.npy', mmap_mode='r') for k in ('h', 'nx', 'ny', 'sh_' + mood, 'ao')}
    P = MOODS[mood]; w, hh = W * SS, H * SS
    az = (np.arange(c0, c1) + .5) / w * 2 * np.pi                                  # 0 = -z, turning to +x
    dirx, diry = np.sin(az).astype(F), -np.cos(az).astype(F)
    d = np.geomspace(140, 24300, 1300 if DRAFT else 2600).astype(F)
    ix, iy = (dirx[None] * d[:, None]) / CELL + N / 2, (diry[None] * d[:, None]) / CELL + N / 2
    ht = ndimage.map_coordinates(G['h'], [iy, ix], order=1, mode='nearest')
    el = np.maximum.accumulate((ht - EYE - d[:, None] ** 2 / 1.27e7) / d[:, None], 0)
    row = np.tan(np.radians(HI - (np.arange(hh) + .5) / hh * (HI - LO))).astype(F)
    k = np.stack([np.searchsorted(el[:, i], row) for i in range(el.shape[1])], 1)
    hit = k < len(d); k = np.minimum(k, len(d) - 1)
    D = d[k]; X, Y = dirx[None] * D, diry[None] * D; q = [Y / CELL + N / 2, X / CELL + N / 2]
    S = lambda n: ndimage.map_coordinates(G[n], q, order=1, mode='nearest')
    z, nx, ny, sh, ao = S('h'), S('nx'), S('ny'), S('sh_' + mood), S('ao')
    kx, ky = X / 1000, Y / 1000
    near = np.exp(-D / 6500)
    micro = noise(kx * 55, ky * 55, 71) - .5; fine = noise(kx * 140, ky * 140, 72) - .5
    nx = nx + (micro * .5 + fine * .35) * near; ny = ny + (noise(kx * 55 + 7, ky * 55, 73) - .5 + fine * .3) * .5 * near
    il = 1 / np.sqrt(nx * nx + ny * ny + 1); nx, ny, nz = nx * il, ny * il, il
    big = fbm(kx * .9, ky * .9, 81, 4); mid = fbm(kx * 6, ky * 6, 85, 3)
    C = lambda *c: np.array(c, F)[None, None]
    mix = lambda a, b, t: a + (b - a) * t[..., None]
    st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    steep = 1 - nz
    col = mix(C(.36, .37, .17), C(.50, .43, .25), st(.35, .65, mid))                # spring grass to dry grass
    fields = st(520, 330, z) * st(.05, .02, steep)                               # the fields on the valley floor
    pat = hash2(np.floor(kx * 7 + .7 * np.sin(ky * 3)).astype(np.int32), np.floor(ky * 5 + .6 * np.sin(kx * 2.3)).astype(np.int32), 9)
    col = mix(col, C(.42, .47, .17) * (.65 + .6 * pat[..., None]) + C(.12, .05, 0) * (pat[..., None] > .6), fields * .8)
    oak = st(.47, .60, big + .22 * (noise(kx * 38, ky * 38, 91) - .5)) * st(1650, 1250, z) * st(.42, .25, steep) * (1 - fields * .8)
    trees = st(.40, .62, noise(kx * 95, ky * 95, 95) * near + .56 * (1 - near))
    col = mix(col, C(.12, .17, .075), oak * trees * .92)                          # oak woods, as dots close by
    strata = .5 + .5 * np.sin(z / 42 + 9 * mid + 3 * big) * np.exp(-D / 9000)
    rock = mix(C(.42, .36, .30), C(.58, .51, .42), st(.3, .8, strata + micro * .5))
    col = mix(col, rock, np.clip(st(.20, .36, steep + micro * .14 * near) + st(1500, 2100, z + 500 * (mid - .5)) * .8, 0, 1))
    snow = st(P['snow'] - 160, P['snow'] + 260, z + 900 * (mid - .5) + 260 * ny) * st(.56, .36, steep + .1 * micro)
    col = mix(col, C(.93, .95, 1.0), snow)
    L = P['sun_dir']; dif = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1) * sh
    sky = (.55 + .45 * nz) * (1 - .62 * ao)
    lit = col * (P['sun_col'] * dif[..., None] + P['sky_col'] * sky[..., None] + P['bounce'] * (1 - nz)[..., None])
    # air: thicker low down, warmer toward the sun
    e = np.arctan(row).astype(F)[:, None]; ce = np.cos(e)
    cs = np.clip(dirx[None] * ce * L[0] + diry[None] * ce * L[1] + np.sin(e) * L[2], -1, 1)
    glow = np.clip(cs, 0, 1)
    haze = P['haze'] + (P['haze_sun'] - P['haze']) * (glow ** 5)[..., None]
    thick = 1 - np.exp(-(D / P['air']) * (np.exp(-np.maximum(z, 0) / 1500) * .75 + .25) - .0)
    mist = st(560, 250, z) * st(1500, 5000, D) * P['mist'] * (.4 + .9 * fbm(kx * .5, ky * .5, 99, 3))
    lit = mix(lit, haze, np.clip(thick + mist * (1 - thick), 0, 1))
    # sky
    ed = np.degrees(e); stops = P['sky']
    skyc = np.stack([np.interp(ed[:, 0], [a for a, _ in stops], [c[i] for _, c in stops]) for i in range(3)], -1)[:, None].astype(F) * np.ones((1, len(az), 1), F)
    skyc = skyc + P['glow'] * (.55 * glow ** 7 + .9 * glow ** 48)[..., None] + P['disc'] * (glow ** 2600 * 1.2)[..., None]
    t = 1 / (np.maximum(np.sin(e), 0) + .09); cx, cy = dirx[None] * t * ce, diry[None] * t * ce
    cl = fbm(cx * .55 + 3 + .5 * fbm(cx, cy, 111, 3), cy * 1.25 + 8, 113, 6); dens = st(P['cloud'], P['cloud'] + .24, cl) * st(1.2, 6, ed) * .8
    rim = st(P['cloud'] + .22, P['cloud'], cl)
    skyc = mix(skyc, P['cloud_col'] + (P['cloud_sun'] - P['cloud_col']) * np.clip(glow ** 3 * (.35 + .75 * rim), 0, 1)[..., None], dens)
    out = np.where(hit[..., None], lit, skyc)
    if mood == 'night':
        sr = hash2(np.floor(az * w / 2 / np.pi / SS).astype(np.int32)[None], (np.arange(hh) // SS).astype(np.int32)[:, None], 7)
        mag = np.where(sr > .9984, (hash2((sr * 1e6).astype(np.int32), np.zeros(1, np.int32), 5)) ** 3 * .95 + .12, 0) * ~hit * st(3, 16, ed) * (1 - dens)
        out = out + mag[..., None] * C(.9, .95, 1.1)
    return c0, out, (np.where(hit, D, 1e9))[:: SS, :: SS].astype(F)

def unit(az, el):
    a, e = np.radians(az), np.radians(el); return np.array([np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)], F)
c = lambda *a: np.array(a, F)
MOODS = dict(
    day=dict(sun_dir=unit(68, 24), snow=1650, air=24000, mist=.4, sun_col=c(1.75, 1.36, .92), sky_col=c(.40, .48, .64), bounce=c(.12, .09, .06),
             haze=c(.62, .70, .78), haze_sun=c(1.0, .80, .55), glow=c(.55, .34, .12), disc=c(3, 2.4, 1.5),
             sky=[(-2, (.86, .80, .70)), (3, (.80, .80, .78)), (9, (.60, .72, .84)), (20, (.36, .54, .78)), (38, (.20, .38, .66))],
             cloud=.50, cloud_col=c(.80, .82, .88), cloud_sun=c(1.25, 1.02, .78)),
    night=dict(sun_dir=unit(-25, 11), snow=1550, air=15000, mist=.55, sun_col=c(.30, .36, .52), sky_col=c(.085, .115, .20), bounce=c(.02, .015, .015),
               haze=c(.085, .125, .22), haze_sun=c(.38, .22, .19), glow=c(.30, .11, .03), disc=c(0, 0, 0),
               sky=[(-2, (.34, .22, .21)), (3, (.26, .20, .26)), (9, (.125, .15, .27)), (20, (.05, .08, .18)), (38, (.018, .032, .085))],
               cloud=.55, cloud_col=c(.09, .10, .18), cloud_sun=c(.62, .28, .20)))
TMP = os.environ.get('TMPDIR', '/tmp') + '/zagros'; os.makedirs(TMP, exist_ok=True)
EYE = 0.0
def init(e): global EYE; EYE = e

def lights(D, h, eye, rng):
    """Villages: warm windows in clusters on the lower slopes, and a few Newroz fires on the ridges."""
    glow = np.zeros((H, W, 3), F); gy, gx = np.gradient(h, CELL)
    ok = np.argwhere((h[::6, ::6] < 1000) & (np.hypot(gx, gy)[::6, ::6] < .42) & (np.hypot(gx, gy)[::6, ::6] > .05)) * 6
    def put(px, py, up, size, col, slack):
        z = h[int(py), int(px)] + up; X, Y = (px - N / 2) * CELL, (py - N / 2) * CELL; d = np.hypot(X, Y)
        if d < 1500: return False
        u = (np.arctan2(X, -Y) / 2 / np.pi % 1) * W; r = (HI - np.degrees(np.arctan((z - eye - d * d / 1.27e7) / d))) / (HI - LO) * H
        i, j = int(r), int(u) % W
        if not (4 < i < H - 5) or D[i, j] < d * slack: return False
        R = 1 + int(size * 4); yy, xx = np.mgrid[-R:R + 1, -R:R + 1]
        g = np.exp(-((yy - (r - i - .5)) ** 2 + (xx - (u % W - j - .5)) ** 2) / (2 * size * size))[..., None] * col
        for a in range(2 * R + 1):
            if 0 <= i + a - R < H: glow[i + a - R, (np.arange(-R, R + 1) + j) % W] += g[a]
        return True
    q = W / 6144; towns = 0
    while towns < 34:
        y, x = ok[rng.integers(len(ok))]
        if not 1700 < np.hypot(x - N / 2, y - N / 2) * CELL < 13000: continue
        n = int(rng.integers(14, 60)); towns += 1
        for _ in range(n):
            a, b = rng.normal(0, 13, 2); X, Y = np.clip(x + a, 1, N - 2), np.clip(y + b * .6, 1, N - 2)
            t = rng.random(); put(X, Y, 6, max(.55, (.62 + .3 * t) * q), np.array([1.0, .62 + .12 * t, .26 + .2 * t], F) * rng.uniform(.35, 1.0), .93)
    top = ndimage.maximum_filter(h, 61) == h; crest = np.argwhere(top & (h > eye * .8)); rng.shuffle(crest); fires = 0
    for y, x in crest:
        if fires >= 7: break
        if np.hypot(x - N / 2, y - N / 2) * CELL < 9000 and put(x, y, 14, 1.5 * q + .3, np.array([1.5, .72, .2], F), .9):
            put(x, y, 25, 7 * q, np.array([.34, .13, .03], F), .9); fires += 1
    return glow

if __name__ == '__main__':
    moods = [m for m in ('day', 'night') if m in sys.argv] or ['day', 'night']
    with ProcessPoolExecutor(4) as ex:
        h = np.concatenate(list(ex.map(strip, [(i, i + 192) for i in range(0, N, 192)]))).astype(F)
    h = ndimage.gaussian_filter(h, .8); gy, gx = np.gradient(h, CELL); eye = float(h[N // 2 - 6:N // 2 + 6, N // 2 - 6:N // 2 + 6].max() * 0 + 1180)
    # carve away whatever stands right in front of the terrace
    yy, xx = np.mgrid[:N, :N]; R = np.hypot(yy - N / 2, xx - N / 2) * CELL
    cap = eye - 260 - .16 * np.minimum(R, 2600); t = np.clip((R - 2300) / 2300, 0, 1); t = t * t * (3 - 2 * t)
    low = np.minimum(h, cap + .22 * (h - cap)); h = np.where(h > cap, low + (h - low) * t, h).astype(F)
    gy, gx = np.gradient(h, CELL); np.save(f'{TMP}/h', h); np.save(f'{TMP}/nx', (-gx).astype(F)); np.save(f'{TMP}/ny', (-gy).astype(F))
    np.save(f'{TMP}/ao', np.clip((ndimage.gaussian_filter(h[::4, ::4], 9) - h[::4, ::4]) / 330, 0, 1).repeat(4, 0).repeat(4, 1).astype(F))
    for m in moods:
        L = MOODS[m]['sun_dir']; s = h[::3, ::3]; c3 = CELL * 3; sl = L[2] / np.hypot(L[0], L[1]); ux, uy = L[0] / np.hypot(L[0], L[1]), L[1] / np.hypot(L[0], L[1])
        sh = np.ones_like(s); y, x = np.mgrid[:s.shape[0], :s.shape[1]].astype(F)
        for st_ in np.geomspace(1.5, 260, 46):
            o = ndimage.shift(s, (-uy * st_, -ux * st_), order=1, mode='nearest') - s - sl * st_ * c3
            sh = np.minimum(sh, np.clip(1 - o / (10 + 1.1 * st_), 0, 1))
        np.save(f'{TMP}/sh_{m}', ndimage.zoom(sh, 3, order=1)[:N, :N].astype(F))
    print('eye', eye, 'peaks', float(h.max()))
    n = 24; w = W * SS; jobs = [(m, w * i // n, w * (i + 1) // n) for m in moods for i in range(n)]
    res = {m: [] for m in moods}
    with ProcessPoolExecutor(4, initializer=init, initargs=(eye,)) as ex:
        for (m, *_), r in zip(jobs, ex.map(shade, jobs)):
            c0, img, D = r; res[m].append((img.reshape(H, SS, -1, SS, 3).mean((1, 3)), D))
    for m in moods:
        img = np.concatenate([a for a, _ in res[m]], 1); D = np.concatenate([b for _, b in res[m]], 1)
        if m == 'night': img = img + lights(D, h, eye, np.random.default_rng(21))
        img = np.clip(img, 0, None); img = img / (1 + np.maximum(img - .72, 0) * .9)     # soft shoulder for the sun
        out = np.where(img < .0031308, img * 12.92, 1.055 * np.maximum(img, 1e-6) ** (1 / 2.4) - .055)
        out = out + (np.random.default_rng(1).random(out.shape) - .5) / 255 * 1.5       # against banding
        im = Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8))
        if DRAFT: im.save(f'{TMP}/{m}.png'); continue
        im.save(f'{OUT}/zagros-{m}.webp', quality=76, method=6); im.resize((3072, 576), Image.LANCZOS).save(f'{OUT}/zagros-{m}-small.webp', quality=74, method=6)
        print(m, [os.path.getsize(f'{OUT}/zagros-{m}{x}.webp') // 1024 for x in ('', '-small')], 'KB')
