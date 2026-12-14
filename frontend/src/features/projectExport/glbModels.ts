import { Group, LoadingManager, Mesh, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { resolveApiFileUrl } from '@/services/api';

const PUBLIC_MODEL_ROOT = /^\/(?:archetypes|classroom-parks|landscape-pilots|model-revisions|native-park-assets|park-kits|street-kits|validation-assets)\//;
const LIBRARY_MODEL = /^\/api\/v1\/files\/(?:archetype-cache|library\/(?:lego|rlasm-architectural-clay))\//;
const JSON_CHUNK = 0x4e4f534a;
const GLB_MAGIC = 0x46546c67;
const MODEL_LOAD_CONCURRENCY = 4;

export class GlbAssetError extends Error {}

function ownedModelUrl(raw: string, projectId?: string, buildingId?: string): string {
  const appOrigin = window.location.origin;
  const apiOrigin = new URL(import.meta.env.VITE_API_URL || appOrigin, appOrigin).origin;
  const url = new URL(raw, appOrigin);
  const path = decodeURIComponent(url.pathname);
  if (url.username || url.password || path.includes('\\') || path.split('/').some(segment => segment === '..' || segment === '.')) {
    throw new GlbAssetError('The saved model path is invalid.');
  }
  if (url.origin === appOrigin && PUBLIC_MODEL_ROOT.test(path) && /\.glb$/i.test(path)) return url.pathname + url.search;
  const belongsToProject = projectId != null && path.startsWith('/api/v1/files/projects/' + projectId + '/models/');
  const buildingModelRoute = buildingId != null && path === '/api/v1/buildings/' + buildingId + '/model/file';
  if ((url.origin === appOrigin || url.origin === apiOrigin)
    && (buildingModelRoute || /\.glb$/i.test(path) && (belongsToProject || LIBRARY_MODEL.test(path)))) {
    // Never reuse persisted access tickets. The app attaches the current account's scoped ticket.
    const version = url.searchParams.get('v');
    url.search = '';
    url.hash = '';
    if (version) url.searchParams.set('v', version);
    const clean = raw.startsWith('/') && !raw.startsWith('//') ? url.pathname + url.search : url.href;
    return resolveApiFileUrl(clean, { projectId });
  }
  throw new GlbAssetError('The saved reference is outside the project and CityPrompt model catalogue.');
}

interface GlbDocument {
  buffers?: Array<{ uri?: string }>;
  materials?: Array<Record<string, unknown>>;
  textures?: unknown;
  images?: unknown;
  samplers?: unknown;
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

function removeMapReferences(value: Record<string, unknown>): void {
  for (const [key, child] of Object.entries(value)) {
    if (key.endsWith('Texture')) delete value[key];
    else if (child && typeof child === 'object' && !Array.isArray(child)) removeMapReferences(child as Record<string, unknown>);
  }
}

/** Drop all image references before parsing, including remote image URIs. The
 * binary geometry buffer stays byte-identical and no source image is decoded. */
export function geometryOnlyGlb(bytes: ArrayBuffer): ArrayBuffer {
  const header = new DataView(bytes);
  if (bytes.byteLength < 20 || header.getUint32(0, true) !== GLB_MAGIC || header.getUint32(4, true) !== 2
    || header.getUint32(8, true) !== bytes.byteLength || header.getUint32(16, true) !== JSON_CHUNK) {
    throw new GlbAssetError('The saved model is not a complete glTF 2.0 binary.');
  }
  const jsonLength = header.getUint32(12, true);
  const binaryStart = 20 + jsonLength;
  if (binaryStart > bytes.byteLength) throw new GlbAssetError('The saved model is incomplete.');
  const document = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength))) as GlbDocument;
  if (document.buffers?.some(buffer => buffer.uri && !buffer.uri.startsWith('data:'))) {
    throw new GlbAssetError('The saved model needs an external geometry file.');
  }
  const hasImages = Boolean(document.images || document.textures || document.samplers);
  if (!hasImages) return bytes;
  delete document.images;
  delete document.textures;
  delete document.samplers;
  document.materials?.forEach(removeMapReferences);
  const keepExtension = (extension: string) => !['KHR_texture_basisu', 'KHR_texture_transform', 'EXT_texture_webp', 'EXT_texture_avif'].includes(extension);
  document.extensionsUsed = document.extensionsUsed?.filter(keepExtension);
  document.extensionsRequired = document.extensionsRequired?.filter(keepExtension);
  const json = new TextEncoder().encode(JSON.stringify(document));
  const paddedLength = Math.ceil(json.byteLength / 4) * 4;
  const clean = new Uint8Array(20 + paddedLength + bytes.byteLength - binaryStart);
  clean.set(new Uint8Array(bytes, 0, 20));
  clean.fill(0x20, 20, 20 + paddedLength);
  clean.set(json, 20);
  clean.set(new Uint8Array(bytes, binaryStart), 20 + paddedLength);
  const outputHeader = new DataView(clean.buffer);
  outputHeader.setUint32(8, clean.byteLength, true);
  outputHeader.setUint32(12, paddedLength, true);
  return clean.buffer;
}

async function verifyModelHash(bytes: ArrayBuffer, expected: string): Promise<void> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) throw new GlbAssetError('The catalogue model failed its revision check.');
}

/** Cache parsed sources for this download. Callers get independent transforms
 * and skeletons with shared immutable geometry and materials. */
export function createGlbModelLoader() {
  const manager = new LoadingManager();
  manager.setURLModifier(url => {
    if (url.startsWith('data:')) return url;
    throw new GlbAssetError('The saved model needs an external resource.');
  });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const models = new Map<string, Promise<Group>>();
  const waiting: Array<() => void> = [];
  let active = 0;
  const schedule = (task: () => Promise<Group>) => new Promise<Group>((resolve, reject) => {
    const run = () => {
      active++;
      void task().then(resolve, reject).finally(() => {
        active--;
        waiting.shift()?.();
      });
    };
    if (active < MODEL_LOAD_CONCURRENCY) run();
    else waiting.push(run);
  });
  return async (model: { url: string; sha256?: string; projectId?: string; buildingId?: string }): Promise<Object3D> => {
    const url = ownedModelUrl(model.url, model.projectId, model.buildingId);
    const key = url + '#' + (model.sha256 ?? '');
    let pending = models.get(key);
    if (!pending) {
      pending = schedule(async () => {
        const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new GlbAssetError('The saved model could not be downloaded (HTTP ' + response.status + ').');
        const bytes = await response.arrayBuffer();
        if (model.sha256) await verifyModelHash(bytes, model.sha256);
        const { scene } = await loader.parseAsync(geometryOnlyGlb(bytes), '');
        scene.traverse(node => {
          if (!(node instanceof Mesh)) return;
          node.geometry.userData = {};
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          materials.forEach(material => { material.userData = {}; });
        });
        return scene;
      });
      models.set(key, pending);
    }
    const result = clone(await pending);
    const excluded: Object3D[] = [];
    result.traverse(node => {
      if (!node.visible || node.userData.siteforgeDirect3DContextOnly || node.userData.siteforgeExcludeFromDirect3DCapture
        || (node as { isCamera?: boolean }).isCamera || (node as { isLight?: boolean }).isLight) excluded.push(node);
    });
    excluded.forEach(node => node === result ? result.clear() : node.removeFromParent());
    return result;
  };
}

export type GlbModelLoader = ReturnType<typeof createGlbModelLoader>;
