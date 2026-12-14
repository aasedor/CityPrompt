import * as THREE from 'three';
import { calgaryStudyInstant, solarPosition, type StudyTime } from '@/features/presentationStudy/solarPosition';
import { shadowCasters, shadowGroundFrame, type ShadowStudySite } from './shadowStudyGeometry';
import { getDirect3DProposalRole, isExcludedFromDirect3DCapture } from './direct3dCapture';
import type { ShadowGroundField } from '@/features/presentationStudy/shadowGroundField';
import { createShadowGroundGeometry } from './shadowGroundReceiver';

const RAD = Math.PI / 180;

export function renderWithDesignShadows(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  site: ShadowStudySite,
  time: StudyTime,
  draw: () => void,
  ground?: ShadowGroundField,
) {
  const rig = globeShadowStudy(scene, renderer, site, ground);
  try {
    rig.setTime(time);
    draw();
  } finally {
    rig.dispose();
  }
}

export function globeShadowStudy(scene: THREE.Scene, renderer: THREE.WebGLRenderer, site: ShadowStudySite, ground?: ShadowGroundField) {
  const normalLights = scene.children.filter(child => (child as THREE.DirectionalLight).isDirectionalLight)
    .map(light => ({ light, visible: light.visible }));
  const { enabled, autoUpdate, needsUpdate } = renderer.shadowMap;
  const { east, north, up, centre, groundToWorld } = shadowGroundFrame(site);
  const light = new THREE.DirectionalLight('#fff7d6', 2.8);
  light.name = 'Design shadow sun';
  light.target.position.copy(centre);
  light.castShadow = true;
  const size = Math.min(renderer.capabilities.maxTextureSize, 2048);
  light.shadow.mapSize.set(size, size);
  light.shadow.bias = -0.00018;
  light.shadow.normalBias = 0.065;
  const reach = site.radius + 200;
  const mapCamera = light.shadow.camera;
  mapCamera.up.copy(up);
  mapCamera.left = mapCamera.bottom = -site.radius;
  mapCamera.right = mapCamera.top = site.radius;
  mapCamera.near = 1;
  mapCamera.far = reach * 2;
  mapCamera.updateProjectionMatrix();

  const receiver = new THREE.Mesh(
    ground ? createShadowGroundGeometry(ground) : new THREE.PlaneGeometry(site.radius * 2, site.radius * 2),
    new THREE.ShadowMaterial({ color: '#172554', opacity: 0.52, depthWrite: false }),
  );
  receiver.name = 'Design shadow ground';
  receiver.applyMatrix4(groundToWorld);
  receiver.position.addScaledVector(up, 0.12);
  receiver.receiveShadow = true;
  receiver.renderOrder = 2;

  for (const { light: original } of normalLights) original.visible = false;
  scene.add(light, light.target, receiver);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = true;

  const changed = new Map<THREE.Mesh, { castShadow: boolean; receiveShadow: boolean }>();
  const refresh = () => {
    const casters = new Set(shadowCasters(scene));
    scene.traverseVisible(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || mesh === receiver) return;
      const castShadow = casters.has(mesh);
      const receiveShadow = castShadow || (Boolean(getDirect3DProposalRole(mesh)) && !isExcludedFromDirect3DCapture(mesh));
      if (castShadow === mesh.castShadow && receiveShadow === mesh.receiveShadow) return;
      if (!changed.has(mesh)) changed.set(mesh, { castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow });
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
    });
  };

  function setTime(time: StudyTime) {
    refresh();
    const sun = solarPosition(calgaryStudyInstant(time), site.latitude, site.longitude);
    light.visible = receiver.visible = sun.elevation > 0;
    const elevation = sun.elevation * RAD;
    const azimuth = sun.azimuth * RAD;
    const horizontal = reach * Math.cos(elevation);
    light.position.copy(centre)
      .addScaledVector(east, horizontal * Math.sin(azimuth))
      .addScaledVector(north, horizontal * Math.cos(azimuth))
      .addScaledVector(up, reach * Math.sin(elevation));
    light.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  }

  return {
    setTime,
    refresh,
    dispose() {
      light.removeFromParent();
      light.target.removeFromParent();
      light.shadow.dispose();
      receiver.removeFromParent();
      receiver.geometry.dispose();
      receiver.material.dispose();
      for (const state of normalLights) state.light.visible = state.visible;
      for (const [mesh, state] of changed) {
        mesh.castShadow = state.castShadow;
        mesh.receiveShadow = state.receiveShadow;
      }
      Object.assign(renderer.shadowMap, { enabled, autoUpdate, needsUpdate });
    },
  };
}
