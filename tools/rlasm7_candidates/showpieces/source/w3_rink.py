from wow import *
RI,RO,SW = 17.5,27.0,1.86*pi; A0 = pi/2+.18; TIM = ['#b47c48','#a87040','#c08a56']
def model(m):
    n = q(m,112,16); f = lambda i: i/n; ang = lambda t: A0+SW*t; ht = lambda t: .12+8.4*(t*t*(3-2*t)*.35+t*.65); P = lambda r,t,y=0: (r*cos(ang(t)),ht(t)+y,r*sin(ang(t))); D = lambda r,t,y: (r*cos(ang(t)),y,r*sin(ang(t))); R = m.r
    # rising roof: a red walking ribbon beside a strip of prairie meadow
    T = [f(i) for i in range(n+1)]; W = [(RI,'#d8d2c4'),(RI+.5,'#d8d2c4'),(RI+.5,'#b5432f'),(RI+4.3,'#b5432f'),(RI+4.3,'#d8d2c4'),(RI+4.7,'#d8d2c4'),(RI+4.7,'#8c9450'),(RO-.4,'#8c9450'),(RO-.4,'#d8d2c4'),(RO,'#d8d2c4')]
    for (r0,c),(r1,_) in list(zip(W,W[1:]))[::2]: grid(m,[[P(r0,t) for t in T],[P(r1,t) for t in T]],(lambda i,j,c=c: C(c).t(.93+.12*((j*5)%7)/6) if c == '#8c9450' else C(c)),out=(0,-500,0))
    for r in (RI,RO): grid(m,[[D(r,t,max(0,ht(t)-.55)) for t in T],[P(r,t) for t in T]],'#e4dfd2',out=(0,0,0) if r == RO else None)
    grid(m,[[D(RI,t,max(0,ht(t)-.55)) for t in T],[D(RO,t,max(0,ht(t)-.55)) for t in T]],'#c49a68',out=(0,500,0))
    if m.lod < 3:
        g = q(m,300,40)
        for i in range(g): t = R.uniform(.03,.985); r = R.uniform(RI+5.0,RO-.7); p = P(r,t); m.tuft(p[0],p[1]-.02,p[2],R.uniform(.35,.75),.45,C(R.choice(['#9aa356','#b3a65c','#7f8f4a','#c9b56a','#a45f86'])))
        for r in (RI+.2,RO-.2): m.rail([P(r,t) for t in T[(4 if m.lod == 0 else 2):]],1.08,'#e9e6dd',.34)
        for i in range(2,n,6 if m.lod == 0 else 10): p = P(RI+4.5,T[i]); m.box(p[0]-.09,p[0]+.09,p[1],p[1]+.55,p[2]-.09,p[2]+.09,'#ffe2b0','Light')
    # rooms tucked below: solid stone at the toe, glass and timber once there is headroom
    for i in range(n):
        t0,t1 = T[i],T[i+1]; h = max(0,ht(t0)-.55)
        for r,s in ((RO-1.3,1),(RI+1.3,-1)):
            a,b = ang(t0),ang(t1); o = (s*cos(a),0,s*sin(a)); q4 = lambda rr,lo,hi0,hi1: [(rr*cos(a),lo,rr*sin(a)),(rr*cos(b),lo,rr*sin(b)),(rr*cos(b),hi1,rr*sin(b)),(rr*cos(a),hi0,rr*sin(a))]; h1 = max(0,ht(t1)-.55)
            if h1 < .05: continue
            if h < 2.7: m.poly(q4(r,0,h,h1),C('#a79c8a').t(R.uniform(.92,1.06)),up=o); continue
            if m.lod == 3: m.poly(q4(r,0,h,h1),C('#6a777d').t(R.uniform(.92,1.06)),up=o); continue
            solid = (i//4)%5 == 0 and s > 0
            if solid: [m.poly([(r*cos(a+(b-a)*u/3),0,r*sin(a+(b-a)*u/3)),(r*cos(a+(b-a)*(u+1)/3),0,r*sin(a+(b-a)*(u+1)/3)),(r*cos(a+(b-a)*(u+1)/3),h+(h1-h)*(u+1)/3,r*sin(a+(b-a)*(u+1)/3)),(r*cos(a+(b-a)*u/3),h+(h1-h)*u/3,r*sin(a+(b-a)*u/3))],C(TIM[(i+u)%3]),up=o) for u in range(3)]
            else:
                w = C(R.choice(['#c9a878','#b8976a','#a98f70','#8f9698'])); m.poly(q4(r-s*2.0,0,h,h1),w.t(R.uniform(.95,1.2)),up=o); m.poly(q4(r,0,h,h1),'#a9c6d2','Glazing',up=o)
            if m.lod < 2:
                m.beam((r*cos(a),0,r*sin(a)),((r+s*.0)*cos(a),h,r*sin(a)),.16,.3,'#b47c48',caps=False)
                if h > 5.4 and not solid: m.beam((r*cos(a),3.9,r*sin(a)),(r*cos(b),3.9,r*sin(b)),.12,.35,'#e4dfd2',caps=False)
                if i%3 == 0 and not solid and m.lod == 0: m.box((r-s)*cos(a)-.12,(r-s)*cos(a)+.12,min(h,3.7)-.4,min(h,3.7)-.18,(r-s)*sin(a)-.12,(r-s)*sin(a)+.12,'#ffe2b0','Light')
            if m.lod == 0 and s > 0 and h > 3: m.beam((RO-.35)*np.array([cos(a),0,sin(a)]),(D(RO-.35,t0,h)),.14,.14,'#b47c48',caps=False)
    # the high end: a glazed prow and lookout over the entrance
    a = ang(1); H = ht(1)-.55; u = np.array([cos(a),0,sin(a)]); o = (-sin(a),0,cos(a)); K = 7
    for i in range(K):
        r0,r1 = RI+1.3+(RO-RI-2.6)*i/K,RI+1.3+(RO-RI-2.6)*(i+1)/K; b = [u*r0,u*r1,u*r1+[0,H,0],u*r0+[0,H,0]]; back = np.array(o)*-2.2
        if m.lod == 3: m.poly(b,'#6a777d',up=o); continue
        m.poly([p+back for p in b],'#c9a878',up=o); m.poly(b,'#a9c6d2','Glazing',up=o); m.beam(u*r0,u*r0+[0,H,0],.18,.3,'#b47c48',caps=False); m.beam(u*r0+[0,3.9,0],u*r1+[0,3.9,0],.14,.3,'#e4dfd2',caps=False)
        if i in (3,4): m.poly([u*(r0+.08)+np.array(o)*.05,u*(r1-.08)+np.array(o)*.05,u*(r1-.08)+np.array(o)*.05+[0,2.6,0],u*(r0+.08)+np.array(o)*.05+[0,2.6,0]],'#b5432f',up=o)
    m.beam(u*(RI+1.3+(RO-RI-2.6)),u*(RI+1.3+(RO-RI-2.6))+[0,H,0],.18,.3,'#b47c48',caps=False) if m.lod < 3 else None
    if m.lod < 3: m.rail([P(RI+.2,1),P(RO-.2,1)],1.08,'#e9e6dd',.34)
    # ice, dasher boards and a halo of lights hung from one leaning mast
    k = q(m,64,12); C_ = lambda r,y: [(r*cos(2*pi*i/k),y,r*sin(2*pi*i/k)) for i in range(k)]
    disc(m,C_(RI+1.3,.05),'#c6c1b6'); disc(m,C_(14.2,.1),'#dcebf2')
    if m.lod < 3:
        annulus(m,C_(9.0,.115),C_(8.75,.115),'#2f6fb5'); annulus(m,C_(3.0,.115),C_(2.75,.115),'#c23b34'); grid(m,[C_(14.2,.05),C_(14.2,1.05)],'#f2f1ec',out=(0,0,0),loop=True); annulus(m,C_(14.35,1.05),C_(14.1,1.05),'#b5432f')
        grid(m,[C_(14.2,.1),C_(14.2,.35)],'#e0b63c',out=None,loop=True)
        top = (0,15.5,0); m.cyl(0,0,.1,15.5,.28,'#e9e6dd','Metal',8,r1=.14); m.cyl(0,0,.1,.9,.8,'#b5432f',n=10)
        for i in range([18,12,8][m.lod]):
            t = .03+.95*i/[18,12,8][m.lod]; e = P(RI+.25,t,1.1); m.beam(top,e,.05,.05,'#3a3d40','Metal',False)
            for s in ([.35,.55,.75] if m.lod == 0 else [.55]): x,y,z = [top[j]+(e[j]-top[j])*s for j in range(3)]; m.box(x-.17,x+.17,y-.42,y-.08,z-.17,z+.17,'#ffe2b0','Light')
if __name__ == '__main__': print(build_all('Ribbon-Rink',model)[0])
