from parts import *
BL = ['#a3a493','#9fa08f','#a7a897','#9c9e8d']; BR = ['#a4614c','#96563f','#ad6c55']; TR,SL,DR,GL = '#747a68','#7f8489','#b5652f','#5c6152'
G,F2,EV,PK = .95,4.05,7.1,11.0; X = 7.6; Z = 8.4; WD = 6.6      # wing depth
def model(m):
    bk = cells(.78,.39,True,lambda R: C(BL[0]) if R is None else C(R.choice(BL)).t(R.uniform(.98,1.02)),(1,2,None)); base = brick(BR,.5,.17,.07); K = dict(rcol=TR,mat='Solid',bar=.07,reveal=.13)
    def win(c,y,w=1.5,h=1.75): return (c-w/2,c+w/2,y+.8,y+.8+h)
    def put(F,hs,cols=2):
        for h in hs:
            W(m,F,h,GL,sill='#b9b8a8',cols=cols,**K)
            if m.lod < 3: m.fb(F,h[0]-.12,h[1]+.12,h[3],h[3]+.2,0,.04,BR[0],skip='b')
    def cellar(F,L,cs):
        hs = [(c-.45,c+.45,.3,.72) for c in cs]; m.wall(F,-.06,L+.06,0,G-.08,hs,base,d=.06); [m.window(F,*h,frame=GL,d=.06,room='#4b463c',curtain=0,lamp=0,depth=.5) for h in hs]
    A = front(-X,Z); u = lambda x: x+X
    # street front: gabled bay left, paired doors under a hipped porch, windows right
    dr = [(u(-.75)-.45,u(-.75)+.45,G,G+2.3),(u(.35)-.45,u(.35)+.45,G,G+2.3)]; f = [win(u(q),y,1.3) for q in (3.0,5.7) for y in (G,F2)]+[win(u(-.2),F2,1.7)]; bh = (u(-5.1)-1.25,u(-5.1)+1.25,G,F2+2.6)
    m.wall(A,0,2*X,G-.08,EV,dr+f+[bh],bk); cellar(A,2*X,(u(3.4),u(5.9))); put(A,f); [m.door(A,*d,DR,rcol=TR) for d in dr]
    bay(m,A,u(-5.1),3.0,.85,G-.08,F2+2.75,[(G+.8,G+2.5),(F2+.8,F2+2.5)],bk,GL,'#8d907f',SL,.55,base=base)
    zp = Z+2.0; m.box(-1.9,1.5,0,G-.04,Z,zp,BR[0],skip='bo'); m.box(-1.95,1.55,G-.06,G,Z,zp+.05,'#b9b8a8',skip='bo'); steps(m,-1.1,.7,G,zp,6,col='#b5b3a6')
    for x in (-1.72,1.32):
        m.box(x-.11,x+.11,G,G+2.4,zp-.25,zp-.03,'#8d907f',skip='to'); m.rail([(x,G,Z),(x,G,zp-.15)],.85,'#8d907f',.15,mat='Solid')
    if m.lod < 2:
        for a,b in ((-1.72,-1.15),(.75,1.32)): m.rail([(a,G,zp-.14),(b,G,zp-.14)],.85,'#8d907f',.15,mat='Solid')
    m.box(-2.0,1.6,G+2.4,G+2.62,Z,zp+.05,'#8d907f',skip='b'); e,t = G+2.66,G+3.35
    slope(m,[(-2.25,e,zp+.3),(1.85,e,zp+.3),(.7,t,Z+.1),(-1.1,t,Z+.1)],.08,SL,TR); slope(m,[(1.85,e,zp+.3),(1.85,e,Z),(.7,t,Z),(.7,t,Z+.1)],.08,SL,TR); slope(m,[(-2.25,e,Z),(-2.25,e,zp+.3),(-1.1,t,Z+.1),(-1.1,t,Z)],.08,SL,TR)
    # side streets: gable-ended wings with two-storey bays, recessed middle
    D = 2*Z
    for F,s in ((right(X,Z),1),(left(-X,-Z),-1)):
        c1,c2 = WD/2,D-WD/2; bs = [c1,c2]; mid = [win(D/2+o,y,1.0) for y in (G,F2) for o in (-1.0,1.0)]; bhs = [(c-1.25,c+1.25,G,F2+2.6) for c in bs]
        m.wall(F,0,D,G-.08,EV,mid+bhs,bk); cellar(F,D,(D/2-1,D/2+1)); put(F,mid,1)
        for c in bs: bay(m,F,c,3.0,.8,G-.08,F2+2.75,[(G+.8,G+2.5),(F2+.8,F2+2.5)],bk,GL,'#8d907f',SL,.55,base=base)
        for c in (c1,c2):
            for q in [(c,)]:
                h = (c-.42,c+.42,EV+.75,EV+2.0); m.poly([F.p(c-WD/2,EV,0),F.p(c+WD/2,EV,0),F.p(c,PK,0)],BL[0])
                if m.lod < 3: m.fb(F,h[0]-.1,h[1]+.1,h[2]-.1,h[3]+.1,0,.04,TR,skip='b'); m.fq(F,*h,.05,'#4b5a63'); m.fq(F,c-.03,c+.03,h[2],h[3],.06,GL); m.fq(F,h[0],h[1],h[3]+.1,h[3]+.28,.045,BR[0])
    B = rear(X,-Z); rh = [win(c,y) for y in (G,F2) for c in (1.6,5.0,10.2,13.6)]; rd = [(7.6-1.15,7.6-.25,G,G+2.25),(7.6+.25,7.6+1.15,G,G+2.25)]
    m.wall(B,0,2*X,G-.08,EV,rh+rd,bk); cellar(B,2*X,(1.6,13.6)); put(B,rh); [m.door(B,*d,'#6b5a45',rcol=TR) for d in rd]; m.box(-1.6,1.6,0,G-.04,-Z-1.3,-Z,'#b5b3a6',skip='o')
    if m.lod < 3:
        for i in range(1,5): m.box(-.9,.9,0,(G-.04)*(1-i/5),-Z-1.3-.28*i,-Z-1.3-.28*(i-1),'#b5b3a6',skip='o')
        m.rail([(-1.5,G-.04,-Z),(-1.5,G-.04,-Z-1.25),(-.9,G-.04,-Z-1.25)],.95,GL,.16); m.rail([(1.5,G-.04,-Z),(1.5,G-.04,-Z-1.25),(.9,G-.04,-Z-1.25)],.95,GL,.16)
    # toothed brick quoins
    if m.lod < 2:
        n = int((EV-G)/.31)
        for F,L in sides(-X,X,-Z,Z):
            for i in range(n):
                w = .42 if i%2 else .26
                for a,b in ((0,w),(L-w,L)): m.fq(F,a,b,G+i*.31,G+(i+1)*.31,.012,C(BR[i%3]))
    # roofs: front and rear wings run across the lot, linked by a flat-topped centre
    F = right(X,Z); gable(m,F,WD,2*X,EV,PK,SL,TR,.4,.4); gable(m,right(X,-Z+WD),WD,2*X,EV,PK,SL,TR,.4,.4)
    zi = Z-WD/2; T = PK-.75; ix = 2.4
    m.poly([(-X+ix,T,-zi),(X-ix,T,-zi),(X-ix,T,zi),(-X+ix,T,zi)],'#8f9190',up=(0,1,0))
    for s in (1,-1):
        q = [(s*(X+.4),EV+.02,zi),(s*(X+.4),EV+.02,-zi),(s*(X-ix),T+.02,-zi),(s*(X-ix),T+.02,zi)]; slope(m,q if s>0 else [q[1],q[0],q[3],q[2]],.15,SL,TR)
        g = F if s>0 else left(-X,-Z); dormer(m,g,Z,1.9,.75,EV+1.05,1.35,.7,lambda d: EV+(T-EV)*(d+.4)/(ix+.4),'#8d907f',SL,TR,GL)
    # left street gable over the bay
    c = u(-5.1); w = 4.4; pk = EV+2.75; g = front(-X,Z); gable(m,g,w,2.6,EV,pk,SL,TR,.4,.3,u0=c-w/2,face=BL[0]) if False else None
    zr = 2.6
    for s in (-1,1):
        q = [(-5.1+s*(w/2+.3),EV-.15,Z+.4),(-5.1+s*(w/2+.3),EV-.15,Z-.1),(-5.1,pk+.2,Z-zr),(-5.1,pk+.2,Z+.4)]; slope(m,q if s>0 else [q[1],q[0],q[3],q[2]],.18,SL,TR)
        if m.lod < 2: m.beam((-5.1+s*(w/2+.3),EV-.3,Z+.42),(-5.1,pk+.03,Z+.42),.06,.24,TR,caps=False)
    m.poly([(-5.1-w/2,EV,Z+.02),(-5.1+w/2,EV,Z+.02),(-5.1,pk,Z+.02)],BL[0])
    if m.lod < 3: m.fb(front(-5.1,Z+.02),-.4,.4,EV+.6,EV+1.7,0,.04,TR,skip='b'); m.fq(front(-5.1,Z+.02),-.3,.3,EV+.7,EV+1.6,.05,'#4b5a63')
    ys = lambda d: EV+(PK-EV)*d/(WD/2)+.18
    for x in (-.6,2.0): dormer(m,A,u(x),1.35,1.0,ys(1.0)+.1,1.25,.65,ys,'#8d907f',SL,TR,GL,1)
    for x,z in ((-6.0,3.2),(5.4,1.6),(-3.2,-2.0),(4.6,-6.6)): chimney(m,x,z,1.0,.7,EV+1.2,PK+1.35,base,'#b9b8a8',3)
if __name__ == '__main__': build_all('Hydrostone-Duplex',model)
