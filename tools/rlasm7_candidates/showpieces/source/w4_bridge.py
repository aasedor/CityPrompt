from wow import *
ST = ['#cdbfa6','#c4b59b','#d6c9b2','#bcad93']; HX,HZ,DY,AX = 31.0,9.0,7.4,14.0
PAL = [('#b8432f','#4a4d52'),('#e0a636','#5a3a30'),('#2f6d8c','#3f4246'),('#e8e2d2','#8f3a2c'),('#3f7d5c','#47484c'),('#d9764a','#3d4a55'),('#7a4a7c','#47484c'),('#8fb7c4','#5a3a30')]
def model(m):
    stn = brick(ST,1.1,.42,.03,(1,2,None)); K = dict(frame='#f0ece2',rcol='#f0ece2',mat='Solid',bar=.08)
    n = q(m,28,6); xs = [-AX+2*AX*i/n for i in range(n+1)]; ay = lambda x: .3+5.9*sqrt(max(0,1-(x/AX)**2))
    # path and cycle track carried under the arch
    m.box(-AX,AX,0,.06,-HZ-1.5,HZ+1.5,'#a9a59b',skip='o'); m.poly([(-5.5,.075,-HZ-1.5),(5.5,.075,-HZ-1.5),(5.5,.075,HZ+1.5),(-5.5,.075,HZ+1.5)],'#6b6d70',up=(0,1,0)); m.poly([(6.3,.075,-HZ-1.5),(9.0,.075,-HZ-1.5),(9.0,.075,HZ+1.5),(6.3,.075,HZ+1.5)],'#3f7f74',up=(0,1,0))
    if m.lod < 2: [m.poly([(-.08,.09,z),(.08,.09,z),(.08,.09,z+1.4),(-.08,.09,z+1.4)],'#efece2',up=(0,1,0)) for z in (-9.6,-6.4,-3.2,0,3.2,6.4,9.0)]
    grid(m,[[(x,ay(x),z) for x in xs] for z in (-HZ,-HZ/3,HZ/3,HZ)],lambda i,j: C('#d9ccb5').t(.92+.05*(j%2)),out=(0,60,0))
    for F,s in ((front(-HX,HZ),1),(rear(HX,-HZ),-1)):
        u = lambda x: x+HX
        for a,b in zip(xs,xs[1:]): m.poly([F.p(u(a),ay(a),0),F.p(u(b),ay(b),0),F.p(u(b),DY-.5,0),F.p(u(a),DY-.5,0)],C(ST[0]).t(1),up=(0,0,s))
        if m.lod < 2:   # arch ring stones
            for i,(a,b) in enumerate(zip(xs,xs[1:])): k = 1.085; m.poly([F.p(u(a),ay(a),.06),F.p(u(b),ay(b),.06),F.p(u(b*k),ay(b)*k+.12,.06),F.p(u(a*k),ay(a)*k+.12,.06)],C(['#a58d6d','#b39a78'][i%2]),up=(0,0,s))
        for a,b in ((0,HX-AX),(HX+AX,2*HX)):   # shops in the bridge foot
            hs = [(a+1.3+i*5.1,a+1.3+i*5.1+3.9,.25,3.7) for i in range(3)]; up = [(c+.9,c+3.0,4.6,6.2) for c,_,_,_ in hs]; m.wall(F,a,b,0,DY-.5,hs+up,stn)
            for i,h in enumerate(hs):
                m.window(F,*h,cols=3,transom=2.7,lamp=.9,curtain=0,kick=.5,room='#c9a878',depth=2.4,**{**K,'frame':'#2b2f33'})
                if m.lod < 3: c = PAL[(i*3+(1 if a else 0)+(2 if s < 0 else 0))%8][0]; m.poly([F.p(h[0]-.15,3.75,.02),F.p(h[1]+.15,3.75,.02),F.p(h[1]+.15,3.1,1.35),F.p(h[0]-.15,3.1,1.35)],c,up=(0,1,0)); m.poly([F.p(h[0]-.15,3.1,1.35),F.p(h[1]+.15,3.1,1.35),F.p(h[1]+.15,2.85,1.35),F.p(h[0]-.15,2.85,1.35)],C(c).t(.85),up=(0,0,s))
            [m.window(F,*h,cols=2,**K) for h in up]
        m.fb(F,-.15,2*HX+.15,DY-.5,DY,-.3,.35,'#e2d6c0',skip='b')
    m.poly([(-HX,DY,-HZ),(HX,DY,-HZ),(HX,DY,HZ),(-HX,DY,HZ)],'#b7a68c',up=(0,1,0))
    if m.lod < 2:   # herringbone-toned lane paving
        for i in range(31): m.poly([(-HX+i*2,DY+.02,-2.6),(-HX+i*2+1.0,DY+.02,-2.6),(-HX+i*2+1.0,DY+.02,2.6),(-HX+i*2,DY+.02,2.6)],'#a5937a',up=(0,1,0))
    # ends: grand stairs between planted terraces, with a lift tower on each side
    for s in (1,-1):
        E = right(HX,HZ) if s > 0 else left(-HX,-HZ); m.wall(E,0,2*HZ,0,DY,[],stn); N = [38,19,10,5][m.lod]; run = 12.4
        for i in range(N):
            h = DY*(N-i)/N; m.fb(E,5.2,12.8,0,h,run*i/N,run*(i+1)/N,C('#d8ccb6').t(.97+.05*(i%2)),skip='bo')
        for u0,u1 in ((1.0,4.9),(13.1,17.0)):
            for j in range(4): h = DY*(4-j)/4-.6; m.fb(E,u0,u1,0,h,run*j/4,run*(j+1)/4,ST[j%4],skip='bo'); [m.shrub(*E.p(u0+.6+i*.9,h+.3,run*(j+.5)/4),.6,PL,.6) for i in range(4)] if m.lod < 2 else m.fb(E,u0+.2,u1-.2,h,h+.5,run*j/4+.2,run*(j+1)/4-.2,PL[0],skip='bo')
        if m.lod < 3: [m.rail([E.p(v,DY,0),E.p(v,.0,run)],1.0,'#2b2f33',.4) for v in (5.25,9.0,12.75)]
        lx = s*(HX-1.7); T = DY+4.6
        for f,l in sides(lx-1.5,lx+1.5,-HZ-3.2,-HZ): m.wall(f,0,l,0,T,[(.3,l-.3,.3,T-.4)] if f.n[1] > -.5 or 1 else [],plain('#2b2f33')); m.window(f,.3,l-.3,.3,T-.4,cols=2,rows=4,lamp=.4,curtain=0,depth=.6,room='#b5432f',frame='#2b2f33')
        m.box(lx-1.8,lx+1.8,T,T+.25,-HZ-3.5,-HZ+.3,'#b5432f','Metal')
    # sixteen gabled homes face the lane and the view, with a belvedere at mid-span
    ws = [5.0,4.3,5.6,4.6,5.2,4.8,4.2]; R = random.Random(4)
    for s in (1,-1):
        x = -HX+1.0; idx = 0 if s > 0 else 3
        for i in range(12):
            if abs(x+2.4) < 3.0 or -3.4 < x < 2.8: x = 3.4
            w = ws[(i+idx)%7]
            if x < 0 and x+w > -3.0: x = 3.4; 
            if x+w > HX-.6: break
            if s < 0 and (x < -HX+4.2 or x+w > HX-4.2):
                x += w+.02 if x < 0 else 9; continue
            col,roof = PAL[(i*3+idx)%8]; fl = 2+((i*5+idx)%3 > 0); ev = DY+2.9*fl+.3; pk = ev+w*.62; F = front(x,HZ-.25) if s > 0 else rear(x+w,-HZ+.25)
            wins = [(c-.5,c+.5,DY+2.9*k+.95,DY+2.9*k+2.45) for k in range(fl) for c in (w*.28,w*.72)]+[(w/2-.4,w/2+.4,ev+.35,ev+1.35)] if w > 4.5 else [(w/2-1.1,w/2+1.1,DY+2.9*k+.8,DY+2.9*k+2.45) for k in range(fl)]
            wins = [h for h in wins if h[3] < ev]; bk = [(w/2-.5,w/2+.5,DY+.05,DY+2.2)]+[(c-.45,c+.45,DY+2.9*k+1.0,DY+2.9*k+2.4) for k in range(1,fl) for c in (w*.28,w*.72)]+([(.5,w/2-.8,DY+.9,DY+2.2)] if w > 4.4 else [])
            house(m,F,w,5.6,DY,ev,pk,lap(col,.2) if (i+idx)%2 else plain(col),col,roof,wins,bk,trim='#f0ece2',ov=.18)
            if m.lod < 3:
                if (i+idx)%3 == 0: m.fb(F,.5,w-.5,DY+2.75,DY+2.9,0,1.15,'#e2d6c0',skip='b'); m.rail([F.p(.55,DY+2.9,.05),F.p(.55,DY+2.9,1.1),F.p(w-.55,DY+2.9,1.1),F.p(w-.55,DY+2.9,.05)],1.0,'#2b2f33',.16)
                m.fb(F,.4,w-.4,DY+.55,DY+.9,.0,.34,'#6b4a33',skip='b'); [m.shrub(*F.p(.8+j*(w-1.6)/3,DY+1.0,.2),.3,['#7f9a55','#c0506a','#d99a3c','#6d8a4a'],.28) for j in range(4)] if m.lod < 2 else None
                ch = F.p(w*.8,0,-3.9); m.box(ch[0]-.3,ch[0]+.3,ev,pk+.7,ch[2]-.3,ch[2]+.3,'#9a5a42',skip='o')
            x += w+.02
    for s in (1,-1):   # parapets, belvedere and lane lights
        F = front(-HX,HZ) if s > 0 else rear(HX,-HZ)
        if m.lod < 3: m.rail([F.p(HX-3.2,DY,.25),F.p(HX-2.4,DY,1.9),F.p(HX+2.4,DY,1.9),F.p(HX+3.2,DY,.25)],1.1,'#2b2f33',.16)
        m.poly([F.p(HX-3.4,DY-.01,0),F.p(HX-2.5,DY-.01,2.05),F.p(HX+2.5,DY-.01,2.05),F.p(HX+3.4,DY-.01,0)],'#d8ccb6',up=(0,1,0)); m.poly([F.p(HX-3.4,DY-.35,0),F.p(HX-2.5,DY-.35,2.05),F.p(HX+2.5,DY-.35,2.05),F.p(HX+3.4,DY-.35,0)],'#c4b59b',up=(0,-1,0)); m.fb(F,HX-2.5,HX+2.5,DY-.35,DY-.01,2.0,2.05,'#c4b59b')
        if m.lod < 3: x,_,z = F.p(HX,0,-3.6); m.box(x-.9,x+.9,DY,DY+.5,z-.9,z+.9,'#6b6a64',skip='o'); m.cyl(x,z,DY+.5,DY+3.0,.13,'#6b5845',n=6,cap=False); [m.shrub(x+a,DY+4.0+h,z+b,r,PL,r) for a,b,h,r in ((0,0,.5,1.5),(.7,.4,-.2,1.0),(-.6,-.5,0,1.1))]
    if m.lod < 2:
        for i in range(12): x = -27+i*4.9; m.beam((x,DY+4.6,-3.4),(x,DY+4.6,3.4),.03,.03,'#2b2f33','Metal',False); [m.box(x-.12,x+.12,DY+4.25,DY+4.55,z-.12,z+.12,'#ffe2b0','Light') for z in (-1.8,0,1.8)]
if __name__ == '__main__': print(build_all('The-Living-Bridge',model)[0])
