from wow import *
BAND = ['#d9c3a0','#c9a77c','#b5835a','#a9643f','#cbb394','#8f8a80','#d6bd98','#bd8f63']; CAP,DK = '#5a4238','#2a2420'
FH,G0,NF = 3.5,6.4,14; RAD = [12.0,10.7,9.6,9.1,9.7,11.0,12.2,12.7,12.2,11.0,9.7,8.9,8.9,9.8,11.6]
def ring(m, r, k, n, dr=0):
    ph,cx,cz = k*.38,.55*sin(k*.62),.45*sin(k*.45+1); return [(cx+(r*(1+.05*cos(3*a+ph)+.045*cos(2*a-ph*.7))+dr)*cos(a),cz+(r*(1+.05*cos(3*a+ph)+.045*cos(2*a-ph*.7))+dr)*sin(a)) for a in (2*pi*i/n for i in range(n))],(cx,cz)
def model(m):
    n = q(m,56,10); R = m.r
    def ledge(k, r, y, th, cols, prof=None, top=None):
        """One eroded sandstone stratum: rounded edge, flat walking surface, soffit."""
        pr = prof or [(-2.6,-th),(-.55,-th),(-.08,-th*.72),(.1,-th*.42),(.0,-th*.14),(-.2,0)]
        if m.lod == 3 and not prof: pr = [(-.3,-th),(0,-th*.5),(-.2,0)]
        P = [[(x,y+dy,z) for x,z in ring(m,r,k,n,dr)[0]] for dr,dy in pr]; c = ring(m,r,k,n)[1]
        grid(m,P,lambda i,j: C(cols[i%len(cols)]).t(.96+.06*sin(j*1.7+k)),out=(c[0],y-th/2,c[1]),loop=True)
        disc(m,[(x,y,z) for x,z in ring(m,r,k,n,pr[-1][0])[0]],top or '#c9bda8')
    # carved base: tapering stone buttresses in front of a tall glazed lobby
    ledge(0,14.2,.16,.16,['#b9ab94'],[(-.1,-.16),(0,-.06),(-.1,0)],'#c4b9a6')
    A,c = ring(m,9.3,0,q(m,40,10)); curtain(m,A,.16,G0-.9,lit=.45,deep=2.4,centre=c,bars=(3.1,),room=('#c9a878','#b8976a','#a98a62'))
    for i in range(11):
        a = 2*pi*(i+.5)/11+pi/2; r0,r1 = 11.6,10.7; w = .85+.25*sin(i*2.1); P = []
        for t in [0,.25,.5,.78,1][::1 if m.lod < 2 else 2]:
            y = .16+(G0-.7)*t; rr = r0+(r1-r0)*t; s = w*(1.35-1.5*t+1.55*t*t); P.append([(rr*cos(a)+s*(1.25*cos(a)*cos(b)-sin(a)*sin(b)),y,rr*sin(a)+s*(1.25*sin(a)*cos(b)+cos(a)*sin(b))) for b in (2*pi*j/q(m,10,4) for j in range(q(m,10,4)))])
        grid(m,P,lambda u,v: C(BAND[(u*2+i)%4]),out=(r0*cos(a),3,r0*sin(a)),loop=True)
    m.box(-2.3,2.3,3.3,3.55,8.2,12.6,DK,'Metal'); 
    if m.lod < 3: [m.box(x,x+1.05,.16,3.0,9.0,9.35,'#6b4a33') for x in (-1.1,.05)]; [m.box(x-.06,x+.06,1.1,1.9,9.36,9.44,'#d9c08a','Metal') for x in (-.18,.18)]
    # fourteen levels of homes, each ringed by a weathered terrace
    y = G0
    for k in range(NF):
        r = RAD[k]; b = [BAND[(k+i)%8] for i in (0,0,1,2,1,0)]; ledge(k,r,y,1.0,b)
        A,c = ring(m,r-1.95,k,q(m,34,8)); curtain(m,A,y,y+FH-1.0,centre=c,deep=1.3,lit=.13)
        if m.lod < 2:   # clear guards, a slim top rail and terrace planting
            E = ring(m,r,k,n,-.32)[0]
            for i in range(n): a_,b_ = E[i],E[(i+1)%n]; m.poly([(a_[0],y+.05,a_[1]),(b_[0],y+.05,b_[1]),(b_[0],y+1.05,b_[1]),(a_[0],y+1.05,a_[1])],'#bcd3da','Glazing',up=(a_[0],0,a_[1])); m.beam((a_[0],y+1.07,a_[1]),(b_[0],y+1.07,b_[1]),.06,.05,'#6d5a48','Metal',False)
            for j in range(4 if m.lod == 0 else 2): i = R.randrange(n); p = ring(m,r,k,n,-.85)[0][i]; m.shrub(p[0],y+.35,p[1],.42,PL,.42)
        y += FH
    # sky lounge under the ironstone cap
    ledge(NF,RAD[NF],y,1.1,[BAND[i] for i in (3,3,2,0,1,2)]); A,c = ring(m,8.8,NF,q(m,40,8)); curtain(m,A,y,y+4.6,centre=c,deep=3,lit=.5,bars=(y+3.4,),room=('#c9a878','#d0ae7c','#a98a62'))
    if m.lod < 3: E = ring(m,RAD[NF],NF,n,-.3)[0]; m.rail([(p[0],y,p[1]) for p in E+E[:1]],1.05,'#6d5a48',.45)
    t = y+4.6; ledge(NF,15.0,t+4.0,4.0,['#7a5a48','#6b4c3d',CAP,'#54392f','#64483b','#7b5d4b','#8b6d58'],[(-7,-4.05),(-3.2,-3.9),(-.7,-2.9),(.15,-1.9),(-.1,-1.0),(-1.3,-.25),(-2.7,0)],'#7f8a55')
    for i in range([16,8,4,0][m.lod]): a = R.uniform(0,2*pi); d = R.uniform(3,10.6); m.shrub(d*cos(a),t+4.35,d*sin(a),R.uniform(.5,1.0),PL,R.uniform(.5,.9))
    m.cyl(.3,.2,t+4,t+5.6,2.2,'#b9a68c',n=q(m,16,6)); 
if __name__ == '__main__': print(build_all('Hoodoo-Tower',model)[0])
