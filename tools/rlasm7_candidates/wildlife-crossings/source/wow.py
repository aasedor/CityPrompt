from basics import *
from math import sin,cos,pi,hypot,exp,sqrt
def q(m, n, lo=6): return max(lo,int(n/[1,1.6,3.2,8][m.lod]))
def mix(cols, t):
    """Smooth colour ramp through sRGB hex stops."""
    t = min(.9999,max(0,t))*(len(cols)-1); i = int(t); f = t-i; a,b = [[int(c[1+k*2:3+k*2],16) for k in range(3)] for c in (cols[i],cols[i+1])]
    return C('#%02x%02x%02x'%tuple(round(x+(y-x)*f) for x,y in zip(a,b)))
def grid(m, P, col, mat='Solid', out=None, loop=False):
    """Smooth-shaded surface from a rows x cols point lattice. col: colour or f(i,j). out: point the surface faces away from."""
    P = np.array(P,float); nr,nc = P.shape[:2]; J = lambda j: j%nc if loop else min(nc-1,max(0,j))
    dv = np.zeros_like(P); du = np.zeros_like(P)
    for i in range(nr): du_i = P[min(nr-1,i+1)]-P[max(0,i-1)]; dv[i] = du_i
    for j in range(nc): du[:,j] = P[:,J(j+1)]-P[:,J(j-1)]
    N = np.cross(du,dv); L = np.linalg.norm(N,axis=2,keepdims=True); N = N/np.where(L<1e-9,1,L); s = 1
    if out is not None and np.sum(N*(P-np.array(out,float))) < 0: N = -N; s = -1
    v,n,c,ix = m.g[mat]; b = len(v)
    for i in range(nr):
        for j in range(nc): v.append(P[i,j]); n.append(N[i,j]); c.append(lin(col(i,j) if callable(col) else col))
    for i in range(nr-1):
        for j in range(nc if loop else nc-1):
            a,b_,c_,d = b+i*nc+j,b+i*nc+(j+1)%nc,b+(i+1)*nc+(j+1)%nc,b+(i+1)*nc+j; ix += [a,b_,c_,a,c_,d] if s > 0 else [a,c_,b_,a,d,c_]
def disc(m, pts, col, up=1, mat='Solid'):
    """Fan-filled planar outline (star-shaped about its centre)."""
    c = np.mean(np.array(pts,float),0); n = len(pts)
    for i in range(n): m.poly([c,pts[i],pts[(i+1)%n]],col,mat,up=(0,up,0))
def annulus(m, A, B, col, up=1, mat='Solid'):
    n = len(A)
    for i in range(n): m.poly([A[i],A[(i+1)%n],B[(i+1)%n],B[i]],col(i) if callable(col) else col,mat,up=(0,up,0))
def curtain(m, A, y0, y1, frame='#23272b', room=('#b79a6e','#a58a64','#8f9296','#6d7a82'), deep=1.0, lit=.12, doors=(), centre=(0,0), bars=(), mw=.09):
    """Glazed ring on plan points A [(x,z)] with rooms behind the glass and upright mullions."""
    n = len(A); R = m.r; cx,cz = centre
    for i in range(n):
        a,b = A[i],A[(i+1)%n]; mx,mz = (a[0]+b[0])/2-cx,(a[1]+b[1])/2-cz; o = (mx,0,mz); k = 1-deep/max(1,hypot(mx,mz)); ia,ib = [(cx+(p[0]-cx)*k,cz+(p[1]-cz)*k) for p in (a,b)]
        w = C(R.choice(room)).t(R.uniform(.85,1.1)); lt = R.random() < lit
        if m.lod == 3: m.poly([(a[0],y0,a[1]),(b[0],y0,b[1]),(b[0],y1,b[1]),(a[0],y1,a[1])],C('#5b6a72').t(R.uniform(.9,1.1)),up=o); continue
        m.poly([(ia[0],y0,ia[1]),(ib[0],y0,ib[1]),(ib[0],y1,ib[1]),(ia[0],y1,ia[1])],w.t(1.25) if lt else w,up=o)
        m.poly([(a[0],y0,a[1]),(b[0],y0,b[1]),(b[0],y1,b[1]),(a[0],y1,a[1])],'#a9c6d2','Glazing',up=o)
        if m.lod < 2:
            m.beam((a[0],y0,a[1]),(a[0],y1,a[1]),mw,mw,frame,'Metal',False)
            for y in bars: m.beam((a[0],y,a[1]),(b[0],y,b[1]),mw*.8,mw*.8,frame,'Metal',False)
            if lt and m.lod == 0: m.box((ia[0]+a[0])/2-.12,(ia[0]+a[0])/2+.12,y1-.75,y1-.5,(ia[1]+a[1])/2-.12,(ia[1]+a[1])/2+.12,'#ffe2b0','Light')
