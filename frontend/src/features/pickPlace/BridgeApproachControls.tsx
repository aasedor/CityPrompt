import { useState } from 'react';
import type { SiteZone, SiteZoneProperties } from '@/types';
import { extractZoneCenterline } from '@/utils/roadGeometry';
import { BRIDGE_ROAD_CLASSES, bridgeRoadClass } from '@/components/viewer/globe/bridgeApproachRules';
import { roadBridgeBankOffsets, proposedRoadDeckHeight } from '@/components/viewer/globe/roadBridgeAccess';
import { bridgeGroundApproachesForZone } from '@/components/viewer/globe/bridgeGroundApproaches';
import { matchBridgeBankOffsets } from '@/components/viewer/globe/bridgeBankTerraces';
import { streetDrawingGeometry } from './streetDrawingGeometry';
import { fitRoadBridgeDeck } from './roadBridgeDeckFit';
import { modularBridgeProgramFor } from '@/components/viewer/globe/modularBridgeProgram';
import { getActiveSiteBoundary } from '@/utils/siteBoundary';

export function BridgeApproachControls({ zone, zones, disabled, onSave }: {
  zone: SiteZone; zones: SiteZone[]; disabled: boolean;
  onSave: (data: { coordinates: number[][]; properties: SiteZoneProperties }) => void | boolean;
}) {
  const props = zone.properties ?? {};
  const line = extractZoneCenterline(zone);
  const sourceDeck = modularBridgeProgramFor(props.road_selected_variant_id)!.bridge.deckHeightM;
  const boundary = getActiveSiteBoundary(zones);
  const [roadClass, setRoadClass] = useState(bridgeRoadClass(props.bridge_approach_road_class));
  const [banks, setBanks] = useState(() => roadBridgeBankOffsets(props).map(String));
  const [height, setHeight] = useState(() => String(props.bridge_deck_height_m === undefined
    ? fitRoadBridgeDeck(line, props, sourceDeck, boundary) : proposedRoadDeckHeight(props, sourceDeck)));
  const built = props.bridge_ground_approaches === true;
  const input = banks.map(value => value.trim() === '' ? NaN : Number(value));
  const valid = input.every(n => Number.isFinite(n) && n >= 0 && n <= 20) && Number(height) >= .1 && Number(height) <= sourceDeck;
  const draft = valid && line.length === 2 ? streetDrawingGeometry(line, { ...props,
    bridge_approach_road_class: roadClass, bridge_bank_offsets_m: input, bridge_deck_height_m: Number(height) }, [], { skipSnapping: true }) : null;
  const ends = draft && bridgeGroundApproachesForZone(draft)?.ends;
  return <fieldset className="mb-3 space-y-2 rounded-lg border border-slate-300 p-2 text-sm" disabled={disabled}>
    <legend className="px-1 font-semibold">Bridge approaches</legend>
    <label className="block">Approach street class
      <select className="block w-full rounded border p-1" value={roadClass} onChange={e => setRoadClass(bridgeRoadClass(e.target.value))}>
        {Object.entries(BRIDGE_ROAD_CLASSES).map(([id, value]) => <option key={id} value={id}>{value.label} · {value.maxGrade * 100}% maximum</option>)}
      </select>
    </label>
    <label className="flex items-center justify-between gap-2">Deck above site (m)
      <input className="w-20 rounded border p-1" type="number" min=".1" max={sourceDeck} step="any" value={height} onChange={e => setHeight(e.target.value)} />
    </label>
    {boundary && <button type="button" className="underline" onClick={() => setHeight(String(fitRoadBridgeDeck(line,
      { ...props, bridge_approach_road_class: roadClass, bridge_bank_offsets_m: input }, sourceDeck, boundary)))}>Fit deck to site</button>}
    {Number(height) < sourceDeck && <p className="text-xs">The bridge sits lower in the ground. Clearance below the deck decreases by {(sourceDeck - Number(height)).toFixed(2)} m.</p>}
    <p className="text-xs">Set the height of each proposed bank above the prepared site. A raised landing needs a bank at that height.</p>
    {['Start bank height (m)', 'End bank height (m)'].map((label, index) =>
      <label className="flex items-center justify-between gap-2" key={label}>{label}
        <input className="w-20 rounded border p-1" type="number" min="0" max="20" step="any" value={banks[index]}
          onChange={e => setBanks(banks.map((value, i) => i === index ? e.target.value : value))} />
      </label>)}
    <button type="button" className="underline" onClick={() => setBanks(matchBridgeBankOffsets(line,
      { ...props, bridge_deck_height_m: Number(height), bridge_approach_road_class: roadClass }, zones).map(String))}>Match proposed terraces</button>
    {ends && <p className="text-xs">Approach lengths from the span · Start {ends[0].lengthM.toFixed(1)} m · End {ends[1].lengthM.toFixed(1)} m</p>}
    <button type="button" disabled={!draft || !ends} className="min-h-11 rounded border bg-white px-3 font-semibold"
      onClick={() => { if (draft) onSave(draft); }}>{built ? 'Apply bridge approaches' : 'Add bridge approaches'}</button>
  </fieldset>;
}
