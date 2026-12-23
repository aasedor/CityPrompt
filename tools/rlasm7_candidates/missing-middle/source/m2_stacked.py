from more import *
GY,DK,CE = '#8a8f95','#35383c','#b9773f'; F2,F3,RF,PT = 4.0,7.0,10.0,10.45; X,Z,G = 14.0,7.0,.6
def model(m):
    gy = batten(GY,.2,.07,.03,'Metal'); dk = batten(DK,.42,.05,.045,'Metal'); ced = boards(CE,.2,.09,(1,2,None)); K = dict(frame=BLK,rcol=BLK,room='#a89272'); A = front(-X,Z)
    def put(F,hs,**q): [m.window(F,*h,cols=max(1,round((h[1]-h[0])/1.1)),**{"lamp":.4,"curtain":.3,**K,**q}) for h in hs]
    def volume(a,b,d,sk,pt,hs,lo=()):
        """Upper-floor bay standing d proud of the street wall."""
        F = off(A,d); m.wall(F,a,b,3.5,pt,hs,sk); put(F,hs); col = GY if sk is gy else DK if sk is dk else CE
        if d > .01:
            for u,s in ((a,-1),(b,1)): m.poly([A.p(u,3.5,0),A.p(u,3.5,d),A.p(u,pt,d),A.p(u,pt,0)],col,up=(s,0,0))
            m.poly([A.p(a,3.5,0),A.p(b,3.5,0),A.p(b,3.5,d),A.p(a,3.5,d)],CE,up=(0,-1,0)); 
        if pt > PT: m.fq(rear(-X+b,Z-.3),0,b-a,RF,pt,0,col); [m.fq(f,0,.3+d,PT,pt,0,col) for f in (right(-X+b,Z+d),left(-X+a,Z-.3))]
        m.fb(F,a,b,pt-.03,pt+.05,-.3-d,.05,BLK,'Metal',skip='o')
    pair = lambda a,b: [(a,b,F2+.6,F2+2.35),(a,b,F3+.6,F3+2.35)]
    # street front, left to right
    volume(4.6,9.4,.55,gy,PT+.55,pair(5.6,8.3)); volume(9.4,10.6,0,ced,PT,pair(9.7,10.3)); volume(10.6,14.4,.35,dk,PT+.2,pair(11.4,13.6)); volume(14.4,15.8,0,ced,PT,pair(14.8,15.4)); volume(15.8,20.4,.55,gy,PT+.55,pair(16.8,19.4))
    for a,b,wins in ((0,4.6,[(.9,3.9,F2+.1,F2+2.4),(.9,3.9,F3+.1,F3+2.4)]),(20.4,28,[(21.3,24.3,F2+.1,F2+2.4),(21.3,24.3,F3+.1,F3+2.4),(25.6,27.1,F2+.6,F2+2.35),(25.6,27.1,F3+.6,F3+2.35)])):
        m.wall(A,a,b,3.5,PT,wins,gy); put(A,wins); q = a+.35 if a else -.35
        for y in (F2,F3):   # solid cedar balconies
            u0,u1 = (a+.4,a+4.7) if a else (-.3,4.2); m.fb(A,u0,u1,y-.28,y-.02,0,1.5,CE,skip='b')
            for s in ((u0,u1,1.38,1.5),(u0,u0+.12,0,1.38),(u1-.12,u1,0,1.38)):
                if m.lod < 2: 
                    n = 6 if m.lod == 0 else 2
                    for j in range(n): h = 1.0/n; m.fb(A,s[0],s[1],y-.02+j*h,y-.02+(j+1)*h-.015,s[2],s[3],C(CE).t(.95+.1*((j*7)%3)/2),skip='o' if j else '')
                else: m.fb(A,s[0],s[1],y-.02,y+.98,s[2],s[3],CE,skip='o')
            if m.lod < 2: m.shrub(*A.p(u1-.5,y+.95,1.05),.34,PL,.42)
    # ground floor: two tiers of doors between corner shopfronts
    shop = [(22.2,26.0,.35,3.05)]; lft = [(.8,3.8,.6,2.9)]; ds = []; gw = []
    for c in (6.0,11.6,17.2): ds += [(c-.5,c+.5,G,G+2.3)]; gw += [(c+.95,c+2.5,G+.5,G+2.2)]
    ds2 = [(9.55,10.45,.1,2.35),(14.65,15.55,.1,2.35)]
    m.wall(A,0,4.6,0,3.5,lft,ced); m.wall(A,20.4,28,0,3.5,shop,ced); m.wall(A,4.6,20.4,0,3.5,ds+gw+ds2,dk); put(A,shop+lft,lamp=1,curtain=0); put(A,gw)
    for d in ds: m.door(A,*d,CE,glass=False,reveal=.25,rcol=BLK,light=0)
    for d in ds2: m.door(A,*d,'#26292d',reveal=.25,rcol=BLK)
    for c in (6.0,11.6,17.2):
        steps(m,-X+c-.8,-X+c+.8,G-.02,Z,4,col='#b9b5ac',land=.6); m.fb(A,c-.8,c+.8,G+2.42,G+2.54,.55,1.25,BLK,'Metal',skip='b')
        if m.lod < 3: [m.rail([(-X+c+s*.76,G,Z+.6),(-X+c+s*.76,.12,Z+1.45)],.9,BLK,.14) for s in (-1,1)]
        bed(m,-X+c+1.1,-X+c+2.9,Z+.75,4,.33)
    # flank to the side street: glazed corner, grey bay, dark tail
    R = right(X,Z); s1 = [(.9,3.4,.35,3.05)]; up = [(1.2,3.0,y+.6,y+2.35) for y in (F2,F3)]; dk1 = [(7.0,7.5,y+.5,y+2.3) for y in (F2,F3)]+[(10.6,12.6,y+.6,y+2.3) for y in (F2,F3)]
    m.wall(R,0,4.6,0,3.5,s1,ced); m.wall(R,0,4.6,3.5,PT,up,gy); T = off(R,.3); m.wall(T,4.6,14,0,PT+.55,dk1+[(9.6,12.4,.05,2.5)],dk); put(R,s1,lamp=1,curtain=0); put(R,up); put(T,dk1); q = recess(m,T,9.6,12.4,.05,2.5,.2,BLK,BLK,'#55585c',BLK)
    m.poly([R.p(4.6,0,0),R.p(4.6,0,.3),R.p(4.6,PT+.55,.3),R.p(4.6,PT+.55,0)],DK,up=(0,0,1)); m.poly([R.p(14,0,.3),R.p(14,0,0),R.p(14,PT+.55,0),R.p(14,PT+.55,.3)],DK,up=(0,0,-1)); m.fb(T,4.6,14,PT+.52,PT+.6,-.55,.05,BLK,'Metal',skip='o'); m.fq(left(X-.25,-Z),0,9.4,RF,PT+.55,0,DK); m.fq(front(X-.25,Z-4.6),0,.25,PT,PT+.55,0,DK)
    L = left(-X,-Z); hs = [(11.0,12.6,y+.6,y+2.35) for y in (F2,F3)]+[(4,4.7,y+.6,y+2.3) for y in (F2,F3)]; m.wall(L,0,14,0,PT,hs,dk); put(L,hs)
    B = rear(X,-Z); hs = [(c,c+2.2,y+.5,y+2.35) for y in (F2,F3) for c in (1.6,6.4,11.2,15.8,20.4,24.8)]; gs = [(c,c+2.9,.05,2.5) for c in (1.2,6.0,10.8,15.6,20.4)]; bd = (24.9,25.9,.1,2.4)
    m.wall(B,0,28,0,3.5,gs+[bd],dk); m.wall(B,0,28,3.5,PT,hs,gy); put(B,hs); m.door(B,*bd,'#26292d',reveal=.15,rcol=BLK)
    for g in gs:
        q = recess(m,B,*g,.2,BLK,BLK,'#55585c',BLK)
        if m.lod < 2: [m.fb(q,g[0]+.03,g[1]-.03,.1+j*.6,.67+j*.6,0,.03,'#64686c',skip='b') for j in range(4)]
    flat(m,-X,X,-Z,Z,RF,PT,'#b3afa6')
    # three cedar pavilions under deep flat roofs, one terrace each
    for k,(x0,x1) in enumerate(((-12.6,-6.4),(-3.4,2.2),(5.2,12.2))):
        z0,z1 = -6.0,2.0 if k != 1 else 1.4; T = RF+2.75
        for i,(F,l) in enumerate(sides(x0,x1,z0,z1)):
            h = [(.5,l-.5 if k != 2 else l-2.0,RF+.1,RF+2.4)] if i == 0 else [(1.0,2.4,RF+.1,RF+2.4)] if i == 1 else [(l/2-.9,l/2+.9,RF+1,RF+2.3)] if i == 2 else []
            m.wall(F,0,l,RF,T,h,ced); put(F,h,lamp=.8,curtain=.15)
        m.box(x0-.6,x1+.6,T,T+.3,z0-.4,z1+1.1,DK,'Metal'); m.poly([(x0-.55,T+.31,z0-.35),(x1+.55,T+.31,z0-.35),(x1+.55,T+.31,z1+1.05),(x0-.55,T+.31,z1+1.05)],'#c2beb5',up=(0,1,0)); m.poly([(x0-.55,T-.01,z1),(x1+.55,T-.01,z1),(x1+.55,T-.01,z1+1.05),(x0-.55,T-.01,z1+1.05)],CE,up=(0,-1,0))
    if m.lod < 3:
        for x in (-4.9,3.7): m.box(x-.06,x+.06,RF,RF+1.8,-1,Z-.35,CE,skip='o')
        for a,b in ((-X+.12,-X+4.5),(-X+20.5,X-.12)):   # glass guards
            m.fq(front(0,Z-.12),a,b,PT+.05,PT+.75,0,'#a9c2cf','Glazing'); m.beam((a,PT+.77,Z-.12),(b,PT+.77,Z-.12),.05,.05,BLK,'Metal'); n = 4
            for i in range(n+1): x = a+(b-a)*i/n; m.beam((x,PT,Z-.12),(x,PT+.77,Z-.12),.04,.04,BLK,'Metal',False)
        m.fq(right(X-.12,Z),.12,4.4,PT+.05,PT+.75,0,'#a9c2cf','Glazing'); m.beam((X-.12,PT+.77,Z-.12),(X-.12,PT+.77,Z-4.4),.05,.05,BLK,'Metal')
    if m.lod < 2:
        for x,z in ((-13.2,6.1),(-10,6.2),(7.6,6.2),(13.1,6.1),(13.1,3.2),(-.6,6.1)): m.box(x-.4,x+.4,RF,RF+.55,z-.3,z+.3,'#6b6a64',skip='o'); m.shrub(x,RF+.95,z,.45,PL,.55)
if __name__ == '__main__': build_all('Stacked-Suites-Townhomes',model)
