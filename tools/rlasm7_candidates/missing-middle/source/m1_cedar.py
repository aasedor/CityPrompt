from more import *
K_,CE,CON = '#2d3035','#b9783f','#a5a29a'; G,F2,F3,RF,PT = .75,3.7,6.65,9.5,9.85; U,X,Z = 5.6,11.2,6.0
def model(m):
    bk = batten(K_,.2,.06,.03,'Metal'); ced = boards(CE,.16,.09,(1,2,None)); K = dict(frame=BLK,rcol=BLK,room='#a89272')
    for i in range(4):
        F = front(-X+i*U,Z); x = -X+i*U; dark = i%2 == 0; sk = bk if dark else ced
        ent = (.95,2.75,G,G+2.45); w1 = (3.8,4.5,G+.35,G+2.1); a = 0 if dark else .75
        m.wall(F,a,U,.35,3.5,[ent,w1],bk); m.fq(F,0,U,0,.35,-.01,CON)
        if a: m.wall(F,0,a,.35,3.5,[],ced)
        if dark: h2,h3,s2,s3 = (1.0,4.3,F2+.5,F2+2.4),(1.0,3.25,F3+.45,F3+2.35),None,(3.3,4.3,F3+.4,F3+2.4)
        else: h2,h3,s2,s3 = (1.75,3.95,F2+.12,F2+2.4),(1.0,3.95,F3+.45,F3+2.35),(1.0,1.7,F2+.1,F2+2.42),None
        m.wall(F,0,U,3.5,PT,[h2,h3],sk)
        for h in (h2,h3,w1):
            wd = h[1]-h[0]; m.window(F,*h,cols=1 if wd < 1 else 3 if wd > 2.5 else 2,transom=h[2]+.55 if h in (h2,h3) and dark else None,trim=BLK,tw=.07,curtain=.3,lamp=.4,**K)
        for s in (s2,s3):
            if s: m.fq(F,*s,.015,'#2a2420'); slats(m,F,*s,'#c0662c',.07)
        if not dark:
            m.fb(F,.9,2.7,F2-.02,F2+.06,0,.28,BLK,'Metal',skip='b'); m.rail([F.p(.93,F2+.04,.02),F.p(.93,F2+.04,.25),F.p(2.67,F2+.04,.25),F.p(2.67,F2+.04,.02)],1.0,BLK,.12)
        # recessed cedar-lined entry under a steel canopy
        B = recess(m,F,*ent,1.15,K_,C('#c0662c').t(1.05),'#33302d','#a56a3a')
        m.door(B,1.5,2.45,G,G+2.3,'#26292d',glass=False,reveal=.03,rcol=BLK,pull='#8a8d90')
        if m.lod < 3: m.fq(B,1.0,1.42,G+.1,G+2.3,.02,'#5c6c74'); m.fb(F,.8,3.15,G+2.52,G+2.72,.0,.95,BLK,'Metal',skip='b')
        if m.lod < 2: m.fb(off(right(x+2.75,Z),0),.45,.6,G+1.3,G+1.85,-.09,.0,'#ffe2b0','Light') if False else None; m.box(x+1.75,x+1.95,G+2.4,G+2.44,Z-.65,Z-.45,'#ffe2b0','Light')
        steps(m,x+.85,x+2.85,G,Z,4,col='#b9b5ac')
        if m.lod < 2: m.cyl(x+.3,Z+.09,.2,PT-.5,.05,BLK,'Metal',6,cap=False); m.box(x+.17,x+.43,PT-.75,PT-.45,Z,Z+.2,BLK,'Metal')
        bed(m,x+3.0,x+U-.1,Z+.55,5,.32); m.fq(F,3.2,U,2.98+.5,3.5,.05,BLK) if m.lod < 3 else None
        # lane side: garage, balcony and windows
        R = rear(x+U,-Z); g = (.5,3.5,.05,2.4); d = (4.1,5.0,.15,2.3); b2 = (1.0,3.6,F2+.05,F2+2.35); b3 = [(.8,2.4,F3+.6,F3+2.3),(3.4,4.8,F3+.6,F3+2.3)]
        m.wall(R,0,U,0,3.5,[g,d],bk); m.wall(R,0,U,3.5,PT,[b2]+b3,sk); m.door(R,*d,'#26292d',glass=False,reveal=.12,rcol=BLK)
        q = recess(m,R,*g,.18,BLK,BLK,'#5a5d61',BLK)
        if m.lod < 2: [m.fb(q,g[0]+.03,g[1]-.03,g[2]+.05+j*.58,g[2]+.55+j*.58,0,.03,'#64686c',skip='b') for j in range(4)]
        for h in [b2]+b3: m.window(R,*h,cols=2,trim=BLK,tw=.07,**K)
        m.fb(R,.7,3.9,F2-.18,F2,0,1.4,BLK,'Metal',skip='b'); m.rail([R.p(.75,F2,.02),R.p(.75,F2,1.35),R.p(3.85,F2,1.35),R.p(3.85,F2,.02)],1.05,BLK,.13)
    for F in (right(X,Z),left(-X,-Z)):
        hs = [(q-.35,q+.35,y+.5,y+2.2) for y in (G,F2,F3) for q in (2.6,8.8)]
        m.wall(F,0,12,.35,PT,hs,bk); m.fq(F,0,12,0,.35,-.01,CON); [m.window(F,*h,cols=1,trim=BLK,tw=.06,**K) for h in hs]
    flat(m,-X,X,-Z,Z,RF,PT,'#8f8b84')
    for i in range(4):   # roof patios with stair hatches
        x = -X+i*U; m.box(x+.35,x+U-.2,RF,RF+.07,1.0,Z-.35,'#9a7a56',skip='o'); T = RF+2.45
        for F,L in sides(x+.3,x+1.75,-3.2,.9):
            h = [(.28,1.12,RF+.1,RF+2.1)] if F.n[1] > .5 else []; m.wall(F,0,L,RF,T,h,bk); [m.door(F,*k,'#3a4147',reveal=.06,rcol=BLK) for k in h]
        m.box(x+.24,x+1.81,T-.02,T+.1,-3.26,.98,BLK,'Metal')
        if i and m.lod < 3: m.box(x-.05,x+.05,RF,RF+1.5,1.0,Z-.4,K_,'Metal',skip='o')
    m.rail([(-X+.12,PT+.04,-2.5),(-X+.12,PT+.04,Z-.12),(X-.12,PT+.04,Z-.12),(X-.12,PT+.04,-2.5)],.8,BLK,.13)
if __name__ == '__main__': build_all('Cedar-Black-Townhomes',model)
