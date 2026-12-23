from basics import *
DK,WB,CE,RF = '#474d52','#e9e5da','#b27a48','#3f4244'; X,Z,F2,EV,PK = 3.8,4.1,2.95,5.35,7.45
def model(m):
    lo,up = lap(DK,.17),batten(WB,.4,.05,.03); K = dict(mat='Metal',frame=BLK,rcol=BLK,reveal=.1,room='#b0936a')
    def two(F,L,a=(),b=(),d=()): m.wall(F,0,L,0,F2,list(a)+list(d),lo); m.wall(F,0,L,F2,EV,b,up); [m.window(F,*h,cols=2 if h[1]-h[0] > 1 else 1,**K) for h in (*a,*b)]; m.fb(F,-.03,L+.03,F2-.1,F2+.08,0,.07,BLK,skip='b') if m.lod < 3 else None
    A = front(-X,Z); gd = (.55,5.45,.05,2.25); sd = (4.0,6.3,F2+.1,F2+2.2); w2 = (1.0,2.6,F2+.75,F2+2.1); md = (6.05,6.95,.08,2.2); two(A,2*X,(),(w2,sd),(gd,md)); gdoor(m,A,*gd,'#8b6b4a',4,0,jamb=BLK); m.door(A,*md,CE,reveal=.12,rcol=BLK)
    # suite balcony over the lane
    m.fb(A,3.7,7.45,F2-.16,F2+.04,0,1.25,CE,skip='b'); m.rail([A.p(3.74,F2+.04,.03),A.p(3.74,F2+.04,1.2),A.p(7.41,F2+.04,1.2),A.p(7.41,F2+.04,.03)],1.05,BLK,.12)
    if m.lod < 2: [m.beam(A.p(u,F2-.95,.03),A.p(u,F2-.18,1.05),.09,.09,CE) for u in (3.85,7.3)]; m.box(X-2.1,X-1.98,1.85,2.1,Z+.03,Z+.15,'#ffe2b0','Light')
    two(right(X,Z),2*Z,((5.3,6.1,1.2,2.1),),((1.2,2.0,F2+1.0,F2+2.0),(5.0,6.6,F2+.75,F2+2.0)))
    two(left(-X,-Z),2*Z,((3.6,4.8,1.3,2.1),),((3.7,4.5,F2+1.1,F2+2.0),))
    B = rear(X,-Z); d = (5.4,6.3,.1,2.2); two(B,2*X,((1.2,2.8,1.1,2.1),),((1.0,2.9,F2+.6,F2+2.1),(4.8,6.1,F2+.9,F2+2.1)),(d,)); m.door(B,*d,CE,reveal=.1,rcol=BLK)
    if m.lod < 3: m.fb(B,5.1,6.6,2.35,2.45,0,.9,BLK,'Metal',skip='b')
    for F in (A,B): tri(m,F,0,2*X,EV,PK,[WB],99,0,.0)
    if m.lod == 0:
        for F in (A,B): [m.beam(F.p(i*.4,EV,.015),F.p(i*.4,EV+(PK-EV)*(1-abs(i*.4-X)/X)-.03,.015),.05,.03,C(WB).t(1.1),caps=False) for i in range(1,19)]
    k = (PK-EV)/X; o,q = .4,.3; e = EV-k*o+.18; p = PK+.18
    mroof(m,(-X-o,e,-Z-q),(-X-o,e,Z+q),(0,p,Z+q),(0,p,-Z-q),.15,RF,BLK,.45); mroof(m,(X+o,e,Z+q),(X+o,e,-Z-q),(0,p,-Z-q),(0,p,Z+q),.15,RF,BLK,.45)
    if m.lod < 2: m.cyl(1.6,-2.2,EV+.6,PK+.35,.07,GAL,'Metal',6); m.box(X-.02,X+.55,.0,.75,-3.4,-2.6,'#b8bbba','Metal',skip='lo')
if __name__ == '__main__': build_all('Garage-Suite',model)
