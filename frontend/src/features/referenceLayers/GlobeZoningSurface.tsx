import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { EastNorthUpFrame } from '3d-tiles-renderer/r3f';
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { retainResourceForDeferredDisposal } from '@/components/viewer/globe/strictModeResourceDisposal';
import { zoningSurfaceGeometry } from './zoningSurfaceGeometry';
import type { PolicyGroundHeight } from '@/features/policyPlans/policyTerrain';
import type { ZoningOverlay } from './zoningLabels';
import { SELECTION_CASING, SELECTION_INK, SELECTION_ORDER } from './siteFeatureSelection';

const NO_HIT = () => {};

export function GlobeZoningSurface({ data, terrainHeight, groundAt, lines, fill, fillOpacity, depthTest = false, renderOrder = 988, selection = false }: {
  data: ZoningOverlay; terrainHeight: number; lines: boolean; fill: boolean; fillOpacity: number; depthTest?: boolean; renderOrder?: number;
  selection?: boolean; groundAt?: PolicyGroundHeight;
}) {
  const size = useThree(state => state.size);
  const resources = useMemo(() => {
    const geometry = zoningSurfaceGeometry(data, terrainHeight, groundAt);
    const lineGeometry = new LineSegmentsGeometry();
    if (geometry.lines.length) lineGeometry.setPositions(geometry.lines);
    const material = new THREE.MeshBasicMaterial({ vertexColors: !selection, color: selection ? SELECTION_INK : '#ffffff', transparent: true, side: THREE.DoubleSide, depthTest, depthWrite: false, toneMapped: false });
    const halo = new LineMaterial({ color: selection ? SELECTION_CASING : '#fffbee', linewidth: selection ? 7 : 2.8, transparent: true, opacity: selection ? 1 : 0.7, depthTest, depthWrite: false, toneMapped: false });
    const edge = new LineMaterial({ color: selection ? SELECTION_INK : '#3d403a', linewidth: selection ? 3.5 : 1.15, transparent: true, opacity: selection ? 1 : 0.95, depthTest, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(geometry.fill, material);
    const casing = new LineSegments2(lineGeometry, halo), outline = new LineSegments2(lineGeometry, edge);
    mesh.name = 'calgary-land-use-fill'; casing.name = 'calgary-land-use-boundary-halo'; outline.name = 'calgary-land-use-boundaries';
    for (const [index, object] of [mesh, casing, outline].entries()) {
      object.raycast = NO_HIT; object.frustumCulled = false; object.renderOrder = renderOrder + index;
    }
    const group = new THREE.Group(); group.name = selection ? 'site-feature-selection' : 'calgary-land-use-surface';
    group.add(mesh, casing, outline);
    return { ...geometry, lineGeometry, material, halo, edge, mesh, casing, outline, group };
  }, [data, terrainHeight, groundAt, depthTest, renderOrder, selection]);
  useLayoutEffect(() => {
    resources.material.opacity = fillOpacity;
    resources.mesh.visible = fill && fillOpacity > 0 && resources.fill.attributes.position.count > 0;
    resources.casing.visible = resources.outline.visible = lines && resources.lines.length > 0;
    resources.halo.resolution.set(size.width, size.height);
    resources.edge.resolution.set(size.width, size.height);
  }, [resources, fill, lines, fillOpacity, size.width, size.height]);
  useEffect(() => retainResourceForDeferredDisposal(resources, value => {
    value.fill.dispose(); value.lineGeometry.dispose();
    value.material.dispose(); value.halo.dispose(); value.edge.dispose();
  }), [resources]);
  return <EastNorthUpFrame lat={resources.lat} lon={resources.lon} height={resources.height}>
    <primitive object={resources.group} />
  </EastNorthUpFrame>;
}

export function GlobeAreaSelection({ data, terrainHeight, groundAt, id, category, depthTest = true }: {
  data: ZoningOverlay; terrainHeight: number; id?: string; category?: string; depthTest?: boolean; groundAt?: PolicyGroundHeight;
}) {
  const selected = useMemo(() => ({ ...data, districts: data.districts.filter(area =>
    id !== undefined ? area.id === id : category !== undefined && area.label === category) }), [data, id, category]);
  return selected.districts.length ? <GlobeZoningSurface data={selected} terrainHeight={terrainHeight}
    lines fill fillOpacity={0.24} groundAt={groundAt} depthTest={depthTest} renderOrder={SELECTION_ORDER} selection /> : null;
}
