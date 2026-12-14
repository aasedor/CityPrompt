import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SiteZone, SiteZoneProperties } from '@/types';
import { legoAssemblyApi } from '@/features/legoAssembly/legoAssemblyApi';
import { buildPlanRequestForItem, deriveItems } from '@/features/legoAssembly/communityCompiler';
import { getApiErrorMessage } from '@/services/api';
import { isStandaloneNativeBuilding } from './validationNativeBuildingBinding';
import { rectangleAt, rectangleDimensions } from './geometry';
import { fittedProperties, fitHeight, fitPlot, readFit, scales, type DesignFit } from './catalogueFit';

export function fitCoordinates(zone: SiteZone, props: SiteZoneProperties) {
  const before = readFit(zone.properties),
    after = readFit(props);
  if (!before && !after) return;
  const rule = (after ?? before)!.rule;
  const frame = rectangleDimensions(zone.coordinates);
  if (props.pick_place_asset !== rule.asset || props.pick_place_model_revision !== rule.revision) return;
  if ((before?.width ?? 1) === (after?.width ?? 1) && (before?.depth ?? 1) === (after?.depth ?? 1))
    return zone.coordinates;
  const plot = after ? fitPlot(after) : { width: rule.plotWidth, depth: rule.plotDepth };
  return rectangleAt(frame.center, plot.width, plot.depth, frame.degrees);
}

export function DesignFitControls({
  initial,
  zone,
  disabled,
  onSave,
  renderPlanning,
}: {
  renderPlanning?: (candidate: SiteZone) => ReactNode;
  initial: DesignFit;
  zone: SiteZone;
  disabled: boolean;
  onSave: (p: SiteZoneProperties) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [linked, setLinked] = useState(false);
  const { rule, width, depth, floors } = draft;
  const snapshot = JSON.stringify([zone.id, zone.updated_at, zone.properties, zone.coordinates]);
  const current = useRef(snapshot);
  current.current = snapshot;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const changed = width !== initial.width || depth !== initial.depth || floors !== initial.floors;
  const properties = changed ? fittedProperties(zone.properties ?? {}, draft) : zone.properties ?? {};
  const candidate = changed
    ? { ...zone, properties, coordinates: fitCoordinates(zone, properties) ?? zone.coordinates }
    : zone;
  const control = (axis: 'width' | 'depth', label: string) =>
    rule[axis] > 0 && (
      <label className="block">
        <span className="flex items-center justify-between">
          <strong>{label}</strong>
          <span>
            {(rule[axis] * draft[axis]).toFixed(2)} m · {draft[axis] * 100}%
          </span>
        </span>
        <input
          type="range"
          aria-label={label + ' (%)'}
          min={75}
          max={125}
          step={12.5}
          value={draft[axis] * 100}
          className="mt-1 w-full accent-slate-800"
          onChange={(e) => {
            const scale = Number(e.target.value) / 100;
            if (scales.includes(scale))
              setDraft({ ...draft, ...(linked ? { width: scale, depth: scale } : { [axis]: scale }) });
          }}
        />
      </label>
    );
  return <>
    {renderPlanning?.(candidate)}
    <form
      aria-label="Building dimensions"
      className="mb-3 rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-800"
      onSubmit={async (event) => {
        event.preventDefault();
        if (disabled || busy || !changed) return;
        setError('');
        setBusy(true);
        try {
          if (!isStandaloneNativeBuilding(candidate)) {
            const item = deriveItems([candidate])[0];
            if (!item) throw Error('This model is unavailable.');
            await legoAssemblyApi.plan(buildPlanRequestForItem(item));
          }
          if (!active.current) return;
          if (current.current !== snapshot) {
            setError('The building changed. Check the dimensions and retry.');
            return;
          }
          onSave(properties);
        } catch (e) {
          if (active.current) setError('Size unchanged. ' + getApiErrorMessage(e));
        } finally {
          if (active.current) setBusy(false);
        }
      }}
    >
      <fieldset disabled={disabled || busy} className="space-y-2">
        {control('width', 'Width')}
        {control('depth', 'Depth')}
        {rule.width > 0 && rule.depth > 0 && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={linked}
              onChange={(e) => {
                setLinked(e.target.checked);
                if (e.target.checked) setDraft({ ...draft, depth: width });
              }}
            />
            Link width and depth
          </label>
        )}
        {rule.min !== rule.max && (
          <label className="flex items-center justify-between font-semibold">
            Storeys ({rule.min}–{rule.max})
            <select
              aria-label="Storeys"
              value={floors}
              className="min-h-11 min-w-20 rounded border border-slate-400 bg-white pl-3 pr-8 text-base"
              onChange={(e) => setDraft({ ...draft, floors: Number(e.target.value) })}
            >
              {Array.from({ length: rule.max - rule.min + 1 }, (_, i) => (
                <option key={i}>{rule.min + i}</option>
              ))}
            </select>
          </label>
        )}
        <div className="flex items-center justify-between">
          <span>{Number(fitHeight(draft).toFixed(2))} m high</span>
          <button
            type="button"
            className="min-h-8 underline"
            onClick={() => setDraft({ rule, width: 1, depth: 1, floors: rule.native })}
          >
            Original size
          </button>
        </div>
        {error && (
          <p role="alert" className="text-red-800">
            {error}
          </p>
        )}
        <button
          disabled={!changed}
          className="min-h-11 w-full rounded-lg border border-slate-700 bg-[#c9ff3d] text-sm font-semibold disabled:opacity-50"
        >
          {busy ? 'Checking model…' : 'Apply dimensions'}
        </button>
      </fieldset>
    </form>
  </>;
}
