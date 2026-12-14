import { act, createRoot, extend } from '@react-three/fiber';
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { GlobeZoneLayer } from './GlobeZoneLayer';
import { GlobeDragProvider, useCreateGlobeDragRef } from './useGlobeDragRef';

function SurfaceScene({ zones }: { zones: SiteZone[] }) {
  return <GlobeDragProvider value={useCreateGlobeDragRef()}>
    <GlobeZoneLayer zones={zones} selectedZoneId={null} planningOverlaysVisible={false} />
  </GlobeDragProvider>;
}

it('releases the material and texture of each asphalt drawing when leaving the globe', async () => {
  const original: SiteZone = {
    id: 'original', project_id: 'anderson', zone_type: 'development_area', color: '#0891b2',
    coordinates: [[-114, 51], [-113.9999, 51], [-113.9999, 51.0001], [-114, 51.0001]],
    properties: { ground_surface_material: 'asphalt' }, sort_order: 0, created_at: '', updated_at: '',
  };
  const copy = { ...original, id: 'copy', coordinates: original.coordinates.map(([lng, lat]) => [lng + .0002, lat]) };
  extend(THREE);
  const scene = new THREE.Scene();
  const root = createRoot(document.createElement('canvas'));
  // Run the real Fiber reconciler and Three resource lifecycle without a GPU.
  root.configure({ scene, frameloop: 'never', gl: () => ({
    render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
  } as unknown as THREE.WebGLRenderer) });
  try {
    await act(async () => { root.render(<SurfaceScene zones={[original]} />); });
    await act(async () => { root.render(<SurfaceScene zones={[original, copy]} />); });
    const materials: THREE.MeshStandardMaterial[] = [];
    scene.traverse(object => {
      if (object instanceof THREE.Mesh && object.material.name === 'street-asphalt-material') {
        materials.push(object.material);
      }
    });
    expect(materials).toHaveLength(2);
    expect(materials[0]).not.toBe(materials[1]);
    const disposed = materials.map(material => {
      const materialDisposed = vi.fn(), textureDisposed = vi.fn();
      material.addEventListener('dispose', materialDisposed);
      material.map!.addEventListener('dispose', textureDisposed);
      return [materialDisposed, textureDisposed];
    });
    await act(async () => { root.render(<SurfaceScene zones={[]} />); });
    for (const callback of disposed.flat()) expect(callback).toHaveBeenCalledOnce();
  } finally {
    await act(async () => { root.unmount(); });
  }
});
