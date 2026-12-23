from kit import *
def slope(m, pts, th, cols, under, course=.3, fascia=None):
    """Roof plane: pts = eave-left, eave-right, ridge-right, ridge-left (ridge pair may coincide). Painted in tinted courses."""
    a,b,c,d = [np.array(p,float) for p in pts]; L = max(np.linalg.norm(d-a),np.linalg.norm(c-b)); n = max(1,int(L/(course*[1,2.5,99,99][m.lod]))); R = random.Random(int(L*100))
    P = lambda p,q,t: p+(q-p)*t
    for i in range(n):
        t0,t1 = i/n,(i+1)/n; m.poly([P(a,d,t0),P(b,c,t0),P(b,c,t1),P(a,d,t1)] if np.linalg.norm(P(b,c,t1)-P(a,d,t1))>1e-4 else [P(a,d,t0),P(b,c,t0),P(a,d,t1)],C(cols).t(R.uniform(.94,1.04)),up=(0,1,0))
    lo = [p-np.array([0,th,0]) for p in (a,b,c,d)]
    if np.linalg.norm(c-d)<1e-4: lo = lo[:3]
    m.poly(lo,under,up=(0,-1,0)); ctr = (a+b+c+d)/4
    for p,q in ((a,b),(b,c),(d,a)):
        o = (p+q)/2-ctr; o[1] = 0; m.poly([p,q,q-np.array([0,th,0]),p-np.array([0,th,0])],fascia or under,up=o)
def gable(m, F, w, D, ev, pk, roof, trim, ov=.4, ove=.35, th=.18, face=None, back=None, u0=0, course=.42):
    """Gable roof over a rectangle; F is the gable-front frame, ridge runs inward. face/back paint the triangles."""
    p = F.p; c = u0+w/2; k = (pk-ev)/(w/2); e = ev-k*ove
    lift = th*1.15
    slope(m,[p(u0-ove,e+lift,-D-ov),p(u0-ove,e+lift,ov),p(c,pk+lift,ov),p(c,pk+lift,-D-ov)],th,roof,trim,course,trim)
    slope(m,[p(u0+w+ove,e+lift,ov),p(u0+w+ove,e+lift,-D-ov),p(c,pk+lift,-D-ov),p(c,pk+lift,ov)],th,roof,trim,course,trim)
    if face: m.poly([p(u0,ev,0),p(u0+w,ev,0),p(c,pk,0)],face)
    if back: m.poly([p(u0+w,ev,-D),p(u0,ev,-D),p(c,pk,-D)],back)
    if m.lod < 2:
        for a,z in ((u0-ove,ov),(u0+w+ove,ov)): m.beam(p(a,e+lift-.17,z+.02),p(c,pk+lift-.17,z+.02),.06,.24,trim,caps=False)
def hip(m, x0, x1, z0, z1, ev, rise, ov, roof, trim, th=.18, run=None, course=.42):
    """Hip roof, ridge along x."""
    zc = (z0+z1)/2; half = (z1-z0)/2; k = rise/half; run = run or half; y = ev-k*ov+th; r = ev+rise+th; kx = rise/run; ox = ov*k/kx
    A,B,C_,D = (x0-ox,y,z1+ov),(x1+ox,y,z1+ov),(x1+ox,y,z0-ov),(x0-ox,y,z0-ov); R0,R1 = (x0+run,r,zc),(x1-run,r,zc)
    slope(m,[A,B,R1,R0],th,roof,trim,course); slope(m,[C_,D,R0,R1],th,roof,trim,course); slope(m,[B,C_,R1,R1],th,roof,trim,course); slope(m,[D,A,R0,R0],th,roof,trim,course)
def dormer(m, F, u, w, d0, y0, h, rise, slope_y, wall, roof, trim, frame, cols=2):
    """Gabled roof dormer: front at depth d0 inside the eave; slope_y(depth) is the main roof height."""
    lo,hi = 0,30
    def reach(y):
        a,b = d0,d0+12
        for _ in range(30):
            q = (a+b)/2
            if slope_y(q) < y: a = q
            else: b = q
        return a
    t = y0+h; r = reach(t); rr = reach(t+rise); p = F.p; g = Frame(*[F.p(u-w/2,0,-d0)[i] for i in (0,2)],*F.u)
    hole = (.12,w-.12,y0+.28,t-.12); m.wall(g,0,w,y0-.3,t,[hole],plain(trim)); m.window(g,*hole,frame=frame,cols=cols,transom=(hole[2]+hole[3])/2,reveal=.08,mat='Solid',rcol=trim,room='#a58c66',depth=.7,lamp=0)
    m.poly([g.p(0,t,0),g.p(w,t,0),g.p(w/2,t+rise,0)],wall)
    for s in (0,w): m.poly([g.p(s,y0-.3,0),g.p(s,t,0),p(u-w/2+s,t,-r)],wall,up=tuple((1 if s else -1)*q for q in (F.u[0],0,F.u[1])))
    k = rise/(w/2); o = .18
    for s in (-1,1):
        e = u+s*(w/2+o); q = [p(e,t-k*o+.12,-d0+.22),p(e,t-k*o+.12,-r-.1),p(u,t+rise+.12,-rr-.1),p(u,t+rise+.12,-d0+.22)]; slope(m,q if s>0 else [q[1],q[0],q[3],q[2]],.1,roof,trim,.42,trim)
def bay(m, F, u, w, dep, y0, y1, levels, skin, frame, trim, roof, rise=.7, sill=None, base=None, s=.75, cols=2):
    """Canted bay. levels: list of (sill,head)."""
    c = dep*s; P = [(u-w/2,0),(u-w/2+c,dep),(u+w/2-c,dep),(u+w/2,0)]; Q = [F.p(a,0,d) for a,d in P]
    for i in range(3):
        a,b = Q[i],Q[i+1]; L = math.hypot(b[0]-a[0],b[2]-a[2]); g = Frame(a[0],a[2],(b[0]-a[0])/L,(b[2]-a[2])/L); e = .14 if i != 1 else .16
        hs = [(e,L-e,lo,hi) for lo,hi in levels]; m.wall(g,0,L,y0,y1,hs,skin)
        if base: m.wall(g,0,L,0,y0,[],base,d=.03)
        for h in hs: m.window(g,*h,frame=frame,cols=cols if i == 1 else 1,transom=(h[2]+h[3])/2,reveal=.1,mat='Solid',rcol=trim,sill=sill,room='#a58c66',curtain=.5,depth=.8); 
        if m.lod < 2: m.fb(g,-.02,L+.02,y1-.16,y1+.04,0,.09,trim,skip='b')
    if roof:
        o = 1.12; mid = lambda q: q; T = [F.p(u+(a-u)*o,y1+.05,d*o+(.0 if d else 0)) for a,d in P]; K = [F.p(u-w/2+c*1.1,y1+rise,.02),F.p(u+w/2-c*1.1,y1+rise,.02)]
        slope(m,[T[1],T[2],K[1],K[0]],.06,roof,trim,.42); slope(m,[T[0],T[1],K[0],K[0]],.06,roof,trim,.42); slope(m,[T[2],T[3],K[1],K[1]],.06,roof,trim,.42)
    else: m.poly([F.p(a,y1,d) for a,d in P],trim,up=(0,1,0))
def chimney(m, x, z, w, d, y0, y1, sk, cap='#c2b9a6', pots=2):
    F = [(front(x-w/2,z+d/2),w),(right(x+w/2,z+d/2),d),(rear(x+w/2,z-d/2),w),(left(x-w/2,z-d/2),d)]
    for f,l in F: m.wall(f,0,l,y0,y1,[],sk)
    if m.lod < 3: m.box(x-w/2-.07,x+w/2+.07,y1-.02,y1+.12,z-d/2-.07,z+d/2+.07,cap)
    if m.lod < 2:
        for i in range(pots): m.cyl(x+(i-(pots-1)/2)*.3,z,y1+.12,y1+.5,.11,'#b06a4c',n=7)
def steps(m, x0, x1, y, z, n, run=.29, col='#bab6ae', land=0):
    """Solid stoop descending toward +Z from height y."""
    r = y/n
    if land: m.box(x0,x1,0,y,z,z+land,col,skip='bo')
    if m.lod == 3: m.poly([(x0,y,z+land),(x1,y,z+land),(x1,0,z+land+run*(n-1)),(x0,0,z+land+run*(n-1))],col,up=(0,1,1)); return
    for i in range(1,n): m.box(x0,x1,0,y-r*i,z+land+run*(i-1),z+land+run*i,C(col).t(1-.015*i),skip='bo')
def sides(x0,x1,z0,z1): return [(front(x0,z1),x1-x0),(right(x1,z1),z1-z0),(rear(x1,z0),x1-x0),(left(x0,z0),z1-z0)]
def W(m, F, h, frame, trim=None, sill=None, lint=None, cols=2, hung=True, **k):
    k.setdefault('room','#a58c66'); k.setdefault('curtain',.45); m.window(F,*h,frame=frame,cols=cols,transom=(h[2]+h[3])/2 if hung else k.pop('transom',None),sill=sill,trim=trim,**k)
    if lint and m.lod < 3: m.fb(F,h[0]-.12,h[1]+.12,h[3]+.0,h[3]+.24,0,.035,lint,skip='b')
