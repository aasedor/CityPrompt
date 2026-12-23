from kit import *
CH, WH, TRIM, ROOF, BLK, BR = '#434950', '#e8e6e0', '#eeebe4', '#44474c', '#1b1d20', ['#4a4a4e','#3f3f43','#55555a','#46464b']
P = 1.42                       # front-gable pitch, rise per metre
G0, F1, F2, EV = 0, 1.0, 4.15, 6.75
ZF, ZB = 5.2, -6.4             # main front and rear walls
PR = .75                       # dark bays project
RIDGE_Z, RIDGE_Y = -.6, 10.35
W, HALF = 24.0, 12.0
def roof_y(z): return EV+(RIDGE_Y-EV)*(1-abs(z-RIDGE_Z)/(ZF-RIDGE_Z))
def model(m):
    dark, white = batten(CH), lap(WH); base = brick(BR, .44, .15)
    # bays: mirrored units D W | W D | D W | W D
    dw, ww = 3.5, 2.5; seq = 'DWWDDWWD'; x = -HALF; bays = []
    for k in seq: w = dw if k == 'D' else ww; bays.append((k, x, x+w)); x += w
    A, B, Rr, Ll = front(0, ZF), front(0, ZF+PR), right(HALF, ZF), left(-HALF, ZB)
    for i, (k, a, b) in enumerate(bays):
        c = (a+b)/2; mir = i in (3, 7)
        if k == 'D':
            # porch recess on one side, window wall on the other
            pa, pb = (a+.15, a+1.65) if not mir else (b-1.65, b-.15)
            wa, wb = (pb, b) if not mir else (a, pa)
            wx = ((wa+wb)/2-.75, (wa+wb)/2+.75, F1+.75, F1+2.35)
            m.wall(A, wa, wb, F1, F2-.35, [wx], white); m.wall(A, wa, wb, G0, F1, [], base, d=.05)
            m.window(A, *wx, frame=BLK, cols=2, trim=BLK, tw=.07, lamp=.6, room='#a98d66', curtain=.15)
            m.fb(A, wa, wb, F1-.06, F1+.02, 0, .1, BLK, skip='bo') if m.lod < 2 else None
            # recess: side walls, door wall, ceiling, floor
            r = ZF-1.35; D = front(0, r); dc = (pa+pb)/2
            m.wall(D, pa, pb, F1, F2-.35, [(dc-.48,dc+.48,F1,F1+2.35)], plain('#5a4a3c')); m.door(D, dc-.48, dc+.48, F1, F1+2.35, BLK, reveal=.08, glass=True)
            if m.lod < 3:
                for xx, dr in ((pa,1),(pb,-1)): m.poly([(xx,F1,r),(xx,F1,ZF),(xx,F2-.35,ZF),(xx,F2-.35,r)], '#4a4038', up=(dr,0,0))
                m.poly([(pa,F2-.35,r),(pb,F2-.35,r),(pb,F2-.35,ZF),(pa,F2-.35,ZF)], '#a87a4e', up=(0,-1,0)); m.poly([(pa,F1,r),(pb,F1,r),(pb,F1,ZF),(pa,F1,ZF)], '#b4b0a8', up=(0,1,0))
                m.box(dc-.09,dc+.09,F2-.42,F2-.36,ZF-.7,ZF-.52,'#ffe2b0','Light',skip='t')
            m.box(pa,pb,G0,F1,ZF-.02,ZF+.05,'#a8a49c',skip='b')
            o = pa-.15 if not mir else pb                                   # outer pier
            m.box(o,o+.15,G0,F2-.35,ZF-.1,ZF+.06,WH if m.lod else WH)
            # stoop: five risers with side guards
            n = 6; rise = F1/n; run = .28
            if m.lod < 3:
                m.box(pa,pb,F1-rise,F1,ZF,ZF+.5,'#bab6ae',skip='b')
                m.box(pa,pb,G0,F1-rise,ZF,ZF+.5,'#a8a49c',skip='bt')
                for s in range(1,n): m.box(pa,pb,G0,F1-rise*s,ZF+.5+run*(s-1),ZF+.5+run*s,C('#bab6ae').t(1-.02*s),skip='bo')
                e = ZF+.5+run*(n-1)
                for xx in (pa+.05,pb-.05): m.rail([(xx,F1,ZF+.08),(xx,F1,ZF+.5),(xx,rise,e)], .95, BLK, .14)
            else: m.poly([(pa,F1,ZF+.5),(pb,F1,ZF+.5),(pb,0,ZF+1.9),(pa,0,ZF+1.9)],'#bab6ae',up=(0,1,1))
            # upper dark bay and its soffit
            z = ZF+PR; w = (c-.72, c+.72, F2+.75, F2+2.55)
            m.wall(B, a, b, F2, EV, [w], dark); m.window(B, *w, frame=BLK, cols=2, transom=F2+1.3, trim=TRIM, tw=.1, lamp=.5, room='#b0936a')
            for xx, dr in ((a,-1),(b,1)):
                S_ = left(xx, ZF) if dr < 0 else right(xx, z); m.wall(S_, 0, PR, F2, EV, [], dark)
            # shed skirt roof between storeys
            y1, y0 = F2+.12, F2-.32; zo = z+.42
            m.slab([(a-.02,y1,z),(b+.02,y1,z),(b+.02,y0+.1,zo),(a-.02,y0+.1,zo)], .1, ROOF, TRIM, TRIM)
            m.box(a-.02,b+.02,y0-.16,y0+.1,zo-.06,zo+.02,TRIM); m.poly([(a,F2-.35,ZF),(b,F2-.35,ZF),(b,F2-.35,zo),(a,F2-.35,zo)], '#a87a4e', up=(0,-1,0))
            for xx in (a,b): m.poly([(xx,F2-.35,ZF),(xx,F2-.35,zo-.05),(xx,y0,zo-.05),(xx,F2+.05,z),(xx,F2+.05,ZF)], TRIM, up=(-1 if xx==a else 1,0,0))
        else:
            z = ZF; g = (c-.8, c+.8, F1+.7, F1+2.35); w = (c-.72, c+.72, F2+.6, F2+2.4)
            m.wall(A, a, b, F1, EV, [g, w], white); m.wall(A, a, b, G0, F1, [(c-.5,c+.5,.3,.72)], base, d=.05)
            m.window(A, *g, frame=BLK, cols=2, trim=BLK, tw=.07, lamp=.5, room='#a98d66', curtain=.15); m.window(A, *w, frame=BLK, cols=2, transom=F2+1.15, trim=BLK, tw=.07, lamp=.4, room='#b0936a')
            m.window(A, c-.5, c+.5, .3, .72, frame=BLK, cols=2, d=.05, room='#5b5246', lamp=0, curtain=0, depth=.6)
            if m.lod < 2: m.fb(A, a, b, F1-.06, F1+.02, 0, .1, BLK, skip='bo')
        # front gable: triangle wall, two roof planes running back into the main roof
        h = (b-a)/2; pk = EV+h*P; col = CH if k == 'D' else WH
        if m.lod < 2:
            step = .4 if k == 'D' else .17; F = B if k == 'D' else A
            if k == 'D':
                m.poly([(a,EV,z),(b,EV,z),(c,pk,z)], col)
                xs = math.ceil((a+.05)/(step*(m.lod+1)))
                while xs*step*(m.lod+1) < b-.05:
                    xx = xs*step*(m.lod+1); t = EV+(h-abs(xx-c))*P; m.fb(F,xx-.025,xx+.025,EV,t,0,.035,C(CH).t(1.12),skip='bto'); xs += 1
            else:
                s_ = step*(m.lod+1); yy = EV
                while yy < pk-.01:
                    t = min(pk,yy+s_); a0, a1 = h-(yy-EV)/P, h-(t-EV)/P
                    m.poly([(c-a0,yy,z+.022),(c+a0,yy,z+.022),(c+a1,t,z),(c-a1,t,z)], col); yy = t
        else: m.poly([(a,EV,z),(b,EV,z),(c,pk,z)], col)
        ov = .38; zf = z+ov; th = .16; oo = .0
        # run the ridge back until it meets the main slope
        zr = ZF-(pk+th-EV)/(RIDGE_Y+th-EV)*(ZF-RIDGE_Z)
        for sg in (-1, 1):
            e = c+sg*h; 
            m.slab([(c,pk+th*1.7,zf),(e,EV+th*1.7,zf),(e,EV+th*1.7,ZF-.02),(c,pk+th*1.7,zr)], th, ROOF, ROOF, TRIM)
            if m.lod < 3:   # white bargeboard
                n0 = .3; m.poly([(c,pk+th*1.7,zf+.03),(e,EV+th*1.7,zf+.03),(e,EV+th*1.7-n0,zf+.03),(c,pk+th*1.7-n0,zf+.03)], TRIM, up=(0,0,1))
                m.poly([(c,pk+th*1.7-n0,zf+.03),(e,EV+th*1.7-n0,zf+.03),(e,EV+th*1.7-n0,zf-.1),(c,pk+th*1.7-n0,zf-.1)], TRIM, up=(0,-1,0)); m.poly([(c,pk+th*1.7+.02,zf+.03),(e,EV+th*1.7+.02,zf+.03),(e,EV+th*1.7+.02,zf-.06),(c,pk+th*1.7+.02,zf-.06)], TRIM, up=(0,1,0))
    # brick piers and downpipes between units
    for xx in (-6, 0, 6):
        m.box(xx-.24,xx+.24,0,2.9,ZF,ZF+.3,BR[1],skip='bo') if m.lod else m.wall(front(0,ZF+.3),xx-.24,xx+.24,0,2.9,[],base)
        if m.lod == 0:
            m.wall(left(xx-.24,ZF),0,.3,0,2.9,[],base); m.wall(right(xx+.24,ZF+.3),0,.3,0,2.9,[],base)
            m.box(xx-.28,xx+.28,2.9,2.98,ZF,ZF+.34,'#b9b5ad',skip='b'); m.beam((xx,2.98,ZF+.1),(xx,EV+.1,ZF+.1),.09,.09,BLK,'Metal',False)
    # side walls: lap siding below, charcoal above, brick plinth, gable end
    for F, s in ((Rr,1),(Ll,-1)):
        dep = ZF-ZB; U = lambda z: (ZF-z) if s > 0 else (z-ZB)
        def rng(z0,z1): a,b = sorted((U(z0),U(z1))); return a,b
        wl = [(*rng(2.6,3.6),F1+.9,F1+2.3), (*rng(-3.6,-2.2),F1+.9,F1+2.3)]; wu = [(*rng(2.5,3.3),F2+.8,F2+2.3), (*rng(-.4,.4),F2+.8,F2+2.3), (*rng(-4.2,-3.2),F2+.8,F2+2.3)]
        m.wall(F,-.05,dep+.05,0,F1,[],base,d=.05); m.wall(F,0,dep,F1,F2,wl,white); m.wall(F,0,dep,F2,EV,wu,dark)
        for w in wl: m.window(F,*w,frame=BLK,cols=2,trim=BLK,tw=.07,room='#a98d66')
        for w in wu: m.window(F,*w,frame=BLK,cols=1,rows=2,trim=TRIM,tw=.09,room='#a98d66')
        if m.lod < 2: m.fb(F,0,dep,F2-.08,F2+.1,0,.05,TRIM,skip='b'); m.fb(F,0,dep,F1-.06,F1+.02,0,.1,BLK,skip='bo')
        X = s*HALF; m.poly([(X,EV,ZF),(X,EV,ZB),(X,roof_y(RIDGE_Z),RIDGE_Z)], CH, up=(s,0,0))
        if m.lod < 2:
            n = int(dep/.4/(m.lod+1))
            for i in range(1,n):
                z = ZF-dep*i/n; t = EV+(RIDGE_Y-EV)*(1-(abs(z-RIDGE_Z)/((ZF-RIDGE_Z) if z>RIDGE_Z else (RIDGE_Z-ZB))))
                m.box(min(X,X+s*.035),max(X,X+s*.035),EV,t,z-.025,z+.025,C(CH).t(1.12),skip='to')
    # rear: simpler, patio doors and paired windows
    Rf = rear(HALF, ZB); hs, wn, dr = [], [], []
    for i in range(4):
        o = i*6; dr.append((o+.6,o+2.6,F1,F1+2.3)); wn += [(o+3.5,o+5.2,F1+.9,F1+2.3),(o+.9,o+2.3,F2+.75,F2+2.25),(o+3.6,o+5.1,F2+.75,F2+2.25)]
    m.wall(Rf,-.05,W+.05,0,F1,[],base,d=.05); m.wall(Rf,0,W,F1,F2,dr+wn,white); m.wall(Rf,0,W,F2,EV,wn,dark)
    for d_ in dr: m.window(Rf,*d_,frame=BLK,cols=2,trim=BLK,tw=.07,room='#a98d66',lamp=.6)
    for w in wn: m.window(Rf,*w,frame=BLK,cols=2,trim=BLK if w[2]<F2 else TRIM,tw=.08,room='#a98d66')
    for i in range(4):
        x1 = HALF-(i*6+.4); x0 = x1-2.4
        if m.lod < 3:
            m.box(x0,x1,F1-.18,F1-.02,ZB-1.5,ZB,'#8c7358')
            for xx in (x0+.08,x1-.08): m.box(xx-.06,xx+.06,0,F1-.18,ZB-1.44,ZB-1.32,'#6f5a44',skip='to')
            m.rail([(x0,F1,ZB),(x0,F1,ZB-1.45),(x1-1,F1,ZB-1.45)],1,BLK,.14); m.rail([(x1,F1,ZB),(x1,F1,ZB-1.45)],1,BLK,.14)
            for s in range(1,5): m.box(x1-.95,x1,F1-.2*s-.06,F1-.2*s,ZB-1.5-.27*s,ZB-1.5-.27*(s-1),'#8c7358')
    # main roof with rake overhang and fascia
    ov, th = .45, .2; X = HALF+ov
    fz, bz = ZF+.0, ZB-.4; by = EV-(RIDGE_Y-EV)*.4/(RIDGE_Z-ZB)
    m.slab([(-X,RIDGE_Y+th,RIDGE_Z),(X,RIDGE_Y+th,RIDGE_Z),(X,EV+th,fz),(-X,EV+th,fz)],th,ROOF,TRIM,TRIM)
    m.slab([(-X,RIDGE_Y+th,RIDGE_Z),(X,RIDGE_Y+th,RIDGE_Z),(X,by+th,bz),(-X,by+th,bz)],th,ROOF,TRIM,TRIM)
    if m.lod < 2:
        for i in range(4):
            xx = -9+i*6; m.box(xx-.3,xx+.3,RIDGE_Y-.7,RIDGE_Y+.55,-3.1,-2.5,BR[1]); m.cyl(xx+1.6,-3.6,roof_y(-3.2)-.4,roof_y(-3.2)+.75,.07,'#6d7074','Metal',6)
if __name__ == '__main__': build_all('Charcoal-Gable-Fourplex', model)
