import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { retainResourceForDeferredDisposal } from '@/components/viewer/globe/strictModeResourceDisposal';
import { buildGroundedTransport } from './groundedTransport';
import { buildVectorSelection } from '../referenceLayers/siteFeatureSelection';
import { loadPolicyGround, type PolicyGroundHeight } from './policyTerrain';
import type { TransportSnapshot } from './transportVectors';

export { disposeTransportObjects } from './groundedTransport';

export function GlobeTransportVectors({ data, mapId, opacity, order, color, pointRadius, referenceHeight, initialHeight, onGroundError, selectedFeature, overhead = false }: {
  data: TransportSnapshot; mapId: string; opacity: number; order: number; color?: string; pointRadius?: number;
  referenceHeight?: number; initialHeight?: number; onGroundError?: (id: string) => void;
  selectedFeature?: string | number;
  overhead?: boolean;
}) {
  const size = useThree(state => state.size);
  const [ground, setGround] = useState<PolicyGroundHeight | null>();
  useEffect(() => {
    if (referenceHeight !== undefined) return;
    let active = true;
    void loadPolicyGround().then(heightAt => {
      if (active) setGround(() => heightAt);
    }, () => {
      if (active) {
        setGround(null);
        onGroundError?.(mapId);
      }
    });
    return () => { active = false; };
  }, [referenceHeight, mapId, onGroundError]);

  const resources = useMemo(() => {
    if (referenceHeight === undefined && ground === undefined) return null;
    return buildGroundedTransport(data, mapId, order, {
      pointRadius, referenceHeight, initialHeight, groundAt: ground ?? undefined,
    });
  }, [data, mapId, order, pointRadius, referenceHeight, initialHeight, ground]);
  useEffect(() => {
    if (resources) return retainResourceForDeferredDisposal(resources, value => value.dispose());
  }, [resources]);
  const visible = opacity > 0;
  const selection = useMemo(() => resources && selectedFeature !== undefined && visible
    ? buildVectorSelection(resources.objects, selectedFeature) : null, [resources, selectedFeature, visible]);
  useEffect(() => {
    if (selection) return retainResourceForDeferredDisposal(selection, value => value.dispose());
  }, [selection]);
  useLayoutEffect(() => {
    for (const object of resources?.objects ?? []) {
      (object.material as THREE.Material).opacity = opacity;
      // In plan view road surfaces and bridge decks must not erase parts of a printed route.
      (object.material as THREE.Material).depthTest = !overhead;
      if (color) (object.material as THREE.MeshBasicMaterial).color.set(color);
      if (object instanceof LineSegments2) object.material.resolution.set(size.width, size.height);
    }
    selection?.lines.forEach(line => line.material.resolution.set(size.width, size.height));
    selection?.materials.forEach(material => { material.depthTest = !overhead; });
  }, [resources, opacity, color, size.width, size.height, selection, overhead]);

  if (!resources) return null;
  return <group position={resources.origin} name={'transport-vector:' + mapId}>
    {resources.objects.map((object, i) => <primitive key={i} object={object} dispose={null} />)}
    {selection && <primitive object={selection.group} dispose={null} />}
  </group>;
}
