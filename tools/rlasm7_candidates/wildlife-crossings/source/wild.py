"""Wildlife crossings in City Prompt's drawn-bridge form: rigid ends, repeating arch bay, unstretched habitat tile.
Module frame: X across the bridge, Y up, -Z along the animals' direction of travel, each part centred on its own origin."""
from wow import *
import sys, hashlib, trimesh
H, BAY, END, TILE, PATH = 9.6, 30.0, 52.0, 20.0, 12.0
K = dict(mountain=dict(W2=30.0, flare=7.0, H=9.6, rise=7.15), city=dict(W2=25.0, flare=5.0, H=9.6, rise=7.15), shared=dict(W2=29.0, flare=5.0, H=7.8, rise=5.7))
# shared crossing: habitat from -29 to 20.8, then a screen, then a 7.2 m walking and cycling strip that runs straight off each end at 5%, touching down away from the road
SCR, PX, PW2, GRADE = 20.8, 25.2, 3.6, .05
ENDS, LAND = 158.0, 112.0
ST = lambda t: (lambda t: t*t*(3-2*t))(min(1,max(0,t)))
def drop(t):   # height fraction lost along an approach: eased top and toe, 1.2 x the mean grade between
    a = .17; t = min(1,max(0,t)); k = 1/(1-a)
    return k*t*t/(2*a) if t < a else (1-k*(1-t)**2/(2*a) if t > 1-a else k*(t-a/2))
def berm(v, x, w2):
    if v == 'shared' and x > 0: return 1.1*ST((x-8)/4)*(1-ST((x-15)/4.5))
    return (1.5 if v == 'mountain' else 1.9)*ST((abs(x)-(w2-9))/6)
KS = 2*pi/BAY   # colour and relief repeat every bay, so neighbouring parts meet without a seam
def nz(x, s): return sin(x*.43+1.7*sin(s*KS+.5))*sin(2*KS*s+x*.19)+.5*sin(x*1.1-4*KS*s+2)
MEADOW = dict(shared=['#66803f','#7f9447','#a6a552','#c0ad5e','#789048'],mountain=['#5f6b3d','#77803f','#8d8a4c','#a39a58','#6f7a45'], city=['#66803f','#7f9447','#a6a552','#c0ad5e','#789048'])
TRAIL = C('#a48a62')
def blend(a, b, t):
    A,B = [[int(str(c)[1+k*2:3+k*2],16)*getattr(c,'k',1) for k in range(3)] for c in (a,b)]
    return C('#%02x%02x%02x'%tuple(max(0,min(255,round(p+(q_-p)*t))) for p,q_ in zip(A,B)))
def turf(v, x, s, tx=0.0):
    c = mix(MEADOW[v], .5+.33*nz(x,s)); d = abs(x-tx)
    return blend(c, TRAIL, .8*(1-ST((d-.7)/1.6)))
class Part:
    """Places module coordinates (x, y, station) at a centre station."""
    def __init__(s, m, o=0., v='mountain'): s.m, s.o, s.v, s.w = m, o, v, K[v]['W2']; globals()['H'] = K[v]['H']
    def p(s, x, y, a): return (x, y, -(a+s.o))
    def F(s, side, a0):   # portal facade frame; u runs with station on +X, against it on -X
        return Frame(side*s.w, -(a0+s.o), 0, -side)
def ay(a, half, rise, base=.35, n=2.5): return base+rise*max(0,1-abs(a/half)**n)**(1/n)

# --- plants and habitat pieces -------------------------------------------------
SPR = ['#2f4a35','#38553c','#294230','#43604a']; ASP = ['#7f9a4a','#8fa650','#718b42','#a9ab4e']; WIL = ['#7d8c5e','#92996a','#6b7d4f']; ROCK = ['#8b8a84','#9b978d','#77777a','#a8a297']
def spruce(m, x, y, z, h):
    R = m.r; n = [8,6,5,4][m.lod]; T = [6,4,3,1][m.lod]; r = h*R.uniform(.17,.22); y0 = y+h*.09
    if m.lod < 3: m.cyl(x,z,y-.2,y0+h*.12,h*.018,'#5a4636',n=5,cap=False)
    for i in range(T):
        a = y0+(h*.91)*(i/T)**.92; b = min(y+h, a+h*.91/T*1.75) if i < T-1 else y+h; q_ = r*(1-i/T)**.85+h*.012; rot = R.random()*6; c = C(R.choice(SPR)).t(R.uniform(.9,1.15)*(1+.04*i))
        ring = [(x+q_*(1+.16*(-1)**k)*cos(rot+2*pi*k/n), a+R.uniform(-.02,.02)*h, z+q_*(1+.16*(-1)**k)*sin(rot+2*pi*k/n)) for k in range(n)]
        for k in range(n):
            P = [ring[k],ring[(k+1)%n],(x,b,z)]; g = np.mean(np.array(P),0)-np.array((x,a-.6*h/T,z)); m.poly(P,[c.t(.8),c.t(.8),c.t(1.12)],up=g)
def aspen(m, x, y, z, h):
    R = m.r; lean = R.uniform(-.25,.25)
    if m.lod < 3: m.beam((x,y-.2,z),(x+lean,y+h*.72,z),.17,.17,'#d9d5c4',caps=False)
    for a,b,c,r in [((0,.80,0,.21),),((0,.80,0,.21),(.11,.63,.07,.15),(-.10,.68,-.08,.16))][m.lod < 2]: m.shrub(x+lean+a*h,y+b*h,z+c*h,r*h,ASP,r*h*1.15)
def boulder(m, x, y, z, r): m.shrub(x,y+r*.25,z,r,ROCK,r*.7)
def log(m, x, y, z, L, a, r=.28):
    dx,dz = cos(a)*L/2, sin(a)*L/2; m.beam((x-dx,y+r*.8,z-dz),(x+dx,y+r*.95,z+dz),r*2,r*2,'#8a755a')
    if m.lod < 2: m.beam((x+dx*.3,y+r,z+dz*.3),(x+dx*.3+.5,y+1.1,z+dz*.3+.3),.12,.12,'#8a755a')
def grass(m, x, y, z, v):
    c = m.r.choice(['#b7a65c','#93994f','#c9b56b','#7f8f47','#6f8143'])
    for i in range(4 if m.lod == 0 else 2): m.tuft(x+m.r.uniform(-.35,.35),y-.03,z+m.r.uniform(-.35,.35),m.r.uniform(.4,.95),m.r.uniform(.2,.42),C(c).t(m.r.uniform(.85,1.12)))
def bloom(m, x, y, z): m.shrub(x,y+.18,z,.3,['#c7588a','#8a6fc0','#e0b23c','#d9d3c0'],.22)

def planting(m, P, a0, a1, height, n, seed, half=None, clear=7.0):
    """Cover along both edges, an open meadow and trail through the middle. Plants stay whole and inside the tile."""
    st = m.r.getstate(); m.r.seed(seed); R = m.r; v = P.v; w2 = P.w
    def spot(x, a): return x, height(x,a), -(a+P.o)
    fold = lambda x: x*(SCR-1.2)/w2 if v == 'shared' and x > 0 else x
    keep = [1,.8,.5,.3][m.lod]; T = []
    for i in range(n*3):
        s = 1 if i%2 else -1; hw = (half(0) if half else w2)
        for _ in range(12):
            a = R.uniform(a0+1.9,a1-1.9); hw = half(a) if half else w2; x = fold(s*R.uniform(max(clear+3,hw-15),hw-2.6))
            if all(hypot(x-b,a-c) > 2.7 for b,c in T): break
        else: continue
        T.append((x,a)); X = spot(x,a); con = R.random() < (.72 if v == 'mountain' else .3); h = R.uniform(5.5,9.5) if con else R.uniform(5,7.6); go = R.random() < 1.2*keep
        if len(T) > n: break
        if go: (spruce if con else aspen)(m,*X,h)
    for i in range(int(n*1.9)):
        a = R.uniform(a0+.9,a1-.9); hw = half(a) if half else w2; x = fold(R.choice((-1,1))*R.uniform(clear-1.5,hw-1.2)); r = R.uniform(.5,1.05); g = R.random()
        if g < keep: X = spot(x,a); m.shrub(X[0],X[1]+r*.5,X[2],r,WIL,r*.85)
    for i in range(max(2,n//4)):
        a = R.uniform(a0+3.2,a1-3.2); x = R.choice((-1,1))*R.uniform(3.4,clear+3); L = R.uniform(3,5); an = R.uniform(0,3.1); g = R.random()
        if g < keep: log(m,*spot(x,a),L,an)
    for i in range(max(3,n//2)):
        a = R.uniform(a0+1.2,a1-1.2); x = fold(R.choice((-1,1))*R.uniform(3.2,w2-3)); r = R.uniform(.35,1.0)
        if R.random() < keep: boulder(m,*spot(x,a),r)
    if m.lod < 2:
        for i in range([n*17,n*5][m.lod]):
            a = R.uniform(a0+.5,a1-.5); hw = half(a) if half else w2; x = fold(R.choice((-1,1))*(2+(hw-3)*R.random())); grass(m,*spot(x,a),v)
        for i in range(n if v != 'mountain' else n//2): a = R.uniform(a0+.6,a1-.6); x = fold(R.choice((-1,1))*R.uniform(2.2,w2-4)); bloom(m,*spot(x,a))
    m.r.setstate(st)

# --- structure -----------------------------------------------------------------
MURAL = ['#1d3f45','#28575a','#3f7774','#6d9a93','#a5bdb0','#e3c58d','#efe3c8']   # near foothills to pale sky
def mural(a, top):   # layered foothills, periodic over one bay
    t = 2*pi*a/BAY; return [y*H/9.6 for y in _mural(a,top,t)]
def _mural(a, top, t): return [1.3+.5*sin(t),2.9+.8*sin(t+1.2)+.35*sin(3*t),4.5+.9*sin(t+2.6)+.4*sin(2*t),6.3+1.0*sin(2*t+.4)+.45*sin(3*t+1),8.1+.8*sin(t+4)+.5*sin(2*t+2),9.7+.5*sin(2*t+5)]
def skyline(a): t = 2*pi*a/BAY; return 2.3+.55*sin(2*t+.6)+.35*sin(3*t+2)
def portal(P, L, half, rise, base, lining, nseg=26, pw=2.5, plainface=False, ring='#d9d2c2'):
    """Both headwalls plus the barrel between them."""
    m,v,w2 = P.m,P.v,P.w; n = q(m,nseg,8); Z = [-half*cos(pi*i/n) for i in range(n+1)]; A = [-L/2]+Z+[L/2]; Y = lambda a: ay(a,half,rise,base,pw) if abs(a) <= half else 0
    for s in (1,-1):
        X = s*w2; top = H+berm(v,X,w2)+(.12 if v == 'shared' and s > 0 else .35); o = (s,0,0); R = random.Random(11)
        fine = []
        for a,b in zip(A,A[1:]):
            k = max(1,round((b-a)/[1.1,2.4,6,30][m.lod])); fine += [(a+(b-a)*i/k,a+(b-a)*(i+1)/k) for i in range(k)]
        for a,b in fine:
            solid = abs((a+b)/2) > half; ya,yb = (0,0) if solid else (Y(a),Y(b))
            if v != 'mountain' and not plainface:
                la,lb = [0]+[min(top,y) for y in mural(a,top)]+[top],[0]+[min(top,y) for y in mural(b,top)]+[top]
                for i,c in enumerate(MURAL):
                    p0,p1,q0,q1 = max(ya,la[i]),max(ya,la[i+1]),max(yb,lb[i]),max(yb,lb[i+1])
                    if p1-p0 > .01 or q1-q0 > .01: m.poly([P.p(X,p0,a),P.p(X,q0,b),P.p(X,q1,b),P.p(X,p1,a)] if p1-p0 > .01 and q1-q0 > .01 else ([P.p(X,p0,a),P.p(X,q0,b),P.p(X,q1,b)] if q1-q0 > .01 else [P.p(X,p0,a),P.p(X,q0,b),P.p(X,p1,a)]),C(c).t(R.uniform(.96,1.05)),up=o)
            else:
                rows = [8,4,1,1][m.lod]; cols = ROCK if v == 'mountain' else ['#e9e1d1','#e4dbc9']
                for j in range(rows):
                    f0,f1 = j/rows,(j+1)/rows; m.poly([P.p(X,ya+(top-ya)*f0,a),P.p(X,yb+(top-yb)*f0,b),P.p(X,yb+(top-yb)*f1,b),P.p(X,ya+(top-ya)*f1,a)],C(R.choice(cols)).t(R.uniform(.92,1.08)*1.08 if v == 'mountain' else R.uniform(.985,1.015)),up=o)
        if m.lod < 3:   # proud arch ring and its soffit
            e = .28; YY = lambda a: 0 if abs(a) > half-1e-6 else Y(a); kk = lambda a: (a*(1+.85/half),YY(a)*(1+.75/rise)+(.05 if YY(a) else 0))
            for a,b in zip(Z,Z[1:]):
                (a2,y2),(b2,y3) = kk(a),kk(b); m.poly([P.p(X+s*e,YY(a),a),P.p(X+s*e,YY(b),b),P.p(X+s*e,y3,b2),P.p(X+s*e,y2,a2)],ring,up=o)
                m.poly([P.p(X,y2,a2),P.p(X,y3,b2),P.p(X+s*e,y3,b2),P.p(X+s*e,y2,a2)],C(ring).t(.95),up=(0,1,0)); m.poly([P.p(X,Y(a),a),P.p(X,Y(b),b),P.p(X+s*e,Y(b),b),P.p(X+s*e,Y(a),a)],C(ring).t(.75),up=(0,-1,0))
        # coping
        m.box(X-.35 if s > 0 else X-.3,X+.3 if s > 0 else X+.35,top,top+.3,-(L/2+P.o),-(-L/2+P.o),'#cfc8b8' if v == 'mountain' else '#8f4a2c',skip='lr' if 0 else 'fbo')
    lining(P,Z,Y)
    return top
def steel(P, Z, Y):   # corrugated plate barrel
    m,w2 = P.m,P.w; n = [84,36,10,2][m.lod]; xs = [-w2+2*w2*i/n for i in range(n+1)]
    grid(m,[[P.p(x,max(.0,Y(a))-(.10 if j%2 and m.lod < 2 else 0),a*(1-(.008 if j%2 and m.lod < 2 else 0))) for a in Z] for j,x in enumerate(xs)],lambda i,j: C('#a9adac' if P.v == 'mountain' else '#c9c4b8').t(.80 if i%2 else 1.05),'Solid',out=(0,60,-P.o))
    for s in (1,-1):   # footings
        a = s*(Z[-1]+.45); m.box(-w2,w2,0,.75,-(a+.45+P.o),-(a-.45+P.o),'#b9b5aa',skip='olr')
        if P.v != 'mountain' and m.lod < 2:   # light only where the drivers are
            for i in range([12,6][m.lod]): x = -w2+2+i*(2*w2-4)/([11,5][m.lod]); b = s*Z[-1]*.80; m.box(x-.7,x+.7,Y(b)-.32,Y(b)-.16,-(b+.18+P.o),-(b-.18+P.o),'#ffe2b0','Light')
def deckgrid(P, a0, a1, x0, x1, ny, nx, trail=True):
    m = P.m; X = [x0+(x1-x0)*i/nx for i in range(nx+1)]; S = [a0+(a1-a0)*i/ny for i in range(ny+1)]
    e = lambda a: sin(pi*(a-S[0])/(S[-1]-S[0]))**2 if S[-1] > S[0] else 0
    grid(m,[[P.p(x,H+berm(P.v,x,P.w)+(.16*nz(x,a+15)*e(a) if abs(x) < P.w-.5 and not (P.v == 'shared' and x > 17) else 0),a) for x in X] for a in S],lambda i,j: turf(P.v,X[j],S[i]+15,0 if trail else 99),out=(0,-500,-P.o))
def fence(P, pts, h=2.4):
    """Wildlife exclusion fence: posts and page wire."""
    m = P.m
    if m.lod == 3: return
    for a,b in zip(pts,pts[1:]):
        a,b = np.array(a),np.array(b); m.beam(a-np.array([0,.2,0]),a+np.array([0,h+.15,0]),.16,.16,'#6f5a43',caps=False)
        for y in ([.25,.55,.85,1.2,1.6,2.0,2.4] if m.lod == 0 else [.4,1.2,2.4]): u = np.array([0,.013*(1 if m.lod == 0 else 2),0]); g = np.array([0,y,0]); m.poly([a+g-u,b+g-u,b+g+u,a+g+u],'#8b8f90','Metal')
        if m.lod == 0:
            t = (b-a)/np.linalg.norm(b-a)*.012
            for i in range(1,8): c = a+(b-a)*i/8; m.poly([c-t+np.array([0,.25,0]),c+t+np.array([0,.25,0]),c+t+np.array([0,2.4,0]),c-t+np.array([0,2.4,0])],'#8b8f90','Metal')
def screen(P, pts, hf):
    """City edge: weathered slats at a foothill profile, hiding headlights and noise from the deck."""
    m = P.m
    for k,(a,b) in enumerate(zip(pts,pts[1:])):
        a,b = np.array(a[:3]+()),np.array(b[:3]+()); L = np.linalg.norm(b-a); n = max(1,round(L/[.42,.95,3,6][m.lod])); U = np.array([0,1.,0])
        for i in range(n):
            p0,p1 = a+(b-a)*(i+.08)/n,a+(b-a)*(i+.92)/n; h0,h1 = hf(k+i/n),hf(k+(i+1)/n); c = C(['#a4552f','#8d4727','#b3663a','#7a3f27'][(i*7+k*3)%4])
            m.poly([p0,p1,p1+U*h1,p0+U*h0],c)
        if m.lod < 2: m.beam(a+U*.5,b+U*.5,.09,.12,'#5b3423','Metal',False)

# --- parts ---------------------------------------------------------------------
def bay(P, L=BAY):
    m,v,w2 = P.m,P.v,P.w; top = portal(P,L,12.0,K[v]['rise'],.35,steel); nx,ny = [(44,16),(26,8),(12,3),(8,1)][m.lod]; deckgrid(P,-L/2,L/2,-w2+.3,w2-.3,ny,nx)
    if v == 'shared': sharedbay(P,L)
    for s in ((-1,) if v == 'shared' else (1,-1)):
        k = 10; top = H+berm(v,s*w2,w2)+.35; pts = [P.p(s*w2,top+.3,-L/2+L*i/k) for i in range(k+1)]
        fence(P,pts) if v == 'mountain' else screen(P,pts,lambda t: skyline(-L/2+L*t/k))
def lit(P, Z, Y):
    """People's archway: bright ribbed lining, warm light lines, a daylight well part-way."""
    m,w2 = P.m,P.w; n = [40,20,8,3][m.lod]; W0,W1 = 9.0,15.0; COL = ['#2c6a69','#4f9080','#e6b95f','#e58a55','#c85f55','#7a5a8c']
    for a0,a1,lim in ((-w2,W0,99),(W0,W1,2.3),(W1,w2,99)):
        k = max(1,round(n*(a1-a0)/(2*w2))); xs = [a0+(a1-a0)*i/k for i in range(k+1)]
        for x,x2 in zip(xs,xs[1:]):
            c = mix(COL,((x+w2)/(2*w2)))
            for i,(a,b) in enumerate(zip(Z,Z[1:])):
                if lim == 99 or abs((a+b)/2) >= 2.1:
                    m.poly([P.p(x,Y(a),a),P.p(x2,Y(a),a),P.p(x2,Y(b),b),P.p(x,Y(b),b)],c.t(1.0+.10*((i+int((x+w2)/1.3))%2)),up=(0,-1,0))
    m.box(-w2-1.5,w2+1.5,0,.06,-(3.9+P.o),-(-3.9+P.o),'#b9b3a6',skip='o'); m.poly([P.p(-w2-1.5,.075,-3.4),P.p(w2+1.5,.075,-3.4),P.p(w2+1.5,.075,.4),P.p(-w2-1.5,.075,.4)],'#3f7f74',up=(0,1,0))
    if m.lod < 2:
        for i in range(17): x = -w2+1+i*3; m.poly([P.p(x,.09,-1.56),P.p(x+1.4,.09,-1.56),P.p(x+1.4,.09,-1.44),P.p(x,.09,-1.44)],'#f0ede2',up=(0,1,0))
        for s in (1,-1):
            for x0,x1 in ((-w2+.5,8.6),(15.4,w2-.5)): y = Y(3.0)-.12; m.box(x0,x1,y-.08,y,-(s*2.95+.08+P.o),-(s*2.95-.08+P.o),'#ffe2b0','Light')
def patharch(P, L=PATH):
    m,v,w2 = P.m,P.v,P.w; top = portal(P,L,3.9,4.3,.05,lit,nseg=16,pw=2.7,plainface=True,ring='#e6b95f'); W0,W1,Q = 9.0,15.0,2.2; g = [1.5,2.6,6,12][m.lod]
    for x0,x1,a0,a1 in ((-w2+.3,W0,-L/2,L/2),(W1,w2-.3,-L/2,L/2),(W0,W1,-L/2,-Q),(W0,W1,Q,L/2)):
        nx,ny = max(1,round((x1-x0)/g)),max(1,round((a1-a0)/g)); X = [x0+(x1-x0)*i/nx for i in range(nx+1)]; S = [a0+(a1-a0)*i/ny for i in range(ny+1)]
        grid(m,[[P.p(x,H+berm(v,x,w2),a) for x in X] for a in S],lambda i,j: turf(v,X[j],(S[i]+L/2)*BAY/L),out=(0,-500,-P.o))
    # daylight well with solid timber guard so animals neither fall nor see down
    c = '#efe7d6'; yb = 3.95
    for x,s in ((W0,1),(W1,-1)): m.poly([P.p(x,yb,-Q),P.p(x,yb,Q),P.p(x,H+.1,Q),P.p(x,H+.1,-Q)],c,up=(s,0,0))
    for a,s in ((-Q,-1),(Q,1)): m.poly([P.p(W0,yb,a),P.p(W1,yb,a),P.p(W1,H+.1,a),P.p(W0,H+.1,a)],C(c).t(.94),up=(0,0,s))
    R = [P.p(W0-.25,H,-Q-.25),P.p(W1+.25,H,-Q-.25),P.p(W1+.25,H,Q+.25),P.p(W0-.25,H,Q+.25)]; screen(P,R+R[:1],lambda t: 2.1)
    for s in (1,-1): k = 4; screen(P,[P.p(s*w2,top+.3,-L/2+L*i/k) for i in range(k+1)],lambda t: 2.5)
    if m.lod < 3:   # low planting only: roots stay clear of the shallow crown
        st = m.r.getstate(); m.r.seed(5)
        for i in range([26,14,8][m.lod]):
            x = m.r.choice((-1,1))*m.r.uniform(4,w2-2); a = m.r.uniform(-L/2+1,L/2-1)
            if W0-1.5 < x < W1+1.5: continue
            m.shrub(x,H+berm(v,x,w2)+.4,-(a+P.o),m.r.uniform(.5,.9),WIL)
        if m.lod == 0: [grass(m,x,H+berm(v,x,w2),-(m.r.uniform(-5.5,5.5)+P.o),v) for x in [m.r.uniform(-w2+1,8) for _ in range(70)]]
        m.r.setstate(st)
def end(P, d, L=END):
    """Approach landform. d=-1: portal faces +station; d=+1: portal faces -station. t runs portal to grade."""
    m,v,w2 = P.m,P.v,P.w; fl = K[v]['flare']; A = lambda t: d*(-L/2+L*t)
    hc = lambda t: H*(1-drop(t)); xe = lambda t: w2+fl*ST(t*L/22)
    def ht(x, t): return max(.02,hc(t)+berm(v,x*w2/xe(t),w2)*(1-ST(t*1.05))+.28*nz(x,d*t*L)*sin(pi*t)**2)
    run = lambda t: (.05+(1.75 if v == 'mountain' else 1.35)*ST((t*L-3)/17))*ht(xe(t),t)*(1 if t > 0 else 0)
    nx,nt = [(40,26),(22,14),(10,7),(6,4)][m.lod]; T = [i/nt for i in range(nt+1)]
    tx = lambda t: 3.0*sin(pi*t)*sin(2.2*pi*t)
    grid(m,[[P.p(xe(t)*(-1+2*j/nx)*(1-.3/w2*(1-t)),ht(xe(t)*(-1+2*j/nx),t),A(t)) for j in range(nx+1)] for t in T],lambda i,j: turf(v,xe(T[i])*(-1+2*j/nx),d*T[i]*L,tx(T[i])),out=(0,-500,-P.o))
    prof = [(0,1),(.22,.8),(.45,.56),(.72,.28),(1,0)] if v == 'mountain' else [(0,1),(.06,.67),(.34,.65),(.40,.33),(.68,.31),(.74,0)]
    top0 = H+berm(v,w2,w2)+.35
    for s in (1,-1):
        R = random.Random(3+s); E = [[(xe(t)+run(t)*u+(R.uniform(-.25,.25) if 0 < u < 1 and 0 < t < 1 and v == 'mountain' else 0),(ht(xe(t),t)+.35*(1-ST(t*L/16)))*y) for u,y in prof] for t in T]
        for i in range(nt):
            for j in range(len(prof)-1):
                t = (T[i]+T[i+1])/2; steep = 1-ST((t*L-7)/12)
                if v == 'mountain': c = blend(C(R.choice(ROCK)).t(R.uniform(.9,1.1)),mix(MEADOW[v],R.random()),1-steep)
                else: c = C(R.choice(['#d8cfbd','#cfc5b1'])) if j%2 == 0 else mix(MEADOW[v],R.random())
                a,b = E[i],E[i+1]; q4 = [P.p(s*a[j][0],a[j][1],A(T[i])),P.p(s*b[j][0],b[j][1],A(T[i+1])),P.p(s*b[j+1][0],b[j+1][1],A(T[i+1])),P.p(s*a[j+1][0],a[j+1][1],A(T[i]))]
                for tr in ((0,1,2),(0,2,3)): m.poly([q4[k] for k in tr],c.t(R.uniform(.96,1.04)),up=(s,.35,0))
        if m.lod < 3:   # foot boulders hold the wing slope
            for i in range([16,9,4][m.lod]):
                t = R.uniform(*((.05,.55) if v == 'mountain' else (.3,.62))); m_ = m.r.getstate(); u_ = R.uniform(.75,1.0); x = xe(t)+run(t)*u_; (boulder if v == 'mountain' else (lambda m,x,y,z,r: m.shrub(x,y+.4,z,r,WIL)))(m,s*x,ht(xe(t),t)*(1-u_) if v == 'mountain' else 0,-(A(t)+P.o),R.uniform(.5,1.2)); m.r.setstate(m_)
        n = 15; tt = [i/n*.93 for i in range(n+1)]; pts = [P.p(s*(xe(t)-.15*(t > 0)),ht(xe(t),t)+(.65*(1-ST(t*L/16)) if t > 0 else .65),A(t)) for t in tt]
        fence(P,pts) if v == 'mountain' else screen(P,pts,lambda k: 2.5+(1.5-2.5)*min(1,k/n))
    planting(m,P,-L/2+2,L/2-1.5,lambda x,a: ht(x,(d*a+L/2)/L),26 if v == 'mountain' else 20,21+d,half=lambda a: xe((d*a+L/2)/L)-.8)
BIKE,WALK,LINE = '#3f7f74','#cfc8ba','#f0ede2'
def ribbon(P, pts, half=PW2, skirt=True):
    """Walking and cycling strip along (x, station, height) points: walkway on the wildlife side, two-way cycle track outside."""
    m = P.m; V = [np.array(q_,float) for q_ in pts]; n = len(V); Nn = []
    for i in range(n):
        t = V[min(n-1,i+1)]-V[max(0,i-1)]; t[2] = 0; t /= np.linalg.norm(t); Nn.append(np.array([t[1],-t[0],0]))
    at = lambda i,o,h=0: (lambda w_: P.p(w_[0],w_[2],w_[1]))(V[i]+Nn[i]*o+np.array([0,0,h]))
    for i in range(n-1):
        for o0,o1,c,h in ((-half,-.75,WALK,0),(-.75,-.45,'#8f8a7e',0),(-.45,half,BIKE,0)): m.poly([at(i,o0,h),at(i+1,o0,h),at(i+1,o1,h),at(i,o1,h)],c,up=(0,1,0))
        if skirt:
            for o,g in ((-half,-1),(half,1)):
                a,b = at(i,o),at(i+1,o); nn = Nn[i]*g; m.poly([(a[0],0,a[2]),(b[0],0,b[2]),b,a],C('#d8cfbd').t(1.03 if i%2 else .97),up=(nn[0],0,-nn[1]))
    if m.lod < 2:   # dashed centre line of the cycle track
        for i in range(0,n-1,2): o = (half-.45)/2; m.poly([at(i,o-.06,.015),at(i+1,o-.06,.015),at(i+1,o+.06,.015),at(i,o+.06,.015)],LINE,up=(0,1,0))
    return at
def ramp(d, L=ENDS):
    """Centreline: one straight 5% run away from the road, level for the last couple of metres."""
    h0 = K['shared']['H']+.06; A = lambda s: d*(-L/2+s); total = (h0-.08)/GRADE
    return [(PX,A(u),h0-GRADE*u) for u in [i*2.0 for i in range(int(total/2)+1)]+[total]]+[(PX,d*L/2,.08)]
def sharedbay(P, L):
    m,w2 = P.m,P.w; n = 8; pts = [(PX,-L/2+L*i/n,H+.06) for i in range(n+1)]; at = ribbon(P,pts,skirt=False); m.r.seed(9)
    for a,b in ((-L/2,-3.6),(3.6,L/2)): k = 3; screen(P,[P.p(SCR,H,a+(b-a)*i/k) for i in range(k+1)],lambda t: 2.2)
    m.rail([P.p(w2-.1,H+.1,-L/2),P.p(w2-.1,H+.1,L/2)],1.4,'#2b2f33',.13)
    # viewing hide: roofed, slotted, looking over the habitat
    X = SCR-3.0; Y = H+.05; W = '#8d4727'
    m.box(X,SCR+.8,Y-.05,Y,-(3.6+P.o),-(-3.6+P.o),'#a98b66',skip='o')
    for y0,y1 in ((0,1.15),(1.75,2.75)): m.box(X-.12,X,Y+y0,Y+y1,-(3.6+P.o),-(-3.6+P.o),W)
    for a in (-3.6,3.48): m.box(X,SCR,Y,Y+2.75,-(a+.12+P.o),-(a+P.o),C(W).t(.9))
    m.slab([P.p(X-.6,Y+2.8,-4.1),P.p(SCR+1.0,Y+3.35,-4.1),P.p(SCR+1.0,Y+3.35,4.1),P.p(X-.6,Y+2.8,4.1)],.14,'#5f7a4a','#5b3423','#c9a878')
    if m.lod < 3: m.box(X+.5,X+.95,Y+.4,Y+.48,-(2.6+P.o),-(-2.6+P.o),'#c9a878'); [m.box(X+.6,X+.85,Y,Y+.4,-(a+.1+P.o),-(a-.1+P.o),'#3a3d40') for a in (-2.2,2.2)]; [m.beam(P.p(SCR+.7,Y,a),P.p(SCR+.7,Y+3.25,a),.13,.13,'#5b3423') for a in (-3.7,3.7)]
def sharedend(P, d, L=ENDS):
    m,v,w2 = P.m,P.v,P.w; fl = K[v]['flare']; A = lambda s: d*(-L/2+s); hc = lambda s: H*(1-drop(s/LAND)); xe = lambda s: w2+fl*ST(s/26)
    def ht(x, s): s = max(0,min(LAND,s)); return max(.02,hc(s)+berm(v,x*w2/xe(s) if x < 0 else x,w2)*(1-ST(1.05*s/LAND))+.26*nz(x,d*s)*sin(pi*s/LAND)**2*(1-ST((x-13)/5)))
    nx,nt = [(38,46),(22,24),(10,10),(6,5)][m.lod]; T = [LAND*i/nt for i in range(nt+1)]; XX = lambda i,j: -xe(T[i])+(SCR+.8+xe(T[i]))*j/nx; tx = lambda s: 3*sin(pi*s/LAND)*sin(2.2*pi*s/LAND)
    grid(m,[[P.p(XX(i,j)+(.3*(1-T[i]/LAND) if j == 0 else 0),ht(XX(i,j),T[i]),A(T[i])) for j in range(nx+1)] for i in range(nt+1)],lambda i,j: turf(v,XX(i,j),d*T[i],tx(T[i])),out=(0,-500,-P.o))
    # terraced wall on the wildlife side
    prof = [(0,1),(.06,.67),(.34,.65),(.40,.33),(.68,.31),(.74,0)]; run = lambda s: (.05+1.35*ST((s-3)/17))*ht(-xe(s),s)*(1 if s > 0 else 0); R = random.Random(3); E = [[(xe(s)+run(s)*u,(ht(-xe(s),s)+.35*(1-ST(s/16)))*y) for u,y in prof] for s in T]
    for i in range(nt):
        for j in range(len(prof)-1):
            c = C(R.choice(['#d8cfbd','#cfc5b1'])) if j%2 == 0 else mix(MEADOW[v],R.random()); a,b = E[i],E[i+1]; q4 = [P.p(-a[j][0],a[j][1],A(T[i])),P.p(-b[j][0],b[j][1],A(T[i+1])),P.p(-b[j+1][0],b[j+1][1],A(T[i+1])),P.p(-a[j+1][0],a[j+1][1],A(T[i]))]
            for tr in ((0,1,2),(0,2,3)): m.poly([q4[k] for k in tr],c.t(R.uniform(.96,1.04)),up=(-1,.35,0))
    n = 28; S = [LAND*.94*i/n for i in range(n+1)]; screen(P,[P.p(-(xe(s)-.15*(s > 0)),ht(-xe(s),s)+.35*(1-ST(s/16)) if s > 0 else H+berm(v,-w2,w2)+.65,A(s)) for s in S],lambda k: 2.5-min(1,k/n))
    # ramps
    C0 = ramp(d,L); 
    if m.lod > 1: C0 = C0[::3 if m.lod == 2 else 6]+[C0[-1]]
    at = ribbon2(P,C0,d); N_ = len(C0)
    side = -PW2; cut = max(i for i,q_ in enumerate(C0) if abs(q_[1]-A(0)) <= 104)
    inner = [at(i,side+.05) for i in range(N_)]; outer = [at(i,-side-.05) for i in range(N_)]
    screen(P,inner[:cut+1],lambda t: 2.2); m.rail(inner[cut:],1.2,'#2b2f33',.2); m.rail(outer,1.4,'#2b2f33',.16)
    if m.lod < 2:
        for i in range(3,N_-1,5): x,y,z = at(i,-side-.22); m.box(x-.06,x+.06,y+.5,y+.62,z-.06,z+.06,'#ffe2b0','Light')
    planting(m,P,min(A(2),A(LAND-2)),max(A(2),A(LAND-2)),lambda x,a: ht(x,d*a+L/2),36,31+d,half=lambda a: xe(d*a+L/2)-.8)
    # planted terraces carry the outer edge of the path down to grade
    y_ = lambda s: max(.08,H+.06-GRADE*s); ro = lambda s: (.05+1.25*ST((s-3)/17))*y_(s)*(1 if s > 0 else 0); U = [ENDS*i/nt for i in range(nt+1)]; E = [[(PX+PW2+ro(s)*u,(y_(s)-.03)*y) for u,y in prof] for s in U]
    for i in range(nt):
        for j in range(len(prof)-1):
            c = C(R.choice(['#d8cfbd','#cfc5b1'])) if j%2 == 0 else mix(MEADOW[v],R.random()); a,b = E[i],E[i+1]; q4 = [P.p(a[j][0],a[j][1],A(U[i])),P.p(b[j][0],b[j][1],A(U[i+1])),P.p(b[j+1][0],b[j+1][1],A(U[i+1])),P.p(a[j+1][0],a[j+1][1],A(U[i]))]
            for tr in ((0,1,2),(0,2,3)): m.poly([q4[k] for k in tr],c.t(R.uniform(.96,1.04)),up=(1,.35,0))
    st = m.r.getstate(); m.r.seed(41+d)
    if m.lod < 3:
        for i in range([26,16,8][m.lod]): s = 14+i*(80/[26,16,8][m.lod]); u,h = [(.20,.655),(.54,.315)][i%2]; m.shrub(PX+PW2+ro(s)*u,y_(s)*h+.35,-(A(s)+P.o),m.r.uniform(.45,.75),WIL)
    m.r.setstate(st)
def ribbon2(P, pts, d):
    """Ramp ribbon with a consistent hand: walkway stays on the inner (wildlife) side whichever way the end faces."""
    if d > 0: return ribbon(P,pts)
    m = P.m; Q_ = Part.__new__(Part); Q_.m,Q_.o,Q_.v,Q_.w = P.m,P.o,P.v,P.w; Q_.p = lambda x,y,a: (x,y,-(-a+P.o)); return ribbon(Q_,[(x,-a,y) for x,a,y in pts])
def habitat(P, L=TILE): planting(P.m,P,-L/2,L/2,lambda x,a: H+berm(P.v,x,P.w)-.02,15 if P.v == 'mountain' else 11,77)

PARTS = dict(
 shared=[('wild_left_end',ENDS,'fixed'),('wild_bay',BAY,'repeat'),('wild_right_end',ENDS,'fixed')],
 mountain=[('wild_left_end',END,'fixed'),('wild_bay',BAY,'repeat'),('wild_right_end',END,'fixed')],
 city=[('wild_left_end',END,'fixed'),('wild_path_arch',PATH,'fixed'),('wild_bay',BAY,'repeat'),('wild_right_end',END,'fixed')])
MAKE = dict(wild_left_end=lambda P: (sharedend if P.v == 'shared' else end)(P,-1), wild_right_end=lambda P: (sharedend if P.v == 'shared' else end)(P,1), wild_bay=bay, wild_path_arch=patharch, wild_habitat=habitat)
def layout(v, length):   # mirrors sourceSpanBridgeLayout
    parts = PARTS[v]; fx = sum(l for _,l,k in parts if k == 'fixed'); r = (length-fx)/BAY; out = []; s = 0
    for k,l,mode in parts:
        tot = l*(1 if mode == 'fixed' else r); n = max(1,round(tot/l)) if mode == 'repeat' else 1
        out += [(k,s+(i+.5)*tot/n) for i in range(n)]
        if mode == 'repeat': c = int((tot-TILE+1e-6)//TILE)+1; ins = (tot-(c-1)*TILE-TILE)/2; out += [('wild_habitat',s+ins+(i+.5)*TILE) for i in range(c)]
        s += tot
    return out
NATIVE = dict(shared=2*ENDS+2*BAY, mountain=2*END+2*BAY, city=2*END+PATH+2*BAY)
def animal(m, name, x, y, z, yaw):
    """City Prompt's own placed-wildlife models, for the showcase scene only."""
    if m.lod > 1: return
    sc = trimesh.load(f'/home/claude/cityprompt/frontend/public/park-kits/calgary-details-v1/{name}.glb'); cc,ss = cos(yaw),sin(yaw)
    for g in sc.dump():
        b = getattr(g.visual.material,'baseColorFactor',None); f = [x_/255 for x_ in b[:3]] if b is not None else [.5,.4,.3]; e = [12.92*k if k <= .0031308 else 1.055*k**(1/2.4)-.055 for k in f] ; col = C('#%02x%02x%02x'%tuple(int(255*k) for k in f))
        for t in g.triangles: m.poly([(x+p[0]*cc+p[2]*ss,y+p[1],z-p[0]*ss+p[2]*cc) for p in t],col)
def figure(m, x, y, z, yaw, top, legs='#2f3a4a', bike=False, skin='#b98563', hair='#3a2a20'):
    """Light scale figure, walking or cycling, facing -Z before yaw. Showcase scene only."""
    if m.lod > 1: return
    cc,ss = cos(yaw),sin(yaw); q_ = lambda a,b,c: (x+a*cc+c*ss,y+b,z-a*ss+c*cc); B = lambda a,b,w,h,c,mat='Solid': m.beam(q_(*a),q_(*b),w,h,c,mat)
    k = .28 if bike else 0; f = -.32 if bike else -.03
    if bike:
        for c in (-.55,.55):
            W_ = [q_(0,.34+.33*sin(2*pi*i/10),c+.33*cos(2*pi*i/10)) for i in range(10)]
            for i in range(10): m.beam(W_[i],W_[(i+1)%10],.05,.05,'#22262a',caps=False)
        for a,b in (((0,.34,.55),(0,.86,.2)),((0,.34,-.55),(0,.98,-.42)),((0,.84,.2),(0,.86,-.4)),((0,.34,.02),(0,.84,.2)),((0,.34,.02),(0,.86,-.4)),((-.26,1.0,-.42),(.26,1.0,-.42))): B(a,b,.045,.045,'#d8622f','Metal')
        B((-.09,.92,.18),(-.1,.42,-.1),.14,.14,legs); B((.09,.92,.18),(.1,.30,.06),.14,.14,legs); B((0,.9,.18),(0,1.42,-.12),.36,.24,top)
        for g in (-1,1): B((g*.2,1.34,-.1),(g*.22,1.02,-.4),.09,.09,top)
        m.shrub(*q_(0,1.62,-.2),.13,[skin],.15); m.shrub(*q_(0,1.71,-.19),.15,['#e8e4da'],.09); return
    B((-.1,.86,0),(-.11,.02,-.2),.15,.15,legs); B((.1,.86,0),(.11,.02,.2),.15,.15,legs); B((0,.82,0),(0,1.44,0),.40,.24,top)
    for g in (-1,1): B((g*.25,1.40,0),(g*.27,.84,g*.16),.09,.09,top)
    m.shrub(*q_(0,1.62,0),.12,[skin],.15); m.shrub(*q_(0,1.70,.03),.13,[hair],.10)
def scene(v):
    def fn(m):
        L = NATIVE[v]; w = K[v]['W2']; ex = w+17
        for k,s in layout(v,L): MAKE[k](Part(m,s-L/2,v))
        bays = [s-L/2 for k,s in layout(v,L) if k == 'wild_bay']
        for c in bays:   # roads shown under the arches in the assembled model only
            m.box(-ex,ex,0,.05,-(c+11.4),-(c-11.4),'#8d897f',skip='o'); m.poly([(-ex,.065,-(c-7)),(ex,.065,-(c-7)),(ex,.065,-(c+7)),(-ex,.065,-(c+7))],'#4a4c50',up=(0,1,0))
            if m.lod < 3:
                for a,col in ((-6.2,'#e8e6de'),(6.2,'#e8e6de')): m.poly([(-ex,.08,-(c+a-.08)),(ex,.08,-(c+a-.08)),(ex,.08,-(c+a+.08)),(-ex,.08,-(c+a+.08))],col,up=(0,1,0))
                if m.lod < 2:
                    for a in ((0,) if v == 'mountain' else (-2.1,2.1)):
                        for i in range(int(ex*2/9)): x = -ex+2+i*9; m.poly([(x,.08,-(c+a-.07)),(x+3,.08,-(c+a-.07)),(x+3,.08,-(c+a+.07)),(x,.08,-(c+a+.07))],'#e8e6de',up=(0,1,0))
        A = [('mule-deer',.4,bays[0]-3,.3),('mule-deer',-1.8,bays[0]-7,.1),('mule-deer',1.6,bays[1]+2,2.9)] if v == 'mountain' else [('mule-deer',2.5,bays[0]+3,1.2),('mule-deer',-.5,bays[0]-1,.3),('coyote',-2,bays[1]+4,2.6)] if v == 'shared' else [('mule-deer',.4,bays[0]+4,.2),('mule-deer',-1.8,bays[0]-1,-.2),('coyote',1.0,bays[1]+9,3.0),('white-tailed-jackrabbit',-3,bays[0]-9,1)]
        if v == 'shared':
            for x,s_,y,c,bk in ((PX-2.3,bays[0]+9,0,'#d9a23c',0),(PX-1.7,bays[0]+9.3,.1,'#5f7fa6',0),(PX-2.0,bays[1]-7,3.1,'#b5523f',0),(PX-3.9,bays[0]+.8,1.5,'#7a8f5a',0),(PX+2.5,bays[0]+5,0,'#e6b95f',1),(PX+.5,bays[1]-2,3.14,'#4f9080',1),(PX+2.4,bays[1]+16,0,'#c85f55',1)): figure(m,x,H+.06-(.05*max(0,abs(s_)-30)),-s_,y,c,bike=bool(bk))
        for n,x,s,y in A: animal(m,n,x,H+.02,-s,y)
    return fn
NAME = dict(shared='Shared-Wildlife-Crossing', mountain='Mountain-Wildlife-Overpass', city='City-Wildlife-Crossing')
if __name__ == '__main__':
    for v in sys.argv[1:] or ['mountain','city','shared']:
        r = build_all(NAME[v],scene(v)); print(NAME[v],[(x['triangles'],x['bytes']) for x in r],r[0]['width_m'],r[0]['depth_m'],r[0]['height_m'])
