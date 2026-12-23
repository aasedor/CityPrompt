from more import *
RD = ['#a04a36','#944330','#ab543f','#8c3e2c']; BS,CO,WH,IR = '#8a5a48','#2a322f','#e6e0d2','#22262a'; X,ZF,ZB = 8.6,6.8,-6.8; H = (4.3,7.5,10.7); PT = 14.2; RF = 13.6
def model(m):
    bk = brick(RD,.62,.2,.05,(1,2,None)); K = dict(rcol=RD[1],mat='Solid',bar=.07,reveal=.14)
    def put(F,hs): [W(m,F,h,WH,sill=BS,cols=1,**K) for h in hs]; [m.fb(F,h[0]-.14,h[1]+.14,h[3],h[3]+.26,0,.06,BS,skip='b') for h in hs if m.lod < 3]
    def cornice(F,L):
        m.fb(F,-.1,L+.1,PT-.95,PT-.75,0,.14,CO,skip='b'); m.fb(F,-.55,L+.55,PT-.18,PT+.08,-.3,.62,CO); m.fb(F,-.35,L+.35,PT-.3,PT-.18,0,.45,CO,skip='bt'); m.fq(F,0,L,PT-.75,PT-.2,.05,C(CO).t(1.25))
        if m.lod < 2:
            n = int(L/(.75*(1+m.lod)))
            for i in range(n+1): u = .1+(L-.2)*i/n; m.fb(F,u-.08,u+.08,PT-.8,PT-.3,0,.36,CO,skip='bt')
    def escape(F,c,w=2.6):
        """Iron fire escape: platforms, guards and alternating ship ladders."""
        dp = 1.05; a,b = c-w/2,c+w/2
        for i,y in enumerate(H):
            y -= .0; m.fb(F,a,b,y-.09,y-.02,.05,dp,IR,'Metal',skip='b'); m.rail([F.p(a,y,.05),F.p(a,y,dp),F.p(b,y,dp),F.p(b,y,.05)],.95,IR,.14)
            if m.lod < 2: [m.beam(F.p(u,y-.75,.02),F.p(u,y-.08,dp-.1),.05,.05,IR,'Metal',False) for u in (a+.1,b-.1)]
            if i and m.lod < 3:
                s = 1 if i%2 else -1; p,q = (F.p(c+s*.95,y-.05,.72),F.p(c-s*.95,H[i-1],.72)); n = [11,6,0][m.lod]
                for t in (-.24,.24): m.beam(F.p(c+s*.95,y-.05,.72+t),F.p(c-s*.95,H[i-1],.72+t),.04,.14,IR,'Metal',False)
                for j in range(1,n): u = c+s*.95-s*1.9*j/n; m.fb(F,u-.11,u+.11,y-.05-(y-H[i-1])*j/n-.02,y-.05-(y-H[i-1])*j/n+.01,.5,.94,IR,'Metal',skip='lrb')
            if m.lod < 2: m.fb(F,a+.3,b-.3,y+.0,y+.2,dp-.28,dp-.05,'#6d4a34',skip='o'); [m.shrub(*F.p(a+.5+(w-1)*j/2,y+.28,dp-.16),.18,['#7f9a55','#b0506a','#6d8a4a','#c97a4a'],.17) for j in range(3)]
    A = front(-X,ZF); L = 2*X; cs = [1.25,3.35,5.45,7.55,9.65,11.75,13.85,15.95]; hs = [(c-.5,c+.5,y+.7,y+2.55) for y in H for c in cs]
    ent = (6.9,8.3,.12,3.0); sh = [(9.0,12.9,.12,3.25),(13.15,16.95,.12,3.25)]
    m.wall(A,0,8.6,0,3.75,[ent],bk); m.wall(A,8.6,L,0,3.75,sh,plain('#202723')); m.wall(A,0,L,3.75,PT,hs,bk); put(A,hs)
    if m.lod < 3: m.fb(A,.5,5.9,.7,3.1,0,.03,RD[1],skip='b'); m.fb(A,0,L,3.75,3.95,0,.09,BS,skip='b')
    # brownstone entrance
    B = recess(m,A,*ent,.5,BS,BS,'#4a2c20',BS); m.door(B,7.1,8.1,.12,2.3,'#4d2d1f',reveal=.03,rcol=BS)
    if m.lod < 3: m.fq(B,7.1,8.1,2.38,2.9,.03,'#d9b878'); [m.fb(A,a,b,.0,3.05,0,.14,BS,skip='b') for a,b in ((6.5,6.9),(8.3,8.7))]; m.fb(A,6.4,8.8,3.05,3.35,0,.26,BS,skip='b')
    # café shopfront turns the corner under a black sign band and cream awnings
    R = right(X,ZF); D = ZF-ZB; sr = [(.35,3.9,.12,3.25)]; rh = [(c-.5,c+.5,y+.7,y+2.55) for y in H for c in (1.4,3.9,6.8,9.7,12.2)]; rd = (8.2,9.2,.12,2.4); r1 = [(5.6,6.8,1.3,2.9),(10.6,11.8,1.3,2.9)]
    m.wall(R,0,4.3,0,3.75,sr,plain('#202723')); m.wall(R,4.3,D,0,3.75,[rd]+r1,bk); m.wall(R,0,D,3.75,PT,rh,bk); put(R,rh+r1); m.door(R,*rd,'#4d2d1f',rcol=BS)
    for F,q in ((A,sh),(R,sr)):
        for h in q: m.window(F,*h,frame='#202723',cols=3,transom=2.5,kick=.55,reveal=.12,rcol='#202723',room='#a87b4a',lamp=1,curtain=0,depth=2.2)
    for F,a,b in ((A,8.7,L+.1),(R,-.1,4.3)):
        if m.lod < 3: m.fb(F,a,b,3.28,3.95,0,.16,'#1c211f',skip='b'); m.fb(F,a+.1,b-.1,3.36,3.87,.16,.18,'#39423d',skip='b')
        p = F.p; a,b = a+.15,b-.15; m.poly([p(a,3.2,.17),p(b,3.2,.17),p(b,2.72,1.25),p(a,2.72,1.25)],'#ddd6c6',up=(0,1,0))
        if m.lod < 3: m.poly([p(a,2.72,1.25),p(b,2.72,1.25),p(b,2.5,1.25),p(a,2.5,1.25)],'#cfc7b5',up=(F.n[0],0,F.n[1])); 
        if m.lod < 2: [m.poly([p(u,3.2,.17),p(u,2.72,.17),p(u,2.72,1.25)],'#cfc7b5',up=(F.u[0]*s,0,F.u[1]*s)) for u,s in ((a,-1),(b,1))]
    escape(A,10.7); escape(R,5.35)
    for F in (rear(X,ZB),left(-X,ZB)):
        l = L if F.n[1] < -.5 else D; hs = [(c-.5,c+.5,y+.7,y+2.55) for y in H for c in ((1.6,4.4,8.6,12.8,15.6) if l == L else (2.0,5.2,8.4,11.6))]; d = [(8.1,9.1,.12,2.4)] if l == L else []
        m.wall(F,0,l,0,PT,hs+d,bk); put(F,hs); [m.door(F,*q,'#49555a',glass=False,rcol=RD[1]) for q in d]
    for F,l in ((A,L),(R,D),(left(-X,ZB),D)): cornice(F,l)
    # roof with light well, skylights, stair bulkhead and stacks
    wx0,wx1,wz0,wz1 = .8,4.0,-4.4,-1.2; hole = (wx0,wx1,wz0,wz1) if m.lod < 3 else None; flat(m,-X,X,ZB,ZF,RF,PT,'#8d877c','#4a4742',hole)
    if hole:
        for F,l in ((rear(wx1,wz1),wx1-wx0),(front(wx0,wz0),wx1-wx0),(left(wx1,wz0),wz1-wz0),(right(wx0,wz1),wz1-wz0)):
            h = [(l/2-.45,l/2+.45,y+.8,y+2.4) for y in H]; m.wall(F,0,l,3.6,RF,h,brick(['#b9a68c','#ae9b81'],.5,.17,.05,(2,None,None))); [m.window(F,*q,frame=WH,cols=1,transom=(q[2]+q[3])/2,reveal=.08,depth=.5,mat='Solid',lamp=0) for q in h]
            m.fb(F,-.15,l+.15,RF,RF+.55,-.18,0,RD[0])
        m.poly([(wx0,3.6,wz0),(wx1,3.6,wz0),(wx1,3.6,wz1),(wx0,3.6,wz1)],'#77736a',up=(0,1,0))
    for x,z in ((-5.6,2.6),(3.2,3.2),(6.4,-2.6),(-5.8,-3.4)):
        m.box(x-.7,x+.7,RF,RF+.35,z-.7,z+.7,'#6f736f','Metal',skip='o')
        for s,t in ((1,0),(-1,0),(0,1),(0,-1)): m.poly([(x+(s-t)*.7 if s else x-.7,RF+.35,z+(-.7 if s else t*.7)),(x+s*.7 if s else x+.7,RF+.35,z+(.7 if s else t*.7)),(x,RF+.95,z)],'#a9bcc2' if s >= 0 and t >= 0 else '#8fa3aa',up=(s,.6,t))
    T = RF+2.4
    for F,l in sides(-2.6,0,-4.0,-1.0): m.wall(F,0,l,RF,T,[(.8,1.7,RF+.1,RF+2.1)] if F.n[1] > .5 else [],bk); 
    m.door(front(-2.6,-1.0),.8,1.7,RF+.1,RF+2.1,'#49555a',glass=False,reveal=.08); m.box(-2.7,.1,T,T+.12,-4.1,-.9,'#7a756c')
    for x,z in ((.3,-5.2),(-7.2,-5.8),(7.4,4.4)): chimney(m,x,z,1.1,.7,RF,RF+1.7,bk,'#b3a58f',2)
if __name__ == '__main__': build_all('Corner-Cafe-Walkup',model)
