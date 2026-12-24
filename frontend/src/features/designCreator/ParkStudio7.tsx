import { useMemo, useState } from 'react';
import { placementProblem } from '../pickPlace/geometry';
import { siteBoundaryForFootprint } from '@/utils/siteBoundary';
import { withParkSite } from './parkSite';
import { parkStyles, scaleBoundary, type ParkStyle } from './hybridPark';
import type { SiteZone } from '@/types';
import type { ParkFrame } from './parkFrame';

export type ParkBoundary = { coordinates: number[][]; zoneId?: string };

// Re-evaluate against current project context on every draft change. No mutation
// and no project write until the user accepts the preview.
export function useBoundaryDraft(
  original: ParkFrame | undefined,
  outline: ParkBoundary | undefined,
  zones: SiteZone[],
) {
  const [scale, changeScale] = useState(1);
  const draft = useMemo(() => {
    if (!original || !outline || scale === 1) return { parcel: original };
    const sized = scaleBoundary(outline.coordinates, scale);
    if (typeof sized === 'string') return { parcel: original, problem: sized };
    const { coordinates, frame } = sized;
    const problem = placementProblem(
      coordinates,
      zones,
      siteBoundaryForFootprint(zones, coordinates),
      outline.zoneId,
    );
    if (problem) return { parcel: original, problem };
    return { parcel: withParkSite(frame, coordinates, zones, outline.zoneId), coordinates };
  }, [original, outline, zones, scale]);
  return { ...draft, scale, changeScale };
}

export function ParkStudio7({
  active,
  choose,
  choosePhoto,
  draft,
  canResize,
  locked,
}: {
  active?: ParkStyle | 'custom';
  choosePhoto: () => void;
  choose: (style: ParkStyle | undefined) => void;
  draft: ReturnType<typeof useBoundaryDraft>;
  canResize: boolean;
  locked: boolean;
}) {
  return (
    <fieldset
      className="mb-4 rounded-xl border border-emerald-200 bg-white px-3 pb-3 text-slate-900"
      disabled={locked}
    >
      <legend className="px-1 text-sm font-bold">Hybrid RLASM 7.0 · park designs</legend>
      <p className="my-2 text-xs">
        Choose a free preset or use AI to design from your own image. You can edit either result.
      </p>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={choosePhoto}
          className="rounded-lg bg-emerald-900 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"
        >
          Design from a photo · AI
        </button>
        {(Object.keys(parkStyles) as ParkStyle[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={active === key}
            onClick={() => {
              if (active !== key) choose(key);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-semibold hover:bg-emerald-50 aria-pressed:border-emerald-900 aria-pressed:bg-emerald-900 aria-pressed:text-white"
          >
            {parkStyles[key]}
          </button>
        ))}
      </div>
      {active && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          {active === 'custom' && <strong>Custom design</strong>}
          {canResize && (
            <>
              <span className="font-semibold">Boundary dimensions</span>
              {[0.75, 1, 1.25].map((factor) => (
                <button
                  key={factor}
                  type="button"
                  aria-pressed={draft.scale === factor}
                  onClick={() => draft.changeScale(factor)}
                  className="rounded-md border border-slate-300 px-3 py-2 font-semibold aria-pressed:bg-emerald-100 aria-pressed:text-emerald-950"
                >
                  {factor * 100}%
                </button>
              ))}
            </>
          )}
          <button type="button" className="ml-auto underline" onClick={() => choose(undefined)}>
            Use standard creator
          </button>
          {draft.problem && (
            <p className="w-full text-amber-900" role="alert">
              {draft.problem} Showing the original site. Choose another size.
            </p>
          )}
          {!draft.problem && canResize && (
            <p className="w-full text-slate-600">
              Length and width change together. Path widths and equipment stay fixed. Placement saves the new
              outline.
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}
