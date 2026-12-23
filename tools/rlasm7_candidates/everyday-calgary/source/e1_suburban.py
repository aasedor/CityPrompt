from basics import *
SI,SH,RF,STN,DR = '#8f9aa0',['#6c7880','#74818a','#66727a'],'#4d4b4b',['#a59a8a','#948a7b','#b3a897','#8a8073'],'#7b2f2a'
XL,XR,XG,ZB,ZM,ZG,ZU = -4.3,4.3,1.7,-6.5,2.6,6.4,5.8; G,LO,F2,EV,PK = .5,3.1,3.45,6.05,8.75
def model(m):
    sd = lap(SI,.15); st = brick(STN,.42,.2,.06); K = dict(mat='Solid',bar=.07,reveal=.09,rcol=WHT,room='#b0936a')
    def put(F,hs): [W(m,F,h,WHT,trim=WHT,tw=.11,cols=3 if h[1]-h[0] > 2.2 else 2 if h[1]-h[0] > .9 else 1,hung=False,**K) for h in hs]
    def corner(F,L,y0,y1,a=1,b=1):
        if m.lod < 3: [m.fb(F,u-.06 if u == 0 else u-.13,u+.13 if u == 0 else u+.06,y0,y1,0,.05,WHT,skip='b') for u,on in ((0,a),(L,b)) if on]
    # double garage with a stone wainscot, bonus room above
    A = front(XL,ZG); gd = (.6,5.4,.06,2.35); m.wall(A,0,6,0,LO,[gd],sd); gdoor(m,A,*gd,'#e4e1d8',4,8); m.wall(A,0,.6,0,1.15,[],st,d=.07); m.wall(A,5.4,6,0,1.15,[],st,d=.07); corner(A,6,1.15,2.95)
    if m.lod < 3: m.fb(A,.45,5.55,2.35,2.55,0,.07,WHT,skip='b')
    U = front(XL,ZU); w = [(1.5,4.5,F2+.7,F2+2.15)]; m.wall(U,0,6,LO,EV,w,sd); put(U,w); corner(U,6,LO,EV); tri(m,U,0,6,EV,EV+1.95,SH,.2,.025)
    if m.lod < 3: m.fb(U,-.02,6.02,EV-.1,EV+.12,0,.07,WHT,skip='b')
    slope(m,[(XL-.3,2.92,ZG+.4),(XG+.3,2.92,ZG+.4),(XG+.3,3.42,ZU),(XL-.3,3.42,ZU)],.12,RF,WHT,.3)
    R = right(XG,ZG); m.wall(R,0,ZG-ZM,0,LO,[],sd); m.wall(right(XG,ZU),0,ZU-ZM,LO,EV,[],sd)
    # entry porch
    P = front(XG,ZM); L = XR-XG; d = (.35,1.3,G,G+2.1); sl = (1.45,1.8,G,G+2.1); up = [(.55,2.05,F2+.7,F2+2.15)]; m.wall(P,0,L,0,EV,[d,sl]+up,sd); m.door(P,*d,DR,reveal=.1,rcol=WHT); m.window(P,*sl,frame=WHT,cols=1,lamp=1,curtain=0,**K); put(P,up)
    m.box(XG,XR,0,G-.02,ZM,5.2,'#b7b3a9',skip='bo'); steps(m,XG+.1,XG+1.75,G-.02,5.2,3,.3,'#b7b3a9')
    m.box(XR-.32,XR-.02,G,2.75,4.85,5.15,WHT,skip='to'); [m.wall(f,0,l,G,1.35,[],st) for f,l in sides(XR-.42,XR+.06,4.76,5.24)] if m.lod < 3 else None
    m.box(XG,XR+.05,2.72,2.98,4.82,5.18,WHT); slope(m,[(XG-.02,2.92,5.5),(XR+.3,2.92,5.5),(XR+.3,3.42,ZM),(XG-.02,3.42,ZM)],.12,RF,WHT,.3)
    m.rail([(XR-.17,G,4.8),(XR-.17,G,ZM)],.95,WHT,.13,mat='Solid'); m.rail([(XG+1.85,G,5.1),(XR-.42,G,5.1)],.95,WHT,.13,mat='Solid')
    if m.lod < 2: m.box(XG+1.32,XG+1.44,G+1.75,G+2.0,ZM+.05,ZM+.17,'#ffe2b0','Light'); m.box(XL+.2,XL+.34,1.8,2.1,ZG+.03,ZG+.15,'#ffe2b0','Light'); m.box(XG-.34,XG-.2,1.8,2.1,ZG+.03,ZG+.15,'#ffe2b0','Light')
    # flanks
    D = ZM-ZB; F = right(XR,ZM); hs = [(1.6,2.4,G+1.3,G+2.1),(5.6,6.9,G+.9,G+2.1),(2.2,3.0,F2+1.0,F2+2.1),(6.0,7.2,F2+.8,F2+2.1)]; m.wall(F,0,D,0,EV,hs,sd); put(F,hs); corner(F,D,0,EV); tri(m,F,0,D,EV,PK,SH,.2,.025)
    F = left(XL,ZB); hs = [(2.4,3.6,G+.9,G+2.1),(1.8,3.0,F2+.8,F2+2.1),(6.2,7.0,F2+1.0,F2+2.1)]; g = [(10.1,11.0,1.3,2.1)]; m.wall(F,0,D,0,EV,hs,sd); m.wall(F,D,ZG-ZB,0,LO,g,sd); m.wall(F,D,ZU-ZB,LO,EV,[],sd); put(F,hs+g); corner(F,ZU-ZB,LO,EV,0,1); corner(F,ZG-ZB,0,LO,0,1); corner(F,D,0,EV,1,0); tri(m,F,0,D,EV,PK,SH,.2,.025)
    B = rear(XR,ZB); pd = (1.0,3.3,G,G+2.15); hs = [(4.6,6.4,G+.9,G+2.1),(7.0,7.9,G+1.1,G+2.1),(.9,2.7,F2+.7,F2+2.1),(4.0,4.7,F2+1.1,F2+2.1),(5.9,7.7,F2+.7,F2+2.1)]; m.wall(B,0,8.6,0,EV,hs+[pd],sd); put(B,hs); m.window(B,*pd,frame=WHT,cols=2,trim=WHT,lamp=1,**K); corner(B,8.6,0,EV)
    m.box(XR-3.9,XR-.4,G-.2,G-.03,ZB-2.8,ZB,'#8f6d4c')
    for x in (XR-3.8,XR-.5): m.box(x-.07,x+.07,0,G-.2,ZB-2.7,ZB-2.56,'#7a5c40',skip='to')
    m.rail([(XR-3.85,G,ZB),(XR-3.85,G,ZB-2.75),(XR-2.0,G,ZB-2.75)],.95,WHT,.13,mat='Solid'); m.rail([(XR-.45,G,ZB),(XR-.45,G,ZB-2.75)],.95,WHT,.13,mat='Solid'); m.box(XR-1.95,XR-.5,0,.24,ZB-3.1,ZB-2.8,'#8f6d4c',skip='o')
    # main side-gable roof and front cross gable
    o,q = .4,.32; k = (PK-EV)/(D/2); zc = (ZM+ZB)/2; e = EV-k*o+.18; p = PK+.18
    slope(m,[(XL-q,e,ZM+o),(XR+q,e,ZM+o),(XR+q,p,zc),(XL-q,p,zc)],.15,RF,WHT,.3); slope(m,[(XR+q,e,ZB-o),(XL-q,e,ZB-o),(XL-q,p,zc),(XR+q,p,zc)],.15,RF,WHT,.3)
    kg = 1.95/3; eg = EV-kg*.32+.16; pg = EV+1.95+.16; zf = ZU+.35   # valley-cut cross gable
    slope(m,[(XL-.32,eg,ZM+.25),(XL-.32,eg,zf),(XL+3,pg,zf),(XL+3,pg,ZM-3.3)],.14,RF,WHT,.3,WHT); slope(m,[(XG+.32,eg,zf),(XG+.32,eg,ZM+.25),(XL+3,pg,ZM-3.3),(XL+3,pg,zf)],.14,RF,WHT,.3,WHT)
    if m.lod < 2: [m.beam((a,eg-.17,zf+.02),(XL+3,pg-.17,zf+.02),.06,.24,WHT,caps=False) for a in (XL-.32,XG+.32)]
    if m.lod < 2:
        for x in (XL-q+.03,XR+q-.03): [m.beam((x,e-.12,z),(x,p-.12,zc),.06,.22,WHT,caps=False) for z in (ZM+o,ZB-o)]
        m.fb(U,2.6,3.4,EV+.75,EV+1.15,0,.06,WHT,skip='b')
        for x,z in ((-1.5,-4.2),(1.8,-3.6)): m.cyl(x,z,EV+1,PK-.35,.06,GAL,'Metal',6)
        m.cyl(XR+.08,ZM-.12,.1,EV-.1,.05,WHT,'Metal',6,cap=False)
if __name__ == '__main__': build_all('Suburban-Front-Garage-House',model)
