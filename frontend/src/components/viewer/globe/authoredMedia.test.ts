import { describe, expect, it } from 'vitest';
import { BoxGeometry, Color, Group, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import type { SiteZone } from '@/types';
import { direct3DProposalUserData, DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA } from './direct3dCapture';
import { authoredMediaZones, mediaCameraFromView, projectMediaPoint, withMediaVisibility } from './authoredMedia';

describe('authored media', () => {
  it('rebuilds terrain on one local datum, preserving authored offsets and the saved project', () => {
    const saved = { id: 'site', zone_type: 'site_boundary', coordinates: [[-114, 51, 993]],
      properties: { terrain_elevation_m: 993, terrain_height: 994, terrain_strategy: 'landscape',
        community_3d_mask_existing_tiles: false, terrain_edge_profile: { heights: [987] },
        park_terrain: { heights: [991] }, survey_ground: {}, height: 17, proposed_terrace: { offset_m: 3 } } } as unknown as SiteZone;
    const [flat] = authoredMediaZones([saved]);
    expect(flat.coordinates).toEqual([[-114, 51]]);
    expect(flat.properties).toMatchObject({ terrain_elevation_m: 0, community_3d_mask_existing_tiles: true,
      height: 17, proposed_terrace: { offset_m: 3 } });
    for (const key of ['terrain_height', 'terrain_edge_profile', 'park_terrain', 'survey_ground']) expect(flat.properties).not.toHaveProperty(key);
    expect(saved.coordinates[0][2]).toBe(993);
    expect(saved.properties!.terrain_elevation_m).toBe(993);
  });

  it('preserves the chosen lens and landmark when moving the camera to the flat site coordinate system', () => {
    const lat = 51 * Math.PI / 180, lon = -114 * Math.PI / 180;
    const liveOrigin = WGS84_ELLIPSOID.getCartographicToPosition(lat, lon, 1037, new Vector3());
    const flatOrigin = WGS84_ELLIPSOID.getCartographicToPosition(lat, lon, 0, new Vector3());
    const camera = new PerspectiveCamera(50, 1.7, 0.1, 1e7);
    camera.position.copy(liveOrigin).add(new Vector3(50, 100, 100));
    camera.lookAt(liveOrigin);
    camera.updateMatrixWorld();
    const original = camera.position.clone();
    const capture = mediaCameraFromView(camera, [-114, 51], 1037);
    expect(flatOrigin.clone().project(capture).distanceTo(liveOrigin.clone().project(camera))).toBeLessThan(1e-7);
    expect(capture.projectionMatrix.equals(camera.projectionMatrix)).toBe(true);
    expect(camera.position.equals(original)).toBe(true);
    const hit = projectMediaPoint(capture, 0, 0);
    expect(hit?.height).toBe(0);
    expect(hit?.lngLat[0]).toBeCloseTo(-114, 6);
    expect(hit?.lngLat[1]).toBeCloseTo(51, 6);
  });

  it('includes only visible authored geometry and restores the scene after an encoder error', () => {
    const scene = new Scene();
    scene.background = new Color('white');
    const building = new Mesh(new BoxGeometry());
    building.userData = direct3DProposalUserData('building');
    const google = new Mesh(), unmarked = new Mesh(), overlay = new Mesh(), hidden = new Mesh();
    const alternate = new Group();
    alternate.userData.sceneRole = 'existing';
    const misleading = building.clone();
    alternate.add(misleading);
    overlay.userData = { ...building.userData, ...DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA };
    hidden.visible = false;
    scene.add(building, google, alternate, unmarked, overlay, hidden);
    expect(() => withMediaVisibility(scene, () => {
      const visible: string[] = [];
      scene.traverseVisible(object => { if (object instanceof Mesh) visible.push(object.uuid); });
      expect(visible).toEqual([building.uuid]);
      throw new Error('encode failed');
    })).toThrow('encode failed');
    expect([building, google, alternate, misleading, unmarked, overlay].every(object => object.visible)).toBe(true);
    expect(hidden.visible).toBe(false);
  });
});
