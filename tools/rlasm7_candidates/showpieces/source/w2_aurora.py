from wow import *
RAMP = ['#12806a','#1fb58a','#5fe0a8','#35b6c9','#3f7fd8','#6a55d2','#a24fc9','#d566b4']; TIM = ['#a8703f','#b57c48','#9a6437','#c08a55']
E = lambda a,rx,rz,y=0: (rx*cos(a),y,rz*sin(a))
def model(m):
    F = pi/2; near = lambda a,w: exp(-((((a-F+pi)%(2*pi))-pi)/w)**2)
    ov = lambda rx,rz,n: [(rx*cos(2*pi*i/n),rz*sin(2*pi*i/n)) for i in range(n)]
    n = q(m,72,12); y3 = lambda L,y: [(x,y,z) for x,z in L]
    disc(m,y3(ov(36,25,n),.12),'#b9b6ae'); grid(m,[y3(ov(36,25,n),0),y3(ov(36,25,n),.12)],'#9d9a92',out=(0,0,0),loop=True)
    # foyer: a glass oval with two floating balconies around the timber hall
    G = ov(27,17,n); curtain(m,G,.12,13.6,deep=.05,lit=0,bars=(4.6,9.2),room=('#7d8a90',),mw=.14) if m.lod > 1 else None
    if m.lod < 2:
        for i in range(n):
            a,b = G[i],G[(i+1)%n]; m.poly([(a[0],.12,a[1]),(b[0],.12,b[1]),(b[0],13.6,b[1]),(a[0],13.6,a[1])],'#a9c6d2','Glazing',up=(a[0],0,a[1])); m.beam((a[0],.12,a[1]),(a[0],13.6,a[1]),.14,.2,'#e6e4dd','Metal',False)
            for y in (4.6,9.2): m.beam((a[0],y,a[1]),(b[0],y,b[1]),.1,.12,'#e6e4dd','Metal',False)
        for y in (4.7,9.3):
            O,I = ov(25.2,15.2,n),ov(19,11,n); annulus(m,y3(O,y),y3(I,y),'#c9b08a'); annulus(m,y3(O,y-.4),y3(I,y-.4),'#e9dfcb',-1); grid(m,[y3(O,y-.4),y3(O,y+1.0)],'#efe6d4',out=(0,y,0),loop=True)
            for i in range(0,n,4): x,z = O[i]; m.box(x*.93-.14,x*.93+.14,y-.62,y-.42,z*.93-.14,z*.93+.14,'#ffe2b0','Light')
    # the hall itself: a slatted timber vessel rising through the roof
    k = q(m,96,12); H = ov(19,11,k)
    for i in range(k):
        a,b = H[i],H[(i+1)%k]; m.poly([(a[0],.12,a[1]),(b[0],.12,b[1]),(b[0]*1.05,19,b[1]*1.05),(a[0]*1.05,19,a[1]*1.05)],C(TIM[(i*3)%4]).t(.95+.1*((i*7)%5)/4),up=(a[0],0,a[1]))
    grid(m,[[ (x*s,y,z*s) for x,z in H] for s,y in ((1.05,19),(1.03,19.7),(.92,20.6),(.7,21.5),(.4,22.1),(.02,22.3))],lambda i,j: ['#6e4a2c','#7c8790','#8a959d','#98a2a9','#a5aeb4','#a5aeb4'][i],out=(0,10,0),loop=True); disc(m,[(x*.03,22.31,z*.03) for x,z in H],'#a5aeb4')
    O,I = ov(28.4,18.2,n),ov(19.6,11.5,n); annulus(m,y3(O,14.3),y3(I,14.3),'#7f8a55'); annulus(m,y3(O,13.6),y3(I,13.6),'#efe9dc',-1); grid(m,[y3(O,13.6),y3(O,14.45)],'#e6e4dd',out=(0,14,0),loop=True)
    if m.lod < 2:
        for i in range(0,n,2 if m.lod == 0 else 4): x,z = O[i]; m.shrub(x*.86,14.7,z*.84,.75,PL,.6)
    # the aurora: twisting ribbons that part and lift over the entrance
    N = q(m,176,26); S = [11,7,4,2][m.lod]; hold = {.38:[],.72:[]}
    def rib(a,t):
        e = near(a,.36); y0 = .5+7.4*e; y1 = 18.5+3.6*sin(2*a+.7)+2.2*sin(5*a+1)+3.2*e; y = y0+(y1-y0)*t
        w = 1.5*sin(4*a+2.6*t)+.9*sin(7*a-3*t)+1.4*t+2.2*e*(1-t); return (31+w)*cos(a),y,(20.5+w)*sin(a)
    for i in range(N):
        a = 2*pi*i/N; L = []
        for s in range(S+1):
            t = s/S; x,y,z = rib(a,t); tw = a+.75*sin(3*a+3.2*t); d = .62*(.55+.45*sin(pi*min(1,t*1.05+.02)))*(1 if m.lod < 2 else 2.2 if m.lod == 2 else 4); L.append(((x-d*cos(tw),y,z-d*sin(tw)),(x+d*cos(tw),y,z+d*sin(tw)),mix(RAMP,.06+.62*t+.2*(.5+.5*sin(2*a+1.2))+.1*sin(5*a))))
        for (p0,p1,c0),(r0,r1,c1) in zip(L,L[1:]): m.poly([p0,p1,r1],[c0,c0.t(1.12),c1.t(1.12)],'Solid'); m.poly([p0,r1,r0],[c0,c1.t(1.12),c1],'Solid')
    if m.lod < 3:
        M = q(m,88,20)
        for t in (.3,.7):
            Q = [rib(2*pi*i/M,t) for i in range(M)]; Q = [(x*.985,y,z*.98) for x,y,z in Q]
            for i in range(M): m.beam(Q[i],Q[(i+1)%M],.16,.16,'#dfe3e3','Metal',False)
            if m.lod < 2: [m.beam(Q[i],(Q[i][0]*.86,min(13.9,Q[i][1]),Q[i][2]*.84),.12,.12,'#dfe3e3','Metal',False) for i in range(0,M,4)]
    # entrance
    z = 17.0
    if m.lod < 3:
        m.box(-4.6,4.6,3.6,3.85,z-1,z+4.6,'#e6e4dd','Metal'); [m.box(x,x+1.35,.12,3.0,z-.12,z+.08,'#8a5a34') for x in (-4.3,-2.85,-1.4,.05,1.5,2.95)]; [m.box(x-.1,x+.1,3.5,3.6,z+2,z+2.2,'#ffe2b0','Light') for x in (-3.4,-1.1,1.1,3.4)]
if __name__ == '__main__': print(build_all('Aurora-Hall',model)[0])
