from kit import *
T, TD, TL, CHAR, COP, BLK = '#c88f52', '#9d6a38', '#d8a76a', '#2c2a28', '#a9643f', '#3a3128'
GRN = ['#7c9147','#93a455','#6b833f','#a9ad63','#b5b071','#5f7a3c']; FLW = ['#e8e0c0','#d8a0b4','#e6c75a','#f0ece0']
X, ZF, ZB = 20.0, 23.0, -23.0; G, FH = 4.6, 4.1; EV = G+2*FH+.35; RIDGE = EV+1.7; RZ = 0
def roof(z): return EV+(RIDGE-EV)*(1-abs(z)/23.0)
def meadow(m, x0, x1, z0, z1, yf, step, dens):
    """Undulating planted roof: tinted facets plus grass and flower tufts."""
    s = step*[1,1.6,2.6,6][m.lod]; nx, nz = max(1,round((x1-x0)/s)), 2*max(1,round((z1-z0)/s/2)); R = random.Random(5)
    H = [[(x0+(x1-x0)*i/nx, yf(z0+(z1-z0)*j/nz)+(R.uniform(.02,.3) if 0<i<nx and 0<j<nz and m.lod<3 else .03), z0+(z1-z0)*j/nz) for j in range(nz+1)] for i in range(nx+1)]
    K = [[C(R.choice(GRN)).t(R.uniform(.82,1.08)) for j in range(nz+1)] for i in range(nx+1)]
    for i in range(nx):
        for j in range(nz):
            a,b,d,e = H[i][j],H[i+1][j],H[i+1][j+1],H[i][j+1]; ca,cb,cd,ce = K[i][j],K[i+1][j],K[i+1][j+1],K[i][j+1]; m.poly([a,b,d],[ca,cb,cd],up=(0,1,0)); m.poly([a,d,e],[ca,cd,ce],up=(0,1,0))
    if m.lod < 2:
        for _ in range(int((x1-x0)*(z1-z0)*dens*(1 if m.lod==0 else .3))):
            edge = R.random()<.45; x,z = R.uniform(x0+.2,x1-.2),R.uniform(z0+.2,z1-.2)
            if edge: x,z = (R.choice([x0+.25,x1-.25]),z) if R.random()<.5 else (x,R.choice([z0+.25,z1-.25]))
            f = R.random()<.05; h = R.uniform(.22,.52)*(1.15 if edge else .85)*(.55 if f else 1); m.tuft(x,yf(z)+.02,z,h,h*R.uniform(.7,1.2),C(R.choice(FLW if f else GRN)).t(1 if f else R.uniform(.72,1.05))); m.tuft(x+R.uniform(-.2,.2),yf(z)+.02,z+R.uniform(-.2,.2),h*.8,h*.9,C(R.choice(GRN)).t(R.uniform(.7,1)))
def model(m):
    cw = .55
    def elevation(F, L, n, side=0, skip=()):
        """Glulam bays: paired tall windows upstairs, charred-timber panel and glazing at grade."""
        b = L/n; up, gd = [], []
        for i in range(n):
            c = (i+.5)*b
            for y in (G,G+FH): up += [(c-1.62,c-.28,y+.7,y+3.45),(c+.28,c+1.62,y+.7,y+3.45)]
            if i not in skip: gd.append((i*b+.55,i*b+.55+(b-1.1)*.68,.75,3.75))
        yt = lambda u: EV if not side else roof(ZF-u if side>0 else u+ZB)
        m.wall(F,0,L,G,EV,up,boards(T,.36,.07)); m.wall(F,0,L,0,G,gd,boards(CHAR,.3,.16,(1,2,None)),d=0)
        if side:
            u = L/2; m.poly([F.p(0,EV,0),F.p(L,EV,0),F.p(u,RIDGE,0)],T)
        for h in up: m.window(F,*h,frame=TD,cols=1,reveal=.26,rcol=TL,room='#a98a5e',lamp=.3,curtain=.12,bar=.1,mat='Solid')
        for h in gd: m.window(F,*h,frame=TD,cols=3,reveal=.24,rcol=TD,room='#a98a5e',lamp=.55,curtain=0,bar=.09,mat='Solid',depth=2.2)
        if m.lod < 3:
            for i in range(n+1):
                u = min(max(i*b,cw/2),L-cw/2); m.fb(F,u-cw/2,u+cw/2,0,yt(u),0,.34,C(TL).t(1-.04*(i%2)),skip='bto')
                if m.lod < 2 and i < n: c = u+b/2 if 0<i<n else (i+.5)*b; m.fb(F,(i+.5)*b-.13,(i+.5)*b+.13,G+.4,EV-.3,0,.12,C(T).t(.93),skip='bto')
            for y,h,d in ((G-.12,.5,.24),(G+FH-.12,.42,.2),(EV-.42,.42,.24)): m.fb(F,0,L,y,y+h,0,d,C(T).t(.97),skip='blr')
        m.fb(F,0,L,0,.32,0,.38,'#8f8a80',skip='bo')
    elevation(front(-X,ZF),40,8); elevation(right(X,ZF),46,10,1,skip=(0,1,2,3)); elevation(rear(X,ZB),40,8); elevation(left(-X,ZB),46,10,-1)
    # green roof with copper eaves
    o = .75; k = lambda z: roof(max(-23,min(23,z)))+.28-(max(0,abs(z)-23)*(RIDGE-EV)/23)
    meadow(m,-X-o+.2,X+o-.2,ZB-o+.2,ZF+o-.2,lambda z: k(z),1.9,1.0)
    for s in (1,-1):
        z = s*(23+o); y = k(z); m.box(-X-o,X+o,y-.42,y+.1,min(z,z-s*.22),max(z,z-s*.22),COP,'Metal')
        m.poly([(-X-o,y-.4,z),(X+o,y-.4,z),(X+o,EV+.02,s*22.9),(-X-o,EV+.02,s*22.9)],C(T).t(.85),up=(0,-1,0))
        for t in (1,-1):
            x = s*(X+o); m.beam((x-s*.1,k(0)-.16,0),(x-s*.1,k(t*(23+o))-.16,t*(23+o)),.22,.52,COP,'Metal'); m.poly([(s*(X-.05),roof(0)+.02,0),(x,k(0)-.4,0),(x,k(t*23.7)-.4,t*23.7),(s*(X-.05),EV+.02,t*23)],C(T).t(.85),up=(0,-1,0))
    if m.lod < 2:
        for x,z in ((-X-.42,ZF+.42),(X+.42,ZF+.42),(-X-.42,ZB-.42),(X+.42,ZB-.42),(0,ZF+.45)): m.cyl(x,z,.0,EV-.3,.09,COP,'Metal',8,cap=False)
        m.box(-3,-1.4,RIDGE+.2,RIDGE+.75,-2.4,-1.2,'#c9c8c2'); m.box(1.2,3.4,RIDGE+.2,RIDGE+.5,-1.6,.4,'#b88a5a'); m.cyl(-6,-3,RIDGE-.1,RIDGE+.9,.2,'#b9bcbc','Metal',8)
    # entrance canopy: log columns, copper edge, second meadow
    x0,x1,z0,z1 = X-.6,29.2,3.4,24.6; y0,y1 = 4.75,5.55
    m.box(x0,x1,y0,y1,z0,z1,C(T).t(.9),skip='t'); m.box(x0-.0,x1+.14,y1-.42,y1+.12,z1,z1+.14,COP,'Metal'); m.box(x1,x1+.14,y1-.42,y1+.12,z0,z1,COP,'Metal'); m.box(x0,x1+.14,y1-.42,y1+.12,z0-.14,z0,COP,'Metal')
    meadow(m,X+.35,x1,z0,z1,lambda z: y1+.02,1.6,1.2); m.poly([(x0,y1,ZF+.3),(X+.4,y1,ZF+.3),(X+.4,y1,z1),(x0,y1,z1)],GRN[0],up=(0,1,0))
    if m.lod < 3:
        for i in range(6): z = z1-1.0-i*3.84; m.cyl(28.2,z,.0,y0,.38,'#94683f',n=[10,7,5][m.lod],r1=.33,cap=False); m.box(27.7,28.7,0,.12,z-.5,z+.5,'#8f8a80',skip='o')
        for x in (21.4,24.8): m.cyl(x,z1-1.0,0,y0,.38,'#94683f',n=[10,7,5][m.lod],r1=.33,cap=False)
        if m.lod < 2:
            for i in range(11): z = z1-1.0-i*1.92; m.beam((X+.3,y0-.16,z),(x1-.3,y0-.16,z),.2,.32,TL)
            for z in (21,17,13,9): m.box(24.2,24.5,y0-.12,y0-.02,z-.15,z+.15,'#ffe2b0','Light',skip='t')
    # glazed lobby wall under the canopy, projecting from the charred base
    E = right(X+.45,ZF-1.2); L = 16.6
    hs = [(.6,3.6,.12,3.9),(4.1,6.6,.06,3.9),(7.1,9.6,.06,3.9),(10.1,13.1,.12,3.9),(13.6,16.0,.12,3.9)]
    m.wall(E,0,L,0,4.7,hs,boards(CHAR,.3,.16,(1,2,None))); m.wall(front(X,ZF-1.2),0,.45,0,4.7,[],plain(CHAR)); m.wall(rear(X+.45,ZF-1.2-L),0,.45,0,4.7,[],plain(CHAR))
    for i,h in enumerate(hs): m.window(E,*h,frame=TD,cols=2,transom=2.9,reveal=.2,rcol=TD,room='#c79f68',lamp=1,curtain=0,depth=.42,bar=.12,mat='Solid')
    if m.lod < 2:
        for h in hs[1:3]:
            c = (h[0]+h[1])/2; [m.fb(E,c+s*.16-.02,c+s*.16+.02,.95,1.6,-.1,.0,'#d9c08a','Metal',skip='b') for s in (-1,1)]
        m.fb(E,4.4,9.3,3.95,4.6,0,.12,'#1d1f20',skip='b'); m.fq(E,4.8,8.9,4.34,4.44,.125,'#e9e4d4'); m.fq(E,5.4,8.3,4.12,4.24,.125,'#c9b98d')
if __name__ == '__main__': build_all('Mass-Timber-Rec-Centre', model)
