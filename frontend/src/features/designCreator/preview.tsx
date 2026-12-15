import { Component, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Vector3, type Camera, type Group } from 'three';
import { OrbitControls } from '@react-three/drei';
import { heightOf, isSculpted, type Design } from './design';
import { MarkArea } from './MarkArea';
import { markedFile, pickPart, type Mark } from './mark';
import type { ParkFrame } from './parkFrame';
import { artworks } from './parkArt';
import { StudioModel } from './StudioModel';
import { designModel, disposeModel } from './geometry';

class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p className="p-4">3D preview unavailable. Enable WebGL to review the design.</p>
    ) : (
      this.props.children
    );
  }
}

// A canvas can exist before it has drawn the model, or still show the previous
// design. Only allow reference capture after a frame of this exact design.
const painted = new WeakMap<HTMLCanvasElement, Design>();
function PreviewFrame({ design }: { design: Design }) {
  useFrame(({ gl }) => {
    const canvas = gl.domElement;
    if (painted.get(canvas) !== design) {
      queueMicrotask(() => {
        painted.set(canvas, design);
      });
    }
  });
  return null;
}

export async function renderedCanvas(frame: HTMLDivElement, design: Design) {
  // Thumbnail capture is optional. Never hold up a successful GLB save indefinitely.
  const deadline = performance.now() + 4000;
  while (frame.isConnected && performance.now() < deadline) {
    const canvas = frame.querySelector('canvas');
    if (canvas && painted.get(canvas) === design) return canvas;
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  }
  return undefined;
}

// Fit the projected corners on tall desktops and narrow phones. Preserve the
// student's orbit direction and only refit when dimensions or viewport change.
function FrameDesign({ x, y, z }: { x: number; y: number; z: number }) {
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    const back = camera.position.clone().normalize();
    const right = new Vector3().crossVectors(camera.up, back).normalize();
    const up = new Vector3().crossVectors(back, right);
    const tangent = Math.tan((37 * Math.PI) / 360);
    let distance = 0.05;
    for (const a of [-x, x])
      for (const b of [-y, y])
        for (const c of [-z, z]) {
          const corner = new Vector3(a, b, c);
          const half = Math.max(
            Math.abs(corner.dot(up)),
            (Math.abs(corner.dot(right)) * size.height) / Math.max(1, size.width),
          );
          distance = Math.max(distance, corner.dot(back) + (1.16 * half) / tangent);
        }
    camera.position.copy(back.multiplyScalar(distance));
    camera.lookAt(0, 0, 0);
    invalidate();
  }, [camera, size.width, size.height, x, y, z, invalidate]);
  return null;
}

export function Preview({
  parcel,
  design,
  frame,
  onMark,
  busy = false,
}: {
  parcel?: ParkFrame;
  design: Design;
  frame: RefObject<HTMLDivElement>;
  onMark?: (mark?: Mark) => void;
  busy?: boolean;
}) {
  const camera = useRef<Camera>();
  const model = useRef<Group>(null);
  const [sizeKey, resize] = useState(0);
  useLayoutEffect(() => {
    if (!onMark || !frame.current || typeof ResizeObserver === 'undefined') return;
    let first = true;
    const observer = new ResizeObserver(() => {
      if (!first) {
        onMark(undefined);
        resize((v) => v + 1);
      }
      first = false;
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [onMark, frame]);
  const [selected, setView] = useState<'Orbit' | 'Plan' | 'Front' | 'Artwork'>('Orbit');
  const hasArt = design.kind === 'park' && artworks.some((a) => a === design.centre);
  const view = !hasArt && selected === 'Artwork' ? 'Orbit' : selected;
  const detail = view === 'Artwork';
  const y =
    detail && design.kind === 'park'
      ? design.centre === 'obelisk'
        ? 3
        : design.centre === 'abstract sculpture'
          ? 2.5
          : 2.18
      : design.kind === 'building'
        ? heightOf(design) / 2
        : design.trees
          ? 3.3
          : design.centre === 'pavilion'
            ? 1.85
            : 1.4;
  const { width, depth } = parcel ?? design;
  const size = Math.max(width, depth, 2 * y);
  const pos: [number, number, number] = detail
    ? [0.68, 0.43, 2.05]
    : view === 'Plan'
      ? [0, 2.05, 0.001]
      : view === 'Front'
        ? [0, 0.06, 2.05]
        : design.kind === 'building'
          ? [1.22, 0.89, 1.69]
          : [0.85, 1.78, 1.19];
  return (
    <div>
      <div
        ref={frame}
        className="relative h-[30dvh] min-h-52 overflow-hidden rounded-xl bg-[#e7edec] sm:h-[46dvh]"
      >
        <PreviewBoundary>
          <Canvas
            key={view}
            onCreated={(state) => {
              camera.current = state.camera;
            }}
            gl={{ antialias: true, preserveDrawingBuffer: true }}
            frameloop="demand"
            dpr={[1, 1.6]}
            camera={{ position: pos, fov: 37, near: 0.01, far: 25 }}
            shadows
          >
            <PreviewFrame design={design} />
            <FrameDesign
              x={(detail ? 2 : width / 2) / size}
              y={y / size}
              z={(detail ? 1.6 : depth / 2) / size}
            />
            <color attach="background" args={['#e7edec']} />
            <hemisphereLight args={['#fffaf1', '#c8d0dc', 1.76]} />
            <directionalLight
              position={[2, 3, 1.7]}
              intensity={2.35}
              castShadow
              shadow-mapSize-width={1024}
              shadow-mapSize-height={1024}
              shadow-normalBias={0.002}
              shadow-camera-left={-1}
              shadow-camera-right={1}
              shadow-camera-top={1}
              shadow-camera-bottom={-1}
            />
            <group scale={1 / size} position={[0, -y / size, 0]}>
              <group ref={model}>
                <StudioModel design={design} parcel={parcel} />
              </group>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.12, 0]} receiveShadow>
                <planeGeometry args={[5 * size, 5 * size]} />
                <shadowMaterial opacity={0.21} />
              </mesh>
            </group>
            <OrbitControls
              enabled={!onMark}
              makeDefault
              enablePan={false}
              minDistance={detail ? 3 / size : 0.6}
              maxDistance={5}
              maxPolarAngle={Math.PI * 0.49}
            />
          </Canvas>
        </PreviewBoundary>
        {onMark && isSculpted(design) && (
          <MarkArea
            key={sizeKey}
            busy={busy}
            onMark={onMark}
            select={async (circle) => {
              const canvas = frame.current?.querySelector('canvas');
              if (!canvas || !model.current || !camera.current) throw Error();
              const target = pickPart(design, model.current, camera.current, circle);
              if (target) return { target, image: await markedFile(canvas, circle) };
            }}
          />
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
        {onMark ? (
          <span>
            Tap a part or drag across it to draw a circle. Use arrow keys to move it and + or − to resize.
          </span>
        ) : (
          <>
            {(['Orbit', 'Plan', 'Front', 'Artwork'] as const)
              .filter((v) => v !== 'Artwork' || hasArt)
              .map((v) => (
                <button
                  type="button"
                  key={v}
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className="min-h-10 rounded-full border px-3 font-bold aria-pressed:bg-slate-900 aria-pressed:text-white"
                >
                  {v}
                </button>
              ))}
            <span className="ml-auto text-slate-600">Drag to rotate · Scroll to zoom</span>
          </>
        )}
      </div>
    </div>
  );
}

export async function exportDesign(design: Design, parcel?: ParkFrame) {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const model = designModel(design, parcel);
  try {
    const bytes = await new GLTFExporter().parseAsync(model, { binary: true });
    if (!(bytes instanceof ArrayBuffer)) throw new Error('Export failed.');
    const fileName = design.name.trim().replace(/[^a-zA-Z0-9_-]+/g, '-');
    return new File([bytes], (fileName || 'design') + '.glb', { type: 'model/gltf-binary' });
  } finally {
    disposeModel(model);
  }
}
