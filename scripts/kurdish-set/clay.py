"""Digital clay: figures are built as signed distance volumes, so limbs, cloth and carving
melt into one solid surface, then meshed, simplified and packed for the 3D board."""
import numpy as np
from scipy import ndimage
from skimage import measure
import fast_simplification

F = np.float32
def v(*a): return np.array(a, F)

class Clay:
    def __init__(self, lo, hi, step=0.0032):
        self.lo, self.step = v(*lo), step
        self.n = np.ceil((v(*hi) - self.lo) / step).astype(int) + 1
        self.D = np.full(self.n, 0.2, F)   # distance
        self.G = np.zeros(self.n, F)       # gilding 0..1
        self.focus = []                    # (centre, radius, times): where to spend more triangles
        self.ax = [self.lo[i] + step * np.arange(self.n[i], dtype=F) for i in range(3)]

    def box(self, lo, hi, pad):
        a = np.clip(np.floor((v(*lo) - pad - self.lo) / self.step).astype(int), 0, self.n)
        b = np.clip(np.ceil((v(*hi) + pad - self.lo) / self.step).astype(int) + 1, 0, self.n)
        sl = tuple(slice(a[i], b[i]) for i in range(3))
        X, Y, Z = np.meshgrid(*[self.ax[i][sl[i]] for i in range(3)], indexing='ij', sparse=True)
        return sl, X, Y, Z

    def add(self, prim, k=0.012, gild=0.0):
        f, lo, hi = prim
        sl, X, Y, Z = self.box(lo, hi, 0.03 + k)
        d0 = self.D[sl]
        if d0.size == 0: return
        d1 = f(X, Y, Z).astype(F)
        h = np.clip(0.5 + 0.5 * (d0 - d1) / max(k, 1e-5), 0, 1)
        self.D[sl] = d0 + (d1 - d0) * h - k * h * (1 - h)
        self.G[sl] = self.G[sl] * (1 - h) + gild * h

    def cut(self, prim, k=0.006, gild=None):
        f, lo, hi = prim
        sl, X, Y, Z = self.box(lo, hi, 0.03 + k)
        d0 = self.D[sl]
        if d0.size == 0: return
        d1 = -f(X, Y, Z).astype(F)
        h = np.clip(0.5 - 0.5 * (d0 - d1) / max(k, 1e-5), 0, 1)
        self.D[sl] = d0 + (d1 - d0) * h + k * h * (1 - h)

    def carve(self, lo, hi, depth):
        """Moves the surface in by depth(X,Y,Z) inside a region (folds, grooves, stitching)."""
        sl, X, Y, Z = self.box(lo, hi, 0)
        self.D[sl] += depth(X, Y, Z).astype(F)

    def front(self, x, y):
        """How far forward the surface is at (x, y), to lay jewellery on it."""
        i, j = (round(float((p - self.lo[a]) / self.step)) for a, p in ((0, x), (1, y)))
        inside = np.nonzero(self.D[i, j] < 0)[0]
        return float(self.ax[2][inside[-1]]) if len(inside) else None

    def gild(self, lo, hi, mask, raise_=0.0):
        sl, X, Y, Z = self.box(lo, hi, 0)
        near = np.clip(1 - np.abs(self.D[sl]) / 0.02, 0, 1) > 0
        m = np.clip(mask(X, Y, Z), 0, 1).astype(F) * near
        self.G[sl] = np.maximum(self.G[sl], m)
        if raise_: self.D[sl] -= m * raise_

    def warp(self, P, back=False):
        """Swells the space round the faces so the simplifier sees them as big, and undoes it."""
        for c, R, m in (reversed(self.focus) if back else self.focus):
            c, R = (v(*c) - self.lo) / self.step, R / self.step
            d = P - c; r = np.linalg.norm(d, axis=1, keepdims=True) + 1e-6
            P = c + d / r * (np.where(r < R * m, r / m, r - R * m + R) if back else np.where(r < R, r * m, R * m + r - R))
        return P.astype(F)

    def meshes(self, budgets, scale=1.0, lift=0.0):
        D = ndimage.gaussian_filter(self.D, 0.55)
        S = ndimage.gaussian_filter(self.D, 0.8)
        grad = [ndimage.sobel(S, a, mode='nearest') / 32 for a in range(3)]
        at = lambda A, P: ndimage.map_coordinates(A, P.T, order=1, mode='nearest')
        def normals(P):
            N = np.stack([at(g, P) for g in grad], 1); return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
        vtx, faces, _, _ = measure.marching_cubes(D, 0.0)
        # keep the figure, drop stray crumbs
        import scipy.sparse as sp
        from scipy.sparse.csgraph import connected_components
        e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]]])
        n, lab = connected_components(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(vtx),) * 2), directed=False)
        cnt = np.bincount(lab); faces = faces[cnt[lab[faces[:, 0]]] > 400]
        used, inv = np.unique(faces, return_inverse=True)
        vtx, faces = vtx[used].astype(F), inv.reshape(-1, 3).astype(np.int32)
        # occlusion: how much material surrounds a point just off the surface, from tight grooves to wide hollows
        solid = (D < 0).astype(F)
        blurs = [(ndimage.gaussian_filter(solid, sig, mode='nearest'), off, w) for sig, off, w in ((1.6, 1.2, .5), (5, 4, .7), (14, 11, .7))]
        # gilding stands proud while simplifying, so its edges stay crisp
        P, T = self.warp(vtx + normals(vtx) * at(self.G, vtx)[:, None] * 2.2), faces
        out = []
        for tris in budgets:
            for agg in (4, 6, 7, 7, 9):  # gentle passes first: one hard pass tears thin parts
                if len(T) <= tris * 1.03: break
                P, T = fast_simplification.simplify(P.astype(F), T.astype(np.int32), target_count=int(max(tris, len(T) * .14)), agg=agg)
            used, inv = np.unique(T, return_inverse=True); P, T = P[used], inv.reshape(-1, 3)
            Q = self.warp(P, back=True)
            for _ in range(5):  # settle every point back onto the true surface
                Q = Q - normals(Q) * np.clip(at(D, Q) / self.step, -1.2, 1.2)[:, None] * .8
            N = normals(Q)
            # on thin cloth a point can settle on the far side; those keep the direction of their own triangles
            own = np.zeros_like(Q); f0 = np.cross(Q[T[:, 1]] - Q[T[:, 0]], Q[T[:, 2]] - Q[T[:, 0]])
            for c in range(3): np.add.at(own, T[:, c], f0)
            own *= np.sign(np.einsum('ij,ij->i', own, N).sum()); own /= np.linalg.norm(own, axis=1, keepdims=True) + 1e-9
            N = np.where((np.einsum('ij,ij->i', own, N) < .1)[:, None], own, N)
            fn = np.cross(Q[T[:, 1]] - Q[T[:, 0]], Q[T[:, 2]] - Q[T[:, 0]])
            tri = T[:, ::-1] if (np.einsum('ij,ij->i', fn, N[T[:, 0]]) < 0).mean() > .5 else T
            ao = sum(w * np.clip((at(b, Q + N * off) - .24) / .42, 0, 1) for b, off, w in blurs)
            W = (Q * self.step + self.lo) * scale; W[:, 1] += lift
            out.append(dict(p=W, n=N, t=tri, ao=np.clip(ao, 0, 1), gild=np.clip(at(self.G, Q), 0, 1)))
        return out

# ---------------------------------------------------------------- primitives: (f, lo, hi)
def ball(c, r):
    c = v(*c); r = v(*(r if np.ndim(r) else (r, r, r)))
    def f(X, Y, Z):
        a, b, d = (X - c[0]) / r[0], (Y - c[1]) / r[1], (Z - c[2]) / r[2]
        k0 = np.sqrt(a * a + b * b + d * d)
        k1 = np.sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (d / r[2]) ** 2) + 1e-6
        return k0 * (k0 - 1) / k1
    return f, c - r, c + r

def limb(a, b, ra, rb=None):
    """A rounded limb between two points, thicker at one end."""
    a, b = v(*a), v(*b); rb = ra if rb is None else rb
    ab = b - a; L = float(ab @ ab) + 1e-9
    def f(X, Y, Z):
        px, py, pz = X - a[0], Y - a[1], Z - a[2]
        t = np.clip((px * ab[0] + py * ab[1] + pz * ab[2]) / L, 0, 1)
        return np.sqrt((px - t * ab[0]) ** 2 + (py - t * ab[1]) ** 2 + (pz - t * ab[2]) ** 2) - (ra + (rb - ra) * t)
    r = max(ra, rb)
    return f, np.minimum(a, b) - r, np.maximum(a, b) + r

def rope(pts, r0, r1=None, seg=10):
    """A smooth curve through points (tails, beards, scabbards)."""
    pts = np.array(pts, F); r1 = r0 if r1 is None else r1
    P = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    out = []
    for i in range(1, len(P) - 2):
        for s in np.linspace(0, 1, seg, endpoint=False):
            out.append(0.5 * ((2 * P[i]) + (P[i + 1] - P[i - 1]) * s + (2 * P[i - 1] - 5 * P[i] + 4 * P[i + 1] - P[i + 2]) * s * s + (3 * P[i] - P[i - 1] - 3 * P[i + 1] + P[i + 2]) * s ** 3))
    out.append(pts[-1]); out = np.array(out); n = len(out) - 1
    parts = [limb(out[i], out[i + 1], r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n) for i in range(n)]
    def f(X, Y, Z):
        d = parts[0][0](X, Y, Z)
        for p in parts[1:]: d = np.minimum(d, p[0](X, Y, Z))
        return d
    return f, np.min([p[1] for p in parts], 0), np.max([p[2] for p in parts], 0)

def slab(c, half, r=0.004, rot=(0, 0, 0)):
    """A rounded box; rot is (x, y, z) in radians."""
    c, h = v(*c), v(*half)
    cx, sx, cy, sy, cz, sz = [fn(a) for a in rot for fn in (np.cos, np.sin)]
    R = (np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])).astype(F)
    def f(X, Y, Z):
        p = (X - c[0], Y - c[1], Z - c[2])
        q = [np.abs(R[0, i] * p[0] + R[1, i] * p[1] + R[2, i] * p[2]) - (h[i] - r) for i in range(3)]
        return np.sqrt(sum(np.maximum(a, 0) ** 2 for a in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
    e = np.abs(R) @ h
    return f, c - e, c + e

def hoop(c, R, r, tilt=(0, 0), sz=1.0):
    """A torus lying around y, tilted about x and z."""
    c = v(*c); cx, sx, cz, sn = np.cos(tilt[0]), np.sin(tilt[0]), np.cos(tilt[1]), np.sin(tilt[1])
    def f(X, Y, Z):
        x, y, z = X - c[0], Y - c[1], Z - c[2]
        x, y = cz * x + sn * y, -sn * x + cz * y
        y, z = cx * y + sx * z, -sx * y + cx * z
        return np.sqrt((np.sqrt(x * x + (z / sz) ** 2) - R) ** 2 + y * y) - r
    e = R * max(1, sz) + r
    return f, c - e, c + e

def disc(c, R, half, yaw=0.0, pitch=0.0, dome=0.0):
    """A round shield facing +z, then turned."""
    c = v(*c); cy, sy, cp, sp = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch)
    def f(X, Y, Z):
        x, y, z = X - c[0], Y - c[1], Z - c[2]
        x, z = cy * x - sy * z, sy * x + cy * z
        y, z = cp * y - sp * z, sp * y + cp * z
        rho = np.sqrt(x * x + y * y)
        z = z - dome * (1 - np.clip(rho / R, 0, 1) ** 2)
        a, b = rho - R, np.abs(z) - half
        return np.minimum(np.maximum(a, b), 0) + np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) - 0.004
    return f, c - R - dome, c + R + dome

def turn(prof, az=1.0, c=(0, 0), folds=None, arc=None):
    """A turned/draped body: [(y, r)...], az squashes it front to back, folds(theta, y) pushes the
    cloth in and out, arc=(centre, half width) keeps only a sector (a cloak open at the front)."""
    ys, rs = np.array([p[0] for p in prof], F), np.array([p[1] for p in prof], F)
    from scipy.interpolate import PchipInterpolator
    R = PchipInterpolator(ys, rs); lo, hi = ys[0], ys[-1]
    def f(X, Y, Z):
        x, z = X - c[0], (Z - c[1]) / az
        rho = np.sqrt(x * x + z * z); yy = np.clip(Y, lo, hi)
        rad = R(yy).astype(F); slope = R.derivative()(yy).astype(F)
        if folds is not None or arc is not None: th = np.arctan2(x, z)
        if folds is not None: rad = rad + folds(th, yy)
        d = (rho - rad) / np.sqrt(1 + np.minimum(slope * slope, 9)) * (1 + az) / 2
        d = np.maximum(d, np.maximum(lo - Y, Y - hi))
        return d
    m = float(rs.max()) + 0.02
    return f, v(c[0] - m, lo, c[1] - m * az), v(c[0] + m, hi, c[1] + m * az)

def shell(prim, thick, keep=None):
    """The outer skin of a body (cloaks, veils), optionally only where keep(...) < 0."""
    f, lo, hi = prim
    def g(X, Y, Z):
        d = f(X, Y, Z); d = np.maximum(d, -(d + thick))
        return np.maximum(d, keep(X, Y, Z)) if keep is not None else d
    return g, lo, hi

def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def band(x, c, w, soft=0.004): return 1 - step(w, w + soft, np.abs(x - c))

def pack(m):
    """12 bytes a vertex: position (int16 x3 over the bounds), normal (int8 x3), occlusion, gilding; then the triangles."""
    import struct
    P, N, T = m['p'], m['n'], m['t']
    # order vertices by first use so the file compresses well and the GPU reads them in order
    order = np.full(len(P), -1); flat = T.reshape(-1); u, first = np.unique(flat, return_index=True)
    seq = u[np.argsort(first)]; order[seq] = np.arange(len(seq)); P, N = P[seq], N[seq]; T = order[T]
    ao, gi = m['ao'][seq], m['gild'][seq]
    lo, hi = P.min(0), P.max(0); q = np.round((P - lo) / (hi - lo) * 65535).astype('<u2')
    assert len(P) < 65536
    head = struct.pack('<4sII6f', b'KSET', len(P), len(T), *lo, *hi)
    return head + q.tobytes() + np.round(ao * 255).astype('u1').tobytes() + np.round(gi * 255).astype('u1').tobytes() + np.round(N * 127).astype('i1').tobytes() + b'\0' * ((-len(P) * 3) % 4) + T.astype('<u2').tobytes()
