from parts import *
PL = ['#6d8a4a','#7f9a55','#5d7a41','#93a35a']; BLK = '#1f2225'
def off(F, d): return Frame(*[F.p(0,0,d)[i] for i in (0,2)], *F.u)
def recess(m, F, u0, u1, y0, y1, dep, left, right_, back, ceil, floor='#b5b1a8'):
    """Open porch cut into the wall; returns the frame of its back wall."""
    p = F.p
    if m.lod == 3: m.fq(F,u0,u1,y0,y1,.03,back); return off(F,.04)
    m.poly([p(u0,y0,0),p(u0,y0,-dep),p(u0,y1,-dep),p(u0,y1,0)],left,up=(F.u[0],0,F.u[1])); m.poly([p(u1,y0,-dep),p(u1,y0,0),p(u1,y1,0),p(u1,y1,-dep)],right_,up=(-F.u[0],0,-F.u[1]))
    m.poly([p(u0,y1,0),p(u1,y1,0),p(u1,y1,-dep),p(u0,y1,-dep)],ceil,up=(0,-1,0)); m.poly([p(u0,y0,0),p(u1,y0,0),p(u1,y0,-dep),p(u0,y0,-dep)],floor,up=(0,1,0))
    m.fq(F,u0,u1,y0,y1,-dep,back); return off(F,-dep+.05)
def tri(m, F, u0, u1, ev, pk, cols, step=.18, tilt=.02, var=.05, peak=None, d=0):
    """Gable triangle in level courses; tilt lifts each foot like lap siding."""
    c = (u0+u1)/2 if peak is None else peak
    if m.lod > 1: m.poly([F.p(u0,ev,d),F.p(u1,ev,d),F.p(c,pk,d)],cols[0]); return
    R = random.Random(5); st = step*(m.lod+1); y = ev; L = lambda y: u0+(c-u0)*(y-ev)/(pk-ev); Q = lambda y: u1+(c-u1)*(y-ev)/(pk-ev)
    while y < pk-1e-3:
        t = min(pk,y+st); P = [F.p(L(y),y,d+tilt),F.p(Q(y),y,d+tilt)]+([F.p(Q(t),t,d),F.p(L(t),t,d)] if t < pk-1e-3 else [F.p(c,pk,d)])
        m.poly(P,C(R.choice(cols)).t(R.uniform(1-var,1+var))); y = t
def flat(m, x0, x1, z0, z1, rf, pt, col='#a9a79f', cap=BLK, holes=None, w=.25):
    """Flat roof, inner parapet faces and metal coping."""
    if holes:
        a,b,c,d = holes
        for q in ((x0,x1,z0,c),(x0,x1,d,z1),(x0,a,c,d),(b,x1,c,d)): m.poly([(q[0],rf,q[2]),(q[1],rf,q[2]),(q[1],rf,q[3]),(q[0],rf,q[3])],col,up=(0,1,0))
    else: m.poly([(x0,rf,z0),(x1,rf,z0),(x1,rf,z1),(x0,rf,z1)],col,up=(0,1,0))
    for F,L in sides(x0,x1,z0,z1):
        p = off(F,-w).p
        if m.lod < 3: m.poly([p(w,rf,0),p(L-w,rf,0),p(L-w,pt,0),p(w,pt,0)],C(col).t(.8),up=(-F.n[0],0,-F.n[1]))
        m.fb(F,0,L,pt-.04,pt+.05,-w,.05,cap,'Metal',skip='o' if m.lod else '')
def slats(m, F, u0, u1, y0, y1, col, d=.05, g=.11):
    if m.lod > 1: m.fq(F,u0,u1,y0,y1,d,col); return
    n = max(2,int((u1-u0)/(g*(1+m.lod)))); s = (u1-u0)/n
    for i in range(n): m.fb(F,u0+i*s,u0+(i+.55)*s,y0,y1,-.05,d,col,skip='bto')
def bed(m, x0, x1, z, n, r=.3, y=.0, h=None):
    if m.lod > 2: return
    n = max(1,[n,n//2+1,n//3+1][m.lod])
    for i in range(n): m.shrub(x0+(x1-x0)*(i+.5)/n,y+r*.55,z+m.r.uniform(-.08,.08),r*m.r.uniform(.8,1.15),PL,h)
def sedum(m, a, b, c, d, nu, nv, th=.3, edge='#c9a878'):
    """Living roof plane with mottled vertex colour and a timber fascia. a,b eave; c,d ridge."""
    a,b,c,d = [np.array(p,float) for p in (a,b,c,d)]; k = [1,2,4,99][m.lod]; nu,nv = max(1,nu//k),max(1,nv//k); R = random.Random(11); G = {}
    for i in range(nu+1):
        for j in range(nv+1):
            s,t = i/nu,j/nv; lo,hi = a+(b-a)*s,d+(c-d)*s; G[i,j] = (lo+(hi-lo)*t,C(R.choice(['#7b8450','#838850','#76804e','#89874f','#7f7f4b'])).t(R.uniform(.93,1.06)))
    for i in range(nu):
        for j in range(nv):
            q = [G[i,j],G[i+1,j],G[i+1,j+1],G[i,j+1]]; P = [np.array(x[0]) for x in q]; n = np.cross(P[1]-P[0],P[3]-P[0])
            if n[1] < 0: q = q[::-1]
            m.poly([x[0] for x in q],[x[1] for x in q])
    D = np.array([0,th,0]); m.poly([p-D for p in (a,b,c,d)],'#3a3733',up=(0,-1,0)); ctr = (a+b+c+d)/4
    for p,q in ((a,b),(b,c),(d,a)):
        o = (p+q)/2-ctr; o[1] = 0; m.poly([p,q,q-D,p-D],edge,up=o)
