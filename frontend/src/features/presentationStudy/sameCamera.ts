import type { Direct3DCameraManifest } from '@/components/viewer/globe/direct3dCapture';

/** Check the camera's actual pose and lens. Render styles and output sizes can
 * differ. The projection's focus and framing must agree. */
export function sameCamera(current: Direct3DCameraManifest, candidate: unknown): boolean {
  const saved = candidate as Partial<Direct3DCameraManifest> | null;
  if (!saved || current.projection === 'other' || saved.projection !== current.projection) return false;
  const position = saved.position, quaternion = saved.quaternion, projection = saved.projection_matrix;
  if (!Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite)
    || !Array.isArray(quaternion) || quaternion.length !== 4 || !quaternion.every(Number.isFinite)
    || !Array.isArray(projection) || projection.length !== 16 || !projection.every(Number.isFinite)) return false;
  const distance = Math.hypot(...current.position.map((value, index) => value - position[index]));
  if (distance > 0.75) return false;
  const rotation = Math.abs(current.quaternion.reduce((dot, value, index) => dot + value * quaternion[index], 0));
  if (Math.abs(1 - rotation) > 0.000006) return false;
  return [0, 5, 8, 9, 12, 13].every(index => {
    const expected = current.projection_matrix[index];
    return Math.abs(expected - projection[index]) <= Math.max(0.002, Math.abs(expected) * 0.008);
  });
}
