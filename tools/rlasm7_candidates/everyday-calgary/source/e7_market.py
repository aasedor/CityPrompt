from basics import *
BR,ST,GN,CE,CO = ['#8b5c49','#90614e','#875845'],'#d9d3c4','#2f6b4a','#b57d49','#a5a29a'; X,ZF,ZB,PT,RF = 31,20,-22,7.4,6.7
def model(m,lot=False):
    st = cells(3.0,1.5,False,lambda R: C(ST) if R is None else C(ST).t(R.uniform(.975,1.02)),(1,None,None)); bk = brick(BR,1.2,.4,.02,(1,2,None)); K = dict(mat='Metal',frame=BLK,rcol='#6b4a3b',reveal=.2,bar=.09,room='#c9b48c',depth=3)
    A = front(-X,ZF); T0,T1 = 34,48; TT = 9.6
    # glazed shopfront bays between brick piers
    g1 = [(6+i*7,6+i*7+6,.5,3.7) for i in range(4)]; g2 = [(50,58,.5,3.7)]; m.wall(A,0,T0,0,4.3,g1,bk); m.wall(A,T1,2*X,0,4.3,g2,bk); m.wall(A,0,T0,4.3,PT,[],st); m.wall(A,T1,2*X,4.3,PT,[],st); [m.window(A,*h,cols=5,transom=2.9,lamp=.9,curtain=0,**K) for h in g1+g2]
    for a,b in ((5.2,T0-.2),(T1+.2,59)):
        m.fb(A,a,b,4.0,4.25,0,1.9,BLK,'Metal',skip='b'); m.poly([A.p(a+.05,3.99,.02),A.p(b-.05,3.99,.02),A.p(b-.05,3.99,1.85),A.p(a+.05,3.99,1.85)],CE,up=(0,-1,0))
        if m.lod < 2: n = int((b-a)/7)+1; [m.beam(A.p(a+.3+(b-a-.6)*i/n,5.6,.03),A.p(a+.3+(b-a-.6)*i/n,4.25,1.75),.06,.06,BLK,'Metal',False) for i in range(n+1)]
    m.fb(A,8,30,5.0,6.5,0,.12,GN,'Metal',skip='b') if m.lod < 3 else None
    # entrance: gabled timber porch in front of a taller vestibule
    F = front(-X+T0,ZF+1.6); W_ = T1-T0; dr = [(2.2,6.0,.1,2.7),(8.0,11.8,.1,2.7)]; tr = [(2.2,6.0,2.95,5.2),(8.0,11.8,2.95,5.2)]; m.wall(F,0,W_,0,TT,dr+tr,bk); [m.window(F,*h,cols=4,lamp=1,curtain=0,**K) for h in dr+tr]
    for f,l in ((right(-X+T1,ZF+1.6),1.6),(left(-X+T0,ZF),1.6)): m.wall(f,0,l,0,TT,[],bk)
    m.fq(right(-X+T1,ZF),0,5,PT,TT,0,BR[0]); m.fq(left(-X+T0,ZF-5),0,5,PT,TT,0,BR[0]); m.fq(rear(-X+T1,ZF-5),0,W_,RF,TT,0,BR[0]); flat(m,-X+T0,-X+T1,ZF-5,ZF+1.6,TT-.5,TT,'#a9a79f',BLK,w=.3)
    P = F; e,p = 6.0,8.4; ov = 4.6; c = W_/2
    for u in (.9,W_-.9):
        m.fb(P,u-.45,u+.45,0,1.2,ov-.95,ov-.05,BR[1],skip='o'); m.fb(P,u-.2,u+.2,1.2,e,ov-.7,ov-.3,CE,skip='to'); m.beam(P.p(u,e-.1,0),P.p(u,e-.1,ov-.3),.3,.4,CE)
    for d in ((ov-.5,ov/2,.2) if m.lod < 2 else (ov-.5,)): m.beam(P.p(.6,e,d),P.p(c,p,d),.22,.32,CE,caps=False); m.beam(P.p(W_-.6,e,d),P.p(c,p,d),.22,.32,CE,caps=False); m.beam(P.p(.6,e,d),P.p(W_-.6,e,d),.2,.28,CE); m.beam(P.p(c,e,d),P.p(c,p-.1,d),.2,.2,CE,caps=False)
    k = (p-e)/(c-.6); q = lambda u: p-k*abs(u-c)+.28; mroof(m,P.p(-.4,q(-.4),0),P.p(-.4,q(-.4),ov+.3),P.p(c,q(c),ov+.3),P.p(c,q(c),0),.16,GN,CE,.6); mroof(m,P.p(W_+.4,q(-.4),ov+.3),P.p(W_+.4,q(-.4),0),P.p(c,q(c),0),P.p(c,q(c),ov+.3),.16,GN,CE,.6)
    m.box(-X+3,X-3,0,.12,ZF,ZF+7.0,'#bdb9b0',skip='bo')
    if m.lod < 2:   # trolley bays, benches and planters by the doors
        for x in (-8,-3.5):
            m.rail([(x,.12,ZF+.8),(x+3.2,.12,ZF+.8)],.9,GAL,.4); m.rail([(x,.12,ZF+2.0),(x+3.2,.12,ZF+2.0)],.9,GAL,.4)
            for i in range(6): z = ZF+1.4; a = x+.3+i*.42; m.box(a,a+.8,.65,1.05,z-.27,z+.27,'#9aa0a3','Metal',skip='o') if i%2 == 0 or m.lod == 0 else None
        for x in (-22,-15,24): m.box(x-1.2,x+1.2,.12,.7,ZF+5.6,ZF+6.5,'#6b6a64',skip='o'); [m.shrub(x+v,.95,ZF+6.05,.5,PL,.5) for v in (-.7,0,.7)]
    # sides, loading docks and compactor yard
    R = right(X,ZF); L = left(-X,ZB); D = ZF-ZB
    h = (2,9,.5,3.7); m.wall(R,0,D,0,2.2,[h],bk); m.wall(R,0,D,2.2,PT,[h],st); m.window(R,*h,cols=5,transom=2.9,lamp=1,curtain=0,**K); d = (30,31,.1,2.4); m.wall(L,0,D,0,2.2,[(12,13,.1,2.2)],bk); m.wall(L,0,D,2.2,PT,[],st); m.door(L,12,13,.1,2.2,GN,glass=False)
    B = rear(X,ZB); ds = [(10+i*5,13+i*5,1.2,4.2) for i in range(3)]; md = (27,28,.1,2.4); m.wall(B,0,2*X,0,2.2,ds+[(27,28,.1,2.2)],bk); m.wall(B,0,2*X,2.2,PT,ds,st); m.door(B,27,28,.1,2.2,GN,glass=False)
    for h in ds:
        gdoor(m,B,*h,'#c9cbc9',5,0,jamb=BLK)
        if m.lod < 3: m.fb(B,h[0]-.35,h[0],1.2,4.55,0,.5,BLK,skip='b'); m.fb(B,h[1],h[1]+.35,1.2,4.55,0,.5,BLK,skip='b'); m.fb(B,h[0]-.35,h[1]+.35,4.2,4.6,0,.55,BLK,skip='b'); m.fb(B,h[0],h[1],.85,1.15,0,.25,'#2a2a2a',skip='b')
    m.fb(B,34,44,0,2.6,3.9,4.1,BR[0],skip='o'); m.fb(B,44,44.2,0,2.6,0,4.1,BR[0],skip='bo'); m.fb(B,35.2,41,.1,2.3,.8,3.0,'#4c5b52','Metal',skip='o') if m.lod < 3 else None
    flat(m,-X,X,ZB,ZF,RF,PT,'#cfccc4',BLK,w=.3)
    for x,z in ((-22,6),(-8,8),(20,6),(-22,-8),(-6,-8),(8,-8),(22,-8)): rtu(m,x,RF,z,3.6,2.2,1.6)
    if m.lod < 3: [m.box(x-1.2,x+1.2,RF,RF+.35,z-.7,z+.7,'#c6d6da','Metal',skip='o') for x in (-26,-15,0,14,26) for z in (0,-15)]
    if lot: parking(m)
def parking(m):
    """Front field parking: two double-loaded aisles, kerbed tree islands and lamp standards."""
    z0,z1 = ZF+7.0,ZF+7.0+41.0; AS,LN,KB = '#5b5d5f','#e6e4dc','#bdb9b0'
    n = [12,4,1,1][m.lod]; R = random.Random(3)
    m.poly([(-X,.03,z0),(X,.03,z0),(X,.03,z1),(-X,.03,z1)],AS,up=(0,1,0)); F = lambda a,b,c,d,col=LN,y=.045: m.poly([(a,y,c),(b,y,c),(b,y,d),(a,y,d)],col,up=(0,1,0))
    rows = [(z0+7.0,z0+12.5),(z0+12.5,z0+18.0),(z0+25.0,z0+30.5),(z0+30.5,z0+36.0)]
    for r,(a,b) in enumerate(rows):
        if m.lod < 3:
            for i in range(0,21,[1,1,3][m.lod]): x = -26+i*2.6; F(x-.05,x+.05,a,b)
        if r%2 == 0 and m.lod < 3: F(-26,26,b-.05,b+.05)
    for zc in (rows[0][1],rows[2][1]):
        for s in (-1,1):
            x0,x1 = sorted((s*26.2,s*28.9)); m.box(x0,x1,.03,.2,zc-5.3,zc+5.3,KB,skip='o'); F(x0+.18,x1-.18,zc-5.1,zc+5.1,'#7f8a55',.21)
            if m.lod < 3:
                for dz in (-3.1,2.9):
                    x = (x0+x1)/2; m.cyl(x,zc+dz,.2,2.5,.11,'#6b5845',n=6,cap=False); [m.shrub(x+a,3.3+h,zc+dz+b,r_,PL,r_*1.05) for a,b,h,r_ in ((0,0,.5,1.35),(.55,.3,-.2,.95),(-.5,-.4,0,1.0))[:3 if m.lod == 0 else 1]]
        for x in (-13,13) if m.lod < 3 else (): m.cyl(x,zc,.03,.8,.3,'#c9c5bb',n=8); m.cyl(x,zc,.8,8.2,.08,'#3a3d40','Metal',6,cap=False); m.box(x-.28,x+.28,8.15,8.3,zc-1.3,zc+1.3,'#3a3d40','Metal'); m.box(x-.2,x+.2,8.12,8.15,zc-1.2,zc-.6,'#ffe2b0','Light'); m.box(x-.2,x+.2,8.12,8.15,zc+.6,zc+1.2,'#ffe2b0','Light')
    if m.lod < 3:   # accessible stalls and the crossing to the doors
        cx = -X+41
        for i in range(8): F(cx-3.6+i*.9,cx-3.05+i*.9,z0+.2,z0+3.4)
        for i in range(4): x = cx+6+i*3.4; F(x,x+.1,z0+.1,z0+5.2); F(x+1.0,x+2.4,z0+1.6,z0+3.0,'#2b62a8') if i < 3 else None
        if m.lod < 2: [m.rail([(x,.03,rows[2][0]+.4),(x,.03,rows[2][1]-.3)],1.0,GAL,.6) for x in (-2.55,.05)]
if __name__ == '__main__':
    build_all('Supermarket',model); build_all('Supermarket-With-Parking',lambda m: model(m,True))
