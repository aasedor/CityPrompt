from basics import *
SI,RF = '#b9b3a4','#55504b'; X,Z,EV,PK = 3.1,3.4,2.65,4.25
def model(m):
    sd = lap(SI,.15); A = front(-X,Z); gd = (.6,5.6,.05,2.2); K = dict(mat='Solid',rcol=WHT,reveal=.08,room='#7d7262',lamp=0,curtain=0)
    m.wall(A,0,2*X,0,EV,[gd],sd); gdoor(m,A,*gd,'#f0ede5',4,8)
    if m.lod < 3: m.fb(A,.48,5.72,2.2,2.36,0,.05,WHT,skip='b'); [m.fb(A,a,b,.1,2.2,0,.05,WHT,skip='b') for a,b in ((.48,.6),(5.6,5.72))]
    for F,h,d in ((right(X,Z),(1.4,2.5,1.2,2.0),(4.7,5.6,.1,2.15)),(left(-X,-Z),(2.8,4.0,1.2,2.0),None),(rear(X,-Z),(2.4,3.8,1.2,2.0),None)):
        L = 2*X if F.n[1] < -.5 else 2*Z; m.wall(F,0,L,0,EV,[h]+([d] if d else []),sd); m.window(F,*h,frame=WHT,cols=2,trim=WHT,**K)
        if d: m.door(F,*d,'#5b6b63',glass=False,reveal=.08,rcol=WHT)
    for F,L in sides(-X,X,-Z,Z):
        if m.lod < 3:
            for u0,u1 in ((-.05,.1),(L-.1,L+.05)): m.fb(F,u0,u1,.15,EV,0,.05,WHT,skip='b')
        base(m,F,L,.15,'#a5a29a',.03) if F is not A and F.n[1] < .5 and F.n[0] < .5 else None
    [tri(m,F,0,2*X,EV,PK,[SI],.15,.022,.03) for F in (A,rear(X,-Z))]
    gable(m,A,2*X,2*Z,EV,PK,RF,WHT,.3,.35,.14,course=.3)
    if m.lod < 2: m.box(2.72,2.84,1.95,2.2,Z+.03,Z+.16,'#ffe2b0','Light'); m.fb(A,2.75,3.45,3.2,3.6,0,.05,WHT,skip='b')
if __name__ == '__main__': build_all('Detached-Double-Garage',model)
