import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { direct3DProposalUserData } from './direct3dCapture';
import { globeShadowStudy, renderWithDesignShadows } from './globeShadowStudy';
import { collectShadowTriangles, shadowGroundFrame, shadowStudyDiagram } from './shadowStudyGeometry';

const site = { latitude: 51.04, longitude: -114.07, height: 1045, radius: 250 };
const time = { date: '2027-06-21', hour: 10 };

function model(tag: Record<string, unknown> = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial());
  mesh.userData = tag;
  return mesh;
}

describe('design shadows', () => {
  it('mounts shadows just for the source frame and restores the scene even if drawing throws', () => {
    const scene = new THREE.Scene();
    const editorLight = new THREE.DirectionalLight();
    const design = model(direct3DProposalUserData('building'));
    const city = model();
    scene.add(editorLight, design, city);
    const shadowMap = { enabled: false, autoUpdate: false, needsUpdate: false };
    const renderer = { shadowMap, capabilities: { maxTextureSize: 4096 } } as THREE.WebGLRenderer;
    const failure = new Error('Source draw failed');

    expect(() => renderWithDesignShadows(scene, renderer, site, time, () => {
      expect(scene.getObjectByName('Design shadow ground')?.visible).toBe(true);
      expect(editorLight.visible).toBe(false);
      expect(design.castShadow).toBe(true);
      expect(city.castShadow).toBe(false);
      expect(city.receiveShadow).toBe(false);
      throw failure;
    })).toThrow(failure);

    expect(scene.children).toEqual([editorLight, design, city]);
    expect(editorLight.visible).toBe(true);
    expect(design.castShadow).toBe(false);
    expect(shadowMap).toEqual({ enabled: false, autoUpdate: false, needsUpdate: false });
  });

  it('casts from the authored buildings, parks and trees, and restores the exact editor lighting', () => {
    const scene = new THREE.Scene();
    const keyLight = new THREE.DirectionalLight('white', 2);
    const city = model();
    const building = model(direct3DProposalUserData('building'));
    const park = model(direct3DProposalUserData('park'));
    const tree = model({ shadowStudyTree: true });
    const street = model(direct3DProposalUserData('street'));
    city.castShadow = city.receiveShadow = true;
    street.castShadow = true;
    scene.add(keyLight, city, building, park, tree, street);
    const originalObjects = [...scene.children];
    const shadowMap = { enabled: false, autoUpdate: false, needsUpdate: false };
    const renderer = { shadowMap, capabilities: { maxTextureSize: 4096 } } as THREE.WebGLRenderer;
    const rig = globeShadowStudy(scene, renderer, site);
    rig.setTime(time);
    expect(keyLight.visible).toBe(false);
    expect([building, park, tree].every(mesh => mesh.castShadow && mesh.receiveShadow)).toBe(true);
    expect(city.castShadow).toBe(false);
    expect(city.receiveShadow).toBe(false);
    expect(street.castShadow).toBe(false);
    expect(street.receiveShadow).toBe(true);
    const ground = scene.getObjectByName('Design shadow ground') as THREE.Mesh;
    expect(ground.receiveShadow).toBe(true);
    expect((ground.material as THREE.ShadowMaterial).isShadowMaterial).toBe(true);
    rig.dispose();
    expect(scene.children).toEqual(originalObjects);
    expect(keyLight.visible).toBe(true);
    expect([building, park, tree].every(mesh => !mesh.castShadow && !mesh.receiveShadow)).toBe(true);
    expect(city.castShadow).toBe(true);
    expect(city.receiveShadow).toBe(true);
    expect(street.castShadow).toBe(true);
    expect(street.receiveShadow).toBe(false);
    expect(shadowMap).toEqual({ enabled: false, autoUpdate: false, needsUpdate: false });
  });
});

it('copies authored triangles without reading backdrop geometry, even from a mesh marked as casting', async () => {
  const scene = new THREE.Scene();
  const town = model();
  town.castShadow = true;
  const forbidden = vi.spyOn(town.geometry, 'getAttribute').mockImplementation(() => { throw new Error('Backdrop geometry read'); });
  const design = model(direct3DProposalUserData('building'));
  design.position.copy(shadowGroundFrame(site).centre);
  scene.add(town, design);
  const triangles = await collectShadowTriangles(scene, site, new AbortController().signal);
  expect(forbidden).not.toHaveBeenCalled();
  expect(triangles).toHaveLength(108);
  expect(Array.from(triangles).every(coordinate => Math.abs(coordinate) < 2)).toBe(true);
});

it('projects the site outline and measures the drawing scale only in a plan view', () => {
  const { centre, up, east, north } = shadowGroundFrame(site);
  const camera = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 500);
  camera.up.copy(north);
  camera.position.copy(centre).addScaledVector(up, 200);
  camera.lookAt(centre);
  const ring = [[site.longitude, site.latitude], [site.longitude + 0.0001, site.latitude], [site.longitude, site.latitude + 0.0001]] as const;
  const plan = shadowStudyDiagram(site, ring, camera, 1000, 1000);
  expect(plan.outline[0][0]).toBeCloseTo(0.5, 5);
  expect(plan.outline[0][1]).toBeCloseTo(0.5, 5);
  expect(plan.metresPerPixel).toBeCloseTo(0.2, 8);
  expect(plan.northRadians).toBeCloseTo(0, 8);
  camera.position.addScaledVector(east, 28);
  camera.lookAt(centre);
  expect(shadowStudyDiagram(site, ring, camera, 1000, 1000).metresPerPixel).toBeCloseTo(0.2, 2);
  camera.position.addScaledVector(east, 100);
  camera.lookAt(centre);
  const oblique = shadowStudyDiagram(site, ring, camera, 1000, 1000);
  expect(oblique.outline).toHaveLength(3);
  expect(oblique.metresPerPixel).toBeUndefined();
  expect(oblique.northRadians).toBeUndefined();
});
