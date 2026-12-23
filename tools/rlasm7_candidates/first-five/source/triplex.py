from kit import *
BRK = ['#a06046','#965840','#a8694f','#90523b','#a2644a']; ST, FRM, IRON, GRY = '#c2b9a6', '#eeece6', '#1e2124', '#8f8d84'
TEAL, RED, YEL, GRN = '#1f9aa0', '#8e2a2c', '#e2ab1c', '#7fae34'
W, H, ZF, ZB = 12.4, 6.2, 5.6, -7.4
G, F2, F3, RF, TOP = .36, 3.7, 6.9, 10.0, 10.45
def win(c, y, w=1.05, h=1.95): return (c-w/2, c+w/2, y+.75, y+.75+h)
def lint(m, F, h):
    if m.lod < 3: m.fb(F,h[0]-.16,h[1]+.16,h[3],h[3]+.28,0,.04,ST,skip='b') if m.lod < 2 else m.fq(F,h[0]-.16,h[1]+.16,h[3],h[3]+.28,.03,ST)
def sash(m, F, h): m.window(F,*h,frame=FRM,cols=1,rows=2,bar=.08,sill=ST,rcol='#7c4431',room='#a58c66',curtain=.6,mat='Solid'); lint(m,F,h)
def model(m):
    sk = brick(BRK,.42,.14,.06); A = front(-H,ZF); u = lambda x: x+H
    dw = lambda c,y: (u(c)-.48,u(c)+.48,y,y+2.55)
    D = [(dw(-3.1,G),TEAL),(dw(-1.25,G),RED),(dw(-.05,G),RED),(dw(2.6,G),YEL),(dw(-3.1,F2),TEAL),(dw(2.6,F2),GRN),(dw(-3.1,F3),TEAL),(dw(2.6,F3),RED)]
    N = [win(u(x),y) for y in (F2,F3) for x in (-5.05,-1.15,.65,4.9)]+[win(u(-5.05),G),win(u(4.9),G)]
    m.wall(A,0,W,.5,TOP,[d[0] for d in D]+N,sk); m.wall(A,-.06,W+.06,0,.5,[d[0] for d in D],plain(ST),d=.06)
    for d,c in D: m.door(A,*d,c,rcol='#7c4431',light=.42,trim=ST)
    for w in N: sash(m,A,w)
    # ground landing with two shallow steps
    m.box(-3.9,3.6,0,G-.03,ZF,ZF+1.55,'#b9b4aa',skip='bo')
    if m.lod < 3: m.box(-2.4,1.4,0,.17,ZF+1.55,ZF+1.9,'#c1bcb2',skip='bo')
    # two stacked iron galleries
    for y in (F2,F3):
        x0,x1,z1 = -3.9,3.5,ZF+1.5
        m.box(x0,x1,y-.2,y-.03,ZF,z1,'#dcd8ce',skip='b')
        if m.lod < 2: m.box(x0-.04,x1+.04,y-.12,y-.04,z1,z1+.05,'#efece4',skip='b')
        yb = y-.03
        if y == F3: m.rail([(x0,yb,ZF),(x0,yb,z1),(x1,yb,z1),(x1,yb,ZF)],1.05,IRON,.12)
        else: m.rail([(x0,yb,z1),(x1,yb,z1)],1.05,IRON,.12)
        if m.lod < 2:
            for x in (x0+.1,-.2,x1-.1):
                m.beam((x,y-.2,z1-.1),(x,G if y==F2 else F2,z1-.1),.07,.07,IRON,'Metal',False)
                if m.lod == 0: m.beam((x,y-.75,ZF),(x,y-.22,ZF+.7),.05,.05,IRON,'Metal',False)
    # signature curved stairs at both ends of the lower gallery
    for s, x in ((1,3.5),(-1,-3.9)):
        r = 1.15; zc = ZF+.8+r; xs = x+s*.45; p = [(x,ZF+.8),(xs,ZF+.8)]+[(xs+s*r*math.sin(a),zc-r*math.cos(a)) for a in [math.pi/2*i/5 for i in range(1,6)]]
        p.append((p[-1][0],p[-1][1]+2.2)); stair(m,p,F2-.03,0,.95,IRON)
    # bracketed cornice
    cz = ZF
    m.box(-H-.02,H+.02,TOP-.75,TOP-.1,cz,cz+.1,GRY,skip='b')
    m.box(-H-.1,H+.1,TOP-.1,TOP+.14,cz-.35,cz+.55,'#a19e94'); m.box(-H-.14,H+.14,TOP+.14,TOP+.28,cz-.4,cz+.66,'#aeaba1')
    if m.lod < 3:
        n = 13 if m.lod < 2 else 7
        for i in range(n):
            x = -H+.18+(W-.36)*i/(n-1); m.box(x-.09,x+.09,TOP-.62,TOP-.1,cz+.1,cz+.42,'#7f7d74',skip='bt')
            if m.lod == 0 and i < n-1: m.box(x+.2,x+.76,TOP-.6,TOP-.28,cz+.1,cz+.13,'#a3a097',skip='b')
    # east side: door and window stack with small balconies; west: party wall
    E = right(H,ZF); de = ZF-ZB; ew, ed = [], []
    for y,c in ((G,YEL),(F2,GRN),(F3,GRN)): ew += [win(8.0,y),win(11.6,y)] if y != G else [win(11.6,y)]; ed.append(((9.4,10.3,y,y+2.5),c))
    m.wall(E,0,de,.5,TOP,ew+[d[0] for d in ed],sk); m.wall(E,-.06,de+.05,0,.5,[d[0] for d in ed],plain(ST),d=.05)
    for w in ew: sash(m,E,w)
    for d,c in ed: m.door(E,*d,c,rcol='#7c4431',light=.4,trim=ST)
    m.box(H,H+1.0,0,G-.03,ZF-10.7,ZF-9.0,'#b9b4aa',skip='lo')
    for y in (F2,F3):
        m.fb(E,8.8,12.5,y-.18,y-.03,0,1.25,'#dcd8ce',skip='b'); q = [E.p(12.5,y-.03,0),E.p(12.5,y-.03,1.22),E.p(8.8,y-.03,1.22),E.p(8.8,y-.03,0)]
        m.rail(q if y == F3 else q[:3],1.05,IRON,.13)
        if m.lod < 2:
            for x in (9.0,12.3): m.beam(E.p(x,y-.9,0),E.p(x,y-.2,1.1),.05,.05,IRON,'Metal',False)
    a,b = E.p(8.8,0,.65),E.p(4.3,0,.65); stair(m,[(a[0],a[2]),(b[0],b[2])],F2-.03,0,.9,IRON)
    m.wall(left(-H,ZB),0,de,0,TOP,[],sk)
    # rear
    R_ = rear(H,ZB); rw = [win(c,y) for y in (G,F2,F3) for c in (1.6,5.2,7.2,10.8)]; rd = [((c-.45,c+.45,y,y+2.4)) for y in (G,F2,F3) for c in (3.3,9.0)]
    m.wall(R_,0,W,.5,TOP,rw+rd,sk); m.wall(R_,-.05,W+.05,0,.5,rd,plain(ST),d=.05)
    for w in rw: sash(m,R_,w)
    for d in rd: m.door(R_,*d,'#5e6a5a',rcol='#7c4431',light=.35,trim=ST)
    for c in (3.3,9.0):
        m.fb(R_,c-.8,c+.8,0,G-.03,0,1.1,'#b9b4aa',skip='bo')
        for y in (F2,F3): m.fb(R_,c-1.1,c+1.1,y-.17,y-.03,0,1.2,'#dcd8ce',skip='b'); m.rail([R_.p(c-1.1,y-.03,0),R_.p(c-1.1,y-.03,1.17),R_.p(c+1.1,y-.03,1.17),R_.p(c+1.1,y-.03,0)],1.05,IRON,.14)
    # membrane roof inside a capped parapet
    m.poly([(-H,RF,ZB),(H,RF,ZB),(H,RF,ZF),(-H,RF,ZF)],'#5d6064',up=(0,1,0)); t = .28
    for a in ((-H,-H+t,ZB,ZF-.3),(H-t,H,ZB,ZF-.3),(-H+t,H-t,ZB,ZB+t)):
        m.box(a[0]-.05,a[1]+.05,TOP,TOP+.09,a[2]-.05,a[3]+.05,'#d9d8d3')
        if m.lod < 3: m.box(a[0]+.03,a[1]-.03,RF,TOP,a[2]+.03,a[3]-.03,BRK[1],skip='to')
    if m.lod < 3: m.box(-H+t,H-t,RF,TOP,ZF-.35,ZF-.3,'#70737a',skip='o')
    for x,z in ((1.5,-1.5),(-4.6,-3.5)):
        F = [front(x-.55,z+.4),right(x+.55,z+.4),rear(x+.55,z-.4),left(x-.55,z-.4)]
        for f,l in zip(F,(1.1,.8,1.1,.8)): m.wall(f,0,l,RF,RF+1.45,[],sk)
        m.box(x-.62,x+.62,RF+1.45,RF+1.57,z-.47,z+.47,ST)
        if m.lod < 2:
            for o in (-.28,.28): m.cyl(x+o,z,RF+1.57,RF+1.95,.13,'#b3694c',n=8)
    if m.lod < 2: m.box(-1.9,-.9,RF,RF+.28,-.6,.4,'#e6e7e6'); m.box(3.4,4.1,RF,RF+.3,1.2,1.8,'#80848a','Metal'); m.cyl(3,-4.5,RF,RF+.7,.09,'#6d7074','Metal',7)
if __name__ == '__main__': build_all('Plateau-Triplex', model)
