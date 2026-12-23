from more import *
RD = ['#a5583f','#984f38','#b06248','#8f4a35']; BF = ['#b89a63','#ad8f59','#c2a56d','#a38752']; ST,WH,SL,TC,NV = '#d8cbb0','#efece4','#606872','#a4573c','#27385a'
U,X,ZF,ZB,G,F2,EV,RI = 6.0,12.0,4.6,-4.6,.45,3.75,6.9,3.7
def model(m):
    rd,bf = brick(RD,.6,.2,.05),brick(BF,.66,.22,.05,(1,2,None)); A = front(-X,ZF); K = dict(rcol=RD[1],mat='Solid',bar=.07); yr = lambda d: EV+RI*d/4.6+.18
    for i in range(4):
        s = 1 if i%2 else -1; F = front(-X+i*U,ZF); q = (lambda v: v) if i%2 == 0 else (lambda v: U-v)   # doors pair up across alternate party walls
        dc,bc = q(4.95),q(2.35); d = (dc-.72,dc+.72,G,G+2.75); w = (dc-.5,dc+.5,F2+.7,F2+2.5); bh = (bc-1.2,bc+1.2,G,EV-.3)
        m.wall(F,0,U,.45,EV,[d,w,bh],rd); m.wall(F,0,U,0,.45,[bh],brick(RD[2:],.6,.22),d=.04)
        W(m,F,w,WH,sill=ST,lint=ST,**K)
        # porch: panelled door, coloured fanlight and stone surround
        B = recess(m,F,*d,.55,'#7d8f7a','#7d8f7a','#5a2f26','#d9d0bd','#b3674a'); m.door(B,dc-.46,dc+.46,G,G+2.1,NV,reveal=.03,rcol=WH)
        if m.lod < 3:
            m.fq(B,dc-.6,dc+.6,G+2.17,G+2.65,.03,'#c79a4a'); m.fb(B,dc-.7,dc+.7,G+2.09,G+2.18,0,.08,WH,skip='b')
            for u in (d[0]-.11,d[1]+.11): m.fb(F,u-.13,u+.13,G,G+2.75,0,.12,ST,skip='bo'); m.fb(F,u-.18,u+.18,G+2.5,G+2.78,0,.2,ST,skip='b')
            m.fb(F,d[0]-.3,d[1]+.3,G+2.78,G+3.06,0,.24,ST,skip='b')
        x = -X+i*U+dc; m.box(x-.8,x+.8,0,G-.02,ZF,ZF+.75,'#b9b2a2',skip='bo'); m.box(x-.8,x+.8,0,(G-.02)/2,ZF+.75,ZF+1.05,'#b9b2a2',skip='bo')
        if m.lod == 0:   # encaustic tile threshold
            for a in range(8):
                for b in range(4): m.poly([(x-.8+a*.2,G-.012,ZF+b*.185),(x-.6+a*.2,G-.012,ZF+b*.185),(x-.6+a*.2,G-.012,ZF+(b+1)*.185),(x-.8+a*.2,G-.012,ZF+(b+1)*.185)],['#9c4a35','#d9c9a5'][(a+b)%2],up=(0,1,0))
        # two-storey canted bay carrying its own slate spire back into the roof
        dep,w_ = .95,3.0; bay(m,F,bc,w_,dep,G,EV,[(G+.65,G+2.6),(F2+.6,F2+2.5)],rd,WH,ST,None,sill=ST,base=brick(RD[2:],.6,.22))
        c = dep*.75; P = [(bc-w_/2,0),(bc-w_/2+c,dep),(bc+w_/2-c,dep),(bc+w_/2,0)]
        if m.lod < 2:
            for a,b in zip(P,P[1:]):
                a_,b_ = F.p(a[0],0,a[1]),F.p(b[0],0,b[1]); L = math.hypot(b_[0]-a_[0],b_[2]-a_[2]); g = Frame(a_[0],a_[2],(b_[0]-a_[0])/L,(b_[2]-a_[2])/L)
                for y in (G+2.72,F2+.42): m.fb(g,-.01,L+.01,y,y+.16,0,.06,ST,skip='b')
        ap = F.p(bc,EV+2.45,-(2.45-.05)*4.6/RI); T = [F.p(bc+(a-bc)*1.14,EV+.08,e*1.16+(.0 if e else .3)) for a,e in P]
        for a,b in zip(T,T[1:]): slope(m,[a,b,ap,ap],.08,SL,WH,.34)
        if m.lod < 3: [m.beam(t,(ap[0],ap[1]+.02,ap[2]),.12,.1,TC,caps=False) for t in T[1:3]]
        if m.lod < 2: m.cyl(ap[0],ap[2]+.02,ap[1]-.1,ap[1]+.45,.07,TC,n=6,r1=.02)
    for a in (0,1,2):   # gutter brackets
        pass
    if m.lod < 2:
        m.fb(A,0,2*X,EV-.32,EV-.2,0,.07,ST,skip='b')
        if m.lod == 0: [m.fb(A,k*.4+.1,k*.4+.24,EV-.2,EV-.04,0,.12,RD[0],skip='bt') for k in range(int(2*X/.4))]
    # gable flanks in buff stock brick
    for F,s in ((right(X,ZF),1),(left(-X,ZB),-1)):
        V = (lambda z: ZF-z) if s > 0 else (lambda z: z-ZB); hs = [(V(1.9)-.42,V(1.9)+.42,F2+.7,F2+2.4),(V(-1.8)-.42,V(-1.8)+.42,G+.9,G+2.5)]; m.wall(F,0,9.2,.0,EV,hs,bf); [W(m,F,h,WH,sill=ST,lint=RD[0],cols=1,**{**K,'rcol':BF[1]}) for h in hs]; tri(m,F,0,9.2,EV,EV+RI+.12,BF,.17,.0,.05)
    slope(m,[(-X,EV-.1+.08,ZF+.3),(X,EV-.1+.08,ZF+.3),(X,EV+RI+.18,0),(-X,EV+RI+.18,0)],.16,SL,WH); slope(m,[(X,EV-.02,ZB-.3),(-X,EV-.02,ZB-.3),(-X,EV+RI+.18,0),(X,EV+RI+.18,0)],.16,SL,WH)
    if m.lod < 3:
        m.beam((-X,EV+RI+.22,0),(X,EV+RI+.22,0),.2,.12,TC)
        for i in range(5):
            x = -X+i*U; x = x+.14 if i == 0 else x-.14 if i == 4 else x
            for z in (ZF+.32,ZB-.32): m.beam((x,yr(-.3)+.04,z),(x,EV+RI+.3,0),.28,.32,BF[1]); 
    for i in (0,2,4):
        x = -X+i*U; x = x+.55 if i == 0 else x-.55 if i == 4 else x; chimney(m,x,.1,1.05 if i != 2 else 1.5,.75,EV+2.3,EV+RI+1.6,bf,'#c9b27c',3 if i != 2 else 4)
    # rear: paired two-storey outriggers and yard doors
    B = rear(X,ZB); hs,ds = [],[]
    for i in range(4):
        q = (lambda v: v) if i%2 == 0 else (lambda v: U-v); c = i*U+q(1.4); hs += [(c-.55,c+.55,G+.8,G+2.5),(c-.5,c+.5,F2+.7,F2+2.4)]
    m.wall(B,0,2*X,0,EV,hs,bf); [W(m,B,h,WH,sill=ST,lint=RD[0],**{**K,'rcol':BF[1]}) for h in hs]
    for i in (0,1):   # outriggers straddle the party walls
        xc = X-6-12*i+0; a,b = xc-3.1,xc+3.1; z = ZB-4.4; e = 5.7
        for F,L in sides(a,b,z,ZB)[1:]:
            if F.n[1] < -.5: h = [(c-.5,c+.5,y,y+1.6) for c in (1.5,4.7) for y in (G+.9,F2+.35)]; d = []
            else: k = 1.3 if F.n[0] < 0 else L-1.3; h = [(L/2-.45,L/2+.45,F2+.35,F2+1.85)]; d = [(L-1.6,L-.7,G,G+2.1) if F.n[0] < 0 else (.7,1.6,G,G+2.1)]
            m.wall(F,0,L,0,e,h+d,bf); [W(m,F,t,WH,sill=ST,lint=RD[0],**{**K,'rcol':BF[1]}) for t in h]; [m.door(F,*t,'#4d6156',rcol=BF[1]) for t in d]
            if d and m.lod < 3: m.fb(F,d[0][0]-.2,d[0][1]+.2,0,G-.03,0,.7,'#b9b2a2',skip='bo')
        P = rear(b,z); gable(m,P,6.2,4.4,e,e+1.9,SL,WH,.0,.25,.12); tri(m,P,0,6.2,e,e+1.9,BF,.17,.0)
if __name__ == '__main__': build_all('Victorian-Bay-Terrace',model)
