from parts import *
BR = ['#d8d0c0','#cdc4b2','#e0d9cb','#c6bcaa']; DB = ['#53565a','#494c50','#5d6064','#4e5155']; CED,ZN,BLK,ST = '#b37a47','#596168','#1f2225','#e6e3da'
G,F2,RF,PT = .4,3.65,6.85,7.25
def model(m):
    b1,b2 = brick(BR,.5,.13,.05,(1,3,None)),brick(DB,.5,.13,.06,(1,3,None)); ced,zn = boards(CED,.2,.1,(1,2,None)),batten(ZN,.45,.035,.04,'Metal'); K = dict(frame=BLK,room='#b5986d',mat='Metal')
    # Home A faces the front street, Home B the side street; the plan interlocks around a shared core
    ax0,ax1,az0,az1 = -7.6,1.4,-3.2,6.6; bx0,bx1,bz0,bz1 = 1.4,7.6,-7.4,2.6
    def face(F,L,lo,up,s1,s2,dlo=()):
        m.wall(F,0,L,0,F2-.15,list(lo)+list(dlo),s1); m.wall(F,0,L,F2-.15,PT,up,s2)
        for h in lo: m.window(F,*h,cols=max(1,round((h[1]-h[0])/1.1)),reveal=.22,rcol=BR[1] if s1 is b1 else DB[1],lamp=.6,curtain=.2,**K)
        for h in up: m.window(F,*h,cols=max(1,round((h[1]-h[0])/1.0)),reveal=.2,rcol=BLK,lamp=.35,curtain=.35,**K)
        if m.lod < 3: m.fb(F,0,L,F2-.22,F2-.06,0,.07,BLK,skip='b'); m.fb(F,-.05,L+.05,PT-.02,PT+.08,-.25,.07,BLK,mat='Metal')
    # Home A
    A = front(ax0,az1); da = (6.3,7.35,G,G+2.55); face(A,9.0,[(.6,4.4,G+.15,G+2.75)],[(.6,2.2,F2+.75,F2+2.7),(3.6,6.0,F2+.35,F2+2.7),(7.2,8.2,F2+.75,F2+2.7)],b1,ced,[da,(7.45,7.95,G,G+2.55)]); m.door(A,*da,'#2d5d62',glass=False,reveal=.3,rcol=CED); m.window(A,7.45,7.95,G,G+2.55,cols=1,reveal=.3,rcol=CED,lamp=1,curtain=0,**K)
    face(right(ax1,az1),az1-bz1,[(1.0,3.2,G+.8,G+2.6)],[(1.2,3.0,F2+.75,F2+2.6)],b1,ced); face(left(ax0,az0),9.8,[(1.2,2.8,G+.9,G+2.6),(6.6,9.3,G+.15,G+2.75)],[(1.6,2.8,F2+.8,F2+2.6),(5,6.2,F2+.8,F2+2.6),(8.0,9.3,F2+.75,F2+2.7)],b1,ced); face(rear(ax1,az0),9.0,[(3.6,7.8,G,G+2.6)],[(2.4,4.2,F2+.8,F2+2.6),(6,7.8,F2+.8,F2+2.6)],b1,ced)
    # Home B
    B = right(bx1,bz1); db = (1.2,2.25,G,G+2.55); face(B,10.0,[(4.2,8.8,G+.15,G+2.75)],[(1.0,2.4,F2+.75,F2+2.7),(4.0,6.4,F2+.35,F2+2.7),(7.6,9.2,F2+.75,F2+2.7)],b2,zn,[db,(2.35,2.8,G,G+2.55)]); m.door(B,*db,'#c98a2b',glass=False,reveal=.3,rcol=CED); m.window(B,2.35,2.8,G,G+2.55,cols=1,reveal=.3,rcol=CED,lamp=1,curtain=0,**K)
    face(front(bx0,bz1),6.2,[(1.6,4.8,G+.6,G+2.7)],[(1.2,2.8,F2+.75,F2+2.6),(4.2,5.6,F2+.75,F2+2.6)],b2,zn); face(rear(bx1,bz0),6.2,[(1.2,5.0,G,G+2.6)],[(1,2.6,F2+.8,F2+2.6),(3.8,5.2,F2+.8,F2+2.6)],b2,zn); face(left(bx0,bz0),az0-bz0,[(1.2,3.0,G+.9,G+2.6)],[(1.4,2.8,F2+.8,F2+2.6)],b2,zn)
    # entries: deep canopies, landings, slatted privacy fin, planter walls
    for F,u0,u1,c in ((A,5.9,8.6,CED),(B,.7,3.4,CED)):
        m.fb(F,u0,u1,G+2.75,G+2.95,.02,1.7,BLK,skip='b',mat='Metal'); m.fb(F,u0+.05,u1-.05,G+2.71,G+2.75,.02,1.65,c,skip='bt'); m.fb(F,u0,u1,0,G-.03,.0,1.7,'#bdb9b0',skip='bo'); m.fb(F,u0+.3,u1-.3,0,G/2,1.7,2.05,'#c6c2b9',skip='bo')
        if m.lod < 3:
            for i in range(8 if m.lod == 0 else 4): d = .2+i*(.19 if m.lod == 0 else .4); m.fb(F,u1-.1,u1-.03,G,G+2.72,d,d+.08,c,skip='to')
            m.fb(F,(u0+u1)/2-.1,(u0+u1)/2+.1,G+2.66,G+2.71,.8,1.0,'#ffe2b0','Light',skip='t')
        a = u0-4.6 if F is A else u1+.6; m.fb(F,a,a+4.0,0,.62,.35,1.15,BR[1] if F is A else DB[0],skip='o'); m.fb(F,a+.08,a+3.92,.58,.63,.43,1.07,'#4b3d2c',skip='bo')
        if m.lod < 3:
            for i in range([8,5,3][m.lod]): n = [8,5,3][m.lod]; p = F.p(a+.35+3.3*i/(n-1),.86,.75); m.shrub(*p,.33,['#6d8a4a','#7f9a55','#5d7a41','#93a35a'],.36)
    # projecting window boxes
    for F,h in ((A,(3.6,6.0,F2+.35,F2+2.7)),(B,(4.0,6.4,F2+.35,F2+2.7))):
        if m.lod < 3:
            for q in ((h[0]-.12,h[1]+.12,h[3],h[3]+.1),(h[0]-.12,h[1]+.12,h[2]-.1,h[2]),(h[0]-.12,h[0],h[2],h[3]),(h[1],h[1]+.12,h[2],h[3])): m.fb(F,*q,0,.42,BLK,'Metal',skip='b')
    # roofs, set-back studios and terraces
    for x0,x1,z0,z1 in ((ax0,ax1,az0,az1),(bx0,bx1,bz0,bz1)):
        m.poly([(x0,RF,z0),(x1,RF,z0),(x1,RF,z1),(x0,RF,z1)],'#a9a79f',up=(0,1,0))
        for F,L in sides(x0,x1,z0,z1): m.fq(Frame(*[F.p(L,0,-.18)[i] for i in (0,2)],-F.u[0],-F.u[1]),0,L,RF,PT,0,'#8a8880')
    for (x0,x1,z0,z1),sk,gf in (((-7.0,-1.2,-2.6,2.0),zn,0),((2.0,7.0,-6.8,-2.4),ced,1)):
        T = RF+2.9
        for i,(F,L) in enumerate(sides(x0,x1,z0,z1)):
            h = [(.5,L-.5,RF+.1,RF+2.4)] if i == 0 else [(L/2-.8,L/2+.8,RF+1.0,RF+2.3)] if i < 3 else []; m.wall(F,0,L,RF,T,h,sk); [m.window(F,*q,cols=max(2,round((q[1]-q[0])/1.1)),rcol=BLK,lamp=.5,**K) for q in h]
        m.box(x0-.3,x1+.3,T,T+.2,z0-.3,z1+1.3,BLK,'Metal'); m.poly([(x0,T-.01,z1),(x1,T-.01,z1),(x1,T-.01,z1+1.28),(x0,T-.01,z1+1.28)],CED,up=(0,-1,0)); m.box(x0,x1,RF,RF+.1,z1,z1+3.0,'#a5825a',skip='o')
    m.rail([(ax0+.2,PT+.05,2.2),(ax0+.2,PT+.05,az1-.2),(ax1-.2,PT+.05,az1-.2),(ax1-.2,PT+.05,2.8)],.65,BLK,.14); m.rail([(bx0+.2,PT+.05,bz1-.2),(bx1-.2,PT+.05,bz1-.2),(bx1-.2,PT+.05,-2.2)],.65,BLK,.14)
    if m.lod < 2:
        for x,z in ((-6.6,5.6),(0.2,5.6),(6.6,1.6),(2.6,1.6)): m.box(x-.5,x+.5,RF,RF+.6,z-.3,z+.3,'#6b6a64',skip='o'); m.shrub(x,RF+.95,z,.48,['#6d8a4a','#7f9a55','#5d7a41'],.5)
if __name__ == '__main__': build_all('Corner-Lot-Duplex',model)
