from kit import *
DK, GR, LG, WD, BLK, RM = '#3a3f44', '#a9adb0', '#c3c6c8', '#b87a42', '#1c1f22', ['#6a7076','#8d9398','#50565c']
BRK = ['#8c4f3c','#80463a','#97594a','#87503f']
X0, X1, Z1, Z0 = -17, 17, 14, -14; XG = -11; ZG = 2.0
G, FH, N = 4.5, 3.15, 4; RF = G+FH*N; PT = RF+.55
fl = [G+FH*i for i in range(N)]
def model(m):
    dark, grey, wood = batten(DK,.5,.04,.035,'Metal'), batten(GR,.5,.04,.03,'Metal'), boards(WD,.22,.09); bk = brick(BRK,.6,.2)
    W_ = lambda F,h,**k: m.window(F,*h,frame=BLK,cols=2 if h[1]-h[0]>1.5 else 1,transom=h[2]+.55,room='#b5986d',rcol=k.pop('rcol','#2b2f33'),lamp=.35,**k)
    def loggia(F,a,b,y):
        h = (a,b,y+.02,y+2.75); m.window(F,*h,frame=BLK,cols=4,reveal=1.45,rcol=WD,room='#b5986d',depth=1.0,curtain=.3)
        if m.lod < 3: m.fb(F,(a+b)/2-.07,(a+b)/2+.07,y,y+2.75,-1.4,-.04,WD,skip='bto'); m.rail([F.p(a,y+.02,-.06),F.p(b,y+.02,-.06)],1.05,BLK,.14)
        return h
    def facade(F, L, skin, cols, floors, d=0):
        """cols: (u0,u1,kind) kind w window, l loggia, p wood-panel window"""
        hs, pn = [], []
        for i,y in enumerate(floors):
            for j,(a,b,k) in enumerate(cols):
                if k == 'l': hs.append((a,b,y+.02,y+2.75))
                else:
                    hs.append((a,b,y+.55,y+2.65))
                    if k == 'p' and (i+j)%4 != 3: pn.append((a-1.15,a,y+.0,y+FH) if j%2 else (b,b+1.15,y+.0,y+FH))
        m.wall(F,0,L,floors[0],floors[-1]+FH+.55,hs,skin)
        if m.lod < 3:
            for p in pn: m.wall(F,p[0],p[1],p[2],p[3],[],wood,d=.06); [m.fq(F,x-.02,x+.02,p[2],p[3],.062,BLK) for x in p[:2] if m.lod == 0]
        for y in floors:
            for a,b,k in cols:
                if k == 'l': loggia(F,a,b,y)
                else: W_(F,(a,b,y+.55,y+2.65))
    # upper facades ---------------------------------------------------
    A = front(XG,Z1); LA = X1-XG; R1 = right(X1,Z1); LR = Z1-ZG
    facade(A,LA,dark,[(1.3,2.6,'p'),(4.3,7.5,'l'),(8.8,9.9,'w'),(11.2,14.4,'l'),(15.8,16.9,'w'),(18.6,20.4,'p'),(23.0,24.6,'p'),(26.0,27.2,'w')],fl)
    facade(R1,LR,dark,[(1.2,2.5,'w'),(4.0,5.4,'p'),(8.0,9.4,'p'),(10.4,11.5,'w')],fl)
    ZL = Z1-1.2; XR = X1-.9; ZT = -9.0
    A2 = front(X0,ZL); facade(A2,XG-X0,grey,[(1.0,2.4,'w'),(3.6,5.2,'w')],fl)
    m.wall(left(XG,ZL),0,Z1-ZL,G,PT,[],dark)
    R2 = right(XR,ZG); facade(R2,ZG-ZT,grey,[(.9,2.2,'w'),(3.4,6.4,'l'),(8.0,9.6,'w')],fl); m.wall(rear(X1,ZG),0,X1-XR,G,PT,[],dark)
    facade(right(XR,ZT),ZT-Z0,grey,[(1.0,2.4,'w'),(3.1,4.4,'w')],fl[:-1])
    B = rear(XR-5,Z0); facade(B,XR-5-X0,grey,[(1.4,2.8,'w'),(4.2,7.2,'l'),(8.8,10.2,'w'),(12.2,15.2,'l'),(16.8,18.2,'w'),(20.2,23.2,'l'),(24.4,25.8,'w')],fl)
    facade(rear(XR,Z0),5,grey,[(1.2,2.6,'w'),(3.2,4.4,'w')],fl[:-1])
    L_ = left(X0,Z0); facade(L_,ZL-Z0,grey,[(1.5,2.9,'w'),(5,6.4,'w'),(9,10.4,'w'),(13,14.4,'w'),(17,18.4,'w'),(21.5,22.9,'w'),(24.6,25.8,'w')],fl)
    # stepped terrace at the rear corner
    yt = fl[-1]; m.poly([(XR-5,yt,Z0),(XR,yt,Z0),(XR,yt,ZT),(XR-5,yt,ZT)],'#9a9c9c',up=(0,1,0))
    m.wall(right(XR-5,ZT),0,ZT-Z0,yt,PT,[(1.2,3.6,yt+.1,yt+2.5)],grey); m.window(right(XR-5,ZT),1.2,3.6,yt+.1,yt+2.5,frame=BLK,cols=2,room='#b5986d'); m.wall(rear(XR,ZT),0,5,yt,PT,[],grey)
    m.rail([(XR-5,yt+.55,Z0+.08),(XR-.08,yt+.55,Z0+.08),(XR-.08,yt+.55,ZT)],.6,BLK,.16)
    # ground floor: brick piers, glazed frontage --------------------------------
    def shop(F,L,bays,d=0,solid=()):
        w = L/bays; hs = [(i*w+.45,(i+1)*w-.45,.35,3.75) for i in range(bays) if i not in solid]
        m.wall(F,0,L,0,G,hs,bk,d)
        for i,h in enumerate(hs): m.window(F,*h,frame=BLK,cols=3,transom=2.85,d=d,reveal=.3,room='#c09a62',lamp=.9,curtain=0,depth=2.4,rcol=BRK[1])
    IN = .5   # recessed base under the cladding
    shop(front(XG,Z1-IN),LA-9,4); shop(front(X0,ZL-.2),6,1); shop(right(XR-.1,ZG),ZG-Z0,3,solid=(2,)); shop(rear(XR,Z0+.1),XR-X0,6,solid=(1,4)); shop(left(X0+.1,Z0),ZL-Z0,5,solid=(1,3))
    m.fb(right(XR-.1,ZG),11.6,15.2,0,3.2,.0,.03,'#4b4f53',skip='b')
    # fully glazed corner cafe
    CF, CR = front(X1-9,Z1-IN), right(X1-IN,Z1-IN)
    m.window(CF,.2,4.0,.25,4.1,frame=BLK,cols=3,transom=2.9,reveal=.1,room='#cba266',lamp=1,curtain=0,depth=3); m.window(CF,5.7,9-IN,.25,4.1,frame=BLK,cols=3,transom=2.9,reveal=.1,room='#cba266',lamp=1,curtain=0,depth=3,open_='bfr')
    m.window(CF,4.2,5.5,.05,4.1,frame=BLK,cols=2,transom=2.4,reveal=.1,room='#cba266',lamp=1,curtain=0,depth=2)
    m.window(CR,.0,5.6,.25,4.1,frame=BLK,cols=4,transom=2.9,reveal=.1,room='#cba266',lamp=1,curtain=0,depth=2.7,open_='l'); m.window(CR,5.8,LR-IN,.25,4.1,frame=BLK,cols=4,transom=2.9,reveal=.1,room='#cba266',lamp=1,curtain=0,depth=3)
    for a,b in ((0,.2),(4.0,4.2),(5.5,5.7)): m.fb(CF,a,b,0,G,-.2,.03,BLK,skip='bto')
    m.fb(CR,5.6,5.8,0,G,-.2,.03,BLK,skip='bto'); m.fb(CF,0,9-IN,0,.25,-.1,.04,'#54565a',skip='bo'); m.fb(CR,0,LR-IN,0,.25,-.1,.04,'#54565a',skip='bo'); m.fb(CF,0,9-IN,4.1,G,-.1,.02,BLK,skip='bt'); m.fb(CR,0,LR-IN,4.1,G,-.1,.02,BLK,skip='bt')
    m.poly([(XG,G,Z1-IN-.1),(X1,G,Z1-IN-.1),(X1,G,Z1),(XG,G,Z1)],'#2c2f33',up=(0,-1,0)); m.poly([(X1-IN-.1,G,ZG),(X1,G,ZG),(X1,G,Z1),(X1-IN-.1,G,Z1)],'#2c2f33',up=(0,-1,0))
    # cladding flares into a swept canopy at the corner
    k = 10 if m.lod == 0 else 5 if m.lod == 1 else 2; e = lambda t: 1.1*t*t*(3-2*t)
    if m.lod < 3:
        for F,L,s in ((A,LA,1),(R1,LR,0)):
            for i in range(k):
                t0,t1 = i/k,(i+1)/k; span = 13 if s else LR
                u0,u1 = (L-span+span*t0,L-span+span*t1) if s else (span*(1-t0),span*(1-t1)); d0,d1 = e(t0),e(t1)
                mt = (.04 if s else -.04) if t1 == 1 else 0; q0,q1 = u0,u1+((d1+.04)*(1 if s else -1) if t1 == 1 else 0)
                T = [F.p(u0,G+.75,.04),F.p(u1+mt,G+.75,.04),F.p(q1,G-.12,.04+d1),F.p(q0,G-.12,.04+d0)]; nn = (F.n[0],.4,F.n[1])
                m.poly(T,C(DK).t(.95),'Metal',up=nn); m.poly([F.p(q0,G-.12,.04+d0),F.p(q1,G-.12,.04+d1),F.p(u1,G-.02,-.3),F.p(u0,G-.02,-.3)],'#5b4a38',up=(0,-1,0))
    # roof deck around the courtyard well ----------------------------------------
    cx0,cx1,cz0,cz1 = -4.5,5.0,-4.0,3.2; rc = '#a7a9a9'; XE = XR-5
    for a in ((X0,XG,Z0,ZL),(XG,cx0,Z0,Z1),(cx0,cx1,cz1,Z1),(cx0,cx1,Z0,cz0),(cx1,XE,Z0,Z1),(XE,XR,ZT,Z1),(XR,X1,ZG,Z1)): m.poly([(a[0],RF,a[2]),(a[1],RF,a[2]),(a[1],RF,a[3]),(a[0],RF,a[3])],rc,up=(0,1,0))
    yb = 7.6; m.poly([(cx0,yb,cz0),(cx1,yb,cz0),(cx1,yb,cz1),(cx0,yb,cz1)],'#4a4d4f',up=(0,1,0))
    for F,L in ((front(cx0,cz0),cx1-cx0),(rear(cx1,cz1),cx1-cx0),(right(cx0,cz1),cz1-cz0),(left(cx1,cz0),cz1-cz0)):
        hs = [(L*i/4+.5,L*(i+1)/4-.5,y+.5,y+2.5) for i in range(4) for y in fl[1:]] if m.lod < 2 else []
        m.wall(F,0,L,yb,RF+.5,hs,plain('#2f3336'))
        for h in hs: m.fq(F,*h,-.1,'#7a8890'); m.fq(F,(h[0]+h[1])/2-.03,(h[0]+h[1])/2+.03,h[2],h[3],-.08,BLK)
    # parapet caps and guards
    def cap(pts,rail=True):
        for a,b in zip(pts,pts[1:]):
            m.beam((*a[:1],PT+.02,a[1]),(*b[:1],PT+.02,b[1]),.34,.1,C(DK).t(.9),'Metal')
        if rail: m.rail([(p[0],PT+.05,p[1]) for p in pts],.55,BLK,.17)
    o = .15
    cap([(XG+o,ZL-o),(XG+o,Z1-o),(X1-o,Z1-o),(X1-o,ZG+o),(XR-o,ZG+o),(XR-o,ZT+o),(XE-o,ZT+o),(XE-o,Z0+o),(X0+o,Z0+o),(X0+o,ZL-o),(XG+o,ZL-o)])
    # rooftop townhomes: the cascading gabled skyline ------------------------------
    pal = [(DK,'#4c5359'),(LG,'#9aa1a6'),('#5b5a55','#5d646a'),(LG,'#8b9298'),(GR,'#6b7278'),(DK,'#3f464c')]
    def row(F0,w,D,n,k0,step=lambda i:0,rise=lambda i:0):
        for i in range(n):
            c,r = pal[(i+k0)%len(pal)]; o_ = F0.p(i*w+.04,0,step(i)); F = Frame(o_[0],o_[2],*F0.u); ev = RF+3.5+rise(i); pk = ev+2.35; ww = w-.08
            wins = [(.55,1.45,RF+.1,RF+2.4),(ww-1.45,ww-.55,RF+.9,RF+2.4)]; sk = batten(c,.5,.04,.03,'Metal')
            house(m,F,ww,D,RF,ev,pk,sk,c,r,wins,back=[(ww/2-.7,ww/2+.7,RF+.9,RF+2.4)])
            if m.lod < 3:   # upper loft window in the gable
                h = (ww/2-.42,ww/2+.42,ev-.35,ev+.95); m.fq(F,h[0]-.06,h[1]+.06,h[2]-.06,h[3]+.06,.04,BLK); m.fq(F,*h,.05,'#6f8089' if i%3 else '#c59d62')
            if m.lod < 2 and i: q = F0.p(i*w,0,.05); q2 = F0.p(i*w,0,2.0); m.beam((q[0],RF+.85,q[2]),(q2[0],RF+.85,q2[2]),.1,1.7,WD)
    up = lambda i: [-.5,-.3,-.1,.1,.35,.75][i]
    row(front(-8.6,10.6),4.15,6.2,6,3,lambda i:[-.4,0,-.4,0,-.3,.1][i],up)
    row(right(13.6,2.6),4.0,5.6,3,4,lambda i:[0,-.4,0][i],lambda i:.2-.3*i); row(rear(8.6,-12.4),4.3,5.4,4,0,lambda i:[0,-.4,0,-.4][i],lambda i:-.2); row(left(-15,-9.6),4.2,5.2,3,2,lambda i:[-.4,0,-.4][i],lambda i:-.4)
    for a in ((-7.6,-5.4,-1.5,1.8),(5.8,7.6,-3.8,-.6)): m.box(a[0],a[1],RF,RF+3.0,a[2],a[3],'#4a5055',skip='o'); m.box(a[0]-.1,a[1]+.1,RF+3,RF+3.14,a[2]-.1,a[3]+.1,'#c6c9ca')
    if m.lod < 2:
        for x,z in ((-10.2,12.7),(-3,12.6),(4.5,12.6),(16,12.6),(15.8,4)): m.box(x-.45,x+.45,RF,RF+.55,z-.3,z+.3,'#4b4f52',skip='o'); m.shrub(x,RF+.85,z,.5,['#5f7d42','#6d8a4a','#52703a'],.45)
if __name__ == '__main__': build_all('Rooftop-Townhome-Midrise', model)
