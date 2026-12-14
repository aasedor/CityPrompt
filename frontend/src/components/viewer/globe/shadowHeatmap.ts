import * as THREE from 'three';
import type { ShadowHoursResult } from '@/features/presentationStudy/shadowHours';
import type { ShadowCell } from '@/features/presentationStudy/shadowStudySettings';
import { shadowGroundElevation, type ShadowGroundField } from '@/features/presentationStudy/shadowGroundField';
import { shadowGroundFrame, type ShadowStudySite } from './shadowStudyGeometry';
import { createShadowGroundGeometry } from './shadowGroundReceiver';

export function createShadowHeatmap(site: ShadowStudySite, grid: ShadowHoursResult, threshold: number, ground?: ShadowGroundField) {
  const { up, groundToWorld, worldToGround } = shadowGroundFrame(site);
  const textureWidth = grid.columns + 2, textureHeight = grid.rows + 2;
  // Keep a transparent border so the terrain mesh can extend past the result.
  const pixels = new Uint8Array(textureWidth * textureHeight * 4);
  grid.shadowMinutes.forEach((minutes, index) => {
    if (!(minutes > 0)) return;
    const offset = ((Math.floor(index / grid.columns) + 1) * textureWidth + index % grid.columns + 1) * 4;
    pixels[offset] = 34;
    pixels[offset + 1] = 24;
    pixels[offset + 2] = 80;
    const alpha = 35 + Math.round(180 * minutes / Math.max(1, grid.daylightMinutes));
    pixels[offset + 3] = threshold && minutes <= threshold ? Math.round(alpha * 0.18) : alpha;
  });
  const texture = new THREE.DataTexture(pixels, textureWidth, textureHeight);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const width = grid.columns * grid.cellSize, depth = grid.rows * grid.cellSize;
  const geometry = ground ? createShadowGroundGeometry(ground)
    : new THREE.PlaneGeometry(width, depth).translate(grid.minEast + width / 2, grid.minNorth + depth / 2, 0);
  const position = geometry.getAttribute('position');
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = ((position.getX(i) - grid.minEast) / grid.cellSize + 1) / textureWidth;
    uv[i * 2 + 1] = ((position.getY(i) - grid.minNorth) / grid.cellSize + 1) / textureHeight;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const overlay = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
  );
  const surface = new THREE.Group();
  surface.name = 'Design shadow hours';
  surface.applyMatrix4(groundToWorld);
  surface.position.addScaledVector(up, 0.16);
  overlay.renderOrder = 5;
  const cursor = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(0.4, grid.cellSize * 0.44), Math.max(0.55, grid.cellSize * 0.62), 16),
    new THREE.MeshBasicMaterial({ color: '#fff7cc', depthTest: false, depthWrite: false }),
  );
  cursor.visible = false;
  cursor.renderOrder = 6;
  surface.add(overlay, cursor);
  const ray = new THREE.Raycaster();
  const point = new THREE.Vector3();

  return {
    surface,
    inspect(camera: THREE.Camera, ndc: THREE.Vector2): ShadowCell | null {
      ray.setFromCamera(ndc, camera);
      surface.updateWorldMatrix(true, true);
      const hit = ray.intersectObject(overlay, false)[0];
      if (!hit) return null;
      point.copy(hit.point).applyMatrix4(worldToGround);
      const column = Math.floor((point.x - grid.minEast) / grid.cellSize);
      const row = Math.floor((point.y - grid.minNorth) / grid.cellSize);
      if (column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) return null;
      return { column, row };
    },
    select(cell: ShadowCell | null) {
      cursor.visible = Boolean(cell && Number.isFinite(grid.shadowMinutes[cell.row * grid.columns + cell.column]));
      if (cell) {
        const east = grid.minEast + (cell.column + 0.5) * grid.cellSize;
        const north = grid.minNorth + (cell.row + 0.5) * grid.cellSize;
        cursor.position.set(east, north, (ground ? shadowGroundElevation(ground, east, north) ?? 0 : 0) + 0.02);
      }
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
