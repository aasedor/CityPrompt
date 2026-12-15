import { useEffect, useMemo } from 'react';
import { retainResourceForDeferredDisposal } from '@/components/viewer/globe/strictModeResourceDisposal';
import { designModel, disposeModel } from './geometry';
import type { Design } from './design';

import type { ParkFrame } from './parkFrame';

export function StudioModel({ design, parcel }: { design: Design; parcel?: ParkFrame }) {
  const model = useMemo(() => designModel(design, parcel), [design, parcel]);
  useEffect(() => retainResourceForDeferredDisposal(model, disposeModel), [model]);
  return <primitive object={model} dispose={null} />;
}
