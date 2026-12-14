import { afterEach, describe, expect, it, vi } from 'vitest';
import { Box3, BoxGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Building, SiteZone } from '@/types';
import { rectangleAt } from '@/features/pickPlace/geometry';
import { buildProjectGlb } from './projectGlb';

const origin: [number, number] = [-114.05, 51.04];
const coordinates = rectangleAt(origin, 20, 14);

function zone(id: string, zone_type: SiteZone['zone_type'], properties: SiteZone['properties'] = {}): SiteZone {
  return { id, project_id: 'project-1', name: id, zone_type, color: '#666666', coordinates,
    properties, sort_order: 0, created_at: '', updated_at: '' };
}

function building(id: string, model_url: string): Building {
  return { id, project_id: 'project-1', name: 'Owned building', created_at: '', model_url,
    footprint_coordinates: coordinates, height_meters: 4 };
}

async function readScene(bytes: Uint8Array) {
  return (await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')).scene;
}

async function cubeGlb() {
  const source = new Mesh(new BoxGeometry(2, 1, 1), new MeshStandardMaterial({ color: '#998866' }));
  source.position.set(3, -2, 5);
  return await new GLTFExporter().parseAsync(source, { binary: true }) as ArrayBuffer;
}

function glbJson(bytes: ArrayBufferLike): Record<string, unknown> {
  const header = new DataView(bytes);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, header.getUint32(12, true))));
}

function replaceGlbJson(bytes: ArrayBuffer, document: Record<string, unknown>): ArrayBuffer {
  const json = new TextEncoder().encode(JSON.stringify(document));
  const aligned = Math.ceil(json.length / 4) * 4;
  const binary = 20 + new DataView(bytes).getUint32(12, true);
  const result = new Uint8Array(20 + aligned + bytes.byteLength - binary);
  result.set(new Uint8Array(bytes, 0, 20));
  result.fill(0x20, 20, 20 + aligned);
  result.set(json, 20);
  result.set(new Uint8Array(bytes, binary), 20 + aligned);
  const header = new DataView(result.buffer);
  header.setUint32(8, result.byteLength, true);
  header.setUint32(12, aligned, true);
  return result.buffer;
}

afterEach(() => vi.unstubAllGlobals());

describe('authored project GLB', () => {
  it('writes metre scale Y-up geometry at the project origin without stored elevations or drafts', async () => {
    const plain = zone('plain-building', 'building', { height: 9, terrain_elevation_m: 1582 });
    const ignored = zone('temp-draft', 'building', { height: 80 });
    const result = await buildProjectGlb({ origin, zones: [plain, ignored] });
    const scene = await readScene(result.bytes);
    const bounds = new Box3().setFromObject(scene);

    expect(new DataView(result.bytes.buffer).getUint32(0, true)).toBe(0x46546c67);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(9);
    expect(bounds.getCenter(new Vector3()).x).toBeCloseTo(0, 2);
    expect(bounds.getSize(new Vector3()).x).toBeCloseTo(20, 0);
    expect(result.counts.buildings).toBe(1);
  });

  it('loads a saved same-project model and applies the normal height-anchored footprint placement', async () => {
    const response = await cubeGlb();
    const fetch = vi.fn(async () => new Response(response));
    vi.stubGlobal('fetch', fetch);
    const saved = building('tower', '/api/v1/files/projects/project-1/models/tower.glb');
    const plan = { ...zone('tower-footprint', 'building'), building_id: saved.id };
    const result = await buildProjectGlb({ origin, zones: [plan], buildings: [saved] });
    const bounds = new Box3().setFromObject(await readScene(result.bytes));

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(4);
    expect(bounds.getSize(new Vector3()).toArray().map(value => Math.round(value))).toEqual([8, 4, 4]);
    expect(result.notices).toEqual([]);
  });

  it('rejects remote or another project’s model and reports each footprint fallback', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const first = building('remote', 'https://tile.googleapis.com/v1/3dtiles/a.glb');
    const second = building('other-project', '/api/v1/files/projects/project-2/models/other.glb');
    const result = await buildProjectGlb({ origin, zones: [], buildings: [first, second] });

    expect(fetch).not.toHaveBeenCalled();
    expect(result.counts.buildings).toBe(2);
    expect(result.notices).toEqual([
      expect.objectContaining({ id: 'remote', status: 'approximate' }),
      expect.objectContaining({ id: 'other-project', status: 'approximate' }),
    ]);
  });

  it('exports the saved detail at its native size and reports a retired detail', async () => {
    const response = await cubeGlb();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(response)));
    const result = await buildProjectGlb({
      origin, zones: [], details: {
        version: 1, revision: 4, can_edit: true,
        benches: [{ id: 'bench', lng: origin[0], lat: origin[1], angle: 90 }],
        props: [{ id: 'retired', variant: 'retired-variant', lng: origin[0], lat: origin[1], angle: 0 }],
      },
    });
    const bounds = new Box3().setFromObject(await readScene(result.bytes));

    expect(result.counts.details).toBe(1);
    expect(result.notices).toEqual([expect.objectContaining({ id: 'retired', status: 'omitted' })]);
    expect(bounds.getSize(new Vector3()).toArray().map(value => Math.round(value))).toEqual([1, 1, 2]);
  });

  it('removes image references before downloading source resources and strips source metadata from the GLB', async () => {
    const fixture = await cubeGlb();
    const bitmap = 'https://tile.googleapis.com/v1/3dtiles/context.png';
    const document = {
      ...glbJson(fixture),
      textures: [{ source: 0 }], images: [{ uri: bitmap }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, extras: { sourceUrl: bitmap } }],
    };
    const fetch = vi.fn(async () => new Response(replaceGlbJson(fixture, document)));
    vi.stubGlobal('fetch', fetch);
    const saved = building('painted', '/api/v1/files/projects/project-1/models/painted.glb');
    const result = await buildProjectGlb({ origin, zones: [], buildings: [saved] });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.notices).toEqual([]);
    const exported = glbJson(result.bytes.buffer);
    expect(exported.images).toBeUndefined();
    expect(exported.textures).toBeUndefined();
    expect(JSON.stringify(exported)).not.toContain(bitmap);
  });

  it('grounds a complete LEGO stack once and shares duplicate module downloads', async () => {
    const fixture = await cubeGlb();
    const fetch = vi.fn(async () => new Response(fixture));
    vi.stubGlobal('fetch', fetch);
    const module = '/api/v1/files/library/rlasm-architectural-clay/example.glb';
    const saved = {
      ...building('stack', ''), specifications: {
        legoAssembly: {
          schema_version: 1, target: { width_m: 20, depth_m: 14 }, assembled_height_m: 2,
          instances: [0, 1].map(z => ({ model_url: module, position: [0, 0, z], scale: [1, 1, 1] })),
        },
      },
    };
    const result = await buildProjectGlb({ origin, zones: [], buildings: [saved] });
    const bounds = new Box3().setFromObject(await readScene(result.bytes));

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.notices).toEqual([]);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(2);
  });

  it('bounds simultaneous model downloads and reuses a repeated model across buildings', async () => {
    const fixture = await cubeGlb();
    let active = 0;
    let peak = 0;
    const fetch = vi.fn(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 8));
      active--;
      return new Response(fixture);
    });
    vi.stubGlobal('fetch', fetch);
    const assets = Array.from({ length: 8 }, (_, i) => building('building-' + i,
      '/api/v1/files/projects/project-1/models/' + i % 6 + '.glb'));
    const result = await buildProjectGlb({ origin, zones: [], buildings: assets });

    expect(peak).toBe(4);
    expect(fetch).toHaveBeenCalledTimes(6);
    expect(result.counts.buildings).toBe(8);
  });
});
