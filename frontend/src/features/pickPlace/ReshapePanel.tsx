import { buildingEditLabel, editableFit } from './catalogueFit';
import { DesignFitControls } from './DesignFitControls';
import { isFixedNativeScene } from '@/features/pickPlace/fixedNativeScene';
import { hasFixedBuildingFootprint } from './buildingFootprintProgram';
import { ParkLayoutControls } from '@/features/parks/ParkLayoutControls';
import { hasNativePark } from '@/features/parks/nativeParkRegistry';
import { flexibleParkFitProblem, isFlexiblePark } from '@/features/parks/flexibleParkFit';
import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { SiteZone } from '@/types';
import { assetForZone, type PlaceAssetId } from './catalogue';
import { rectangleAt, rectangleDimensions, translateCoordinates } from './geometry';
import { neighborhoodParkLayoutForZone } from '@/components/viewer/globe/neighborhoodParkLayout';
import { isParkTrio, parkTrioLayout } from '@/components/viewer/globe/parkTrioLayout';
import { parkOutlineDimensions, reshapeParkOutline, addParkOutlinePoint, type ParkOutlineShape } from './parkOutline';
import { ParkComponentControls } from './ParkComponentControls';
import { BenchDetailControls } from '@/features/parks/BenchDetailEditor';
import { BuildingDesignControls } from './BuildingDesignControls';
import type { SiteZoneProperties } from '@/types';
import { cataloguePresentationFor } from './cataloguePresentation';
import { hasBuildingOnlyFootprint } from './buildingOnlyFootprint';
import { StreetPlanningInformation } from './StreetPlanningInformation';
import { useCompactPlanningPanel } from './useCompactPlanningPanel';
import { PlanningInformation } from './PlanningInformation';
import { buildingPlanningFacts } from './buildingPlanningFacts';
import { parkPlanningFacts } from './parkPlanningFacts';
import type { ParkAccessPlan } from '@/components/viewer/globe/parkAccessConnections';
import type { ZoneInspection } from '@/features/zoningCatalogue/types';

type ReshapePanelProps = {
  previewDistrict?: (zone: SiteZone) => ZoneInspection | undefined;
  previewParkAccess?: (zone: SiteZone) => ParkAccessPlan | undefined;
  onDetailsEditingChange?: (editing:boolean) => void;
  onSaveDetails?: (properties: SiteZoneProperties) => Promise<unknown>;
  zones?: SiteZone[]; onUpdateParkLayout?: (data:{coordinates:number[][];properties:SiteZoneProperties})=>Promise<unknown>;
  zone: SiteZone; district?: ZoneInspection; calgary?: boolean; parkAccess?: ParkAccessPlan; disabled: boolean;
  onReshape: (coordinates: number[][], mode?: 'exact') => boolean | void; onClose: () => void; onDelete: () => void;
  onDuplicate: (asset: PlaceAssetId, width: number, depth: number, degrees: number) => void;
  onMore: () => void;
  onConnections?: () => void;
  onTerrace?: () => void;
  onUpdateDesign?: (properties: SiteZoneProperties) => void;
};

export function ReshapePanel(props: ReshapePanelProps) {
  // Reset unsaved shape inputs when selection or saved geometry changes.
  return <ReshapeDraft key={JSON.stringify([props.zone.id, props.zone.coordinates])} {...props} />;
}

function ReshapeDraft({ zone, district, calgary, parkAccess, previewDistrict, previewParkAccess, disabled, onReshape, onClose, onDelete, onDuplicate, onMore, onTerrace, onUpdateDesign, zones = [], onUpdateParkLayout, onSaveDetails, onDetailsEditingChange }: ReshapePanelProps) {
  const asset = assetForZone(zone)!;
  const fixedFixture = isFixedNativeScene(zone.properties);
  const fit = onUpdateDesign ? editableFit(asset,zone.properties??{}) : undefined;
  const programEditor = !fit && Boolean(onUpdateDesign && buildingEditLabel(asset, zone.properties ?? {}));
  const parkParcel = !fixedFixture && hasNativePark(zone) && asset.reshapeMode === 'authored_footprint';
  const fixedFootprint = !parkParcel && (fixedFixture || asset.reshapeMode === 'fixed_native' || hasFixedBuildingFootprint(asset) || hasNativePark(zone));
  const fitBuilding = !fit && asset.reshapeMode === 'fixed_native'
    && (asset.referenceLotAreaM2 != null || hasBuildingOnlyFootprint(asset));
  const isPark = zone.zone_type === 'green_space' && !fixedFixture;
  const keepOutline = isPark || asset.reshapeMode === 'authored_footprint';
  const dimensions = keepOutline ? parkOutlineDimensions(zone.coordinates) : rectangleDimensions(zone.coordinates);
  const [width,setWidth] = useState(dimensions.width.toFixed(1));
  const [depth,setDepth] = useState(dimensions.depth.toFixed(1));
  const [degrees,setDegrees] = useState(dimensions.degrees.toFixed(0));
  const [outline,setOutline] = useState<ParkOutlineShape | ''>('');
  const [reshapeRejected,setReshapeRejected] = useState(false);
  const [moveEast,setMoveEast] = useState('0');
  const [moveNorth,setMoveNorth] = useState('0');
  const moveValid = [moveEast, moveNorth].every(value => value.trim() !== '' && Number.isFinite(Number(value)) && Math.abs(Number(value)) <= 500)
    && (Number(moveEast) !== 0 || Number(moveNorth) !== 0);
  // Existing oversized parcels can still be moved, rotated or reduced. New
  // extensions stop at 125% and can never squeeze the authored equipment.
  const maximum = (axis:'width'|'depth', limit:number) => parkParcel
    ? Math.min(limit,Math.max(Math.floor(asset[axis]*12.5)/10,Number(dimensions[axis].toFixed(1)))) : limit;
  const maxWidth = maximum('width',asset.maxWidth ?? asset.maxSize);
  const maxDepth = maximum('depth',asset.maxDepth ?? asset.maxSize);
  // Fixed plots have read-only rounded labels. Rotate their exact saved
  // footprint; those display values must not shrink it or fail a fractional
  // native minimum (for example 25.148 m displayed as 25.1 m).
  const shapeWidth = fixedFootprint || (parkParcel && width===dimensions.width.toFixed(1)) ? dimensions.width : Number(width);
  const shapeDepth = fixedFootprint || (parkParcel && depth===dimensions.depth.toFixed(1)) ? dimensions.depth : Number(depth);
  const dimensionsValid = Number.isFinite(Number(width)) && Number.isFinite(Number(depth)) && Number.isFinite(Number(degrees))
    && (fixedFootprint || (Number(width)>=asset.minWidth && Number(depth)>=asset.minDepth && Number(width)<=maxWidth && Number(depth)<=maxDepth));
  const parkCoordinates = useMemo(() => dimensionsValid && keepOutline
    ? reshapeParkOutline(zone.coordinates, shapeWidth, shapeDepth, Number(degrees), isPark && !fixedFootprint ? outline || undefined : undefined)
    : undefined, [dimensionsValid, keepOutline, zone.coordinates, shapeWidth, shapeDepth, degrees, isPark, fixedFootprint, outline]);
  const flexibleProblem = useMemo(() => parkCoordinates && isFlexiblePark(zone.properties)
    ? flexibleParkFitProblem(parkCoordinates, zone.properties) : null, [parkCoordinates, zone.properties]);
  const valid = dimensionsValid && !flexibleProblem;
  const parkChanged = isPark && !fixedFootprint && valid && (Boolean(outline) || Number(width) !== +dimensions.width.toFixed(1)
    || Number(depth) !== +dimensions.depth.toFixed(1) || Number(degrees) !== +dimensions.degrees.toFixed(0));
  const parkZone = useMemo(() => parkChanged && parkCoordinates ? { ...zone, coordinates: parkCoordinates } : zone,
    [parkChanged, parkCoordinates, zone]);
  const park = useMemo(() => asset.id === 'neighbourhood_park' ? neighborhoodParkLayoutForZone(parkZone,
    {lng:parkZone.coordinates[0][0],lat:parkZone.coordinates[0][1]}) : null, [asset.id, parkZone]);
  const structuredPark = useMemo(() => isParkTrio(parkZone) ? parkTrioLayout(parkZone,
    {lng:parkZone.coordinates[0][0],lat:parkZone.coordinates[0][1]}) : null, [parkZone]);
  const button = 'min-h-11 rounded-lg border border-slate-700 bg-white px-3 text-sm font-semibold text-slate-900 disabled:opacity-40';
  // Detailed park and storey controls can extend well below the first screen.
  const longPanel = useCompactPlanningPanel() || Boolean(fit) || zone.zone_type === 'green_space' || (!fixedFixture && Boolean(onUpdateDesign));
  const buildingInfo = (candidate: SiteZone) => {
    const location = candidate.coordinates !== zone.coordinates && previewDistrict ? previewDistrict(candidate) : district;
    return <div className="mb-3"><PlanningInformation preview={candidate !== zone}
      summary={buildingPlanningFacts(candidate, asset, location, calgary)} /></div>;
  };
  const planningInfo = useMemo(() => {
    if (fit || programEditor) return null;
    if (zone.zone_type === 'road') return <StreetPlanningInformation zone={zone} disabled />;
    if (zone.zone_type === 'green_space') return <PlanningInformation key={zone.id} preview={parkChanged} summary={parkPlanningFacts({
      zone: parkZone, asset, district: parkChanged && previewDistrict ? previewDistrict(parkZone) : district,
      calgary, neighbourhood: park, trio: structuredPark, access: parkChanged ? previewParkAccess?.(parkZone) : parkAccess,
    })} />;
    if (asset.zoneType === 'building') return <PlanningInformation key={zone.id}
      summary={buildingPlanningFacts(zone, asset, district, calgary)} />;
    return null;
  }, [fit, programEditor, zone, asset, district, calgary, park, structuredPark, parkAccess, parkChanged, parkZone, previewDistrict, previewParkAccess]);
  return <aside aria-label="Reshape object" onKeyDown={event => {
    // Map shortcuts ignore focused form controls. Allow cancelling a slider preview.
    if (event.key === 'Escape' && event.target instanceof HTMLInputElement && event.target.type === 'range') {
      event.stopPropagation();
      onClose();
    }
  }} className="absolute bottom-4 inset-x-4 top-auto z-40 max-h-[42dvh] overflow-y-auto overscroll-contain rounded-xl border-2 border-slate-900 bg-[#fff9ec] p-3 shadow-xl sm:left-auto sm:w-72 sm:bottom-4 sm:top-28 sm:max-h-none">
    <div className="flex items-center justify-between"><h2 className="font-bold text-slate-900">{cataloguePresentationFor(asset.id)?.label ?? asset.label}</h2><button aria-label="Close reshape" onClick={onClose} className="flex h-11 w-11 items-center justify-center text-slate-900"><X size={18}/></button></div>
    <p className="mb-3 text-xs text-slate-600">{fit || programEditor ? 'Model limits only. Check local zoning separately.' : parkParcel ? 'Resize the parcel around the fixed layout. Paths, planting and equipment keep their original size.' : fixedFootprint ? 'Fixed native footprint: move and rotate only.' : isFlexiblePark(zone.properties) ? 'Drag white corners to make an irregular park. Add an outline point for more bends; the planted layout adapts when saved.' : isPark ? 'Drag the park to move it. Drag individual white corners to fit its outline to the site; use the orange handle to turn it.' : zone.properties?.native_home_plot === true ? 'Drag the Move handle on the selected plot to move this house. Use a corner to reshape or the orange handle to turn it.' : zone.properties?.native_plot_axes === true ? 'Drag the Move handle on the selected plot to move this building. Use a corner to reshape or the orange handle to turn it.' : 'Drag the object to move it. Drag a corner to reshape; use the orange handle to turn it.'}</p>
    {longPanel && planningInfo && <div className="mb-3">{planningInfo}</div>}
    {fit && onUpdateDesign && <DesignFitControls renderPlanning={buildingInfo} key={JSON.stringify([zone.id,fit])} initial={fit} zone={zone} disabled={disabled} onSave={onUpdateDesign}/>}
    {!isPark && (!fixedFixture || programEditor || (fit && asset.storeyProgram && asset.storeyProgram.minStoreys!==asset.storeyProgram.maxStoreys)) && onUpdateDesign && <BuildingDesignControls renderPlanning={programEditor ? buildingInfo : undefined} replaceOnly={Boolean(fit || (asset.reshapeMode==='fixed_native' && !asset.storeyProgram))} key={JSON.stringify([zone.id, zone.properties?.development_subcategory, zone.properties?.development_archetype_id, zone.properties?.development_selected_variant_id, zone.properties?.floors, zone.properties?.floor_count, zone.properties?.height, zone.properties?.height_m, zone.properties?.building_footprint_scale])} zone={zone} disabled={disabled} onSave={onUpdateDesign} />}
    {(!fixedFixture || zone.properties?.court_only_native===true) && onUpdateParkLayout && <ParkLayoutControls key={`${zone.id}:${zone.updated_at}`} zone={zone} zones={zones} disabled={disabled} onSave={onUpdateParkLayout}/>}
    {isPark && !hasNativePark(zone) && onUpdateDesign && <ParkComponentControls key={`${zone.id}:${zone.properties?.skate_spectator_edge}`} zone={zone} disabled={disabled} onSave={onUpdateDesign} />}
    {isPark && onSaveDetails && <BenchDetailControls zone={zone} disabled={disabled} onSave={onSaveDetails} onEditingChange={onDetailsEditingChange}/>}
    {park && <div role="status" className="mb-3 rounded-lg bg-white p-2 text-xs text-slate-800">
      <p className="font-semibold">{parkChanged ? 'Park preview' : 'Current park'} · {park.status==='full'?'full programme':park.status==='compact'?'compact arrangement':park.loop.length?'reduced programme':'landscape layout'}</p>
      {park.notes.map(note=><p className="mt-1" key={note}>{note}</p>)}
    </div>}
    {structuredPark && structuredPark.notes.length > 0 && <div role="status" className="mb-3 rounded-lg bg-white p-2 text-xs text-slate-800">
      {structuredPark.notes.map(note=><p className="mt-1" key={note}>{note}</p>)}
    </div>}
    <form onSubmit={event => { event.preventDefault(); if(valid) { const problem = onReshape(parkCoordinates
      ?? rectangleAt(dimensions.center,shapeWidth,shapeDepth,Number(degrees)), 'exact');
      setReshapeRejected(problem === false); } }}>
      {isPark && !fixedFootprint && !parkParcel && <div className="mb-3">
        <label className="text-xs font-semibold text-slate-800">Park outline<select aria-label="Park outline" value={outline} onChange={e=>setOutline(e.target.value as ParkOutlineShape | '')} className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 text-base text-slate-900">
          <option value="">Keep current outline</option><option value="rectangle">Rectangle</option><option value="triangle">Triangle</option><option value="l_shape">L shape</option>
        </select></label>
        <button type="button" className={`${button} mt-2 w-full`} disabled={disabled || zone.coordinates.length >= 128} onClick={()=>onReshape(addParkOutlinePoint(zone.coordinates))}>Add outline point</button>
        <p className="mt-2 text-xs text-slate-600">{isFlexiblePark(zone.properties) ? 'Resize keeps your outline. Paths and planting adapt to the saved shape; benches and trees keep their real size.' : 'Resize keeps your outline. Equipment and courts keep their real size; the selected complete layout must fit.'}</p>
      </div>}
      {isPark && !fixedFootprint && <fieldset disabled={disabled} className="mb-2 rounded-lg border border-slate-300 bg-white p-2 text-xs">
        <legend className="px-1 font-semibold">Park dimensions</legend>
        {(['width','depth'] as const).map(axis=>{
          const current=Number(axis==='width'?width:depth), base=asset[axis];
          const min=Math.max(axis==='width'?asset.minWidth:asset.minDepth,Math.min(Number(dimensions[axis].toFixed(1)),Math.ceil(base*7.5)/10));
          const max=Math.min(axis==='width'?maxWidth:maxDepth,Math.max(Number(dimensions[axis].toFixed(1)),Math.floor(base*12.5)/10));
          return <label key={axis} className="block capitalize">{axis} · {Math.round(current/base*100)}%
            <input type="range" aria-label={'Park '+axis} className="w-full accent-slate-800" min={min} max={max} step={0.1} value={Math.max(min,Math.min(max,current))}
              onChange={e=>(axis==='width'?setWidth:setDepth)(e.target.value)}/>
          </label>;
        })}
        <button type="button" className="min-h-8 underline" onClick={()=>{setWidth(String(asset.width));setDepth(String(asset.depth))}}>Original dimensions</button>
      </fieldset>}
      {!fixedFootprint && <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold text-slate-800">Plot width (m)<input aria-label="Plot width (m)" disabled={fixedFootprint} type="number" min={asset.minWidth} max={maxWidth} step="0.1" value={width} onChange={e=>setWidth(e.target.value)} className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 text-base text-slate-900" /></label>
        <label className="text-xs font-semibold text-slate-800">Plot depth (m)<input aria-label="Plot depth (m)" disabled={fixedFootprint} type="number" min={asset.minDepth} max={maxDepth} step="0.1" value={depth} onChange={e=>setDepth(e.target.value)} className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 text-base text-slate-900" /></label>
      </div>}
      {fitBuilding && (Math.abs(dimensions.width-asset.width)>.15 || Math.abs(dimensions.depth-asset.depth)>.15) &&
        <button type="button" disabled={disabled} className={`${button} mt-2 w-full`} onClick={()=>{
          const result=onReshape(rectangleAt(dimensions.center,asset.width,asset.depth,dimensions.degrees));
          setReshapeRejected(result===false);
        }}>Fit footprint to building</button>}
      <label className="mt-2 block text-xs font-semibold text-slate-800">Rotation (°)<input aria-label="Rotation (degrees)" type="number" step="1" value={degrees} onChange={e=>setDegrees(e.target.value)} className="ml-2 min-h-11 w-20 rounded border border-slate-400 bg-white px-2 text-base text-slate-900" /></label>
      <p className="my-3 text-xs text-slate-600">{fit || programEditor ? 'Rotation keeps your saved dimensions.' : parkParcel ? 'The equipment stays at its original size.' : fixedFixture ? 'The model and its plot keep their fixed size. Move or rotate it to fit, or choose a smaller model.' : asset.reshapeDescription}</p>
      {reshapeRejected && <p role="alert" className="mb-2 text-xs font-semibold text-red-700">Shape not saved. The existing plot is unchanged; check the placement message, then move the plot or try another size or angle.</p>}
      {!dimensionsValid && <p role="alert" className="mb-2 text-xs text-red-700">Use a width of {asset.minWidth}–{maxWidth} m and depth of {asset.minDepth}–{maxDepth} m.</p>}
      {flexibleProblem && <p role="alert" className="mb-2 text-xs text-red-700">{flexibleProblem}</p>}
      <button disabled={disabled||!valid} className={`${button} w-full !bg-[#c9ff3d]`}>{disabled?'Saving…':fit?'Apply rotation':'Apply shape'}</button>
    </form>
    <form aria-label="Move by distance" className="mt-3 rounded-lg border border-slate-300 bg-white p-2" onSubmit={event => {
      event.preventDefault();
      if (!moveValid) return;
      const result = onReshape(translateCoordinates(zone.coordinates, Number(moveEast), Number(moveNorth)), 'exact');
      setReshapeRejected(result === false);
    }}>
      <p className="text-xs font-semibold text-slate-800">Move by an exact distance</p>
      <p className="text-xs text-slate-600">Metres. Use negative numbers for west or south. Rotation stays {dimensions.degrees.toFixed(0)}°.</p>
      <div className="mt-1 grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold text-slate-800">East (m)<input aria-label="Move east (m)" type="number" step="0.1" min={-500} max={500} value={moveEast} onChange={e=>setMoveEast(e.target.value)} className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 text-base text-slate-900" /></label>
        <label className="text-xs font-semibold text-slate-800">North (m)<input aria-label="Move north (m)" type="number" step="0.1" min={-500} max={500} value={moveNorth} onChange={e=>setMoveNorth(e.target.value)} className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 text-base text-slate-900" /></label>
      </div>
      <button disabled={disabled || !moveValid} className={`${button} mt-2 w-full`}>Move</button>
    </form>
    <div className="mt-2 grid grid-cols-2 gap-2"><button className={button} disabled={disabled} onClick={()=>onDuplicate(asset.id,(fit||fitBuilding)?asset.width:Number(dimensions.width.toFixed(3)),(fit||fitBuilding)?asset.depth:Number(dimensions.depth.toFixed(3)),Number(dimensions.degrees.toFixed(3)))}>Place another</button><button className={button} disabled={disabled} onClick={onDelete}>Delete</button></div>
    {onTerrace && !fixedFixture && !hasNativePark(zone) && <button onClick={onTerrace} className={`${button} mt-2 w-full`}>Terrace & path</button>}
    <button onClick={onMore} className="mt-2 min-h-11 text-xs text-slate-700 underline">More settings</button>
    {!longPanel && planningInfo}
  </aside>;
}
