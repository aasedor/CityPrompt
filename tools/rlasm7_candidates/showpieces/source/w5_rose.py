from wow import *
STEM,PINK,GOLD = ['#2f6b4a','#3f8259','#5a9a62'],['#fbe3e6','#f6b9c8','#ec86a6','#dd5f8c'],'#e9b93a'
def model(m):
    Y0,YW,YT = .3,25.0,41.0; r = lambda y: 3.3*sqrt(1+((YW-y)/(17.5 if y < YW else 10.5))**2); R = m.r
    # leaning straight members that weave a hyperboloid stem
    n = [20,14,8,5][m.lod]; P = lambda a,y: (r(y)*cos(a),y,r(y)*sin(a)); S = [12,7,4,2][m.lod]; tw = 2.1
    for s in (1,-1):
        for i in range(n):
            L = [P(2*pi*i/n+s*tw*(math.atan((y-YW)/14)),y) for y in (Y0+(YT-Y0)*j/S for j in range(S+1))]
            for j,(a,b) in enumerate(zip(L,L[1:])): m.beam(a,b,.3 if m.lod < 3 else .5,.3 if m.lod < 3 else .5,C(STEM[0 if s > 0 else 1]).t(.9+.25*j/S),'Metal',False)
    if m.lod < 3:
        for y in (6,12,18,25,32,37,41):
            k = q(m,30,8); [m.beam(P(2*pi*i/k,y),P(2*pi*(i+1)/k,y),.2,.24,STEM[2],'Metal',False) for i in range(k)]
    # glass lift and a stair that winds around it
    k = q(m,12,5); m.cyl(0,0,.2,YT+3.4,1.25,'#5f7f8a',n=k); 
    if m.lod < 2: [m.beam((1.3*cos(a),.2,1.3*sin(a)),(1.3*cos(a),YT+3.4,1.3*sin(a)),.09,.09,'#e9efe9','Metal',False) for a in (2*pi*i/6 for i in range(6))]
    N = [216,90,36,14][m.lod]; tn = 11.0; h = lambda i: (r(Y0+(YT-Y0)*i/N) if 0 else 1)
    for i in range(N):
        a0,a1 = 2*pi*tn*i/N,2*pi*tn*(i+1)/N; y = .3+(YT-.3)*(i+1)/N; ri,ro = 1.4,2.75
        m.poly([(ri*cos(a0),y,ri*sin(a0)),(ro*cos(a0),y,ro*sin(a0)),(ro*cos(a1),y,ro*sin(a1)),(ri*cos(a1),y,ri*sin(a1))],C('#e4d9bd').t(.95+.06*(i%2)),up=(0,1,0))
        if m.lod < 2: m.beam((ro*cos(a0),y+1.0,ro*sin(a0)),(ro*cos(a1),y+1.0+(YT-.3)/N,ro*sin(a1)),.05,.05,'#e9efe9','Metal',False); m.beam((ro*cos(a0),y-.1,ro*sin(a0)),(ro*cos(a1),y-.1+(YT-.3)/N,ro*sin(a1)),.05,.26,'#e9efe9','Metal',False)
    # flower: a round viewing deck held inside five curling petals
    k = q(m,48,10); C_ = lambda rr,y: [(rr*cos(2*pi*i/k),y,rr*sin(2*pi*i/k)) for i in range(k)]
    grid(m,[C_(1.3,YT-3.4),C_(3.6,YT-2.4),C_(6.2,YT-.9),C_(7.7,YT)],lambda i,j: STEM[min(2,i)],out=(0,YT+8,0),loop=True); annulus(m,C_(7.7,YT),C_(1.3,YT),lambda i: C(GOLD).t(.92+.1*(i%2))); m.rail(C_(7.35,YT)+C_(7.35,YT)[:1],1.1,'#fff6e0',.3) if m.lod < 3 else None
    U,V = q(m,14,4),q(m,14,4)
    for p in range(5):
        a = 2*pi*p/5+pi/2; up = .35*(p%2)
        def pt(s,t,o=0):
            rr = 6.6+10.4*s*(1-.17*(1-abs(t))**3*s**5)-2.6*abs(t)**3*s**2; w = .50+.10*sin(pi*s)-.02*s; ang = a+t*w*(1.02 if s < .8 else 1.02); y = YT-1.0+up*s+2.2*s+2.3*s**2.2+1.5*t*t*s-1.0*max(0,s-.8)*5*(.4+t*t)*.5
            return (rr*cos(ang),y-o,rr*sin(ang))
        G = [[pt(i/U,-1+2*j/V) for j in range(V+1)] for i in range(U+1)]; col = lambda i,j: mix(PINK,(i/U)**.8*.95).t(1-.05*abs(math.sin((j/V-.5)*14)))
        grid(m,G,col,out=(0,-300,0)); B = [[pt(i/U,-1+2*j/V,.28*(1-.6*i/U)) for j in range(V+1)] for i in range(U+1)]; grid(m,B,lambda i,j: mix(['#f0b3c6','#e07fa2'],i/U),out=(0,600,0))
        for ed in ([(U,j) for j in range(V+1)],[(i,0) for i in range(U+1)],[(i,V) for i in range(U+1)]):
            for (i0,j0),(i1,j1) in zip(ed,ed[1:]): m.poly([G[i0][j0],G[i1][j1],B[i1][j1],B[i0][j0]],'#e98fae',up=(cos(a),0,sin(a)))
        if m.lod < 3: # sepal struts back to the stem
            for t in (-.45,.45): m.beam(P(a+t*.4,YT-7),pt(.4,t,.35),.24,.24,STEM[1],'Metal',False)
    for i in range([30,18,9,0][m.lod]):   # golden stamens light the deck at night
        a = i*2.399; rr = 1.7+1.5*((i*7)%10)/10; hh = 2.6+1.3*((i*3)%7)/7; e = (rr*1.35*cos(a),YT+hh,rr*1.35*sin(a)); m.beam((rr*.95*cos(a),YT,rr*.95*sin(a)),e,.07,.07,GOLD,'Metal',False); m.box(e[0]-.17,e[0]+.17,e[1],e[1]+.34,e[2]-.17,e[2]+.17,'#ffd766','Light')
    m.cyl(0,0,YT+3.4,YT+3.8,1.6,GOLD,n=k//3+3)
    # ground: three leaf canopies over tickets, café and bikes
    disc(m,[(16.4*cos(2*pi*i/k),.12,16.4*sin(2*pi*i/k)) for i in range(k)],'#cfc6b2'); grid(m,[C_(16.4,0),C_(16.4,.12)],'#b3a994',out=(0,0,0),loop=True)
    for p in range(3):
        a = pi/2+2*pi*p/3; W,H_ = q(m,12,4),q(m,8,4)
        def lf(s,t,o=0): rr = 5.4+10.6*s; w = 3.5*sin(pi*(s*.93+.05))**.8; x = t*w; y = 5.0-1.1*s+1.5*sin(pi*s)-.75*t*t*w*.3-o; return (rr*cos(a)-x*sin(a),y,rr*sin(a)+x*cos(a))
        G = [[lf(i/W,-1+2*j/H_) for j in range(H_+1)] for i in range(W+1)]; grid(m,G,lambda i,j: mix(['#3f7d4c','#6aa35a','#93bd63'],i/W).t(1.0 if j != H_//2 else 1.2),out=(0,-300,0)); grid(m,[[lf(i/W,-1+2*j/H_,.16) for j in range(H_+1)] for i in range(W+1)],'#b58a55',out=(0,600,0))
        u,v = np.array([cos(a),0,sin(a)]),np.array([-sin(a),0,cos(a)])
        for s,t in ((.38,-.62),(.38,.62),(.8,0)): e = lf(s,t,.16); m.beam((e[0],.12,e[2]),e,.22,.22,'#b58a55',caps=False)
        c = u*10.4; F = Frame(*[(c-v*2.2+u*1.5)[i] for i in (0,2)],v[0],v[2]); nrm = F.n[0]*u[0]+F.n[1]*u[2]
        if nrm < 0: F = Frame(*[(c+v*2.2+u*1.5)[i] for i in (0,2)],-v[0],-v[2])
        g = lambda f0,l: (f0,l); fr = [(F,4.4)]; B = Frame(*[F.p(4.4,0,-3)[i] for i in (0,2)],-F.u[0],-F.u[1]); L_ = Frame(*[F.p(0,0,-3)[i] for i in (0,2)],F.n[0],F.n[1]); R_ = Frame(*[F.p(4.4,0,0)[i] for i in (0,2)],-F.n[0],-F.n[1])
        for f,l in ((F,4.4),(B,4.4),(L_,3),(R_,3)): m.wall(f,0,l,.12,3.0,[(.25,l-.25,.3,2.75)],boards('#b58a55',.25,.08)); m.window(f,.25,l-.25,.3,2.75,cols=3 if l > 4 else 2,lamp=.9,curtain=0,room='#d0ae7c',depth=.8)
        m.poly([F.p(-.2,3.05,.2),F.p(4.6,3.05,.2),F.p(4.6,3.05,-3.2),F.p(-.2,3.05,-3.2)],'#8a9a55',up=(0,1,0)); m.fb(F,-.2,4.6,2.95,3.05,-3.2,.2,'#e4d9bd',skip='t')
if __name__ == '__main__': print(build_all('Wild-Rose-Lookout',model)[0])
