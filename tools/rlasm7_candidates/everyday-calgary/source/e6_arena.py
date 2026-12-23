from basics import *
WM,BL,ST,RF,CE = '#dcdedb','#1f4f86',['#8d8f8c','#858784','#969894'],'#8f979c','#b98350'; X,ZF,ZB,EV,PK = 35,11,-21,7.4,10.9; LX0,LX1,LZ,LT = -17,19,20,4.9
def model(m):
    mt = batten(WM,.9,.08,.05,'Metal'); bm = batten(BL,.9,.08,.05,'Metal'); cb = cells(1.2,.6,True,lambda R: C(ST[0]) if R is None else C(R.choice(ST)).t(R.uniform(.97,1.03)),(1,2,None)); K = dict(mat='Metal',frame=BLK,rcol='#6f7472',reveal=.2,bar=.09,room='#b7a483',depth=2.2)
    D = ZF-ZB
    def hall(F,a,b,low=(),hi=()):
        m.wall(F,a,b,0,2.6,low,cb); m.wall(F,a,b,2.6,5.4,[],mt); m.wall(F,a,b,5.4,6.3,[],bm); m.wall(F,a,b,6.3,EV,[],mt)
        if m.lod < 3: m.fb(F,a,b,2.55,2.7,0,.1,BLK,'Metal',skip='b')
    A = front(-X,ZF); u = lambda x: x+X
    hall(A,0,u(LX0)); hall(A,u(LX1),2*X); m.wall(A,u(LX0),u(LX1),LT-.4,5.4,[],mt); m.wall(A,u(LX0),u(LX1),5.4,6.3,[],bm); m.wall(A,u(LX0),u(LX1),6.3,EV,[],mt)
    R = right(X,ZF); z = (D/2-2.2,D/2+2.2,.05,4.2); dd = (3,4,.1,2.4); m.wall(R,0,D,0,2.6,[z,dd],cb); m.wall(R,0,D,2.6,5.4,[z],mt); m.wall(R,0,D,5.4,6.3,[],bm); m.wall(R,0,D,6.3,EV,[],mt); gdoor(m,R,*z,'#b9bdbf',6,0,jamb=BLK); m.door(R,*dd,BL,glass=False,rcol=ST[0])
    L = left(-X,ZB); dl = [(4,5,.1,2.4),(D-5,D-4,.1,2.4)]; hall(L,0,D,dl); [m.door(L,*d,BL,glass=False,rcol=ST[0]) for d in dl]
    B = rear(X,ZB); db = [(14,15,.1,2.4),(55,56,.1,2.4)]; hall(B,0,2*X,db); [m.door(B,*d,BL,glass=False,rcol=ST[0]) for d in db]
    for F in (R,L):   # gable ends with a translucent light panel
        c = D/2; m.poly([F.p(0,EV,0),F.p(D,EV,0),F.p(c,PK,0)],WM,'Metal')
        if m.lod < 3:
            for i in range(-4,4): a,b = c+i*1.7+.08,c+(i+1)*1.7-.08; t = PK-.75-(PK-EV)/(D/2)*max(abs(a-c),abs(b-c)); m.fq(F,a,b,EV+.15,t,.04,'#a9c3cd','Metal')
    # expressed steel portal ribs and downspouts along both long walls
    if m.lod < 3:
        for i in range(12):
            x = -X+.35+i*(2*X-.7)/11
            for F,s in ((A,1),(B,-1)):
                v = x+X; y0 = 0 if not (s > 0 and LX0 < x < LX1) else LT; m.fb(F,v-.17,v+.17,y0,EV-.05,0,.38,BLK,'Metal',skip='b')
    o = .9; k = (PK-EV)/(D/2); zc = (ZF+ZB)/2; e = EV-k*o+.32; p = PK+.32
    mroof(m,(-X-.6,e,ZF+o),(X+.6,e,ZF+o),(X+.6,p,zc),(-X-.6,p,zc),.28,RF,BLK,1.4); mroof(m,(X+.6,e,ZB-o),(-X-.6,e,ZB-o),(-X-.6,p,zc),(X+.6,p,zc),.28,RF,BLK,1.4)
    if m.lod < 3:
        m.beam((-X-.6,p+.08,zc),(X+.6,p+.08,zc),.6,.12,RF,'Metal')
        for x in (-24,-8,8,24): m.cyl(x,zc,p,p+.9,.55,GAL,'Metal',10); m.cyl(x,zc,p+.9,p+1.1,.8,GAL,'Metal',10)
    # lobby: glazed viewing front between block ends
    F = front(LX0,LZ); W_ = LX1-LX0; gl = [(6+i*4,6+i*4+3.8,.12,3.7) for i in range(6)]; m.wall(F,0,5.6,0,LT,[(1.2,4.4,1.1,2.9)],cb); m.wall(F,5.6,30.2,0,LT,gl,plain(BLK)); m.wall(F,30.2,W_,0,LT,[(31.6,34.8,1.1,2.9)],cb); [m.window(F,*h,cols=3,transom=2.6,lamp=.7,curtain=0,**K) for h in gl if h[0] != 14]; [m.window(F,*h,cols=3,**K) for h in ((1.2,4.4,1.1,2.9),(31.6,34.8,1.1,2.9))]
    q = recess(m,F,14,17.8,.12,3.7,1.6,BLK,BLK,'#7b8b92',CE); 
    if m.lod < 3: [m.door(q,a,a+1.0,.12,2.5,BL,reveal=.03) for a in (14.8,15.9)]
    for f,l,s in ((right(LX1,LZ),LZ-ZF,0),(left(LX0,ZF),LZ-ZF,0)): h = [(3,6,1.1,2.9)]; m.wall(f,0,l,0,LT,h,cb); m.window(f,*h[0],cols=3,**K)
    flat(m,LX0,LX1,ZF,LZ,LT-.45,LT,'#a9a79f',BLK,w=.3)
    m.fb(F,5.0,31,3.95,4.3,0,2.4,BLK,'Metal',skip='b'); m.poly([F.p(5.05,3.94,.02),F.p(30.95,3.94,.02),F.p(30.95,3.94,2.35),F.p(5.05,3.94,2.35)],CE,up=(0,-1,0)); [m.box(LX0+v-.1,LX0+v+.1,0,3.95,LZ+1.9,LZ+2.1,BLK,'Metal',skip='to') for v in (5.8,13.4,18.4,24.4,30.2)]
    if m.lod < 3: m.fb(F,11.4,20.4,LT+.1,LT+1.35,-.3,-.1,BL,'Metal'); m.fb(F,11.6,20.2,LT+.25,LT+1.2,-.1,-.06,'#e8eaea',skip='b'); m.box(LX0+5,LX0+31,0,.1,LZ,LZ+2.6,'#bdb9b0',skip='bo')
    for x in (-10,2,13): rtu(m,x,LT-.45,15.0,2.8,1.8,1.3)
    # refrigeration plant pad behind
    m.box(-30,-22,0,3.2,ZB-4.2,ZB,'#8d8f8c',skip='fo'); m.fb(rear(-22,ZB-4.2),2.6,5.4,.1,2.6,0,.04,BL,'Metal',skip='b')
    if m.lod < 3: [rtu(m,x,3.2,ZB-2.1,2.4,2.0,1.6) for x in (-28,-24.4)]
if __name__ == '__main__': build_all('Community-Hockey-Arena',model)
