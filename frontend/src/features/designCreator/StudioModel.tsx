import { useEffect, useMemo } from 'react';
import { retainResourceForDeferredDisposal } from '@/components/viewer/globe/strictModeResourceDisposal';
import { designModel, disposeModel } from './geometry';
import type { Design } from './design';

export function StudioModel({ design }: { design: Design }) {
  const model = useMemo(() => designModel(design), [design]);
  useEffect(() => retainResourceForDeferredDisposal(model, disposeModel), [model]);
  return <primitive object={model} dispose={null} />;
}
