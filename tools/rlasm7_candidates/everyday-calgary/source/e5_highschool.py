from basics import *
BU,DK,CE,AC = ['#b59c7c','#b09677','#baa283','#ab9172'],'#3c4247','#b98350',['#d08a2e','#2f7f93','#8b9a3c']; H1,H2,RF,PT = .15,4.35,8.4,9.0
def model(m):
    bk = brick(BU,1.8,.6,.015,(1,2,None)); mt = batten(DK,.9,.07,.05,'Metal'); K = dict(mat='Metal',frame=BLK,rcol='#86735a',reveal=.22,bar=.09,room='#b7a483',depth=2.5)
    def rooms(F,a,b,n,skip=(),lv=(H1,H2),acc=True):
        """Even classroom bays: broad windows with one coloured panel each."""
        s = (b-a)/n; hs = []
        for y in lv:
            for i in range(n):
                if (i,y) in skip: continue
                u = a+i*s; h = (u+s*.14,u+s*.86,y+.9,y+3.0); hs.append(h); m.window(F,*h,cols=4,transom=h[2]+1.45,lamp=.35,curtain=.2,**K)
                if acc and m.lod < 3: m.fb(F,h[1]+.12,h[1]+.62,h[2],h[3],0,.1,AC[(i+int(y))%3],'Metal',skip='b')
        return hs
    def mass(x0,x1,z0,z1,rf,pt,cap=BLK): flat(m,x0,x1,z0,z1,rf,pt,'#b5b1a8',cap,w=.35)
    # two-storey street bar
    A = front(-41,20); hl = rooms(A,1,32,4); hr = rooms(A,50,81,4); m.wall(A,0,33,0,PT,hl,bk); m.wall(A,49,82,0,PT,hr,bk); mass(-41,41,3,20,RF,PT)
    # entrance hall: tall curtain wall under a timber-lined canopy
    x0,x1,z1,T = -8,8,23.5,10.6
    F = front(x0,z1); g = [(.5,15.5,.12,T-1.0)]; m.wall(F,0,16,0,T,g,mt)
    if m.lod < 3:
        for a,b in ((.5,5.5),(5.5,10.5),(10.5,15.5)): m.window(F,a,b,.12,T-1.0,cols=4,rows=4,lamp=.0,curtain=0,open_='lr',**{**K,'depth':5,'rcol':DK})
        for i in range(2): u = 7.0+i*1.05; m.fb(F,u,u+.95,.12,2.45,-.18,-.08,CE,skip='b')
        [m.fb(F,2+3*i,2.35+3*i,6.2,6.6,-2.2,-1.8,'#ffe2b0','Light') for i in range(5)] if m.lod < 2 else None
    else: m.fq(F,.5,15.5,.12,T-1,.03,'#3f5058')
    for f,l in ((right(x1,z1),z1-20),(left(x0,20),z1-20)): m.wall(f,0,l,0,T,[],mt)
    m.fq(right(x1,20),0,17,PT,T,0,DK); m.fq(left(x0,3),0,17,PT,T,0,DK); m.fq(rear(x1,3),0,16,PT,T,0,DK); flat(m,x0,x1,3,z1,T-.6,T,'#b5b1a8',BLK,w=.35)
    m.box(-9.5,9.5,3.75,4.15,z1-.05,z1+4.6,BLK,'Metal',skip='b'); m.poly([(-9.4,3.74,z1),(9.4,3.74,z1),(9.4,3.74,z1+4.5),(-9.4,3.74,z1+4.5)],CE,up=(0,-1,0)); [m.cyl(x,z1+4.1,0,3.75,.17,CE,n=[10,8,6,4][m.lod]) for x in (-8.6,-4.3,4.3,8.6)]
    m.box(-9.5,9.5,0,.1,z1,z1+4.8,'#bdb9b0',skip='bo')
    # west classroom wing around a south-facing yard
    L = left(-41,-27); hs = rooms(L,1,29,4)+rooms(L,31.5,46,2); m.wall(L,0,47,0,PT,hs,bk); I = right(-23,3); hs = rooms(I,1,29,4); m.wall(I,0,30,0,PT,hs,bk); B = rear(-23,-27); d = (8,10,.12,2.5); hs = [(6.6,11.4,H2+.9,H2+3.0)]; m.wall(B,0,18,0,PT,hs+[d],bk); m.window(B,*hs[0],cols=4,**K); m.door(B,8,9,.12,2.5,DK,rcol=BU[0]); m.door(B,9,10,.12,2.5,DK,rcol=BU[0]); mass(-41,-23,-27,3,RF,PT)
    # yard front of the bar, with a glazed cafeteria below classrooms
    Y = rear(9,3); caf = [(c,c+5.4,.12,3.4) for c in (1.3,7.3,13.3,19.3,25.3)]; up = rooms(Y,.6,31.4,5,lv=(H2,),acc=False); m.wall(Y,0,32,0,PT,caf+up,bk); [m.window(Y,*h,cols=4,transom=2.5,lamp=.8,curtain=0,**K) for h in caf]
    # gym: brick base, dark metal box and clerestory
    gx0,gx1,gz0,gz1,GT = 9,41,-27,3,12.2
    for f,l in sides(gx0,gx1,gz0,gz1):
        s = f.n; cl = [(2+i*(l-4)/6+.35,2+(i+1)*(l-4)/6-.35,9.3,11.0) for i in range(6)]
        if s[1] > .5: m.wall(f,0,l,PT,GT,cl,mt)
        else:
            dr = [(l/2-1,l/2+1,.12,2.5)] if s[0] < .5 else []; m.wall(f,0,l,0,4.4,dr,bk); m.wall(f,0,l,4.4,GT,cl,mt); m.fb(f,-.06,l+.06,4.35,4.55,0,.12,BLK,'Metal',skip='b') if m.lod < 3 else None
            for d in dr: m.door(f,d[0],l/2,.12,2.5,AC[1],glass=False,rcol=BU[0]); m.door(f,l/2,d[1],.12,2.5,AC[1],glass=False,rcol=BU[0])
        for h in cl: m.window(f,*h,cols=3,lamp=0,curtain=0,**{**K,'rcol':DK})
    flat(m,gx0,gx1,gz0,gz1,GT-.5,GT,'#c2beb5',BLK,w=.35)
    R = right(41,20); hs = rooms(R,1,16,2); m.wall(R,0,17,0,PT,hs,bk)
    for f,l in ((A,33),(L,47),(R,17)): m.fb(f,0,l,0,.35,0,.06,'#8f8b84',skip='bo') if m.lod < 3 else None
    for x,z in ((-33,12),(-20,10),(18,12),(32,10),(-32,-6),(-32,-18)): rtu(m,x,RF,z,4.2,2.4,1.7)
    for x,z in ((18,-6),(32,-18)): rtu(m,x,GT-.5,z,4.8,2.6,1.9)
    if m.lod < 3:   # rooftop solar on the west wing and bar
        for x0_,n,z0_ in ((-39,3,14.5),(-14.5,1,14.5),(12,2,14.5),(24,2,14.5)):
            for i in range(n): x = x0_+i*5.2; m.poly([(x,RF+.25,z0_+3),(x+4.8,RF+.25,z0_+3),(x+4.8,RF+1.0,z0_),(x,RF+1.0,z0_)],'#24344a','Metal',up=(0,1,0)); m.poly([(x,RF,z0_),(x+4.8,RF,z0_),(x+4.8,RF+1.0,z0_),(x,RF+1.0,z0_)],'#7c8083',up=(0,0,-1))
if __name__ == '__main__': build_all('Community-High-School',model)
