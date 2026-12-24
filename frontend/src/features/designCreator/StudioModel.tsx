import { useEffect, useMemo, useRef, useState } from 'react';
import { retainResourceForDeferredDisposal } from '@/components/viewer/globe/strictModeResourceDisposal';
import { designModel, disposeModel } from './geometry';
import type { Design } from './design';

import { useFrame } from '@react-three/fiber';
import { Vector3, type Group } from 'three';
import { parkDetail } from './hybridPark';
import type { ParkLod } from './hybridLandmarks';
import type { ParkFrame } from './parkFrame';

// Only the globe uses automatic switching. Preview, capture and export keep the full design.
export function AdaptiveParkModel({
  design,
  parcel,
  capture,
}: {
  design: Design;
  parcel: ParkFrame;
  capture: boolean;
}) {
  const group = useRef<Group>(null);
  const [lod, setLod] = useState<ParkLod>(1);
  const origin = useMemo(() => new Vector3(), []);
  const eye = useMemo(() => new Vector3(), []);
  useFrame(({ camera }) => {
    if (!group.current || capture) return;
    const distance = group.current.getWorldPosition(origin).distanceTo(camera.getWorldPosition(eye));
    const next = parkDetail(distance, lod);
    if (next !== lod) setLod(next);
  });
  return (
    <group ref={group}>
      <StudioModel design={design} parcel={parcel} lod={capture ? 0 : lod} />
    </group>
  );
}

export function StudioModel({
  design,
  parcel,
  lod = 0,
}: {
  design: Design;
  parcel?: ParkFrame;
  lod?: ParkLod;
}) {
  const model = useMemo(() => designModel(design, parcel, lod), [design, parcel, lod]);
  useEffect(() => retainResourceForDeferredDisposal(model, disposeModel), [model]);
  return <primitive object={model} dispose={null} />;
}
