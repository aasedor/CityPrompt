import { describe, expect, it } from 'vitest';
import { Fog, Group, Mesh, Scene } from 'three';
import {
  DIRECT_3D_CAPTURE_CONTEXT_KEY,
  DIRECT_3D_CAPTURE_EXCLUDE_KEY,
  DIRECT_3D_PROPOSAL_ROLES,
  DIRECT_3D_PROPOSAL_ROLE_KEY,
} from '@/components/viewer/globe/direct3dCapture';
import { packVisibleDesign, renderPhases } from './isometricScene';

function fixture() {
  const scene = new Scene(),
    backdrop = new Mesh(),
    overlay = new Mesh(),
    invisible = new Mesh(),
    context = new Mesh();
  const fog = new Fog(0x666666, 20, 200);
  scene.fog = fog;
  const features = DIRECT_3D_PROPOSAL_ROLES.map((role) => {
    const group = new Group(),
      node = new Mesh();
    group.userData[DIRECT_3D_PROPOSAL_ROLE_KEY] = role;
    group.add(node);
    scene.add(group);
    return node;
  });
  features[0].parent!.add(context);
  context.userData[DIRECT_3D_CAPTURE_CONTEXT_KEY] = true;
  invisible.visible = false;
  overlay.userData[DIRECT_3D_CAPTURE_EXCLUDE_KEY] = true;
  scene.add(backdrop, overlay, invisible);
  return { scene, overlay, backdrop, invisible, context, features, fog };
}
describe('live project comparison', () => {
  it('packs RGB changes before compression, MSB first, ignoring alpha', () => {
    const mask = new Uint8Array([255, 255]);
    const foreground = new Uint8ClampedArray(16 * 4);
    foreground[0] = foreground[7 * 4 + 1] = foreground[9 * 4 + 2] = 1;
    foreground[3 + 4] = 255;
    packVisibleDesign(foreground, new Uint8ClampedArray(16 * 4), mask);
    expect([...mask]).toEqual([129, 64]);
    expect(() => packVisibleDesign(foreground, foreground, new Uint8Array(3))).toThrow();
  });
  it('takes a context-only pass and restores the scene on failure', () => {
    const { scene, features, overlay, fog } = fixture();
    const order: string[] = [];
    const draw = (existing: boolean) => order.push(existing ? 'map' : 'design');
    const measure = () => {
      expect(features.some((o) => o.visible)).toBe(false);
      expect(overlay.visible).toBe(false);
      order.push('context');
    };
    renderPhases(scene, null, true, draw, measure);
    expect(order).toEqual(['design', 'context', 'map']);
    expect(() =>
      renderPhases(scene, null, true, draw, () => {
        throw Error('mask failed');
      }),
    ).toThrow('mask failed');
    expect(features.every((o) => o.visible)).toBe(true);
    expect(overlay.visible).toBe(true);
    expect(scene.fog).toBe(fog);
  });
  it('only draws the proposal once when comparison is off', () => {
    const { scene, features } = fixture();
    const frames: boolean[] = [];
    renderPhases(scene, null, false, (existing) => {
      expect(features.every((m) => m.visible)).toBe(true);
      frames.push(existing);
    });
    expect(frames).toEqual([false]);
  });
  it('keeps the same map and hides every proposal class and editing overlays on the existing side', () => {
    const { scene, overlay, invisible, backdrop, features, context } = fixture();
    const frames: boolean[] = [];
    renderPhases(scene, backdrop, true, (existing) => {
      frames.push(existing);
      expect(features.every((o) => o.visible === !existing)).toBe(true);
      expect(overlay.visible).toBe(false);
      expect(context.visible).toBe(true);
      expect(backdrop.visible).toBe(true);
      expect(invisible.visible).toBe(false);
    });
    expect(frames).toEqual([false, true]);
  });
  it.each([true, false])('restores the editor when a frame fails (existing=%s)', (where) => {
    const { scene, features, overlay, invisible, fog } = fixture();
    expect(() =>
      renderPhases(scene, null, true, (existing) => {
        if (existing === where) throw Error('frame failed');
      }),
    ).toThrow('frame failed');
    expect(scene.fog).toBe(fog);
    expect(features.every((o) => o.visible)).toBe(true);
    expect(overlay.visible).toBe(true);
    expect(invisible.visible).toBe(false);
  });
});
