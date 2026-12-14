import { NativeParkModel } from '@/features/parks/NativeParkLayer';
import { nativeParkLayouts } from '@/features/parks/nativeParkRegistry';
import { Component, Suspense, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useQuery } from '@tanstack/react-query';
import { EastNorthUpFrame, TilesRendererContext } from '3d-tiles-renderer/r3f';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import * as THREE from 'three';
import type { SiteZone } from '@/types';
import { legoAssemblyApi } from '@/features/legoAssembly/legoAssemblyApi';
import { centreNativeClayClone } from '@/features/legoAssembly/nativeClayPlacement';
import { prepareBuildingOnlyScene } from '@/features/legoAssembly/buildingOnlyScene';
import { prepareNativePlacementScene } from '@/components/viewer/globe/publicRealmOwnership';
import { retainResourceForDeferredDisposal } from '@/components/viewer/globe/strictModeResourceDisposal';
import { createKtx2LoaderExtension } from '@/lib/ktx2GltfLoader';
import { resolveApiFileUrl, type UserGeneratedBuilding } from '@/services/api';
import { computeFootprintFrame, computeModelPlacement } from '@/components/viewer/globe/buildingPlacement';
import { GlobeNeighborhoodParkPilot } from '@/components/viewer/globe/GlobeNeighborhoodParkPilot';
import { GlobeParkTrioPilot } from '@/components/viewer/globe/GlobeParkTrioPilot';
import { isParkTrio } from '@/components/viewer/globe/parkTrioLayout';
import { getActiveSiteBoundary } from '@/utils/siteBoundary';
import { useSharedSiteGround } from '@/components/viewer/globe/SharedSiteGroundProvider';
import { resolvePreparedSiteTerrainForZone } from '@/components/viewer/globe/sitePreparationSurface';
import { placeAsset, placementPlanRequest, type PlaceAssetId } from './catalogue';
import { placementDraftProperties } from './generatedPlacement';
import { rectangleAt, rectangleDimensions } from './geometry';
import { snapPlacement } from './snapPlacement';
import { streetFacingDegrees } from './streetFacing';
import { nativePlacementPreviewUrl } from './nativePlacementPreview';
import { buildingEdgeContract } from './buildingPlacementEdges';

import { StudioModel } from '../designCreator/StudioModel';

export interface PlacementDraft {
  park?: import('../designCreator/design').ParkPlan;
  assetId: PlaceAssetId; width: number; depth: number; degrees: number;
  generatedModel?: UserGeneratedBuilding;
  faceStreet?: boolean;
  inputError?: string;
  inputValues?: { width: string; depth: string; degrees: string };
}
class PreviewFallback extends Component<{children: ReactNode; fallback: ReactNode}, {failed: boolean}> {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
function Home({url}: {url: string}) {
  const gl=useThree(state=>state.gl);
  const extension=useMemo(()=>createKtx2LoaderExtension(gl),[gl]);
  const {scene}=useGLTF(resolveApiFileUrl(url),true,true,extension);
  const buildingOnly=useMemo(()=>prepareBuildingOnlyScene(scene,url),[scene,url]);
  useEffect(()=>retainResourceForDeferredDisposal(buildingOnly,
    value=>value.ownedGeometries.forEach(geometry=>geometry.dispose())),[buildingOnly]);
  const clone=useMemo(()=>centreNativeClayClone(buildingOnly.clone.clone(true)),[buildingOnly]);
  return <group rotation={[Math.PI/2,0,0]} dispose={null}><primitive object={clone}/></group>;
}
function ReviewFixture({url, assetId}: {url: string; assetId?: string}) {
  const {scene}=useGLTF(url);
  const buildingOnly=useMemo(()=>prepareNativePlacementScene(scene,url,assetId),[scene,url,assetId]);
  useEffect(()=>retainResourceForDeferredDisposal(buildingOnly,
    value=>value.ownedGeometries.forEach(geometry=>geometry.dispose())),[buildingOnly]);
  const clone=useMemo(()=>centreNativeClayClone(buildingOnly.clone.clone(true)),[buildingOnly]);
  return <group rotation={[Math.PI/2,0,0]} dispose={null}><primitive object={clone}/></group>;
}
const ORIGIN = {lng:-114.04677,lat:51.04542};
const flatGround=()=>0;

function GeneratedModelPreview({ model, width, depth }: { model: UserGeneratedBuilding; width: number; depth: number }) {
  const gl=useThree(state=>state.gl);
  const extension=useMemo(()=>createKtx2LoaderExtension(gl),[gl]);
  const {scene}=useGLTF(resolveApiFileUrl(model.model_url),true,true,extension);
  const clone=useMemo(()=>scene.clone(true),[scene]);
  const bbox=useMemo(()=>new THREE.Box3().setFromObject(scene),[scene]);
  const size=useMemo(()=>bbox.getSize(new THREE.Vector3()),[bbox]);
  const center=useMemo(()=>bbox.getCenter(new THREE.Vector3()),[bbox]);
  const frame=useMemo(()=>computeFootprintFrame(rectangleAt([ORIGIN.lng,ORIGIN.lat],width,depth)),[width,depth]);
  const placement=frame && computeModelPlacement(frame,size,model.height_meters,0);
  if(!placement)return null;
  return <group rotation={[0,0,placement.yawRad]}>
    <group rotation={[Math.PI/2,0,0]} scale={placement.scale}>
      <group position={[-center.x,-bbox.min.y,-center.z]}><primitive object={clone}/></group>
    </group>
  </group>;
}

/** Local preview state avoids rerendering the full globe on every pointer move. */
export function GlobePlacementPreview({ draft, zones, onStatusChange, onRotationChange }: {draft: PlacementDraft; zones: SiteZone[]; onStatusChange?: (problem: string | null) => void; onRotationChange?: (degrees: number | null) => void}) {
  const {gl,camera,invalidate}=useThree();
  const tiles=useContext(TilesRendererContext);
  const ground = useSharedSiteGround();
  const pointer=useRef(new THREE.Vector2(0,0));
  const dirty=useRef(true), last=useRef(0);
  const lastCamera=useRef(new THREE.Matrix4());
  const [surface,setSurface]=useState<{lng:number;lat:number;height:number}|null>(null);
  const asset=draft.generatedModel||draft.park?null:placeAsset(draft.assetId);
  const nativePark=nativeParkLayouts.find(p=>p.id===asset?.properties.green_space_native_layout_id);
  const projectId=zones[0]?.project_id;
  const nativePreviewUrl=nativePlacementPreviewUrl(asset);
  const request=asset && !nativePreviewUrl && asset.model.method !== 'fixed_public_realm_v1'
    ? placementPlanRequest(asset,draft.width,draft.depth,projectId) : null;
  const {data:plan}=useQuery({queryKey:['placement-home-plan',request],
    queryFn:()=>legoAssemblyApi.plan(request!),
    retry:false,staleTime:300000,enabled:request!==null});
  useEffect(()=>{
    const update=(e:PointerEvent)=>{const rect=gl.domElement.getBoundingClientRect();
      if(rect.width<640) pointer.current.set(0,0);
      else pointer.current.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);
      dirty.current=true;invalidate();};
    gl.domElement.addEventListener('pointermove',update);
    return ()=>gl.domElement.removeEventListener('pointermove',update);
  },[gl,invalidate]);
  useFrame(({clock})=>{
    if ((!dirty.current && lastCamera.current.equals(camera.matrixWorld)) || clock.elapsedTime-last.current<.1 || !tiles?.group) return;
    lastCamera.current.copy(camera.matrixWorld);
    last.current=clock.elapsedTime;dirty.current=false;
    const ray=new THREE.Raycaster();ray.setFromCamera(pointer.current,camera);
    const hit=ray.intersectObjects(tiles.group.children,true)[0]?.point;
    if(!hit) {setSurface(null);return;}
    const geo=WGS84_ELLIPSOID.getPositionToCartographic(hit,{} as never);
    setSurface({lng:geo.lon*180/Math.PI,lat:geo.lat*180/Math.PI,height:WGS84_ELLIPSOID.getPositionElevation(hit)});
  });
  // Composition is fixed in local metres; cursor movement only translates its frame.
  const previewZone=useMemo(()=>({id:'placement-preview',zone_type:draft.park?'green_space':asset?.zoneType??'building',
    coordinates:rectangleAt([ORIGIN.lng,ORIGIN.lat],draft.width,draft.depth),
    properties:placementDraftProperties(draft)} as SiteZone),[asset,draft]);
  const previewShape = useMemo(() => {
    const outline = buildingEdgeContract(previewZone)?.outlineM;
    return outline && new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  }, [previewZone]);
  const degrees = surface && draft.faceStreet ? streetFacingDegrees([surface.lng,surface.lat], zones, draft.degrees) : draft.degrees;
  useEffect(() => { onRotationChange?.(degrees); }, [degrees, onRotationChange]);
  useEffect(() => () => onRotationChange?.(null), [onRotationChange]);
  const proposed = surface ? rectangleAt([surface.lng,surface.lat],draft.width,draft.depth,degrees) : null;
  const snapped = proposed
    ? snapPlacement(proposed,zones,getActiveSiteBoundary(zones),undefined,previewZone.properties,previewZone.zone_type)
    : null;
  const footprint = snapped?.coordinates;
  const invalid = snapped ? snapped.problem : 'Move over the site and wait for the ground to load.';
  // Report only status transitions, not every pointer coordinate, to the planner.
  useEffect(() => { onStatusChange?.(invalid); }, [invalid, onStatusChange]);
  useEffect(() => () => onStatusChange?.(null), [onStatusChange]);
  if(!surface || !footprint) return null;
  const { center } = rectangleDimensions(footprint);
  const previewHeight = resolvePreparedSiteTerrainForZone({ ...previewZone, coordinates: footprint }, zones, surface.height)
    ?? ground.heightAt(center[0], center[1]) ?? surface.height;
  const envelope=asset?.nativeDimensions ?? [draft.width,draft.depth,draft.generatedModel?.height_meters ?? (Number(asset?.properties.height) || .1)];
  const fallback=<mesh position={[0,0,envelope[2]/2]}><boxGeometry args={[envelope[0],envelope[1],envelope[2]]}/><meshBasicMaterial color="#64748b" wireframe/></mesh>;
  return <EastNorthUpFrame lat={center[1]*Math.PI/180} lon={center[0]*Math.PI/180} height={previewHeight+.12}>
    <group rotation={[0,0,degrees*Math.PI/180]} name="placement-preview" raycast={()=>null}>
      <mesh position={[0,0,.1]}>
        {previewShape ? <shapeGeometry args={[previewShape]} /> : <planeGeometry args={[draft.width,draft.depth]}/>}
        <meshBasicMaterial color={invalid?'#ef4444':'#c9ff3d'} transparent opacity={.3} side={THREE.DoubleSide} depthWrite={false}/>
      </mesh>
      <PreviewFallback key={draft.assetId} fallback={fallback}><Suspense fallback={fallback}>
        {draft.park ? <group rotation={[Math.PI/2,0,0]}><StudioModel design={draft.park}/></group>
          : draft.generatedModel ? <GeneratedModelPreview model={draft.generatedModel} width={draft.width} depth={draft.depth}/>
          : asset?.zoneType==='building' && nativePreviewUrl
            ? <ReviewFixture url={nativePreviewUrl} assetId={asset.id}/>
          : asset?.zoneType==='building' ? plan ? plan.instances.map((instance,index)=><group key={`${instance.asset_id}-${index}`}
          position={[instance.position[0],-instance.position[1],instance.position[2]]} rotation={[0,0,-instance.rotation_degrees*Math.PI/180]}
          scale={instance.scale ?? [1,1,1]}>
          <Home url={instance.model_url}/></group>) : fallback
          : nativePark ? <NativeParkModel layout={nativePark}/>
          : asset && nativePreviewUrl
            ? <ReviewFixture url={nativePreviewUrl} assetId={asset.id}/>
          : isParkTrio(previewZone)
            ? <GlobeParkTrioPilot zone={previewZone} centroid={ORIGIN} terrainZ={flatGround}/>
            : asset?.id === 'neighbourhood_park'
              ? <GlobeNeighborhoodParkPilot zone={previewZone} centroid={ORIGIN} terrainZ={flatGround}/>
              : fallback}
      </Suspense></PreviewFallback>
    </group>
  </EastNorthUpFrame>;
}
