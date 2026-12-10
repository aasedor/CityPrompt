import * as THREE from 'three';
import type { ShadowHoursResult } from '@/features/presentationStudy/shadowHours';
import type { ShadowCell } from '@/features/presentationStudy/shadowStudySettings';
import { shadowGroundFrame, type ShadowStudySite } from './shadowStudyGeometry';

export function createShadowHeatmap(site: ShadowStudySite, grid: ShadowHoursResult, threshold: number) {
  const { centre, up, groundToWorld, worldToGround } = shadowGroundFrame(site);
  const pixels = new Uint8Array(grid.shadowMinutes.length * 4);
  grid.shadowMinutes.forEach((minutes, index) => {
    if (!(minutes > 0)) return;
    const offset = index * 4;
    pixels[offset] = 34;
    pixels[offset + 1] = 24;
    pixels[offset + 2] = 80;
    const alpha = 35 + Math.round(180 * minutes / Math.max(1, grid.daylightMinutes));
    pixels[offset + 3] = threshold && minutes <= threshold ? Math.round(alpha * 0.18) : alpha;
  });
  const texture = new THREE.DataTexture(pixels, grid.columns, grid.rows);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const width = grid.columns * grid.cellSize, depth = grid.rows * grid.cellSize;
  const overlay = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
  );
  const surface = new THREE.Group();
  surface.name = 'Design shadow hours';
  surface.applyMatrix4(groundToWorld);
  surface.position.addScaledVector(up, 0.16);
  overlay.position.set(grid.minEast + width / 2, grid.minNorth + depth / 2, 0);
  overlay.renderOrder = 5;
  const cursor = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(0.4, grid.cellSize * 0.44), Math.max(0.55, grid.cellSize * 0.62), 16),
    new THREE.MeshBasicMaterial({ color: '#fff7cc', depthTest: false, depthWrite: false }),
  );
  cursor.visible = false;
  cursor.renderOrder = 6;
  surface.add(overlay, cursor);
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(up, centre);
  const point = new THREE.Vector3();

  return {
    surface,
    inspect(camera: THREE.Camera, ndc: THREE.Vector2): ShadowCell | null {
      ray.setFromCamera(ndc, camera);
      if (!ray.ray.intersectPlane(plane, point)) return null;
      point.applyMatrix4(worldToGround);
      const column = Math.floor((point.x - grid.minEast) / grid.cellSize);
      const row = Math.floor((point.y - grid.minNorth) / grid.cellSize);
      if (column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) return null;
      return { column, row };
    },
    select(cell: ShadowCell | null) {
      cursor.visible = Boolean(cell && Number.isFinite(grid.shadowMinutes[cell.row * grid.columns + cell.column]));
      if (cell) cursor.position.set(
        grid.minEast + (cell.column + 0.5) * grid.cellSize, grid.minNorth + (cell.row + 0.5) * grid.cellSize, 0.02,
      );
    },
    dispose() {
      surface.removeFromParent();
      texture.dispose();
      overlay.geometry.dispose();
      overlay.material.dispose();
      cursor.geometry.dispose();
      cursor.material.dispose();
    },
  };
}
