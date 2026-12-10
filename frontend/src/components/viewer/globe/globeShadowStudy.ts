import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { getDirect3DProposalRole, isExcludedFromDirect3DCapture } from './direct3dCapture';
import { calgaryStudyInstant, solarPosition, type StudyTime } from '@/features/presentationStudy/solarPosition';

interface ShadowSite {
  longitude: number;
  latitude: number;
  height: number;
  radius: number;
}

const RAD = Math.PI / 180;

export function globeShadowStudy(scene: THREE.Scene, renderer: THREE.WebGLRenderer, site: ShadowSite) {
  const currentLight = scene.children.find(child => (child as THREE.DirectionalLight).isDirectionalLight);
  const lightWasVisible = currentLight?.visible;
  const wasEnabled = renderer.shadowMap.enabled;
  const wasAutoUpdate = renderer.shadowMap.autoUpdate;
  const east = new THREE.Vector3(), north = new THREE.Vector3(), up = new THREE.Vector3();
  const latitude = site.latitude * RAD, longitude = site.longitude * RAD;
  WGS84_ELLIPSOID.getEastNorthUpAxes(latitude, longitude, east, north, up);
  const centre = WGS84_ELLIPSOID.getCartographicToPosition(latitude, longitude, site.height, new THREE.Vector3());
  const light = new THREE.DirectionalLight('#fff7d6', 2.8);
  light.name = 'Calgary shadow study sun';
  light.target.position.copy(centre);
  light.castShadow = true;
  const size = Math.min(renderer.capabilities.maxTextureSize, 2048);
  light.shadow.mapSize.set(size, size);
  light.shadow.bias = -0.00018;
  light.shadow.normalBias = 0.07;
  const reach = site.radius + 180;
  const mapCamera = light.shadow.camera;
  mapCamera.left = mapCamera.bottom = -site.radius;
  mapCamera.right = mapCamera.top = site.radius;
  mapCamera.near = 1;
  mapCamera.far = reach * 2;
  mapCamera.updateProjectionMatrix();

  const meshes = new Map<THREE.Mesh, { cast: boolean; receive: boolean }>();
  if (currentLight) currentLight.visible = false;
  scene.add(light, light.target);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = true;
  // R3F assets can arrive after the controls open. Revisit the visible scene
  // whenever the time changes and before a study frame is captured.
  const refresh = () => scene.traverseVisible(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || meshes.has(mesh) || isExcludedFromDirect3DCapture(mesh)) return;
    const role = getDirect3DProposalRole(mesh);
    if (!role) return;
    meshes.set(mesh, { cast: mesh.castShadow, receive: mesh.receiveShadow });
    mesh.receiveShadow = true;
    mesh.castShadow = role === 'building' || role === 'park' || role === 'landscape' || mesh.castShadow;
  });
  const setTime = (time: StudyTime) => {
    refresh();
    const sun = solarPosition(calgaryStudyInstant(time), site.latitude, site.longitude);
    light.visible = sun.elevation > 0;
    const elevation = sun.elevation * RAD;
    const azimuth = sun.azimuth * RAD;
    const horizontal = reach * Math.cos(elevation);
    light.position.copy(centre)
      .addScaledVector(east, horizontal * Math.sin(azimuth))
      .addScaledVector(north, horizontal * Math.cos(azimuth))
      .addScaledVector(up, reach * Math.sin(elevation));
    light.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  };
  return {
    setTime,
    dispose: () => {
      light.removeFromParent();
      light.target.removeFromParent();
      light.shadow.dispose();
      if (currentLight && lightWasVisible !== undefined) currentLight.visible = lightWasVisible;
      for (const [mesh, state] of meshes) {
        mesh.castShadow = state.cast;
        mesh.receiveShadow = state.receive;
      }
      renderer.shadowMap.enabled = wasEnabled;
      renderer.shadowMap.autoUpdate = wasAutoUpdate;
    },
  };
}
