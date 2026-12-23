import sys,json,struct,numpy as np,collections
from shapely import Polygon,STRtree
def load(f):
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; g=json.loads(b[20:20+n]); d=b[28+n:]
    for m in g['meshes']:
        p=m['primitives'][0]
        def A(i):
            a=g['accessors'][i]; v=g['bufferViews'][a['bufferView']]; t={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']]; k={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
            return np.frombuffer(d,t,a['count']*k,v['byteOffset']).reshape(-1,k)
        yield m['name'],A(p['attributes']['POSITION']),A(p['attributes']['COLOR_0']),A(p['indices']).reshape(-1,3)
for f in sys.argv[1:]:
    G=collections.defaultdict(list)
    for name,P,K,I in load(f):
        assert np.isfinite(P).all()
        T=P[I].astype(float); N=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); L=np.linalg.norm(N,axis=1); ok=L>1e-7
        for t,n,c in zip(T[ok],(N[ok].T/L[ok]).T,K[I[ok][:,0]]):
            if name=='Glazing': continue
            G[tuple(float(x) for x in np.round(n,3)+0.0),round(float(n@t[0]),3)].append((t,name,tuple(c[:3])))
    bad=[]
    for (n,o),L in G.items():
        if len(L)<2: continue
        ax=[i for i in range(3) if i!=int(np.argmax(np.abs(n)))]; Q=[Polygon(t[:,ax]) for t,_,_ in L]; tr=STRtree(Q); a,b=tr.query(Q,predicate='intersects')
        for i,j in zip(a,b):
            if i<j and L[i][2]!=L[j][2]:
                s=Q[i].intersection(Q[j]).area
                if s>.004: bad.append((s,n,o,np.round(L[i][0].mean(0),2).tolist(),L[i][1],L[j][1]))
    bad.sort(key=lambda x:-x[0]); print(f.split('/')[-1],len(bad),'overlaps',round(sum(b[0] for b in bad),2),'m2'); [print('   ',round(b[0],3),b[1:]) for b in bad[:6]]
