from more import *
MR,CR,RF,DR = '#7a2f31','#e6d9b8','#77757a','#6d2a2c'; X,ZF,ZB,G,EV,PK = 7.6,5.2,-5.2,.5,9.5,12.3; FL = (.5,3.55,6.55)
def model(m):
    cl = lap(MR,.16); K = dict(rcol=CR,mat='Solid',bar=.07,reveal=.09); ST = '#bdb7aa'
    def put(F,hs):
        for h in hs:
            W(m,F,h,'#4a3a34',trim=CR,tw=.13,cols=2,**K)
            if m.lod < 2: m.fb(F,h[0]-.2,h[1]+.2,h[3]+.13,h[3]+.24,0,.11,CR,skip='b'); m.fb(F,h[0]-.17,h[1]+.17,h[2]-.2,h[2]-.12,0,.1,CR,skip='b')
    def body(F,L,hs,ds=()):
        m.wall(F,0,L,G,EV,list(hs)+list(ds),cl); m.fb(F,-.03,L+.03,0,G+.12,0,.05,CR,skip='b') if not ds else [m.fb(F,a,b,0,G+.12,0,.05,CR,skip='b') for a,b in ((-.03,ds[0][0]),(ds[0][1],L+.03))]
        if ds: m.fq(F,ds[0][0],ds[0][1],0,G,.0,CR)
        if m.lod < 3: [m.fb(F,a,b,G+.12,EV,0,.06,CR,skip='b') for a,b in ((-.06,.2),(L-.2,L+.06))]
        put(F,hs)
    A = front(-X,ZF); cs = [1.7,4.65,7.6,10.55,13.5]; d = (7.1,8.1,G,G+2.35)
    body(A,2*X,[(c-.52,c+.52,y+.75,y+2.5) for y in FL for c in cs if not (y == G and c == 7.6)],[d])
    m.door(A,*d,DR,glass=False,reveal=.22,rcol=CR,light=.0)
    if m.lod < 3:   # classical door case
        for u in (d[0]-.2,d[1]+.2): m.fb(A,u-.17,u+.17,G-.1,G+2.6,0,.2,CR,skip='b')
        m.fb(A,d[0]-.45,d[1]+.45,G+2.6,G+2.92,0,.26,CR,skip='b'); m.fb(A,d[0]-.55,d[1]+.55,G+2.92,G+3.02,0,.38,CR,skip='b'); m.fq(A,d[0],d[1],G+2.35,G+2.6,.02,CR)
    m.box(-1.0,1.0,0,G-.02,ZF+.02,ZF+.65,ST,skip='bo'); m.box(-1.0,1.0,0,(G-.02)/2,ZF+.65,ZF+.95,ST,skip='bo')
    if m.lod < 2: [m.box(q-.06,q+.06,G+1.95,G+2.2,ZF+.05,ZF+.18,'#ffe2b0','Light') for q in (-1.35,1.35)]
    D = ZF-ZB
    for F in (right(X,ZF),left(-X,ZB)): body(F,D,[(c-.5,c+.5,y+.75,y+2.5) for y in FL for c in (2.2,8.2)]); tri(m,F,0,D,EV,PK,[MR],.16,.022,.03)
    # rear with the gabled stair wing on the east half
    wx0,wx1,wz = 1.6,X-.4,ZB-3.6; B = rear(X,ZB); body(B,2*X,[(c-.5,c+.5,y+.75,y+2.5) for y in FL for c in (8.0,10.8,13.6)])
    for F,L in sides(wx0,wx1,wz,ZB)[1:]:
        r = F.n[1] < -.5; hs = [(c-.45,c+.45,y+.75,y+2.4) for y in FL for c in ((1.4,4.2) if r else (L/2,)) if not (r and y == G and c == 1.4)]; body(F,L,hs,[(.9,1.9,G,G+2.2)] if r else ())
        if r: m.door(F,.9,1.9,G,G+2.2,DR,reveal=.1,rcol=CR); m.fb(F,.6,2.2,0,G-.03,0,1.0,ST,skip='bo'); m.fb(F,.6,2.2,0,G/2,1.0,1.3,ST,skip='bo')
    P = rear(wx1,wz); wl = wx1-wx0; gable(m,P,wl,ZB-wz+4.0,EV,EV+1.75,RF,CR,.25,.3,.14,course=.3); tri(m,P,0,wl,EV,EV+1.75,[MR],.16,.022,.03)
    # main roof with boxed eaves and raking cornice
    o,q = .42,.35; k = (PK-EV)/(D/2); e = EV-k*o+.2; p = PK+.2
    slope(m,[(-X-q,e,ZF+o),(X+q,e,ZF+o),(X+q,p,0),(-X-q,p,0)],.16,RF,CR,.3); slope(m,[(X+q,e,ZB-o),(-X-q,e,ZB-o),(-X-q,p,0),(X+q,p,0)],.16,RF,CR,.3)
    if m.lod < 3:
        for F,L in ((A,2*X),(B,2*X)): m.fb(F,-.05,L+.05,EV-.42,EV-.02,0,.16,CR,skip='b')
        for x in (-X-q+.03,X+q-.03): [m.beam((x,e-.14,z),(x,p-.14,0),.08,.3,CR,caps=False) for z in (ZF+o,ZB-o)]
    chimney(m,-4.6,-1.2,.8,.7,PK-1.2,PK+1.1,brick(['#93503d','#87462f','#9f5c48'],.5,.17,.07),'#b9b2a2',2)
if __name__ == '__main__': build_all('Halifax-Clapboard-Walkup',model)
