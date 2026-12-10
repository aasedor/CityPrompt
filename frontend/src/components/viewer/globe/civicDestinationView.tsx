import { startTransition, Suspense, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { Vector3 } from 'three';
import type { SiteZone } from '@/types';
import { civicLayerVisible, type CivicDestination } from '@/features/pickPlace/civicDestinations';
import { createKtx2LoaderExtension } from '@/lib/ktx2GltfLoader';
import { BuildingModelBoundary } from './BuildingModelBoundary';
import { desiredGeneratedBuildingLodLevel, resolveGeneratedBuildingLodUrl, type GeneratedBuildingLodLevel } from './generatedBuildingLod';

export type CivicModule = CivicDestination['modules'][number];
interface CivicView {
  level: GeneratedBuildingLodLevel;
  url: string;
  modules: CivicModule[];
}

export function civicViewForDistance(destination: CivicDestination, zone: Pick<SiteZone, 'properties'>,
  distance: number, capturePinned = false): CivicView {
  const lod = resolveGeneratedBuildingLodUrl(destination.lodUrls, destination.lodUrls['0'], distance, capturePinned)!;
  const detailed = civicLayerVisible(zone.properties, 'interior');
  return {
    level: lod.level,
    url: !detailed && destination.structureUrl && lod.level === '0' ? destination.structureUrl : lod.url,
    modules: lod.level === '0' || lod.level === '1'
      ? destination.modules.filter(module => civicLayerVisible(zone.properties, module.id)) : [],
  };
}

export function civicLodTransitionDistance(current: GeneratedBuildingLodLevel, distance: number): number {
  const target = desiredGeneratedBuildingLodLevel(distance);
  if (target === current) return distance;
  // Hold the current tier through small camera motion at a threshold.
  const margin = Math.max(8, distance * .035);
  return distance + (Number(target) > Number(current) ? -margin : margin);
}

export function useCivicDistance(lng: number, lat: number, height: number) {
  const camera = useThree(state => state.camera);
  const position = useMemo(() => {
    const vector = new Vector3();
    WGS84_ELLIPSOID.getCartographicToPosition(lat * Math.PI / 180, lng * Math.PI / 180, height, vector);
    return vector;
  }, [lng, lat, height]);
  const cameraWorld = useMemo(() => new Vector3(), []);
  const [distance, setDistance] = useState(() => camera.getWorldPosition(cameraWorld).distanceTo(position));
  const lastTier = useRef(desiredGeneratedBuildingLodLevel(distance));
  const elapsed = useRef(1);
  useFrame((state, delta) => {
    elapsed.current += delta;
    if (elapsed.current < .3) return;
    elapsed.current = 0;
    const next = civicLodTransitionDistance(lastTier.current, state.camera.getWorldPosition(cameraWorld).distanceTo(position));
    const tier = desiredGeneratedBuildingLodLevel(next);
    if (tier === lastTier.current) return;
    lastTier.current = tier;
    // Keep the current model visible while the closer or farther GLB loads.
    startTransition(() => setDistance(next));
  });
  return distance;
}

function CivicModuleModel({ module }: { module: CivicModule }) {
  const gl = useThree(state => state.gl);
  const extendLoader = useMemo(() => createKtx2LoaderExtension(gl), [gl]);
  const { scene } = useGLTF(module.url, true, true, extendLoader);
  const model = useMemo(() => scene.clone(true), [scene]);
  return <group name={`civic-destination-layer-${module.id}`}><primitive object={model} dispose={null}/></group>;
}

export function CivicDestinationModules({ modules }: { modules: CivicModule[] }) {
  return <>{modules.map(module =>
    <BuildingModelBoundary key={module.url} request={module.url} fallback={null}>
      <Suspense fallback={null}><CivicModuleModel module={module}/></Suspense>
    </BuildingModelBoundary>)}</>;
}
