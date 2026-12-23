from parts import *
SG,CR,RU,SH,RF,GN = '#8fa189','#f0eadb','#9a4632','#6f8069','#5f5a55','#3e4d42'; BR = ['#9a5b45','#8c503c','#a5664f']
X,ZF,ZB,G,F2,EV,PK = 4.5,5.2,-7.6,.75,3.95,6.95,10.5
def model(m):
    cl = lap(SG,.15); base = brick(BR,.5,.17,.07); A = front(-X,ZF); u = lambda x: x+X; K = dict(rcol=CR,mat='Solid',bar=.07,reveal=.1)
    def put(F,hs,cols=1): [W(m,F,h,CR,trim=CR,cols=cols if h[1]-h[0]<1.5 else 3,tw=.12,**K) for h in hs]
    d1,d2 = (u(-3.3)-.47,u(-3.3)+.47,G,G+2.2),(u(-1.9)-.47,u(-1.9)+.47,G,G+2.2); g = [(u(1.9)-1.3,u(1.9)+1.3,G+.65,G+2.3)]; d3 = (u(-2.4)-.47,u(-2.4)+.47,F2,F2+2.15); h2 = [(u(1.9)-1.1,u(1.9)+1.1,F2+.65,F2+2.25)]
    m.wall(A,0,9,G-.06,EV,[d1,d2,d3]+g+h2,cl); m.wall(A,-.05,9.05,0,G-.06,[],base,d=.05); put(A,g+h2)
    for d,c in ((d1,RU),(d2,GN),(d3,GN)):
        m.door(A,*d,c,rcol=CR,reveal=.08)
        if m.lod < 2: [m.fb(A,*q,0,.04,CR,skip='b') for q in ((d[0]-.12,d[0],d[2],d[3]+.12),(d[1],d[1]+.12,d[2],d[3]+.12),(d[0],d[1],d[3],d[3]+.12))]
    # full-width stacked verandas
    z1 = ZF+2.3; P = [-4.3,-1.0,1.6,4.3]
    m.box(-X,X,G-.16,G-.02,ZF,z1,'#a08a6c',skip='b'); m.box(-X,X,F2-.3,F2-.04,ZF,z1+.05,CR,skip='b'); m.poly([(-X,F2-.03,ZF),(X,F2-.03,ZF),(X,F2-.03,z1),(-X,F2-.03,z1)],'#a08a6c',up=(0,1,0)); m.poly([(-X,F2-.31,ZF),(X,F2-.31,ZF),(X,F2-.31,z1),(-X,F2-.31,z1)],'#a9c0c4',up=(0,-1,0))
    T = F2+2.55; m.box(-X,X,T,T+.26,z1-.14,z1+.05,CR); m.poly([(-X,T+.1,ZF),(X,T+.1,ZF),(X,T+.1,z1),(-X,T+.1,z1)],'#a9c0c4',up=(0,-1,0))
    slope(m,[(-X-.3,T+.3,z1+.3),(X+.3,T+.3,z1+.3),(X+.3,EV+.42,ZF),(-X-.3,EV+.42,ZF)],.1,RF,CR,.36)
    for e in (-X,X): m.poly([(e,T+.2,z1),(e,T+.2,ZF),(e,EV+.3,ZF)],CR,up=(e,0,0))
    if m.lod < 3:
        for x in P:
            for a,b in ((G,F2-.3),(F2,T)):
                m.box(x-.12,x+.12,a,a+.95,z1-.24,z1,CR,skip='o'); m.box(x-.08,x+.08,a+.95,b,z1-.2,z1-.04,CR,skip='to')
                if m.lod < 2: m.box(x-.14,x+.14,b-.12,b,z1-.26,z1+.02,CR); [m.beam((x+s*.08,b-.55,z1-.12),(x+s*.5,b-.05,z1-.12),.05,.06,CR,caps=False) for s in (-1,1) if abs(x+s*.5) < X]
        for a,b in ((-1.0,1.6),(1.6,4.3)): m.rail([(a,G,z1-.12),(b,G,z1-.12)],.9,CR,.14,mat='Solid')
        for a,b in zip(P,P[1:]): m.rail([(a,F2,z1-.12),(b,F2,z1-.12)],.95,CR,.14,mat='Solid')
        for x in (-4.3,4.3): m.rail([(x,G,ZF),(x,G,z1-.12)],.9,CR,.14,mat='Solid'); m.rail([(x,F2,ZF),(x,F2,z1-.12)],.95,CR,.14,mat='Solid')
        if m.lod < 2:   # lattice skirt
            for a,b in zip(P,P[1:]): m.box(a+.15,b-.15,.08,G-.18,z1-.14,z1-.1,'#7c8a76',skip='b')
            for x in P: m.box(x-.2,x+.2,0,G-.16,z1-.3,z1+.05,BR[0],skip='o')
            for y in (G,F2): m.box(-.1,.1,(F2-.42 if y==G else T+.02),(F2-.31 if y==G else T+.09),ZF+1.0,ZF+1.2,'#ffe2b0','Light',skip='t')
    steps(m,-4.0,-1.3,G-.02,z1,5,col='#a7a196')
    if m.lod < 2: [m.rail([(x,G,z1),(x,.15,z1+1.16)],.88,CR,.14,mat='Solid') for x in (-4.0,-1.3)]
    # sides
    D = ZF-ZB
    for F,s in ((right(X,ZF),1),(left(-X,ZB),-1)):
        V = (lambda q: q) if s>0 else (lambda q: D-q); hs = [(V(q)-.45,V(q)+.45,y+.8,y+2.3) for y in (G,F2) for q in ((2.2,5.2,10.6) if s>0 else (2.0,8.0,11.2))]
        m.wall(F,0,D,G-.06,EV,hs,cl); m.wall(F,-.05,D+.05,0,G-.06,[],base,d=.05); put(F,hs)
        if m.lod < 2: [m.fb(F,a,b,G,EV,0,.05,CR,skip='b') for a,b in ((0,.13),(D-.13,D))]; m.fb(F,0,D,F2-.2,F2-.02,0,.05,CR,skip='b')
    # rear with the upper home's second stair
    B = rear(X,ZB); hs = [(1.1,2.5,G+.9,G+2.2),(1.1,2.5,F2+.8,F2+2.2),(6.9,7.9,F2+.8,F2+2.2)]; d = [(4.1,5.05,G,G+2.15),(4.1,5.05,F2,F2+2.15)]
    m.wall(B,0,9,G-.06,EV,hs+d,cl); m.wall(B,-.05,9.05,0,G-.06,[],base,d=.05); put(B,hs,2); [m.door(B,*q,GN,rcol=CR,reveal=.08) for q in d]
    m.fb(B,3.5,5.6,G-.16,G-.02,0,1.5,'#a08a6c',skip='b'); m.fb(B,3.5,5.6,F2-.18,F2-.03,0,1.35,'#a08a6c',skip='b')
    a,b = B.p(5.6,0,.75),B.p(9.6,0,.75); stair(m,[(a[0],a[2]),(b[0],b[2])],F2-.03,0,1.0,CR,'#a08a6c')
    if m.lod < 3:
        m.rail([B.p(3.5,F2,0),B.p(3.5,F2,1.3),B.p(5.6,F2,1.3)],.95,CR,.14,mat='Solid'); [m.fb(B,q-.06,q+.06,0,F2-.18,1.2,1.32,CR,skip='to') for q in (3.56,5.54)]
        for i in range(1,5): m.fb(B,3.7,4.9,0,(G-.02)*(1-i/5),1.5+.28*(i-1),1.5+.28*i,'#a7a196',skip='bo')
    # shingled street gable with a Palladian attic window
    gable(m,A,9,D,EV,PK,RF,CR,.45,.4,back=SG,face=SH)
    if m.lod < 3:
        k = (PK-EV)/4.5; c = 4.5
        if m.lod < 2:
            R = random.Random(3); st = .22*(m.lod+1); y = EV
            while y < PK-.15:
                h = (PK-y)/k; n = max(1,int(2*h/(.45*(m.lod+1)))); t = min(PK,y+st); h2_ = (PK-t)/k
                for i in range(n): a,b = i/n,(i+1)/n; m.poly([A.p(c-h+2*h*a,y,.03),A.p(c-h+2*h*b,y,.03),A.p(c-h2_+2*h2_*b,t,.012),A.p(c-h2_+2*h2_*a,t,.012)],C(SH).t(R.uniform(.86,1.1)))
                y = t
        for a,b,t in ((c-.5,c+.5,EV+2.05),(c-1.25,c-.62,EV+1.55),(c+.62,c+1.25,EV+1.55)): m.fb(A,a-.09,b+.09,EV+.62,t+.12,0,.07,CR,skip='b'); m.fq(A,a,b,EV+.72,t,.085,'#4d5d64'); m.fq(A,a,b,(EV+.72+t)/2-.025,(EV+.72+t)/2+.025,.095,CR)
    chimney(m,2.6,-2.5,.8,.8,EV+1.2,PK+.75,base,'#c2b9a6',1)
if __name__ == '__main__': build_all('Double-Porch-Duplex',model)
