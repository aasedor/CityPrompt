import { lazy, Suspense, useState } from 'react';
import { presetForVariant } from './customStreetPresets';
import { readCustomSection, customStreetProperties } from './customStreetSection';
import { streetDesignUpdate } from './canonicalStreetPlacement';
import { isFixedNativeScene } from '@/features/pickPlace/fixedNativeScene';
import type { SiteZone, SiteZoneProperties } from '@/types';
import { StreetDesignControls } from './StreetDesignControls';
import { addStreetBend, streetAssetForZone, streetSectionWidth } from './streetPlacement';
import { StreetCrossSection } from './StreetCrossSection';
import { useCompactPlanningPanel } from './useCompactPlanningPanel';
import { StreetPlanningInformation } from './StreetPlanningInformation';
import { CalgaryGuideDetails } from '@/features/calgaryCatalogue/CatalogueBrowser';
import { nativeStreetPilot } from '@/components/viewer/globe/nativeStreetPilot';
import { BRT_VARIANT } from '@/components/viewer/globe/brtStreetProgram';
import { TRAM_VARIANT } from '@/components/viewer/globe/tramStreetProgram';
import { BrtStopControls } from './BrtStopControls';
import { StreetDuplicateControls } from './StreetDuplicateControls';
import { isSpecialistStreet, CANAL_VARIANT } from '@/components/viewer/globe/specialistStreetProgram';
import { isElevatedRail, hasElevatedStation } from '@/components/viewer/globe/elevatedRailProgram';
import { isSurfacePath } from './surfacePath';
import { modularBridgeProgramFor } from '@/components/viewer/globe/modularBridgeProgram';
import { roadBridgeSection } from '@/components/viewer/globe/roadBridgeAccess';
import { BridgeApproachControls } from './BridgeApproachControls';

const CustomSectionEditor = lazy(() => import('./CustomSectionEditor').then(module => ({ default: module.CustomSectionEditor })));

export function StreetRoutePanel({ zone, zones = [], disabled, onReshape, onClose, onDelete, onMore, onPublicConnection, connectionLeavesSite = false, onUpdateDesign, onSaveTraffic, onDuplicate }: {
  zone: SiteZone; zones?: SiteZone[]; disabled: boolean; onReshape: (coordinates: number[][]) => void;
  onClose: () => void; onDelete: () => void; onMore: () => void;
  onConnections?: () => void;
  onDuplicate?: (eastM: number, northM: number) => Promise<void>;
  onSaveTraffic?: (properties: SiteZoneProperties) => void;
  onPublicConnection?: (enabled: boolean) => void;
  connectionLeavesSite?: boolean;
  onUpdateDesign?: (data: { coordinates: number[][]; properties: SiteZoneProperties }) => void | boolean;
}) {
  const [editingSection, setEditingSection] = useState(false);
  const custom = readCustomSection(zone.properties);
  const editableSection = custom ?? presetForVariant(zone.properties?.road_selected_variant_id);
  const isBrt=[BRT_VARIANT,TRAM_VARIANT].includes(String(zone.properties?.road_selected_variant_id));
  const stationRail=hasElevatedStation(zone.properties?.road_selected_variant_id);
  const specialist=isSpecialistStreet(zone.properties?.road_selected_variant_id);
  const elevatedRail=isElevatedRail(zone.properties?.road_selected_variant_id);
  const modularBridge=modularBridgeProgramFor(zone.properties?.road_selected_variant_id);
  const sourceBridge=modularBridge?.adapter==='source-span-bridge-v1';
  const roadBridge = roadBridgeSection(zone.properties?.road_selected_variant_id);
  const bridgeIntro=roadBridge
    ? zone.properties?.bridge_ground_approaches === true
      ? 'Connect a street to the centre of either landing. Connect a pathway to either sidewalk. Bicycles can use the roadway.'
      : 'This saved span has elevated ends. Add bridge approaches to connect the roadway and sidewalks at both banks.'
    : sourceBridge
    ? `Draw two endpoints to set the bridge span. ${modularBridge.bridge.trafficKind==='rail'||modularBridge.bridge.trafficKind==='road'?'Elevated concept span; pedestrian walking access and automatic road/rail junctions are unsupported.':'The source-derived approaches stay with the bridge. Automatic road intersections are unsupported.'}`
    : 'Draw two endpoints to set the bridge span. The covered deck and compact stairs form one crossing; automatic road intersections and vehicle connections are unsupported.';
  const canal = zone.properties?.road_selected_variant_id === CANAL_VARIANT;
  const bend = modularBridge||isBrt||(specialist&&!canal)?null:addStreetBend(zone);
  const asset = streetAssetForZone(zone);
  const width = streetSectionWidth(zone);
  const program = nativeStreetPilot(String(zone.properties?.road_selected_variant_id))?.program;
  const button = 'min-h-11 rounded-lg border border-slate-700 bg-white px-3 text-sm font-semibold text-slate-900 disabled:opacity-40';
  const compact = useCompactPlanningPanel();
  const planningInfo = <StreetPlanningInformation zone={zone} disabled={disabled}
    onSave={onSaveTraffic ? ({ properties }) => onSaveTraffic(properties) : onUpdateDesign} />;
  return <aside aria-label="Reshape street" className="absolute bottom-4 inset-x-4 z-40 max-h-[42dvh] overflow-y-auto overscroll-contain rounded-xl border-2 border-slate-900 bg-[#fff9ec] p-3 shadow-xl sm:left-auto sm:w-72 sm:bottom-4 sm:top-28 sm:max-h-none">
    <div className="flex items-center justify-between"><h2 className="font-bold text-slate-900">{custom?.name ?? asset?.label ?? 'Street'}</h2><button className={button} aria-label="Close street settings" onClick={onClose}>×</button></div>
    {compact && planningInfo}
    <p className="my-3 text-sm text-slate-800">{modularBridge||isBrt||(specialist&&!canal)?'Drag a white endpoint to extend this straight corridor. Drag the street to move it.':'Drag a white route point to bend or extend the street. Drag the street to move it.'}</p>
    <p className="mb-3 text-xs text-slate-600">{isSurfacePath(zone)
      ? 'Paths can stand alone. Drag an end near a street to connect it, or move it away to disconnect. Hold Alt to skip snapping.'
      : modularBridge ? bridgeIntro : elevatedRail?stationRail?'Add a station at a chosen point along this straight route. Walk to either glass lift tower for step-free platform access, or use the stairs. The train is a static display; street crossings and rail junctions are unsupported.':'Walk along the landscaped paths below the tracks. The metro train is a static display. Keep other streets outside this corridor; rail junctions, stations and street crossings are not supported.':specialist?(zone.properties?.road_selected_variant_id===CANAL_VARIANT?'Draw or reshape the canal to fit your site. Connect paths at the outer bank edge. The arch keeps its size and fits on a straight stretch; leave a straight stretch for a crossing.':'The 84 m arch span stays rigid. The route includes a 100 m deck and gradual approaches; connect other roads at the ground-level ends.'): 'Bring an end close to another street to snap a junction. Leave room away from bends and street ends for both sidewalks. Road junctions stay connected as you edit. Hold Alt to skip endpoint snapping.'}</p>
    <p className="mb-3 text-xs text-slate-600">This section stays {width} m wide. {modularBridge ? 'Its two endpoints must stay within the supported span below.' : isSurfacePath(zone) ? 'Tight bends and switchbacks are supported.' : <>Keep route points at least {width} m apart.</>} Choose another street type for a different width.</p>
    {program && !canal && <p className="mb-3 text-xs text-slate-600">Keep the {roadBridge ? 'structural span' : 'complete route'} between {Math.ceil(program.minLengthM)} and {Math.floor(program.maxLengthM)} m on a prepared level site. {sourceBridge ? 'The structural span adapts within this range. Complete end structures and planted assemblies keep their sizes.' : modularBridge ? 'The bridge repeats its middle bays to fill the span. Width, height and compact end stairs stay fixed.' : 'The original structures and furniture retain their sizes as you extend it.'}</p>}
    {roadBridge && onUpdateDesign && <BridgeApproachControls key={zone.id + JSON.stringify([zone.properties?.bridge_deck_height_m, zone.properties?.bridge_approach_road_class, zone.properties?.bridge_bank_offsets_m])}
      zone={zone} zones={zones} disabled={disabled} onSave={onUpdateDesign} />}
    {editableSection && onUpdateDesign && <button className={button} disabled={disabled} onClick={() => setEditingSection(true)}>Edit cross-section</button>}
    {editableSection && editingSection && onUpdateDesign && (
      <Suspense fallback={<p role="status">Loading street editor…</p>}>
        <CustomSectionEditor projectId={zone.project_id} key={zone.id} editing initial={editableSection} route={zone.properties?.plan_centerline as number[][] | undefined}
          onClose={() => setEditingSection(false)} onApply={section => {
            const result = onUpdateDesign(streetDesignUpdate(zone, { sectionWidth: section.rightOfWay, properties: customStreetProperties(section) }));
            if (result !== false) setEditingSection(false);
          }} />
      </Suspense>
    )}
    {onUpdateDesign && !custom && <details className="my-2 rounded-lg border border-slate-300 bg-white p-2">
      <summary className="cursor-pointer py-1.5 text-xs font-semibold">Change street type</summary>
      <StreetDesignControls key={`${zone.id}:${zone.properties?.road_archetype_id}:${zone.properties?.road_selected_variant_id}`} zone={zone} disabled={disabled} onSave={onUpdateDesign} /></details>}
    {onUpdateDesign && (isBrt||stationRail) && <BrtStopControls zone={zone} disabled={disabled} onSave={onUpdateDesign}/>}
    {onPublicConnection && !elevatedRail && !modularBridge && <div className="mb-3 rounded-lg border border-slate-300 p-2 text-sm text-slate-800">
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={disabled || connectionLeavesSite}
        checked={zone.properties?.connect_to_public_road === true} onChange={event => onPublicConnection(event.target.checked)} />
        Connect to a public road</label>
      {zone.properties?.connect_to_public_road === true && <p className="text-xs">Drag one end to the existing road edge, up to 30 m outside your site. Check the map or an imported streets layer for its position. This draws a proposed connection.</p>}
      {zone.properties?.connect_to_public_road === true && zone.properties?.road_public_target && typeof zone.properties.road_public_target === 'object'
        ? <p className="mt-1 text-xs">Originally snapped to {String((zone.properties.road_public_target as Record<string, unknown>).label ?? 'a mapped street')}. The mapped edge is estimated; you can adjust the endpoint.</p> : null}
      {connectionLeavesSite && <p className="mt-2 text-xs">Move the end back inside your site to turn this off.</p>}
    </div>}
    {asset && <StreetCrossSection asset={asset} />}
    <div className="grid grid-cols-2 gap-2"><button className={button} disabled={disabled || !bend} onClick={()=>bend && onReshape(bend)}>Add bend point</button><button className={button} disabled={disabled} onClick={onDelete}>Delete street</button></div>
    {onDuplicate && !isFixedNativeScene(zone.properties) && <StreetDuplicateControls key={zone.id} disabled={disabled} width={width} onDuplicate={onDuplicate} />}
    {!bend && !isBrt && (!specialist || canal) && <p className="mt-2 text-xs text-slate-600">Extend a segment to {isSurfacePath(zone) ? .2 : 2 * width} m before adding another point.</p>}
    {!compact && planningInfo}
    {asset && <CalgaryGuideDetails classification={asset.calgaryGuide} />}
    <button className="mt-2 min-h-11 text-xs text-slate-700 underline" onClick={onMore}>More street types and settings</button>
  </aside>;
}
