"""Hybrid RLASM 7.0 kit: metres, Y up, front = +Z, grade = 0, vertex pigment,
at most four materials (Solid, Metal, Glazing, Light), one shared frame for every LOD."""
import json, math, random, struct
import numpy as np

def srgb(h, k=1.0):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    c = [min(1, max(0, v*k)) for v in c]
    return tuple(v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in c)

class C(str):
    """sRGB hex colour with optional tint."""
    k = 1.0
    def t(self, k): n = C(self); n.k = self.k*k; return n
    @property
    def lin(self): return srgb(str(self), self.k)
def lin(c): return c.lin if isinstance(c, C) else srgb(c)

MATS = {
 'Solid':   dict(pbrMetallicRoughness=dict(baseColorFactor=[1,1,1,1], metallicFactor=0, roughnessFactor=.78)),
 'Metal':   dict(pbrMetallicRoughness=dict(baseColorFactor=[1,1,1,1], metallicFactor=.35, roughnessFactor=.42)),
 'Glazing': dict(pbrMetallicRoughness=dict(baseColorFactor=[1,1,1,.2], metallicFactor=0, roughnessFactor=.12), alphaMode='BLEND'),
 'Light':   dict(pbrMetallicRoughness=dict(baseColorFactor=[1,1,1,1], metallicFactor=0, roughnessFactor=.7), emissiveFactor=[1,.66,.3]),
}

class Frame:
    """Facade frame: u along the wall (left to right seen from outside), y up, d outward."""
    def __init__(s, ox, oz, ux, uz):
        s.o = (ox, oz); s.u = (ux, uz); s.n = (-uz, ux)
    def p(s, u, y, d=0): return (s.o[0]+s.u[0]*u+s.n[0]*d, y, s.o[1]+s.u[1]*u+s.n[1]*d)

def front(x0, z): return Frame(x0, z, 1, 0)      # normal +Z
def right(x, z1): return Frame(x, z1, 0, -1)     # normal +X, u runs front to rear
def rear(x1, z): return Frame(x1, z, -1, 0)      # normal -Z
def left(x, z0): return Frame(x, z0, 0, 1)       # normal -X, u runs rear to front

class Model:
    def __init__(s, name, lod=0, seed=7):
        s.name, s.lod, s.g = name, lod, {m: ([], [], [], []) for m in MATS}
        s.r = random.Random(seed); s.polys = []
    # --- primitives
    def poly(s, pts, col, mat='Solid', up=None):
        """Convex planar polygon, counter-clockwise from outside. `up` flips to face a direction."""
        P = [np.array(p, float) for p in pts]
        n = sum((np.cross(P[i]-P[0], P[i+1]-P[0]) for i in range(1, len(P)-1)), np.zeros(3))
        L = np.linalg.norm(n)
        if L < 1e-9: return
        n = n/L; flip = up is not None and np.dot(n, up) < 0
        if flip: P = P[::-1]; n = -n
        v, nn, c, ix = s.g[mat]; b = len(v)
        if isinstance(col, list):
            q = [lin(k) for k in col]; q = q if flip is False else q[::-1]
        else: q = [lin(col)]*len(P)
        for p, k in zip(P, q): v.append(p); nn.append(n); c.append(k)
        s.polys.append((mat, b, len(P), n))
        for i in range(1, len(P)-1): ix += [b, b+i, b+i+1]
    def fq(s, F, u0, u1, y0, y1, d, col, mat='Solid'):
        if u1-u0 > 1e-4 and y1-y0 > 1e-4:
            s.poly([F.p(u0,y0,d), F.p(u1,y0,d), F.p(u1,y1,d), F.p(u0,y1,d)], col, mat)
    def fb(s, F, u0, u1, y0, y1, d0, d1, col, mat='Solid', skip=''):
        """Box in a facade frame. skip: f front, b back, l, r, t, o(bottom)."""
        p = F.p
        if 'f' not in skip: s.poly([p(u0,y0,d1),p(u1,y0,d1),p(u1,y1,d1),p(u0,y1,d1)], col, mat)
        if 'b' not in skip: s.poly([p(u1,y0,d0),p(u0,y0,d0),p(u0,y1,d0),p(u1,y1,d0)], col, mat)
        if 'l' not in skip: s.poly([p(u0,y0,d0),p(u0,y0,d1),p(u0,y1,d1),p(u0,y1,d0)], col, mat)
        if 'r' not in skip: s.poly([p(u1,y0,d1),p(u1,y0,d0),p(u1,y1,d0),p(u1,y1,d1)], col, mat)
        if 't' not in skip: s.poly([p(u0,y1,d1),p(u1,y1,d1),p(u1,y1,d0),p(u0,y1,d0)], col, mat)
        if 'o' not in skip: s.poly([p(u0,y0,d0),p(u1,y0,d0),p(u1,y0,d1),p(u0,y0,d1)], col, mat)
    def box(s, x0, x1, y0, y1, z0, z1, col, mat='Solid', skip=''):
        s.fb(front(0, 0), x0, x1, y0, y1, z0, z1, col, mat, skip)
    def beam(s, a, b, w, h, col, mat='Solid', caps=True):
        """Rectangular member between two points; h measured near-vertically."""
        a, b = np.array(a, float), np.array(b, float); t = b-a; L = np.linalg.norm(t)
        if L < 1e-6: return
        t /= L; up = np.array([0,1.,0]) if abs(t[1]) < .95 else np.array([0,0,1.])
        sx = np.cross(t, up); sx /= np.linalg.norm(sx); sy = np.cross(sx, t)
        k = [(-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2)]
        A = [a+sx*x+sy*y for x,y in k]; B = [b+sx*x+sy*y for x,y in k]
        for i in range(4):
            j = (i+1)%4; m = (A[i]+A[j])/2-a
            s.poly([A[i],A[j],B[j],B[i]], col, mat, up=m)
        if caps: s.poly(A, col, mat, up=-t); s.poly(B, col, mat, up=t)
    def cyl(s, x, z, y0, y1, r, col, mat='Solid', n=8, r1=None, cap=True):
        r1 = r if r1 is None else r1
        a = [2*math.pi*i/n for i in range(n)]
        for i in range(n):
            j = (i+1)%n; m = (a[i]+math.pi/n)
            s.poly([(x+r*math.cos(a[i]),y0,z+r*math.sin(a[i])),(x+r*math.cos(a[j]),y0,z+r*math.sin(a[j])),
                    (x+r1*math.cos(a[j]),y1,z+r1*math.sin(a[j])),(x+r1*math.cos(a[i]),y1,z+r1*math.sin(a[i]))], col, mat, up=(math.cos(m),0,math.sin(m)))
        if cap: s.poly([(x+r1*math.cos(q),y1,z+r1*math.sin(q)) for q in a], col, mat, up=(0,1,0))
    def slab(s, pts, th, col, edge=None, under=None, mat='Solid'):
        """Roof slab: planar polygon given at its top surface, thickened straight down."""
        n = len(pts); lo = [(p[0],p[1]-th,p[2]) for p in pts]; c = np.mean(np.array(pts,float), 0)
        s.poly(pts, col, mat, up=(0,1,0)); s.poly(lo, under or edge or col, 'Solid', up=(0,-1,0))
        for i in range(n):
            j = (i+1)%n; m = (np.array(pts[i],float)+np.array(pts[j],float))/2-c; m[1] = 0
            s.poly([pts[i],pts[j],lo[j],lo[i]], edge or col, 'Solid' if edge else mat, up=m)
    def shrub(s, x, y, z, r, cols, h=None):
        """Faceted foliage mass: jittered low-poly ellipsoid."""
        R = s.r; h = h or r; n = [7,6,5,4][s.lod]; lv = [-.55,.1,.7] if s.lod < 2 else [-.4,.5]
        rot = R.random()*6; rings = []
        for q in lv:
            k = math.sqrt(max(.05,1-q*q)); rings.append([(x+r*k*R.uniform(.82,1.15)*math.cos(rot+2*math.pi*i/n), y+h*q*R.uniform(.9,1.1), z+r*k*R.uniform(.82,1.15)*math.sin(rot+2*math.pi*i/n)) for i in range(n)])
        top = (x, y+h*R.uniform(.95,1.15), z); cc = np.array((x,y,z))
        def tri(P): s.poly(P, C(R.choice(cols)).t(R.uniform(.82,1.16)), up=np.mean(np.array(P),0)-cc)
        for A,B in zip(rings, rings[1:]):
            for i in range(n):
                j=(i+1)%n; tri([A[i],A[j],B[j]]); tri([A[i],B[j],B[i]])
        for i in range(n): tri([rings[-1][i], rings[-1][(i+1)%n], top])
    def tuft(s, x, y, z, h, w, col):
        a = s.r.random()*3.14; dx, dz = math.cos(a)*w/2, math.sin(a)*w/2; k = s.r.uniform(-.4,.4)
        s.poly([(x-dx,y,z-dz),(x+dx,y,z+dz),(x+dz*k,y+h,z+dx*k)], col)
    # --- walls
    def wall(s, F, u0, u1, y0, y1, holes, skin, d=0):
        """Wall with real openings. holes: (u0,u1,y0,y1). skin(model,F,u0,u1,y0,y1,d) paints a solid rectangle."""
        H = [h for h in holes if h[1] > u0 and h[0] < u1 and h[3] > y0 and h[2] < y1] if s.lod < 3 else []
        ys = sorted({y0, y1, *[min(y1,max(y0,v)) for h in H for v in h[2:4]]}); rows = []
        for a, b in zip(ys, ys[1:]):
            if b-a < 1e-5: continue
            m = (a+b)/2; cuts = sorted((max(u0,h[0]), min(u1,h[1])) for h in H if h[2] < m < h[3]); seg = []; x = u0
            for l, r in cuts:
                if l > x+1e-5: seg.append((round(x,5), round(l,5)))
                x = max(x, r)
            if x < u1-1e-5: seg.append((round(x,5), round(u1,5)))
            if rows and rows[-1][2] == seg: rows[-1][1] = b
            else: rows.append([a, b, seg])
        for a, b, seg in rows:
            for l, r in seg: skin(s, F, l, r, a, b, d)
        if d > .01 and s.lod < 2:   # close the edges of a proud skin back to the wall behind
            k = '#8f897d' if y1 < 1.5 else '#7d5a38'; q = F.p; top = rows[-1][2] if rows else []
            for l, r in top: s.poly([q(l,y1,0),q(r,y1,0),q(r,y1,d),q(l,y1,d)], k, up=(0,1,0))
            for x, g in ((u0,-1),(u1,1)): s.poly([q(x,y0,0),q(x,y1,0),q(x,y1,d),q(x,y0,d)], k, up=(F.u[0]*g,0,F.u[1]*g))
            for h in H:
                a, b = max(y0,h[2]), min(y1,h[3])
                for x, g in ((h[0],1),(h[1],-1)):
                    if u0 < x < u1: s.poly([q(x,a,0),q(x,b,0),q(x,b,d),q(x,a,d)], k, up=(F.u[0]*g,0,F.u[1]*g))
    def window(s, F, u0, u1, y0, y1, frame='#22262a', cols=2, rows=1, d=0, reveal=.18, rcol='#8b8478', bar=.06, trim=None, tw=.1,
               sill=None, room='#8d7a62', depth=1.5, curtain=.35, lamp=.25, pane='#33424c', transom=None, mat='Metal', kick=None, open_=''):
        R, L = s.r, s.lod
        st = R.getstate(); R.seed(hash((round(F.o[0],2),round(F.o[1],2),F.u,round(u0,2),round(y0,2))) & 0xffffff)
        q = -reveal+d; tint = R.uniform(.72,1.12)
        if L == 3: s.fq(F,u0,u1,y0,y1,d+.03,C(pane).t(tint)); R.setstate(st); return
        if trim and L < 3:
            o = .055
            for a in ((u0-tw,u1+tw,y1,y1+tw),(u0-tw,u1+tw,y0-tw,y0),(u0-tw,u0,y0,y1),(u1,u1+tw,y0,y1)):
                s.fb(F,*a,d,d+o,trim,skip='b') if L < 2 else s.fq(F,*a,d+o,trim)
        if sill and L < 2: s.fb(F,u0-.08,u1+.08,y0-.09,y0,d,d+.09,sill,skip='b')
        p = F.p
        if L < 2 or reveal > .5:
            s.poly([p(u0,y0,d),p(u0,y0,q),p(u0,y1,q),p(u0,y1,d)],rcol,up=(F.u[0],0,F.u[1])); s.poly([p(u1,y0,q),p(u1,y0,d),p(u1,y1,d),p(u1,y1,q)],rcol,up=(-F.u[0],0,-F.u[1]))
            s.poly([p(u0,y1,d),p(u1,y1,d),p(u1,y1,q),p(u0,y1,q)],rcol,up=(0,-1,0)); s.poly([p(u0,y0,d),p(u1,y0,d),p(u1,y0,q),p(u0,y0,q)],rcol,up=(0,1,0))
        if L == 2:
            s.fq(F,u0,u1,y0,y1,q,C(pane).t(tint)); b = bar*1.2
            for a in ((u0,u1,y1-b,y1),(u0,u0+b,y0,y1-b),(u1-b,u1,y0,y1-b)): s.fq(F,*a,q+.02,frame)
            if u1-u0 > 1.4: m=(u0+u1)/2; s.fq(F,m-b/2,m+b/2,y0,y1-b,q+.02,frame)
            R.setstate(st); return
        f0, f1 = q, q+.07
        def B(a0,a1,b0,b1,sk):
            if L == 0: s.fb(F,a0,a1,b0,b1,f0,f1,frame,mat,skip='b'+sk)
            else: s.fq(F,a0,a1,b0,b1,f1,frame,mat)
        B(u0,u1,y1-bar,y1,'lrt'); B(u0,u1,y0,y0+bar,'lro'); B(u0,u0+bar,y0+bar,y1-bar,'lto'); B(u1-bar,u1,y0+bar,y1-bar,'rto')
        m = bar*.75
        for i in range(1, cols): x = u0+(u1-u0)*i/cols; B(x-m/2,x+m/2,y0+bar,y1-bar,'to')
        for v in ([y0+(y1-y0)*i/rows for i in range(1,rows)] if transom is None else [transom]): B(u0+bar,u1-bar,v-m/2,v+m/2,'lr')
        if kick: B(u0+bar,u1-bar,y0+bar,y0+kick,'lro')
        s.fq(F,u0,u1,y0,y1,q+.02,'#a9c2cf','Glazing')
        # shallow occupied room behind the glass
        k = q-(depth if L == 0 else .5); w = C(room).t(tint*1.2)
        if 'b' not in open_: s.fq(F,u0,u1,y0,y1,k,w)
        if L == 0:
          if 'f' not in open_:
            s.poly([p(u0,y0,q),p(u1,y0,q),p(u1,y0,k),p(u0,y0,k)],w.t(.75),up=(0,1,0)); s.poly([p(u0,y1,q),p(u1,y1,q),p(u1,y1,k),p(u0,y1,k)],w.t(1.15),up=(0,-1,0))
          if 'l' not in open_: s.poly([p(u0,y0,q),p(u0,y0,k),p(u0,y1,k),p(u0,y1,q)],w.t(.85),up=(F.u[0],0,F.u[1]))
          if 'r' not in open_: s.poly([p(u1,y0,q),p(u1,y0,k),p(u1,y1,k),p(u1,y1,q)],w.t(.85),up=(-F.u[0],0,-F.u[1]))
        x = R.random()
        if x < curtain:
            c = C(R.choice(['#d9d2c4','#c9c6bd','#b9b2a2'])); z = q-.12; W = (u1-u0)*R.uniform(.16,.3)
            if x < curtain*.5: s.fq(F,u0,u1,y1-(y1-y0)*R.uniform(.25,.5),y1,z,c)
            else: s.fq(F,u0,u0+W,y0,y1,z,c); s.fq(F,u1-W,u1,y0,y1,z,c.t(.95))
        if R.random() < lamp:
            x = R.uniform(u0+(u1-u0)*.3,u1-(u1-u0)*.3); s.fb(F,x-.13,x+.13,y1-.62,y1-.42,q-.75,q-.5,'#ffe2b0','Light',skip='b' if L else '')
        R.setstate(st)
    def door(s, F, u0, u1, y0, y1, col, d=0, reveal=.2, rcol='#8b8478', glass=True, light=0, pull='#c9a24a', trim=None):
        L = s.lod; q = d-reveal
        if L == 3: s.fq(F,u0,u1,y0,y1,d+.03,col); return
        p = F.p
        if L < 2:
            s.poly([p(u0,y0,d),p(u0,y0,q),p(u0,y1,q),p(u0,y1,d)],rcol,up=(F.u[0],0,F.u[1])); s.poly([p(u1,y0,q),p(u1,y0,d),p(u1,y1,d),p(u1,y1,q)],rcol,up=(-F.u[0],0,-F.u[1]))
            s.poly([p(u0,y1,d),p(u1,y1,d),p(u1,y1,q),p(u0,y1,q)],rcol,up=(0,-1,0)); s.poly([p(u0,y0,d),p(u1,y0,d),p(u1,y0,q),p(u0,y0,q)],rcol,up=(0,1,0))
            if trim: s.fb(F,u0-.1,u1+.1,y1,y1+.24,d,d+.04,trim,skip='b')
        t = y1-light
        s.fq(F,u0,u1,y0,t,q,col)
        if light: s.fq(F,u0,u1,t,y1,q,'#c9b892'); s.fb(F,u0,u1,t-.04,t+.04,q,q+.05,'#e8e4da',skip='blr')
        if L < 2:
            if glass: s.fq(F,u0+.18,u1-.18,y0+1.15,t-.18,q+.015,'#4a5a62')
            for a,b in ([(y0+.18,y0+1.0)] if glass else [(y0+.18,y0+.95),(y0+1.1,t-.18)]): s.fq(F,u0+.18,u1-.18,a,b,q+.012,C(col).t(.82))
            if L == 0: s.fb(F,u1-.14,u1-.09,y0+.9,y0+1.2,q,q+.07,pull,'Metal',skip='b')
    def rail(s, pts, h=1.05, col='#1d2023', gap=.13, mid=False, post=.05, mat='Metal'):
        """Guard along a 3D polyline: top and bottom rail plus vertical bars (flat bars, two-sided material)."""
        for a, b in zip(pts, pts[1:]):
            a, b = np.array(a,float), np.array(b,float); L = np.linalg.norm(b-a)
            if L < .05: continue
            U = np.array([0,1.,0])
            if s.lod == 3: continue
            s.beam(a+U*h, b+U*h, .05, .05, col, mat, caps=False)
            if s.lod < 2: s.beam(a+U*.1, b+U*.1, .03, .03, col, mat, caps=False)
            for e in (a, b): s.beam(e, e+U*h, post, post, col, mat, caps=False)
            g = gap*[1,2.2,6][s.lod]; n = max(1,int(L/g)); t = (b-a)/L*.011
            for i in range(1, n):
                q = a+(b-a)*i/n; s.poly([q-t+U*.1,q+t+U*.1,q+t+U*h,q-t+U*h], col, mat)
    # --- output
    def ground(s):
        for g in s.g.values():
            for i, p in enumerate(g[0]):
                if p[1] < 0: g[0][i] = np.array([p[0],0.,p[2]])
    def tris(s): return sum(len(g[3])//3 for g in s.g.values())
    def bounds(s):
        a = np.concatenate([np.array(g[0]) for g in s.g.values() if g[0]]); return a.min(0), a.max(0)
    def settle(s, step=.006):
        """Lift the smaller of two same-facing coplanar polygons so nothing z-fights in the viewer."""
        from shapely import Polygon, STRtree
        import collections
        for sweep in range(3):
            G = collections.defaultdict(list); moved = 0
            for k, (mat, b, c, n) in enumerate(s.polys):
                if mat == 'Glazing': continue
                p = np.array(s.g[mat][0][b:b+c]); d = float(n@p[0]); q = tuple(np.round(n,3)+0.0)
                for t in {round(d,3), round(d+.0005,3)}: G[q,t].append((k,p))
            rank = {}
            for (n, _), L in G.items():
                if len(L) < 2: continue
                a = int(np.argmax(np.abs(n))); ax = [i for i in range(3) if i != a]; Q = [Polygon(p[:,ax]) for _, p in L]; T = STRtree(Q); I, J = T.query(Q, predicate='intersects')
                pr = []
                for i, j in zip(I, J):
                    if Q[i].area < Q[j].area or (Q[i].area == Q[j].area and i > j):
                        ki, kj = s.polys[L[i][0]], s.polys[L[j][0]]
                        if Q[i].intersection(Q[j]).area > .002: pr.append((-Q[i].area, L[i][0], L[j][0]))
                for _, small, big in sorted(pr): rank[small] = max(rank.get(small,0), rank.get(big,0)+1)
            for k, r in rank.items():
                mat, b, c, n = s.polys[k]; v = s.g[mat][0]; moved += 1
                for i in range(b, b+c): v[i] = v[i]+n*step*min(r,4)
            if not moved: break
    def save(s, path):
        s.settle(); s.ground()
        buf = bytearray(); views, acc, prims, mats = [], [], [], []
        def add(arr, tgt, ct, typ, norm=False, mm=False):
            while len(buf)%4: buf.append(0)
            views.append(dict(buffer=0, byteOffset=len(buf), byteLength=arr.nbytes, target=tgt)); buf.extend(arr.tobytes())
            a = dict(bufferView=len(views)-1, componentType=ct, count=len(arr), type=typ)
            if norm: a['normalized'] = True
            if mm: a['min'] = [float(x) for x in arr.min(0)]; a['max'] = [float(x) for x in arr.max(0)]
            acc.append(a); return len(acc)-1
        nodes, meshes = [], []
        for name, (v, n, c, ix) in s.g.items():
            if not ix: continue
            v = np.array(v,'<f4'); n = np.array(n,'<f4'); c = np.array(c); c = np.round(np.c_[c, np.ones(len(c))]*65535).astype('<u2')
            key, inv = np.unique(np.c_[np.round(v,4), np.round(n,3), c], axis=0, return_index=True, return_inverse=True)[1:]
            inv = inv.ravel(); v, n, c = v[key], n[key], c[key]; ix = inv[np.array(ix)]
            t = ix.reshape(-1,3); ix = t[(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,0]!=t[:,2])].ravel()
            small = len(v) < 65535
            at = dict(POSITION=add(v,34962,5126,'VEC3',mm=True), NORMAL=add(n,34962,5126,'VEC3'), COLOR_0=add(c,34962,5123,'VEC4',norm=True))
            i = add(ix.astype('<u2' if small else '<u4'),34963,5123 if small else 5125,'SCALAR')
            meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=i, material=len(mats))]))
            mats.append(dict(name=name, doubleSided=True, **MATS[name])); nodes.append(dict(mesh=len(meshes)-1, name=name))
        while len(buf)%4: buf.append(0)
        g = dict(asset=dict(version='2.0', generator='City Prompt | Hybrid RLASM 7.0 kit'), scene=0, scenes=[dict(name=s.name, nodes=list(range(len(nodes))))],
                 nodes=nodes, meshes=meshes, materials=mats, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(buf))])
        j = json.dumps(g, separators=(',',':')).encode(); j += b' '*(-len(j)%4)
        open(path,'wb').write(struct.pack('<III',0x46546C67,2,28+len(j)+len(buf))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(buf),0x004E4942)+bytes(buf))
        return len(j)+len(buf)+28, len(meshes)

# --- skins: paint a solid wall rectangle at a shared lattice so courses line up across openings
def plain(col):
    return lambda m,F,u0,u1,y0,y1,d: m.fq(F,u0,u1,y0,y1,d,col)
def cells(cu, cy, stagger, colour, coarse=(1,2,None)):
    def f(m,F,u0,u1,y0,y1,d):
        k = coarse[m.lod] if m.lod < 3 else None
        if k is None: m.fq(F,u0,u1,y0,y1,d,colour(None)); return
        a, b = cu*k, cy*k; R = random.Random(hash((round(u0,3),round(y0,3),F.o)) & 0xffff)
        j = math.floor(y0/b+1e-6)
        while j*b < y1-1e-5:
            off = (a/2 if j%2 else 0) if stagger else 0; i = math.floor((u0-off)/a+1e-6)
            while i*a+off < u1-1e-5:
                m.fq(F,max(u0,i*a+off),min(u1,(i+1)*a+off),max(y0,j*b),min(y1,(j+1)*b),d,colour(R)); i += 1
            j += 1
    return f
def brick(cols, cu=.62, cy=.21, var=.1, coarse=(1,2,None)):
    def colour(R): return C(cols[0]) if R is None else C(R.choice(cols)).t(R.uniform(1-var,1+var))
    return cells(cu, cy, True, colour, coarse)
def boards(col, w=.28, var=.07, coarse=(1,3,None)):
    """Vertical planks."""
    def colour(R): return C(col) if R is None else C(col).t(R.uniform(1-var,1+var))
    return cells(w, 50, False, colour, coarse)
def lap(col, h=.17):
    """Horizontal lap siding: each course tilts out at its foot."""
    def f(m,F,u0,u1,y0,y1,d):
        if m.lod > 1: m.fq(F,u0,u1,y0,y1,d,col); return
        b = h*(1 if m.lod == 0 else 2); j = math.floor(y0/b+1e-6); p = F.p
        while j*b < y1-1e-5:
            a, t = max(y0,j*b), min(y1,(j+1)*b); m.poly([p(u0,a,d+.022),p(u1,a,d+.022),p(u1,t,d),p(u0,t,d)],col)
            if m.lod == 0: m.poly([p(u0,a,d),p(u1,a,d),p(u1,a,d+.022),p(u0,a,d+.022)],C(col).t(.55),up=(0,-1,0))
            j += 1
    return f
def batten(col, step=.4, w=.05, o=.035, mat='Solid'):
    """Board and batten / standing seam cladding."""
    def f(m,F,u0,u1,y0,y1,d):
        m.fq(F,u0,u1,y0,y1,d,col,mat)
        if m.lod > 1: return
        g = step*(1 if m.lod == 0 else 2); i = math.ceil((u0+w)/g)
        while i*g < u1-w: m.fb(F,i*g-w/2,i*g+w/2,y0,y1,d,d+o,C(col).t(1.12),mat,skip='bto'); i += 1
    return f

def build_all(name, fn, out='out'):
    """Four tiers from one design. Every tier shares the hero's centred footprint, so swaps never shift the building."""
    rep = []; ref = None
    for lod in range(4):
        m = Model(name, lod); fn(m); m.settle(); m.ground(); lo, hi = m.bounds()
        if ref is None: ref = ((lo[0]+hi[0])/2, (lo[2]+hi[2])/2, (hi[0]-lo[0])/2, (hi[2]-lo[2])/2)
        cx, cz, hx, hz = ref
        for g in m.g.values():
            for i, p in enumerate(g[0]): g[0][i] = np.array([min(hx,max(-hx,p[0]-cx)), p[1], min(hz,max(-hz,p[2]-cz))])
        for sx in (-1, 1):   # 1 cm grade ticks pin identical bounds on the simplified tiers
            for sz in (-1, 1): m.poly([(sx*hx,0,sz*hz),(sx*(hx-.01),0,sz*hz),(sx*hx,0,sz*(hz-.01))], '#808080', up=(0,1,0))
        m.settle = lambda: None
        f = f"{out}/{name}{'' if lod == 0 else f'_LOD{lod}'}.glb"; size, draws = m.save(f); lo, hi = m.bounds()
        rep.append(dict(file=f.split('/')[-1], lod=lod, triangles=m.tris(), bytes=size, draws=draws, width_m=round(float(hi[0]-lo[0]),2), depth_m=round(float(hi[2]-lo[2]),2), height_m=round(float(hi[1]),2)))
    json.dump(rep, open(f'{out}/{name}.json','w'), indent=1); return rep

def stair(m, path, y1, y0, width, col='#1d2023', tread='#33373b', rails=True):
    """Open metal stair following a plan polyline [(x,z)...] from height y1 down to y0."""
    P = [np.array(p, float) for p in path]; S = [0]
    for a, b in zip(P, P[1:]): S.append(S[-1]+np.linalg.norm(b-a))
    def at(s):
        s = min(max(s,0),S[-1]); i = next(i for i in range(len(S)-1) if s <= S[i+1]+1e-9); t = (P[i+1]-P[i])/(S[i+1]-S[i]); return P[i]+t*(s-S[i])
    def nrm(s):
        s = min(max(s,.0),S[-1]); t = at(s+.08)-at(s-.08); t /= np.linalg.norm(t); return np.array([-t[1],t[0]])
    n = max(3, round((y1-y0)/.19)); rise = (y1-y0)/n; L = S[-1]; w = width/2
    if m.lod == 3:
        for i in range(3):
            a,b = L*i/3, L*(i+1)/3; A,B = at(a),at(b); na,nb = nrm(a)*w,nrm(b)*w; ya,yb = y1-(y1-y0)*i/3,y1-(y1-y0)*(i+1)/3
            m.poly([(*(A-na)[:1],ya,(A-na)[1]),(*(B-nb)[:1],yb,(B-nb)[1]),(*(B+nb)[:1],yb,(B+nb)[1]),(*(A+na)[:1],ya,(A+na)[1])], tread, up=(0,1,0))
        return
    g = 1 if m.lod < 2 else 2; ed = {-1: [], 1: []}
    for i in range(0, n, g):
        a, b = L*i/n, L*(i+g)/n; A, B = at(a), at(b); na, nb = nrm(a)*w, nrm(b)*w; y = y1-rise*(i+g)
        if y > y0+.05: m.slab([(A[0]-na[0],y,A[1]-na[1]),(B[0]-nb[0],y,B[1]-nb[1]),(B[0]+nb[0],y,B[1]+nb[1]),(A[0]+na[0],y,A[1]+na[1])], .04, tread, mat='Metal')
    k = 12 if len(path) > 3 else 3
    for i in range(k+1):
        a = L*i/k; A = at(a); q = nrm(a)*w
        for s in (-1,1): ed[s].append((A[0]+s*q[0], y1-(y1-y0)*i/k, A[1]+s*q[1]))
    for s in (-1,1):
        for a, b in zip(ed[s], ed[s][1:]): m.beam((a[0],max(.13,a[1]-.1),a[2]),(b[0],max(.13,b[1]-.1),b[2]), .04, .22, col, 'Metal', False)
        if rails: m.rail(ed[s], .95, col, .15, post=.03)

def house(m, F, w, D, y0, ev, pk, skin, col, roof, wins, back=None, trim='#1b1d20', ov=.12, room='#b0936a'):
    """Small gabled volume. F is the gable-front frame (u 0..w), depth D runs inward."""
    p = F.p; u = (F.u[0],0,F.u[1]); nu = (-F.u[0],0,-F.u[1]); c = w/2
    B = Frame(*[F.p(w,0,-D)[i] for i in (0,2)], -F.u[0], -F.u[1]); L = Frame(*[F.p(0,0,-D)[i] for i in (0,2)], F.n[0], F.n[1]); R_ = Frame(*[F.p(w,0,0)[i] for i in (0,2)], -F.n[0], -F.n[1])
    m.wall(F,0,w,y0,ev,wins,skin); m.wall(B,0,w,y0,ev,back or [],skin); m.wall(L,0,D,y0,ev,[],skin); m.wall(R_,0,D,y0,ev,[],skin)
    for h in wins: m.window(F,*h,frame=trim,cols=1 if h[1]-h[0]<1.3 else 2,room=room,lamp=.3)
    for h in back or []: m.window(B,*h,frame=trim,cols=1 if h[1]-h[0]<1.3 else 2,room=room)
    m.poly([p(0,ev,0),p(w,ev,0),p(c,pk,0)],col); m.poly([p(w,ev,-D),p(0,ev,-D),p(c,pk,-D)],col)
    for a in (0,w):
        m.slab([p(c,pk+.12,ov),p(a,ev+.12,ov),p(a,ev+.12,-D-ov),p(c,pk+.12,-D-ov)],.12,roof,C(roof).t(.7),C(roof).t(.7),mat='Metal')
        if m.lod == 0:   # standing seams
            n = int(D/.55)
            for i in range(1,n):
                d = -D*i/n; m.beam(p(c,pk+.13,d),p(a,ev+.13,d),.035,.05,C(roof).t(1.15),'Metal',False)
