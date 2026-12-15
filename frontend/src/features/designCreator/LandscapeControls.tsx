import { useState, type PointerEvent } from 'react';
import type { ParkPlan } from './design';
import {
  bedCurve,
  panels,
  panelOutline,
  defaultLandscape,
  hedges,
  treeForms,
  palettes,
  type Landscape,
} from './landscape';

const directions = ['East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest', 'North', 'Northeast'];

function BedEditor({ s, change }: { s: Landscape; change: (value: Partial<Landscape>) => void }) {
  const [active, select] = useState(0);
  const [panel, setPanel] = useState(2);
  const separate = s.outline.length === 32;
  const offset = separate ? panel * 8 : 0;
  const points = bedCurve(panelOutline(s.outline, separate ? panel : 2));
  function move(index: number, value: number) {
    const outline = [...s.outline];
    outline[offset + index] = Math.max(25, Math.min(100, Math.round(value)));
    if (outline[offset + index] !== s.outline[offset + index]) change({ outline });
  }
  function drag(e: PointerEvent<SVGCircleElement>, i: number) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const svg = e.currentTarget.ownerSVGElement;
    const matrix = svg?.getScreenCTM();
    if (!matrix) return;
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const a = (i * Math.PI) / 4;
    move(i, x * Math.cos(a) + y * Math.sin(a));
  }
  return (
    <details className="rounded-lg border border-slate-300 bg-white p-2 text-sm">
      <summary className="cursor-pointer font-semibold">Shape planting beds</summary>
      <p className="my-2 text-xs">
        Drag a dot or select a direction and use the slider.{' '}
        {separate
          ? 'Edit one planting area at a time.'
          : 'The lower right outline is mirrored across the garden.'}
      </p>
      {separate && (
        <label className="block">
          Planting area
          <select
            className="mt-1 mb-2 block w-full min-h-10 rounded border"
            value={panel}
            onChange={(e) => setPanel(Number(e.target.value))}
          >
            {panels.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        className="rounded-md border border-slate-400 px-2 py-2 text-sm font-semibold hover:bg-lime-100"
        onClick={() => {
          if (separate) change({ outline: panelOutline(panelOutline(s.outline, panel), panel) });
          else change({ outline: panels.flatMap((_, i) => panelOutline(s.outline, i)) });
          setPanel(2);
        }}
      >
        {separate ? 'Mirror this shape across all four areas' : 'Shape each area separately'}
      </button>
      <div className="flex flex-wrap items-center gap-3">
        <svg aria-label="Bed outline" className="mx-auto w-40 touch-none" viewBox="-118 -118 236 236">
          <circle r="100" fill="#f2f6ed" stroke="#b3c9b3" />
          <polygon
            points={points.map(([x, z]) => [x * 100, z * 100].join(',')).join(' ')}
            fill="#9abc7a"
            stroke="#416549"
            strokeWidth="3"
          />
          {directions.map((dir, i) => {
            const a = (i * Math.PI) / 4;
            return (
              <g key={dir}>
                <line x2={100 * Math.cos(a)} y2={100 * Math.sin(a)} stroke="#486049" strokeDasharray="4 4" />
                <circle
                  cx={points[i * 8][0] * 100}
                  cy={points[i * 8][1] * 100}
                  r="10"
                  stroke="white"
                  strokeWidth="3"
                  fill={active === i ? '#1649c0' : '#1b5136'}
                  className="cursor-grab"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    select(i);
                  }}
                  onPointerMove={(e) => drag(e, i)}
                >
                  <title>{dir}</title>
                </circle>
              </g>
            );
          })}
        </svg>
        <div className="min-w-32 flex-1 space-y-2">
          <label className="block">
            Direction
            <select
              className="block min-h-10 w-full rounded border"
              value={active}
              onChange={(e) => select(Number(e.target.value))}
            >
              {directions.map((dir, i) => (
                <option key={dir} value={i}>
                  {dir}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            Bed radius · {s.outline[offset + active]}%
            <input
              type="range"
              className="w-full"
              min={25}
              max={100}
              value={s.outline[offset + active]}
              aria-label="Bed radius"
              onChange={(e) => move(active, e.target.valueAsNumber)}
            />
          </label>
          <button
            type="button"
            className="text-xs underline"
            onClick={() => change({ outline: defaultLandscape.outline })}
          >
            Reset outline
          </button>
        </div>
      </div>
    </details>
  );
}

export function LandscapeControls({
  park,
  edit,
}: {
  park: ParkPlan;
  edit: (changes: Partial<ParkPlan>) => void;
}) {
  const s = park.landscape ?? defaultLandscape;
  const change = (values: Partial<Landscape>) => edit({ landscape: { ...s, ...values } });
  const choice = (label: string, key: 'hedge' | 'treeForm' | 'palette', choices: readonly string[]) => (
    <label className="text-sm font-semibold">
      {label}
      <select
        className="mt-1 block min-h-11 w-full rounded-lg border border-slate-400 bg-white px-2 font-normal capitalize"
        value={s[key]}
        onChange={(e) => change({ [key]: e.target.value })}
      >
        {choices.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-bold">Planting and hedges</legend>
      <div className="grid grid-cols-2 gap-2">
        {choice('Hedge shape', 'hedge', hedges)}
        {choice('Tree form', 'treeForm', treeForms)}
      </div>
      {s.hedge !== 'none' && (
        <label className="block text-sm">
          Hedge height · {s.hedgeHeight} cm
          <input
            type="range"
            min={25}
            max={150}
            aria-label="Hedge height in centimetres"
            className="w-full"
            value={s.hedgeHeight}
            onChange={(e) => change({ hedgeHeight: e.target.valueAsNumber })}
          />
        </label>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={park.beds}
          onChange={(e) => edit({ beds: e.target.checked, landscape: s })}
        />
        Flower beds
      </label>
      {park.beds && choice('Planting palette', 'palette', palettes)}
      {(park.beds || s.hedge === 'border' || s.hedge === 'topiary') && <BedEditor s={s} change={change} />}
    </fieldset>
  );
}
