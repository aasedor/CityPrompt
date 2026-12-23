from parts import *
BR = ['#a1664e','#975e48','#a86e56','#915a45']; ST,WH,SL,DR = '#cdbf9f','#efece4','#5c646e','#5a3423'
X,ZF,ZB,G,F2,EV = 6.4,4.8,-4.8,.42,3.5,6.45
def model(m):
    sk = brick(BR,.5,.17,.06); A = front(-X,ZF); u = lambda x: x+X; S = (1,-1); RISE = 3.5; yr = lambda d: EV+RISE*d/4.8+.18
    up,dn,drs = [],[],[]
    for s in S:
        c = [s*q for q in (1.75,4.05,5.15)]; up += [(u(q)-.42,u(q)+.42,F2+.75,F2+2.45) for q in c]; drs.append((u(s*1.75)-.62,u(s*1.75)+.62,G,G+2.55))
    bw = [(u(s*4.5)-1.0,u(s*4.5)+1.0,G,G+2.4) for s in S]
    m.wall(A,0,2*X,.5,EV,up+drs+bw,sk); m.wall(A,0,2*X,0,.5,drs+bw,brick(BR[2:],.6,.2),d=.05)
    for h in up: W(m,A,h,WH,sill=ST,lint=ST,cols=2,rcol=BR[1],bar=.07,mat='Solid')
    for h in drs:
        c = (h[0]+h[1])/2; m.door(A,c-.45,c+.45,G,G+2.15,DR,rcol=BR[1],reveal=.14,trim=None)
        if m.lod < 3:
            for a in ((h[0],c-.45),(c+.45,h[1])): m.fq(A,*a,G,h[3],-.1,'#6a4330'); 
            m.fq(A,h[0],h[1],G+2.15,h[3],-.08,'#7d8f96'); m.fb(A,h[0],h[1],G+2.12,G+2.18,-.1,-.04,WH,skip='blr')
    for s in S:
        bay(m,A,u(s*4.5),2.3,.75,G+.02,G+2.5,[(G+.7,G+2.25)],sk,WH,ST,SL if False else None,sill=ST,base=brick(BR[2:],.6,.2))
        # veranda: slate lean-to on turned white posts above a brick dwarf wall
        a,b = sorted((s*.35,s*6.25)); zo = ZF+1.75; yb,yt = G+2.55,G+3.05
        slope(m,[(a-.12,yb,zo+.2),(b+.12,yb,zo+.2),(b+.02,yt+.18,ZF),(a-.02,yt+.18,ZF)],.09,SL,WH,.36)
        m.box(a,b,yb-.26,yb-.04,zo-.08,zo+.06,WH); 
        for e in (a,b): m.poly([(e,yb-.05,zo),(e,yb-.05,ZF),(e,yt+.05,ZF)],WH,up=(1 if e==b else -1,0,0))
        m.box(a,b,0,G-.02,ZF,zo+.1,'#a98d76',skip='bo'); P = [a+.09,s*2.65,b-.09]
        dw = (min(s*.85,s*2.65),max(s*.85,s*2.65))
        for q in P:
            if m.lod < 3: m.box(q-.055,q+.055,G+.75,yb-.2,zo-.055,zo+.055,WH,skip='to')
            if m.lod < 2:
                m.box(q-.2,q+.2,0,G+.72,zo-.2,zo+.2,BR[0],skip='o'); m.box(q-.24,q+.24,G+.72,G+.8,zo-.24,zo+.24,ST)
                for t in (-1,1):
                    if a < q+t*.5 < b: m.beam((q+t*.05,yb-.75,zo),(q+t*.5,yb-.24,zo),.05,.07,WH,caps=False)
        for g0,g1 in ((a+.1,dw[0]),(dw[1],b-.1)):
            if g1-g0 > .3:
                m.box(g0,g1,0,G+.18,zo-.11,zo+.11,BR[1],skip='o'); m.rail([(g0,G+.1,zo),(g1,G+.1,zo)],.62,WH,.14,mat='Solid')
        for e in ((b if s>0 else a),): m.rail([(e-s*.09,G+.02,ZF),(e-s*.09,G+.02,zo)],.72,WH,.14,mat='Solid')
        steps(m,dw[0]+.12,dw[1]-.12,G,zo+.1,3,col='#b7ada0')
        dormer(m,A,u(s*3.2),1.55,1.5,yr(1.5)+.1,1.35,.75,yr,'#59616a',SL,WH,WH)
    # corbelled brick eaves course and gutter
    for F,L in sides(-X,X,ZB,ZF):
        if m.lod < 2:
            m.fb(F,0,L,EV-.3,EV-.2,0,.06,BR[3],skip='b')
            if m.lod == 0:
                n = int(L/.34)
                for i in range(n): m.fb(F,(i+.25)*L/n,(i+.62)*L/n,EV-.2,EV-.06,0,.1,BR[0],skip='bt')
    for F,s in ((right(X,ZF),1),(left(-X,ZB),-1)):
        U = lambda z: ZF-z if s>0 else z-ZB; h = [(U(-1.2)-.42,U(-1.2)+.42,F2+.75,F2+2.45),(U(-2.8)-.42,U(-2.8)+.42,G+.9,G+2.4)]
        m.wall(F,0,9.6,.5,EV,h,sk); m.wall(F,-.05,9.65,0,.5,[],brick(BR[2:],.6,.2),d=.05); [W(m,F,q,WH,sill=ST,lint=ST,cols=1,rcol=BR[1],mat='Solid') for q in h]
    B = rear(X,ZB); h = [(c-.5,c+.5,F2+.75,F2+2.4) for c in (1.2,5.2,7.6,11.6)]+[(c-.75,c+.75,G+.75,G+2.4) for c in (4.9,7.9)]
    m.wall(B,0,2*X,.5,EV,h,sk); m.wall(B,0,2*X,0,.5,[],brick(BR[2:],.6,.2),d=.05); [W(m,B,q,WH,sill=ST,lint=ST,rcol=BR[1],mat='Solid') for q in h]
    for s in S:   # single-storey sculleries
        a,b = sorted((s*2.9,s*6.4)); z = ZB-3.2; e = G+2.55
        for F,L in sides(a,b,z,ZB)[1:]:
            q = [(L/2-.45,L/2+.45,G,G+2.15)] if F.n[1] < -.5 else [(L/2-.5,L/2+.5,G+.9,G+2.1)]
            m.wall(F,0,L,0,e,q,sk); [(m.door(F,*k,'#49606a',rcol=BR[1]) if k[2]==G else W(m,F,k,WH,sill=ST,rcol=BR[1],mat='Solid')) for k in q]
        slope(m,[(b+.15,e+.05,z-.2),(a-.15,e+.05,z-.2),(a-.15,e+1.25,ZB),(b+.15,e+1.25,ZB)],.1,SL,WH)
        for x in (a,b): m.poly([(x,e,z),(x,e,ZB),(x,e+1.15,ZB)],BR[0],up=(1 if x==b else -1,0,0))
        xc = (a+b)/2; m.box(xc-.7,xc+.7,0,G-.03,z-.9,z,'#b7ada0',skip='o')
    hip(m,-X,X,ZB,ZF,EV,RISE,.35,SL,WH,run=3.4)
    # raised party wall in line with the ridge stack, terracotta ridge tiles
    if m.lod < 3:
        for z0,z1 in ((ZF+.3,0),(ZB-.3,0)): m.beam((0,yr(-.3)+.05,z0),(0,EV+RISE+.24,z1),.3,.3,BR[1])
        m.beam((-X+3.4,EV+RISE+.2,0),(X-3.4,EV+RISE+.2,0),.2,.1,'#a5614a')
        for s in S:
            for z in (ZF+.3,ZB-.3): m.beam((s*(X+.33),EV+.02,z),(s*(X-3.4),EV+RISE+.2,0),.18,.09,'#a5614a')
    chimney(m,0,-.2,1.25,.75,EV+2.4,EV+RISE+1.45,sk,BR[2],4)
    if m.lod < 2:
        for x in (-X-.08,0,X+.08): m.cyl(x,ZF+.1,G if x else 2.9,EV-.1,.05,'#33373a','Metal',6,cap=False)
if __name__ == '__main__': build_all('Edwardian-Semi',model)
