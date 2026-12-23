from parts import *
WH,GRY,BLK,CED,MET,RF,TR = '#ecebe6','#8a9390','#202326','#b98552','#34383c','#4a4d50','#f4f2ec'; STN = ['#9c978d','#8c877e','#aaa59a','#7f7a72']
G,F2,EV,PK = .62,3.78,6.85,10.35; w = 6.4
def unit(m, s, zf, col):
    """One home; s=+1 right, -1 left. Mirrored plan, staggered street walls."""
    x0 = 0 if s>0 else -w; zb = -7.2; F = front(x0,zf); D = zf-zb; bb = batten(col,.42,.05,.03); stn = cells(.55,.24,True,lambda R: C(STN[0]) if R is None else C(R.choice(STN)).t(R.uniform(.92,1.06)),(1,2,None)); U = lambda q: q if s>0 else w-q; hw = lambda c,h,y,t: (U(c)-h,U(c)+h,y,t); K = dict(frame=BLK,room='#b5986d',rcol=TR)
    d = hw(1.45,.5,G,G+2.35); sl = hw(2.25,.18,G,G+2.35); g = hw(4.55,1.15,G+.55,G+2.45); up = [hw(1.7,.6,F2+.75,F2+2.4),hw(4.4,1.05,F2+.55,F2+2.4)]
    m.wall(F,0,w,1.15,EV,[d,sl,g]+up,bb); m.wall(F,0,w,0,1.15,[d,sl]+([g] if False else []),stn,d=.07)
    m.door(F,*d,CED if col==WH else '#a63f2c',glass=False,rcol=TR,reveal=.15); m.window(F,*sl,cols=1,rows=3,lamp=1,curtain=0,**K); m.window(F,*g,cols=3,trim=TR,tw=.11,lamp=.7,curtain=.2,**K); [m.window(F,*h,cols=2 if h[1]-h[0]<1.5 else 3,trim=TR,tw=.11,**K) for h in up]
    # gable face with cedar shingle panel and round-headed vent
    gable(m,F,w,D,EV,PK,RF,TR,.45,.0,face=col,back=col,course=.38)
    if m.lod < 3:
        c = w/2; y = EV+1.1; k = (PK-EV)/(w/2); hb = (PK-y)/k; m.poly([F.p(c-hb+.12,y,.035),F.p(c+hb-.12,y,.035),F.p(c,PK-.12,.035)],CED); m.fb(F,c-hb,c+hb,y-.12,y+.06,0,.08,TR,skip='b')
        if m.lod < 2:
            for i in range(1,8):
                yy = y+(PK-y)*i/8.5; h_ = (PK-yy)/k-.12
                if h_ > .05: m.fb(F,c-h_,c+h_,yy-.02,yy+.02,.035,.06,C(CED).t(.78),skip='blr')
            m.fb(F,c-.28,c+.28,y+.45,y+1.25,.04,.1,BLK,skip='b')
        n = int(w/.42)
        for i in range(1,n):
            u_ = i*.42; t = min(EV+min(u_,w-u_)*k,y-.12)
            if m.lod == 0 and t > EV+.05: m.fb(F,u_-.025,u_+.025,EV,t,0,.03,C(col).t(1.06),skip='bto')
        m.fb(F,0,w,F2-.12,F2+.1,0,.05,TR,skip='b')
    # porch with standing seam roof on timber posts
    a,b = sorted((U(.25),U(6.15))); z = 1.9; p = F.p; yb,yt = G+2.75,G+3.4
    m.fb(F,a,b,0,G-.03,0,z,'#b3afa6',skip='bo'); 
    m.poly([p(a-.15,yb,z+.2),p(b+.15,yb,z+.2),p(b+.15,yt,.02),p(a-.15,yt,.02)],MET,'Metal',up=(0,1,0)); m.poly([p(a-.15,yb-.1,z+.2),p(b+.15,yb-.1,z+.2),p(b+.15,yt-.1,.02),p(a-.15,yt-.1,.02)],CED,up=(0,-1,0)); m.fb(F,a-.15,b+.15,yb-.12,yb+.01,z+.17,z+.22,TR,skip='b')
    for e in (a-.15,b+.15): m.poly([p(e,yb-.1,z+.2),p(e,yb,z+.2),p(e,yt,.02),p(e,yt-.1,.02)],TR)
    if m.lod < 2:
        for i in range(15): q = a+(b-a)*i/14; m.beam(p(q,yb+.02,z+.18),p(q,yt+.02,.03),.03,.05,C(MET).t(1.2),'Metal',False)
        for q in (U(.75),U(5.2)): m.fb(F,q-.1,q+.1,yb-.05,yb+.0,.8,1.0,'#ffe2b0','Light',skip='t')
    if m.lod < 3:
        m.fb(F,a,b,yb-.32,yb-.1,z-.16,z,CED); P = [U(.38),U(2.75),U(6.02)]
        for q in P: m.fb(F,q-.1,q+.1,G,yb-.3,z-.2,z,CED,skip='to'); m.fb(F,q-.17,q+.17,G-.03,G+.55,z-.27,z+.07,STN[0],skip='o') if m.lod < 2 else None
        r = sorted((U(2.75),U(6.02))); m.rail([p(r[0],G,z-.1),p(r[1],G,z-.1)],.9,BLK,.13); q = U(6.02); m.rail([p(q,G,z-.1),p(q,G,0)],.9,BLK,.13)
    c = sorted((U(.7),U(2.45))); n = 4
    for i in range(1,n): m.fb(F,c[0],c[1],0,G*(1-i/n),z+.29*(i-1),z+.29*i,'#bab6ad',skip='bo')
    # outer side, rear, exposed strip of party wall
    S = right(w,zf) if s>0 else left(-w,zb); V = (lambda q: q) if s>0 else (lambda q: D-q); hs = [(V(q)-.35,V(q)+.35,y+1.0,y+2.3) for q,y in ((3.5,F2),(8.5,F2),(6.2,G),(11.5,F2))]
    m.wall(S,0,D,1.15,EV,hs,bb); m.wall(S,-.07,D+.07,0,1.15,[],stn,d=.07); [m.window(S,*h,cols=1,trim=TR,tw=.09,**K) for h in hs]
    B = rear(x0+w,zb); T = lambda q: w-U(q); pd = (T(3.9)-1.5,T(3.9)+1.5,G,G+2.35); bh = [(T(1.7)-.6,T(1.7)+.6,F2+.8,F2+2.3),(T(4.5)-.9,T(4.5)+.9,F2+.8,F2+2.3),(T(1.2)-.5,T(1.2)+.5,G+1.0,G+2.3)]
    m.wall(B,0,w,1.15,EV,[pd]+bh,bb); m.wall(B,0,w,0,1.15,[pd],stn,d=.07); [m.window(B,*h,cols=3 if h is pd else 2,trim=TR,tw=.09,lamp=.4,**K) for h in [pd]+bh]
    a,b = sorted((T(1.9),T(5.9))); m.fb(B,a,b,G-.2,G-.04,.07,2.7,'#9a7a56'); 
    if m.lod < 3: [m.fb(B,q-.07,q+.07,0,G-.2,2.4,2.54,'#7d6246',skip='to') for q in (a+.1,b-.1)]; m.fb(B,a+.5,b-.5,0,G/2,2.7,3.0,'#9a7a56',skip='o')
def model(m):
    unit(m,1,6.0,WH); unit(m,-1,7.3,GRY)
    # staggered return of the forward home, party wall upstand and flue
    m.wall(right(0,7.3),0,1.3,0,EV,[],batten(GRY,.42,.05,.03))
    chimney(m,1.5,-1.5,.9,.6,EV+.9,PK+.7,plain('#6d6862'),'#a8a398',0); chimney(m,-1.5,-3.0,.9,.6,EV+.9,PK+.7,plain('#6d6862'),'#a8a398',0)
    if m.lod < 2: m.cyl(0,7.36,G+3.5,EV,.05,MET,'Metal',6,cap=False)
if __name__ == '__main__': build_all('Farmhouse-Semi',model)
