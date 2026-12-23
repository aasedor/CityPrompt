import json,hashlib,os,sys,types,subprocess,struct,numpy as np
from wild import *
sys.path.insert(0,'/home/claude/cityprompt/backend')
c=types.ModuleType('app.core.config'); c.get_settings=lambda:None; sys.modules['app.core.config']=c
import app.services.native_source_bridge as N
sha=lambda b:hashlib.sha256(b).hexdigest(); out={}
META=dict(shared=('shared_wildlife_crossing_route_v1','Shared Wildlife Crossing — Draw Route'),mountain=('mountain_wildlife_overpass_route_v1','Mountain Wildlife Overpass — Draw Route'),city=('city_wildlife_crossing_route_v1','City Wildlife Crossing — Draw Route'))
for v,(id_,title) in META.items():
    d=f'kit_out/{id_}'; os.makedirs(d,exist_ok=True); mods={}; wid=0; tri=0
    for k,L in dict([(a,b) for a,b,_ in PARTS[v]]+[('wild_habitat',TILE)]).items():
        m=Model(k,0); MAKE[k](Part(m,0,v)); m.settle(); m.ground(); lo,hi=m.bounds(); over=max(-lo[2]-L/2,hi[2]-L/2); assert over<.35,(v,k,over)
        for g in m.g.values():
            for i,p in enumerate(g[0]): g[0][i]=np.array([p[0],p[1],min(L/2,max(-L/2,p[2]))])
        m.settle=lambda:None; n,_=m.save(f'{d}/{k}.glb'); b=open(f'{d}/{k}.glb','rb').read(); wid=max(wid,-lo[0],hi[0]); mods[k]=dict(sha256=sha(b),bytes=len(b),url=f'/street-kits/pilots/{id_}/{k}.glb'); print(v,k,L,'tris',m.tris(),len(b),'over',round(float(over),3))
    fx=sum(l for _,l,k in PARTS[v] if k=='fixed'); W=round(2*wid+.01,3); w2=K[v]['W2']
    parts=[dict(kind=k,lengthM=l,mode=mo,**(dict(companions=[dict(kind='wild_habitat',pitchM=TILE,lengthM=TILE)]) if mo=='repeat' else {})) for k,l,mo in PARTS[v]]
    prog=dict(schemaVersion=1,adapter='source-span-bridge-v1',bridge=dict(deckHeightM=K[v]['H'],clearWidthM=2*PW2 if v=='shared' else 2*w2-8,approachM=ENDS if v=='shared' else END,endM=0,trafficKind='cycle' if v=='shared' else 'walk',parts=parts,**(dict(walkingPaths=[dict(partKind=k,widthM=2*PW2,points=[[round(float(q_),4) for q_ in p] for p in pp]) for k,pp in (('wild_bay',[(PX,-BAY/2,K[v]['H']+.06),(PX,BAY/2,K[v]['H']+.06)]),('wild_left_end',ramp(-1)),('wild_right_end',ramp(1)))]) if v=='shared' else {})),surfaceRegions=[],details=[],paving='source-native',pavingModuleM=[.3,.15],baseLiftM=0,palette={},minLengthM=fx+1.5*BAY,maxLengthM=fx+6*BAY,preparedLevelOnly=True)
    row=dict(id=id_,sourceArchetypeId='PROPOSED_wildlife_crossing',title=title,status='candidate',sourceAssemblySha256=sha(open(f'out/{NAME[v]}.glb','rb').read()),referenceSha256='0'*64,widthM=W,fixtureLengthM=NATIVE[v],routeAxis='local_y',junctionSurface='pavers',sections=[dict(name='habitat',x=0,width=W,material='planting')],placements=[],treeWells=[],modules=mods,program=prog,programSha256=sha(json.dumps(prog,sort_keys=True,separators=(',',':')).encode()),thumbnailUrl='',sourceRecipeSha256=sha(open('wild.py','rb').read()))
    try: N.validate_source_bridge_profile(row); print('unexpectedly trusted')
    except ValueError as e: print('unregistered id refused, as designed:',e)
    N.SOURCE_BRIDGE_SOURCES[id_]=(row['sourceArchetypeId'],row['sourceAssemblySha256']); N.validate_source_bridge_profile(row); print(id_,'CONTRACT OK once registered; width',W,'length',prog['minLengthM'],prog['maxLengthM'])
    json.dump(row,open(f'{d}/profile-draft.json','w'),indent=1); out[v]=row
open('lay.ts','w').write("""import {sourceSpanBridgeLayout as f,sourceSpanBridgeWalkingHeight as wh,mappedWalkingPoint as mp} from '@/components/viewer/globe/sourceSpanBridgeProgram';import fs from 'fs';
const r:any={};for(const id of %s){const p=JSON.parse(fs.readFileSync(`kit_out/${id}/profile-draft.json`,'utf8'));const g=p.program;r[id]={};for(const L of [g.minLengthM,p.fixtureLengthM,p.fixtureLengthM+47,g.maxLengthM])r[id][L]=f(g.bridge,L);let bad=false;try{f(g.bridge,80)}catch{bad=true}r[id].refusesShort=bad;if(g.bridge.walkingPaths){for(const L of [g.minLengthM,p.fixtureLengthM,g.maxLengthM]){let n=0,miss=0,worst=0,grade=0;for(const pa of g.bridge.walkingPaths){const q=pa.points.map((p:any)=>mp(g.bridge,p,L,pa.partKind));for(let i=1;i<q.length;i++){const a=q[i-1],b=q[i];const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2,z=(a[2]+b[2])/2;const h=wh(g.bridge,x,y,L,z);n++;if(h===null)miss++;else worst=Math.max(worst,Math.abs(h-z));grade=Math.max(grade,Math.abs(a[2]-b[2])/Math.hypot(a[0]-b[0],a[1]-b[1]))}}console.log(id,L,'walk points',n,'unsupported',miss,'height error',worst.toFixed(4),'steepest',(grade*100).toFixed(2)+'%%')}}}
fs.writeFileSync('out/lay.json',JSON.stringify(r))"""%json.dumps([a for a,_ in META.values()]))
F='/home/claude/cityprompt/frontend'; subprocess.run([F+'/node_modules/.bin/esbuild','lay.ts','--bundle','--platform=node','--alias:@='+F+'/src','--outfile=out/lay.cjs','--log-level=error'],check=True); print(subprocess.run(['node','out/lay.cjs'],check=True,capture_output=True,text=True).stdout)
R=json.load(open('out/lay.json'))
def load(f):
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; g=json.loads(b[20:20+n]); d=b[28+n:]
    for me in g['meshes']:
        p=me['primitives'][0]
        def A(i):
            a=g['accessors'][i]; w=g['bufferViews'][a['bufferView']]; t={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']]; k={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]; return np.frombuffer(d,t,a['count']*k,w['byteOffset']).reshape(-1,k)
        yield me['name'],A(p['attributes']['POSITION']),A(p['attributes']['NORMAL']),A(p['attributes']['COLOR_0'])/65535,A(p['indices']).ravel()
for v,(id_,_) in META.items():
    print(v,'too-short refused:',R[id_].pop('refusesShort'))
    mine=layout(v,NATIVE[v]); th=R[id_][str(int(NATIVE[v]))]; assert sorted((k,round(s,3)) for k,s in mine)==sorted((p['kind'],round(p['startM']+p['lengthM']/2,3)) for p in th); print('native layout equals City Prompt layout')
    for L,ps in R[id_].items():
        m=Model('x',0); 
        for p in ps:
            s0=p['startM']+p['lengthM']/2-float(L)/2
            for n,P,Nn,Cc,I in load(f"kit_out/{id_}/{p['kind']}.glb"):
                V,NN,CC,IX=m.g[n]; b=len(V); Q=P.astype(float)*[1,1,p['scale']]-[0,0,s0]; V+=list(Q); NN+=list(Nn); CC+=[tuple(q[:3]) for q in Cc]; IX+=[int(i)+b for i in I]
        m.settle=m.ground=lambda:None; m.save(f'kit_out/{v}_{L}.glb'); print(v,L,'m:',[(p['kind'][5:],round(p['scale'],2)) for p in ps if not p.get('companion')],'habitat',sum(1 for p in ps if p.get('companion')),'tris',m.tris())
