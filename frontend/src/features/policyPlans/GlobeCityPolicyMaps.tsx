import {
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { WGS84_ELLIPSOID } from "3d-tiles-renderer";
import { TilesRendererContext } from "3d-tiles-renderer/r3f";
import { nearestVisibleCityDistance } from "./policyPicking";
import { DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA } from "@/components/viewer/globe/direct3dCapture";
import { retainResourceForDeferredDisposal } from "@/components/viewer/globe/strictModeResourceDisposal";
import { CITY_PLAN_ASSETS, type PlanTile } from "./citywidePlans";
import type { CityPolicyMapsState } from "./useCityPolicyMaps";
import { cityPlanTileGeometry, opaqueMapPixel } from "./cityPlanGeometry";
import { GlobeTransportVectors } from './GlobeTransportVectors';
import { canDisplayPolicySheet, policyMapTextures } from './policyMapTextures';
import { loadPolicyGround, type PolicyGroundHeight } from './policyTerrain';

export type CityPolicyMapHandle = {
  pick: (x: number, y: number, camera: THREE.Camera) => string | null;
};
export type GlobeCityPolicyProps = Pick<
  CityPolicyMapsState,
  | "layers"
  | "imageFailed"
  | "retryVersion"
  | "inspect"
  | "selected"
  | "selectedFeature"
  | "clearSelection"
>;
const NO_HIT = () => {};

export const GlobeCityPolicyMaps = forwardRef<
  CityPolicyMapHandle,
  GlobeCityPolicyProps & { terrainHeight: number; overhead: boolean }
>(function GlobeCityPolicyMaps(
  { layers, terrainHeight, overhead, imageFailed, retryVersion, selected, selectedFeature },
  ref,
) {
  const group = useRef<THREE.Group>(null);
  const city = useContext(TilesRendererContext);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const pixel = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    return canvas.getContext("2d", { willReadFrequently: true });
  }, []);
  useImperativeHandle(
    ref,
    () => ({
      pick: (x, y, camera) => {
        if (!group.current) return null;
        raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
        // Give narrow screen-space routes a forgiving mouse/touch target.
        raycaster.params.Line2 = { threshold: 8 };
        const hits: THREE.Intersection<THREE.Object3D>[] = [];
        group.current.updateWorldMatrix(true, true);
        group.current.traverse((object) => {
          if (
            !(object instanceof THREE.Mesh) ||
            !object.visible ||
            !object.userData.cityPolicyId
          )
            return;
          for (
            let parent: THREE.Object3D | null = object;
            parent;
            parent = parent.parent
          )
            if (!parent.visible) return;
          if (object.userData.policyRaycast) object.userData.policyRaycast(raycaster, hits);
          else THREE.Mesh.prototype.raycast.call(object, raycaster, hits);
        });
        // Pick the uppermost visible sheet or vector at the cursor.
        hits.sort(
          (a, b) =>
            b.object.renderOrder - a.object.renderOrder ||
            a.distance - b.distance,
        );
        let cityDistance: number | undefined;
        for (const hit of hits) {
          const ids = hit.object.userData.transportIds as string[] | undefined;
          const material = (hit.object as THREE.Mesh).material as THREE.MeshBasicMaterial;
          if (material.depthTest) {
            cityDistance ??= nearestVisibleCityDistance(raycaster, city?.group);
            if (hit.distance > cityDistance + 0.5) continue;
          }
          if (ids) {
            const featureId = ids[hit.instanceId ?? hit.faceIndex ?? -1];
            if (featureId) return `${hit.object.userData.cityPolicyId}::${featureId}`;
            continue;
          }
          const image = material.map?.image as HTMLImageElement | ImageBitmap | undefined;
          if (
            hit.uv &&
            image &&
            pixel &&
            material.opacity > 0 &&
            opaqueMapPixel(image, hit.uv, pixel)
          )
            return hit.object.userData.cityPolicyId as string;
        }
        return null;
      },
    }),
    [pixel, raycaster, city],
  );
  return (
    <group
      ref={group}
      name="city-policy-maps"
      userData={DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA}
    >
      {layers.map(
        (layer, index) =>
          layer.enabled &&
          layer.opacity > 0 &&
          (layer.vectorData ? <GlobeTransportVectors key={layer.map.id + (retryVersion[layer.map.id] ?? 0)} data={layer.vectorData} mapId={layer.map.id}
            opacity={layer.opacity} order={970 + index} onGroundError={imageFailed} overhead={overhead}
            selectedFeature={selected?.id === layer.map.id ? selectedFeature?.id : undefined}
            initialHeight={layer.hasLocalScope && !layer.citywide ? terrainHeight : undefined} /> : layer.data && (
            <RasterMap
              key={`${layer.map.id}:${retryVersion[layer.map.id] ?? 0}`}
              layer={layer}
              terrainHeight={terrainHeight}
              overhead={overhead}
              order={970 + index}
              onError={imageFailed}
            />
          )),
      )}
    </group>
  );
});

function useMapTexture(
  url: string | undefined,
  mapId: string,
  onError: (id: string) => void,
) {
  const [loaded, setLoaded] = useState<{
    url: string;
    texture: THREE.Texture;
  }>();
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const lease = policyMapTextures.acquire(url);
    void lease.texture.then(texture => {
      if (!cancelled) setLoaded({ url, texture });
    }, () => {
      if (!cancelled) onError(mapId);
    });
    return () => {
      cancelled = true;
      lease.release();
    };
  }, [url, mapId, onError]);
  return loaded && loaded.url === url ? loaded.texture : undefined;
}

type LoadedLayer = GlobeCityPolicyProps["layers"][number];
type VisibleTile = { index: number; detail: boolean };

function useVisibleMapDetails(data: NonNullable<LoadedLayer['data']>, visible: VisibleTile[]) {
  const [loaded, setLoaded] = useState<{ visible: VisibleTile[]; textures: Map<number, THREE.Texture> }>();
  useEffect(() => {
    const indices = visible.filter(tile => tile.detail).map(tile => tile.index);
    if (!indices.length) return;
    const leases: ReturnType<typeof policyMapTextures.acquire>[] = [];
    const textures = new Map<number, THREE.Texture>();
    let cancelled = false;
    async function loadVisibleSet() {
      for (let offset = 0; offset < indices.length && !cancelled; offset += 6) {
        await Promise.all(indices.slice(offset, offset + 6).map(async index => {
          const lease = policyMapTextures.acquire(`${CITY_PLAN_ASSETS}/${data.id}/${data.tiles[index].id}.webp`);
          leases.push(lease);
          textures.set(index, await lease.texture);
        }));
      }
      if (!cancelled) setLoaded({ visible, textures });
    }
    // Keep the complete overview if any detail image is late or unavailable.
    void loadVisibleSet().catch(() => undefined);
    return () => {
      cancelled = true;
      leases.forEach(lease => lease.release());
    };
  }, [data, visible]);
  return loaded?.visible === visible ? loaded.textures : undefined;
}

function RasterMap({
  layer,
  terrainHeight,
  overhead,
  order,
  onError,
}: {
  layer: LoadedLayer;
  terrainHeight: number;
  overhead: boolean;
  order: number;
  onError: (id: string) => void;
}) {
  const data = layer.data!;
  // From above the complete printed sheet stays legible. From an angle, use
  // independent bare-earth elevations and let buildings hide the sheet.
  const [ground, setGround] = useState<PolicyGroundHeight>();
  useEffect(() => {
    if (overhead || ground) return;
    let active = true;
    void loadPolicyGround().then(sampler => {
      if (active) setGround(() => sampler);
    }, () => { /* The site datum still gives a depth-tested fallback. */ });
    return () => { active = false; };
  }, [overhead, ground]);
  const height = (Number.isFinite(terrainHeight) ? terrainHeight : 0) + 2;
  const origin = useMemo(
    () =>
      WGS84_ELLIPSOID.getCartographicToPosition(
        (((data.bounds[1] + data.bounds[3]) / 2) * Math.PI) / 180,
        (((data.bounds[0] + data.bounds[2]) / 2) * Math.PI) / 180,
        height,
        new THREE.Vector3(),
      ),
    [data.bounds, height],
  );
  const overview = useMapTexture(
    `${CITY_PLAN_ASSETS}/${data.id}/${data.overview}`,
    data.id,
    onError,
  );
  const geometry = useMemo(
    () =>
      data.tiles.map((tile) =>
        cityPlanTileGeometry(tile, data.gridSize, height, origin, true),
      ),
    [data, height, origin],
  );
  useEffect(
    () =>
      retainResourceForDeferredDisposal(geometry, (values) =>
        values.forEach((value) => value.dispose()),
      ),
    [geometry],
  );
  const size = useThree((state) => state.size);
  const [visible, setVisible] = useState<VisibleTile[]>([]);
  const details = useVisibleMapDetails(data, visible);
  const last = useRef(-Infinity),
    signature = useRef("");
  const scratch = useMemo(
    () => ({
      frustum: new THREE.Frustum(),
      matrix: new THREE.Matrix4(),
      sphere: new THREE.Sphere(),
      center: new THREE.Vector3(),
    }),
    [],
  );
  useFrame(({ camera, clock }) => {
    if (clock.elapsedTime - last.current < 0.25) return;
    last.current = clock.elapsedTime;
    scratch.frustum.setFromProjectionMatrix(
      scratch.matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const next: Array<VisibleTile & { distance: number }> = [];
    geometry.forEach((value, index) => {
      scratch.sphere.copy(value.boundingSphere!);
      scratch.sphere.center.add(origin);
      if (!scratch.frustum.intersectsSphere(scratch.sphere)) return;
      const distance = Math.max(
        1,
        camera.position.distanceTo(scratch.sphere.center),
      );
      const pixelDiameter =
        (scratch.sphere.radius / distance) *
        size.height *
        Math.abs(camera.projectionMatrix.elements[5]);
      next.push({ index, detail: pixelDiameter > 240, distance });
    });
    const key = next
      .map((item) => `${item.index}:${Number(item.detail)}`)
      .join(",");
    if (key !== signature.current) {
      signature.current = key;
      setVisible(next.sort((a,b) => a.distance - b.distance));
    }
  });
  return (
    <group name={`city-policy:${data.id}`} position={origin}>
      {canDisplayPolicySheet(visible, overview, details) &&
        visible.map(({ index }) => (
          <RasterTile
            key={data.tiles[index].id}
            tile={data.tiles[index]}
            geometry={geometry[index]}
            ground={overhead ? undefined : ground}
            depthTest={!overhead}
            height={height}
            gridSize={data.gridSize}
            origin={origin}
            overview={overview}
            texture={details?.get(index)}
            mapId={data.id}
            opacity={layer.opacity}
            order={order}
          />
        ))}
    </group>
  );
}

function RasterTile({
  tile,
  geometry,
  ground,
  depthTest,
  height,
  gridSize,
  origin,
  overview,
  texture,
  mapId,
  opacity,
  order,
}: {
  tile: PlanTile;
  geometry: THREE.BufferGeometry;
  ground?: PolicyGroundHeight;
  depthTest: boolean;
  height: number;
  gridSize: number;
  origin: THREE.Vector3;
  overview?: THREE.Texture;
  texture?: THREE.Texture;
  mapId: string;
  opacity: number;
  order: number;
}) {
  // Only visible tiles receive this roughly 65 m terrain mesh. Keep the
  // lightweight print grid for frustum checks and the overhead map.
  const groundGeometry = useMemo(() => ground ? cityPlanTileGeometry(tile, gridSize,
    (lng, lat) => (ground(lng, lat) ?? height - 2) + 2, origin, true, 16) : undefined,
    [ground, gridSize, height, origin, tile]);
  useEffect(() => groundGeometry && retainResourceForDeferredDisposal(groundGeometry, value => value.dispose()), [groundGeometry]);
  const surface = groundGeometry ?? geometry;
  const detailGeometry = useMemo(() => {
    const result = surface.clone(),
      uv = result.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        (uv.getX(i) - tile.rect[0]) / (tile.rect[2] - tile.rect[0]),
        1 - (1 - uv.getY(i) - tile.rect[1]) / (tile.rect[3] - tile.rect[1]),
      );
    return result;
  }, [surface, tile.rect]);
  useEffect(
    () =>
      retainResourceForDeferredDisposal(detailGeometry, (value) =>
        value.dispose(),
      ),
    [detailGeometry],
  );
  return (
    <mesh
      name={`city-policy-tile:${mapId}:${tile.id}`}
      geometry={texture ? detailGeometry : surface}
      raycast={NO_HIT}
      renderOrder={order}
      userData={{ cityPolicyId: mapId }}
      frustumCulled={false}
    >
      <meshBasicMaterial
        map={texture ?? overview}
        transparent
        opacity={opacity}
        depthTest={depthTest}
        depthWrite={false}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}
