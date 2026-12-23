from more import *
WHT,GAL = '#eeebe3','#a9adb0'
def lerp(a,b,t): return tuple(p+(q-p)*t for p,q in zip(a,b))
def gdoor(m, F, u0, u1, y0, y1, col, rows=4, lites=0, dep=.22, jamb=WHT):
    """Sectional overhead door in a real reveal, with an optional glazed top row."""
    q = recess(m,F,u0,u1,y0,y1,dep,jamb,jamb,C(col).t(.8),jamb,'#9a968d')
    if m.lod == 3: m.fq(F,u0,u1,y0,y1,.035,col); return
    h = (y1-y0)/rows
    for j in range(rows): m.fb(q,u0+.02,u1-.02,y0+j*h+.02,y0+(j+1)*h-.02,0,.03,col,skip='b') if m.lod < 2 else (m.fq(q,u0,u1,y0,y1,.02,col) if j == 0 else None)
    if lites and m.lod < 3:
        w = (u1-u0)/lites; [m.fq(q,u0+i*w+.12,u0+(i+1)*w-.12,y1-h+.12,y1-.12,.045,'#4a5a62') for i in range(lites)]
def mroof(m, a, b, c, d, th, col, trim, step=1.2):
    """Standing-seam roof plane; a,b eave and c,d ridge."""
    slope(m,[a,b,c,d],th,col,trim,99,trim)
    if m.lod > 1: return
    n = max(2,int(math.dist(a,b)/(step*(1+m.lod))))
    for i in range(1,n): p,q = lerp(a,b,i/n),lerp(d,c,i/n); m.beam((p[0],p[1]+.02,p[2]),(q[0],q[1]+.02,q[2]),.06,.08,C(col).t(1.13),'Metal',False)
def rtu(m, x, y, z, w=2.6, d=1.8, h=1.3, col='#b8bbba'):
    m.box(x-w/2,x+w/2,y,y+h,z-d/2,z+d/2,col,'Metal',skip='o')
    if m.lod < 2:
        m.box(x-w/2+.2,x+w/2-.2,y+.3,y+h-.25,z+d/2,z+d/2+.03,'#6f7475',skip='b'); m.cyl(x-w*.2,z,y+h,y+h+.12,.42,'#5d6263','Metal',10)
def base(m, F, L, h, col, d=.04): m.fb(F,-d,L+d,0,h,0,d,col,skip='bo')
def fascia(m, F, L, y, h, col, d=.12): m.fb(F,-d,L+d,y,y+h,0,d,col,skip='b')
