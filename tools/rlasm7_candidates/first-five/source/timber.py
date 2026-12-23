from kit import *
T, TD, TL, BLK, GRN = '#c98d4f', '#a87038', '#d9a468', '#23272b', ['#4f7338','#5f8442','#44672f','#6f9150']
X, ZF, ZB = 11.0, 9.6, -10.4; W, D = 22.0, 20.0
G, FH, N = 4.7, 3.3, 7; RF = G+FH*N; PT = RF+.55; BW = W/6
PL = {(6,3),(5,2),(4,4),(4,5),(3,4),(2,0),(2,2),(2,5)}     # planted loggias (floor, bay), read from the reference
def model(m):
    vb = boards(T,.3,.08); A = front(-X,ZF); cw, bh = .52, .5
    fy = lambda i: G+FH*i
    hs = [(b*BW+cw/2,(b+1)*BW-cw/2,fy(i)+(bh if (i,b) not in PL else .12),fy(i+1)) for i in range(N) for b in range(6)]
    gh = [(b*BW+cw/2,(b+1)*BW-cw/2,.2,4.1) for b in range(6)]
    def grid(d):    # exposed glulam grid, planks on the posts, lighter beams
        return lambda mm,F,u0,u1,y0,y1,dd: mm.fq(F,u0,u1,y0,y1,dd,C(T))
    m.wall(A,0,W,0,PT,hs+gh,grid(0))
    if m.lod < 3:
        for b in range(7):
            u = min(max(b*BW,cw/2-.02),W-cw/2+.02); m.fb(A,u-cw/2+.06,u+cw/2-.06,0,PT-.1,0,.16,C(TL).t(1-.03*(b%2)),skip='bo')
        for i in range(N+1): m.fb(A,0,W,fy(i)+.04,fy(i)+bh-.06,0,.1,C(T).t(.96),skip='blr')
    for i in range(N):
        for b in range(6):
            h = hs[i*6+b]
            if (i,b) in PL:
                m.window(A,*h,frame=BLK,cols=3,reveal=1.5,rcol=C(TD).t(.95),room='#b08a5a',depth=1)
                a,c,y = h[0]-.12,h[1]+.12,fy(i)+.02
                m.fb(A,a,c,y,y+1.0,.0,.95,TL,skip='b'); 
                if m.lod < 2:
                    for q in range(1,5): u = a+(c-a)*q/5; m.fq(A,u-.012,u+.012,y,y+1,.955,C(TD).t(.8))
                m.fq(A,a+.1,c-.1,y+.9,y+.95,.0,'#4b3d2c')
                if m.lod < 3:
                    n = [6,4,2][m.lod]
                    for q in range(n):
                        u = a+.35+(c-a-.7)*q/max(1,n-1); p = A.p(u,y+1.15+m.r.uniform(-.05,.2),.5+m.r.uniform(-.1,.35)); m.shrub(*p,.42 if m.lod<2 else .7,GRN,.45)
                    if m.lod == 0:
                        for q in range(5): u = m.r.uniform(a+.3,c-.3); p = A.p(u,y+.72,1.0); m.shrub(*p,.24,GRN,.42)
            else: m.window(A,*h,frame=BLK,cols=4,transom=h[2]+.75,reveal=.32,rcol=TD,room='#8f7c62',lamp=.22,curtain=.4,bar=.07)
    for b,h in enumerate(gh):
        dr = b in (2,3); m.window(A,*(h if not dr else (h[0],h[1],.04,h[3])),frame=C(TD) if dr else BLK,cols=4 if not dr else 2,transom=2.75,reveal=.5,rcol=TD,room='#c39a62',lamp=.9,curtain=0,depth=2.6,bar=.08 if not dr else .13,mat='Solid' if dr else 'Metal')
    # entry canopy: thin timber deck on a deeper beam
    m.fb(A,1.9,14.9,4.42,4.62,.1,3.3,TL,skip='b'); m.fb(A,1.8,15.0,4.62,4.78,.1,3.4,C(T).t(.92),skip='b')
    if m.lod < 2:
        for q in range(9): u = 2.3+q*1.53; m.fb(A,u-.07,u+.07,4.2,4.42,.1,3.0,TD,skip='bt')
        for q in range(4): u = 3.8+q*3; m.fb(A,u-.12,u+.12,4.36,4.42,1.5,1.74,'#ffe2b0','Light',skip='bt')
    # sides and rear: vertical boards, slot windows, belt courses
    for F,L,cs in ((right(X,ZF),D,(1.1,6.2,9.0,14.2,17.0)),(left(-X,ZB),D,(3.0,5.8,11.0,13.8,18.9)),(rear(X,ZB),W,(2.0,5.2,8.4,13.6,16.8,20.0))):
        w = .5 if F.n[0] else .85
        q = [(c-w,c+w,fy(i)+.45,fy(i)+2.85) for i in range(N) for c in cs]; g = [(c-w,c+w,.9,3.6) for c in cs[1:]]
        m.wall(F,0,L,0,PT,q+g,vb)
        for h in q+g: m.window(F,*h,frame=BLK,cols=1 if w<.6 else 2,transom=h[2]+.7,reveal=.22,rcol=TD,room='#8f7c62',curtain=.4)
        if m.lod < 2:
            for i in range(N+1): m.fb(F,0,L,fy(i)-.05,fy(i)+.12,0,.05,C(TD).t(1.05),skip='blr')
        m.fb(F,0,L,0,.35,0,.05,'#6b655c',skip='bo')
    # roof garden
    m.poly([(-X,RF,ZB),(X,RF,ZB),(X,RF,ZF),(-X,RF,ZF)],'#b98a58',up=(0,1,0)); c = .16
    for a in ((-X,X,ZF-.3,ZF+.18),(-X,X,ZB-.06,ZB+.3),(-X-.06,-X+.3,ZB,ZF),(X-.3,X+.06,ZB,ZF)): m.box(a[0],a[1],PT-.02,PT+c-.06,a[2],a[3],C(TD).t(.85))
    if m.lod < 3:
        for a,F in (((-X+.3,ZF-.3),front(-X+.3,ZF-.3)),): pass
        for F,L in ((rear(X-.3,ZF-.3),W-.6),(front(-X+.3,ZB+.3),W-.6),(left(X-.3,ZB+.3),D-.6),(right(-X+.3,ZF-.3),D-.6)): m.fq(F,0,L,RF,PT,0,TD)
        m.rail([(-X+.15,PT+.1,ZB+.15),(-X+.15,PT+.1,ZF-.1),(X-.15,PT+.1,ZF-.1),(X-.15,PT+.1,ZB+.15),(-X+.15,PT+.1,ZB+.15)],.6,BLK,.25)
    soil = RF+.45; beds = [(-10.6,10.6,5.0,9.2),(-10.6,-6.4,-10,5.0),(-5.2,4.6,-.2,3.4),(7.2,10.6,-1,5.0),(-6.4,-1.5,-10,-6.8)]
    for a in beds: m.box(a[0],a[1],RF,soil,a[2],a[3],'#51632f',skip='o'); 
    dens = [1.9,2.7,3.8,5.5][m.lod]
    for a in beds:
        nx,nz = max(1,round((a[1]-a[0])/dens)),max(1,round((a[3]-a[2])/dens))
        for i in range(nx):
            for j in range(nz):
                x = a[0]+(i+.5)*(a[1]-a[0])/nx+m.r.uniform(-.3,.3); z = a[2]+(j+.5)*(a[3]-a[2])/nz+m.r.uniform(-.25,.25); e = z>7 or x<-8; r = dens*.48*m.r.uniform(.85,1.1); h = r*(m.r.uniform(1.0,1.5) if e else m.r.uniform(.55,.9)); h = min(h,1.75)
                m.shrub(min(max(x,-10.3),10.3),soil+h*.45,min(max(z,-9.8),8.9),r,GRN,h)
    # rooftop pavilion and mechanical screen
    x0,x1,z0,z1 = -.8,7.4,-9.6,-2.6; H = 3.2
    for F,L in ((front(x0,z1),x1-x0),(right(x1,z1),z1-z0),(rear(x1,z0),x1-x0),(left(x0,z0),z1-z0)):
        f = F.n[1]>0; h = [(1.0,2.1,RF+.05,RF+2.35),(3.4,6.6,RF+.7,RF+2.35)] if f else [(L/2-.8,L/2+.8,RF+.9,RF+2.3)]
        m.wall(F,0,L,RF,RF+H,h,vb); [m.window(F,*q,frame=BLK,cols=2 if q[1]-q[0]>1.5 else 1,room='#b08a5a') for q in h]
    m.box(x0-.35,x1+.35,RF+H,RF+H+.22,z0-.35,z1+.8,'#6a6158')
if __name__ == '__main__': build_all('Mass-Timber-Midrise', model)
