from parts import *
STU,BRN,BUF,WH,RF = '#ddd5c0','#7a5b41',['#c3a27a','#b89569','#ccae88','#ad8b62'],'#f0ede4','#5b524b'; OR,TQ = '#c8642b','#2f8a8c'
X,ZF,ZB,M,EV = 8.2,5.3,-5.3,1.45,4.2
def model(m):
    low = lap(BRN,.2); bf = brick(BUF,.5,.17,.06); st = plain(STU); A = front(-X,ZF); u = lambda x: x+X; K = dict(mat='Metal',frame='#d9dadb',bar=.055)
    big,lo,dr = [],[],[]
    for s in (1,-1): c = u(s*5.2); big.append((c-1.6,c+1.6,M+.65,M+2.25)); lo += [(c-1.55,c-.25,.45,1.2),(c+.25,c+1.55,.45,1.2)]; dr.append((u(s*1.35)-.47,u(s*1.35)+.47,M,M+2.12))
    sl = [(u(s*2.15)-.18,u(s*2.15)+.18,M+.3,M+2.1) for s in (1,-1)]
    a,b = u(-2.7),u(2.7)
    m.wall(A,0,a,M-.1,EV,big,st); m.wall(A,b,2*X,M-.1,EV,big,st); m.wall(A,0,a,0,M-.1,lo,low,d=.02); m.wall(A,b,2*X,0,M-.1,lo,low,d=.02); m.wall(A,a,b,0,EV,dr+sl,bf,d=.12)
    for h in big:   # tripartite picture window with panel below
        w = h[1]-h[0]; [m.window(F_,*q,cols=1,room='#b79b70',curtain=.5,lamp=.5,rcol=STU,**K) for F_,q in ((A,(h[0],h[0]+w*.24,h[2],h[3])),(A,(h[0]+w*.24,h[1]-w*.24,h[2],h[3])),(A,(h[1]-w*.24,h[1],h[2],h[3])))]
        if m.lod < 3: m.fb(A,h[0]-.12,h[1]+.12,M-.02,h[2],0,.04,C(OR if h[0]>X else TQ).t(.95),skip='b'); m.fb(A,h[0]-.15,h[1]+.15,h[3],h[3]+.1,0,.1,WH,skip='b')
        if m.lod == 0: [m.fb(A,h[0]+w*i/6-.02,h[0]+w*i/6+.02,M,h[2],.04,.06,WH,skip='bto') for i in range(7)]
    for h in lo: m.window(A,*h,cols=2,d=.02,room='#6d5c46',lamp=.2,rcol=BRN,depth=.9,**K)
    for h,c in zip(dr,(OR,TQ)): m.door(A,*h,c,d=.12,reveal=.12,rcol=BUF[1],glass=False,pull='#d8d9d6'); m.fq(A,h[0]+.2,h[0]+.42,M+1.2,M+1.85,.0+.03,'#cfd9d8') if m.lod < 2 else None
    for h in sl: m.window(A,*h,cols=1,d=.12,reveal=.1,room='#c79f68',lamp=1,curtain=0,rcol=BUF[1],**K)
    # shared raised landing, split by a breeze-block screen
    z1 = ZF+1.75; m.box(-2.7,2.7,M-.2,M-.02,ZF+.12,z1,'#c4c0b6',skip='b'); m.box(-2.55,2.55,0,M-.2,ZF+.12,z1-.2,'#a9a499',skip='bto')
    if m.lod < 3:
        bz = .39; ny,nz = 6,4
        for i in range(ny):
            for j in range(nz):
                y,z = M+i*bz,ZF+.14+j*bz; e = .05
                for q in ((y,y+e,z,z+bz),(y+bz-e,y+bz,z,z+bz),(y+e,y+bz-e,z,z+e),(y+e,y+bz-e,z+bz-e,z+bz)): m.box(-.08,.08,*q[:2],*q[2:],WH) if m.lod == 0 else None
                if m.lod == 0: m.beam((0,y+.05,z+.05),(0,y+bz-.05,z+bz-.05),.12,.04,WH,caps=False)
        if m.lod: m.box(-.07,.07,M,M+ny*bz,ZF+.14,ZF+.14+nz*bz,WH)
    for s in (1,-1):
        n = 8; r = (M-.02)/n; xs = [s*.55,s*2.1]; x0,x1 = min(xs),max(xs)
        if m.lod == 3: m.poly([(x0,M-.02,z1),(x1,M-.02,z1),(x1,0,z1+.28*n),(x0,0,z1+.28*n)],'#b9b5aa',up=(0,1,1))
        else:
            for i in range(1,n): m.box(x0,x1,max(0,M-.02-r*i-.3),M-.02-r*i,z1+.28*(i-1),z1+.28*i,C('#c4c0b6').t(1-.012*i))
            for x in (x0+.03,x1-.03): m.rail([(x,M,z1),(x,r,z1+.28*(n-1))],.92,'#3b3a38',.13)
            e = s*2.66; m.rail([(e,M,ZF+.14),(e,M,z1-.04),(s*2.1,M,z1-.04)],.95,'#3b3a38',.13); m.rail([(s*.5,M,z1-.04),(s*.1,M,z1-.04)],.95,'#3b3a38',.13)
    for F,s in ((right(X,ZF),1),(left(-X,ZB),-1)):
        D = ZF-ZB; U = (lambda q: q) if s>0 else (lambda q: D-q); hs = [(U(q)-.6,U(q)+.6,M+1.0,M+2.2) for q in (2.6,8.2)]+[(U(5.4)-.35,U(5.4)+.35,M+1.3,M+2.2)]; ls = [(U(q)-.55,U(q)+.55,.5,1.15) for q in (2.6,8.2)]
        m.wall(F,0,D,M-.1,EV,hs,st); m.wall(F,-.02,D+.02,0,M-.1,ls,low,d=.02); [m.window(F,*h,cols=2,room='#a58c66',curtain=.5,rcol=STU,**K) for h in hs]; [m.window(F,*h,cols=2,d=.02,room='#6d5c46',lamp=.1,rcol=BRN,depth=.9,**K) for h in ls]
    B = rear(X,ZB); hs,ds,ls = [],[],[]
    for i in (0,1): q = lambda v: v if i==0 else 2*X-v; hs += [(q(1.7)-.65,q(1.7)+.65,M+.95,M+2.2),(q(7.0)-.5,q(7.0)+.5,M+1.1,M+2.2)]; ds.append((q(4.6)-.95,q(4.6)+.95,M,M+2.1)); ls += [(q(1.7)-.6,q(1.7)+.6,.5,1.15)]
    m.wall(B,0,2*X,M-.1,EV,hs+ds,st); m.wall(B,0,2*X,0,M-.1,ls,low,d=.02); [m.window(B,*h,cols=2,room='#a58c66',curtain=.5,rcol=STU,**K) for h in hs+ds]; [m.window(B,*h,cols=2,d=.02,room='#6d5c46',rcol=BRN,depth=.9,**K) for h in ls]
    for s in (1,-1):
        a,b = sorted((s*1.9,s*5.4)); z = ZB-2.4; m.box(a,b,M-.2,M-.03,z,ZB,'#93714f')
        if m.lod < 3:
            for x in (a+.1,b-.1): m.box(x-.07,x+.07,0,M-.2,z+.05,z+.19,'#7d5f42',skip='to')
            o = b if s>0 else a; i_ = a if s>0 else b; m.rail([(i_,M,ZB),(i_,M,z+.04),(o-s*1.0,M,z+.04)],.95,'#7d5f42',.15,mat='Solid'); m.rail([(o,M,ZB),(o,M,z+.04)],.95,'#7d5f42',.15,mat='Solid')
            for i in range(1,8): m.box(min(o,o-s*.95),max(o,o-s*.95),M-.03-.18*i-.05,M-.03-.18*i,z-.27*i,z-.27*(i-1),'#93714f')
    hip(m,-X,X,ZB,ZF,EV,1.55,.85,RF,WH,th=.2,run=5.3,course=.38)
    m.poly([(-X-.8,EV-.06,ZB-.8),(X+.8,EV-.06,ZB-.8),(X+.8,EV-.06,ZF+.8),(-X-.8,EV-.06,ZF+.8)],WH,up=(0,-1,0))
    chimney(m,0,-1.6,1.5,.65,EV+.9,EV+2.35,bf,'#b9b5aa',2)
    if m.lod < 2:
        for x in (-4.5,4.5): m.cyl(x,-3,EV+.6,EV+1.35,.07,'#8b8e90','Metal',6)
        for x in (-1.35,1.35): m.cyl(x,ZF+.95,EV-.32,EV-.08,.13,'#ffe2b0','Light',8)
if __name__ == '__main__': build_all('Prairie-Bilevel-Duplex',model)
