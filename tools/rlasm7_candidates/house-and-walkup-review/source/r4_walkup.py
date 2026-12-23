from basics import *
STU,BR,RF,PAN,TR = '#ddd2b8',['#965641','#9c5c46','#90513d','#a1624c'],'#46362f','#c79433','#3f302a'; X,Z = 12.0,7.0; FL = (.3,3.0,5.7); TOP,RT = 8.35,9.0
def model(m):
    st,bk = plain(STU),brick(BR,.62,.2,.03); K = dict(mat='Metal',frame='#c9cac8',rcol=STU,reveal=.1,bar=.06,room='#b0936a')
    def put(F,hs): [m.window(F,*h,cols=2,curtain=.55,**K) for h in hs]
    def balc(F,c,w,y,dp):
        if m.lod == 3: m.fb(F,c-w/2,c+w/2,max(0,y-.2),y+.98,0,dp,PAN,skip='blro') if y > 1 else None
        if m.lod == 3: return
        if y > 1: m.fb(F,c-w/2,c+w/2,y-.2,y-.02,0,dp,'#cfc8b8',skip='b')
        else: m.fb(F,c-w/2,c+w/2,0,y-.05,0,dp,'#b9b5aa',skip='bo')
        y0 = y
        m.fb(F,c-w/2,c+w/2,y0+.12,y0+.98,dp-.06,dp-.01,PAN,'Metal'); [m.fb(F,a,b,y0+.12,y0+.98,.02,dp-.06,PAN,'Metal') for a,b in ((c-w/2+.01,c-w/2+.05),(c+w/2-.05,c+w/2-.01))]
        if m.lod < 2: m.rail([F.p(c-w/2+.03,y0,.02),F.p(c-w/2+.03,y0,dp-.03),F.p(c+w/2-.03,y0,dp-.03),F.p(c+w/2-.03,y0,.02)],1.06,TR,1.2)
    A = front(-X,Z); hs = []
    for y in FL:
        for s in (0,1):
            q = (lambda v: v) if s == 0 else (lambda v: 2*X-v); sl = sorted((q(5.4),q(7.8))); b1 = sorted((q(1.5),q(3.3))); hs += [(*sl,y+.03,y+2.12),(*b1,y+.85,y+2.1)]
    # brick piers frame the bays; the stair is a glazed slot
    for a,b in ((0,1.0),(4.0,4.8),(8.6,9.9),(14.1,15.4),(19.2,20.0),(23.0,24.0)): m.wall(A,a,b,0,TOP,[],bk,d=.12)
    for a,b in ((1.0,4.0),(4.8,8.6),(15.4,19.2),(20.0,23.0)): m.wall(A,a,b,0,TOP,hs,st)
    put(A,hs)
    if m.lod < 3:
        for h in hs:
            if h[2]-int(h[2]) and h[3]-h[2] < 1.5: m.fb(A,h[0]-.1,h[1]+.1,h[2]-.72,h[2]-.02,0,.04,C(TR).t(1.3),skip='b')
    ent = (10.6,13.4,.12,2.5); gl = (11.3,12.7,3.2,8.15); CT = 9.2; A0 = A; A = off(A,.75); m.wall(A,9.9,14.1,0,CT,[ent,gl],bk)   # projecting brick stair bay breaks the skirt
    for u_,g_ in ((9.9,-1),(14.1,1)): m.poly([A.p(u_,0,-1.4),A.p(u_,0,0),A.p(u_,CT,0),A.p(u_,CT,-1.4)],BR[0],up=(g_,0,0))
    m.fb(A,9.82,14.18,CT-.02,CT+.1,-1.5,.07,TR,'Metal',skip='o')
    B = recess(m,A,*ent,1.5,BR[0],BR[0],TR,'#cbbf9f'); 
    if m.lod < 3: m.door(B,11.0,11.95,.12,2.3,'#7d8a8e',reveal=.03,rcol=TR); m.door(B,12.05,13.0,.12,2.3,'#7d8a8e',reveal=.03,rcol=TR)
    m.window(A,*gl,cols=3,rows=6,lamp=1,curtain=0,**{**K,'rcol':BR[0],'frame':TR}); m.fb(A,9.7,14.3,2.62,2.86,.0,1.3,TR,skip='b')
    if m.lod < 3: m.box(-1.6,1.6,0,.1,Z+.75,Z+2.05,'#b9b5aa',skip='bo')
    A = A0
    for y in FL:
        for c in (6.7,2*X-6.7): balc(A,c,3.7,y,1.55)
    for F in (right(X,Z),left(-X,-Z)):
        h = [(c-.75,c+.75,y+.85,y+2.1) for y in FL for c in (3.2,10.8)]; [m.wall(F,a,b,0,TOP,h,st) for a,b in ((.6,6.6),(7.4,13.4))]; [m.wall(F,a,b,0,TOP,[],bk,d=.06) for a,b in ((0,.6),(6.6,7.4),(13.4,14))]; put(F,h); [m.fb(F,q[0]-.05,q[1]+.05,q[2]-.72,q[2]-.03,0,.04,C(TR).t(1.3),skip='b') for q in h if m.lod < 3]
    B = rear(X,-Z); hs = [(c-1.1,c+1.1,y+.03,y+2.12) for y in FL for c in (6.7,17.3)]+[(c-.85,c+.85,y+.85,y+2.1) for y in FL for c in (2.4,21.6)]+[(11.4,12.6,y+3.0,y+4.3) for y in FL[:2]]; d = (11.45,12.55,.1,2.3); m.wall(B,0,2*X,0,TOP,hs+[d],st); put(B,hs); m.door(B,*d,TR,glass=False,rcol=STU)
    for y in FL: [balc(B,c,3.4,y,1.4) for c in (6.7,17.3)]
    # shingled mansard skirt around a flat roof
    o = .5; hi = 9.75; lo = TOP-.25; q = .15
    for a,b in (((-1,1),(1,1)),((1,1),(1,-1)),((1,-1),(-1,-1)),((-1,-1),(-1,1))): slope(m,[(a[0]*(X+o),lo,a[1]*(Z+o)),(b[0]*(X+o),lo,b[1]*(Z+o)),(b[0]*(X-q),hi,b[1]*(Z-q)),(a[0]*(X-q),hi,a[1]*(Z-q))],.1,RF,'#d8cdb4',.28)
    m.poly([(-X-o,lo-.02,-Z-o),(X+o,lo-.02,-Z-o),(X+o,lo-.02,Z+o),(-X-o,lo-.02,Z+o)],'#d8cdb4',up=(0,-1,0))
    m.poly([(-X,RT,-Z),(X,RT,-Z),(X,RT,Z),(-X,RT,Z)],'#b9b6ae',up=(0,1,0))
    for F,L in sides(-X+q,X-q,-Z+q,Z-q): m.fb(F,0,L,hi-.05,hi+.06,-.22,.03,TR,'Metal',skip='o'); m.fq(Frame(*[F.p(L,0,-.22)[i] for i in (0,2)],-F.u[0],-F.u[1]),.2,L-.2,RT,hi-.05,0,'#a3a097')
    [m.wall(f_,0,l_,RT,RT+2.2,[],bk) for f_,l_ in sides(-1.6,1.6,-3.2,.8)]; m.box(-1.75,1.75,RT+2.2,RT+2.35,-3.35,.95,TR); m.door(front(-1.6,.8),.3,1.2,RT+.1,RT+2.05,TR,glass=False,reveal=-.02) if m.lod < 3 else None
    rtu(m,-6,RT,-1.5,2,1.5,1.0); [m.cyl(x,z,RT,RT+.8,.09,GAL,'Metal',6) for x,z in ((-9,3),(-4,3),(5,3),(9,-3),(8,2))] if m.lod < 2 else None
if __name__ == '__main__': build_all('calgary-walkup-1970s-clay-v001',model)
