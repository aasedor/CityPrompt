from more import *
DK,BI,DECK = '#36373a','#d2ab74','#a07c54'; F1,F2,EV,PK = .45,3.75,7.3,9.5; X,Z,WB = 12.4,11.0,9.0
def model(m):
    sk = boards(DK,.22,.09,(1,3,None)); K = dict(frame=BI,rcol=BI,room='#b79b72',mat='Solid')
    def big(F,h,plant=True,o=.28):
        """Deep birch-ply window box with a planted sill."""
        m.window(F,*h,cols=2 if h[1]-h[0] > 1.5 else 1,reveal=.12,lamp=.4,curtain=.25,**K); a,b,c,d = h; t = .16
        if m.lod == 3: return
        for q in ((a-t,b+t,d,d+t),(a-t,b+t,c-t,c),(a-t,a,c,d),(b,b+t,c,d)): m.fb(F,*q,0,o,BI,skip='b') if m.lod < 2 else m.fq(F,*q,.05,BI)
        if plant and m.lod < 3:
            m.fb(F,a-.1,b+.1,c-t-.02,c+.12,o,o+.34,'#4b3f33',skip='b'); n = [4,3,2][m.lod]
            for i in range(n): m.shrub(*F.p(a+(b-a)*(i+.5)/n,c+.2,o+.2),.27,PL,.26)
    for s in (-1,1):
        x0,x1 = (-X,-X+WB) if s < 0 else (X-WB,X); A = front(x0,Z); D = 2*Z
        f = [(c-1.05,c+1.05,y,y+2.35) for c in (2.1,6.7) for y in (F1+.75,F2+.75)]; m.wall(A,0,WB,0,EV,f,sk); [big(A,h) for h in f]; tri(m,A,0,WB,EV,PK,[DK],.4,0,.06)
        r = [(c-.8,c+.8,y+.7,y+2.4) for c in (2.1,6.7) for y in (F1,F2)]; B = rear(x1,-Z); m.wall(B,0,WB,0,EV,r,sk); [big(B,h,False,.12) for h in r]; tri(m,B,0,WB,EV,PK,[DK],.4,0,.06)
        # outer flank, then the courtyard flank with a front door to every home
        O = right(x1,Z) if s > 0 else left(x0,-Z); hs = [(c-.5,c+.5,y+.8,y+2.3) for c in (3.2,8.4,13.6,18.8) for y in (F1,F2)]; m.wall(O,0,D,0,EV,hs,sk); [big(O,h,False,.1) for h in hs]
        I = right(x1,Z) if s < 0 else left(x0,-Z); V = (lambda z: Z-z) if s < 0 else (lambda z: z+Z)
        ds = [(V(z)-.5,V(z)+.5,F1,F1+2.25) for z in (6.6,1.2,-4.2)]; w = [(V(z)-.8,V(z)+.8,F1+.45,F1+2.3) for z in (8.9,3.9,-1.5)]+[(V(z)-.8,V(z)+.8,F2+.5,F2+2.35) for z in (8.4,3.2,-3.9)]; br = (V(-.6)-.55,V(-.6)+.55,F2,F2+2.2)
        m.wall(I,0,D,0,EV,ds+w+[br],sk); [big(I,h,i > 2) for i,h in enumerate(w)]; [m.door(I,*h,'#c98f4e',reveal=.16,rcol=BI) for h in ds]; m.door(I,*br,BI,reveal=.16,rcol=BI)
        if m.lod < 3: [m.fb(I,h[0]-.25,h[1]+.25,h[3]+.12,h[3]+.22,0,.85,BI,skip='b') for h in ds]
        # living roofs
        o = .28; c = (x0+x1)/2; k = (PK-EV)/(WB/2); e = EV-k*o+.38; p = PK+.38
        sedum(m,(x0-o,e,-Z-o),(x0-o,e,Z+o),(c,p,Z+o),(c,p,-Z-o),26,8); sedum(m,(x1+o,e,Z+o),(x1+o,e,-Z-o),(c,p,-Z-o),(c,p,Z+o),26,8)
        if m.lod < 2:
            R = random.Random(s+9)
            for i in range(90 if m.lod == 0 else 40): t = R.random(); z = R.uniform(-Z,Z); g = R.choice((-1,1)); m.tuft(c+g*t*(WB/2),p-(p-e)*t*(WB/2)/(WB/2+o)-.02,z,R.uniform(.2,.42),.3,C(R.choice(['#858c50','#908a50','#747f4c'])))
            m.box(c-.45+s*1.6,c+.45+s*1.6,PK-1.0,PK+.75,-3.4,-2.4,'#54575a','Metal',skip='o')
        # street planter with bench edge
        m.box(x0+.4,x1-.4,0,.55,Z+.35,Z+1.45,'#5a4a3a',skip='o'); m.box(x0+2.6,x1-2.6,.55,.64,Z+1.05,Z+1.5,DECK); bed(m,x0+.6,x1-.6,Z+.8,8,.42,.5,.5)
        if m.lod < 3:
            for q in (2.1,6.7): m.shrub(x0+q,1.6,Z+.85,.62,PL,.95)
    # shared deck, planters, upper bridge and the low planted link at the back
    a,b = -X+WB,X-WB; n = [22,8,1,1][m.lod]
    m.box(a,b,0,.3,-Z+4.6,Z+1.2,'#6d5438',skip='to')
    for i in range(n): z0,z1 = -Z+4.6,Z+1.2; m.poly([(a,.3,z0+(z1-z0)*i/n),(b,.3,z0+(z1-z0)*i/n),(b,.3,z0+(z1-z0)*(i+1)/n),(a,.3,z0+(z1-z0)*(i+1)/n)],C(DECK).t(.94+.12*((i*5)%7)/6),up=(0,1,0))
    m.box(a,b,0,.15,Z+1.2,Z+1.6,'#8a6a47',skip='bo')
    for x0,x1,z0,z1 in ((a+.35,a+1.4,3.0,5.9),(b-1.4,b-.35,-3.4,-.2),(a+.35,a+1.4,-5.9,-4.9)):
        m.box(x0,x1,.3,.85,z0,z1,'#4b3f33',skip='o')
        if m.lod < 3:
            for i in range([4,3,2][m.lod]): m.shrub((x0+x1)/2,1.15,z0+(z1-z0)*(i+.5)/[4,3,2][m.lod],.5,PL,.55)
    if m.lod < 2: m.box(b-1.1,b-.6,.75,.83,1.6,4.6,DECK); [m.box(b-1.05,b-.65,.3,.75,z,z+.1,'#5a4a3a',skip='to') for z in (1.8,4.3)]
    m.box(a,b,F2-.3,F2-.03,-1.4,.2,BI); [m.rail([(a,F2-.02,z),(b,F2-.02,z)],1.05,BI,.13,mat='Solid') for z in (-1.35,.15)]
    zl,yl = -Z+4.6,F2+2.6; L = front(a,zl); w = b-a; h = [(.5,3.0,F1,F1+2.4),(3.6,w-.5,F1+.5,F1+2.4),(1.0,2.6,F2+.4,F2+2.1),(3.8,5.4,F2+.4,F2+2.1)]; m.wall(L,0,w,0,yl,h,sk); [big(L,q,False,.14) for q in h]
    B = rear(b,-Z+.5); h = [(1.0,2.6,y+.6,y+2.1) for y in (F1,F2)]+[(3.8,5.4,y+.6,y+2.1) for y in (F1,F2)]; m.wall(B,0,w,0,yl,h,sk); [big(B,q,False,.1) for q in h]
    sedum(m,(a,yl+.25,-Z+.3),(a,yl+.25,zl+.2),(b,yl+.25,zl+.2),(b,yl+.25,-Z+.3),6,5,.25)
if __name__ == '__main__': build_all('Nordic-Timber-Courtyard',model)
