import { useAuthStore } from '@/store';
import { isSpecialistStreet } from '@/components/viewer/globe/specialistStreetProgram';
import { localStreetChoices, localStreetTrials } from './LocalStreetTrials';
import { customStreetPresets } from './customStreetPresets';
import { CUSTOM_STREET_ID, type CustomSection } from './customStreetSection';
import { modularBridgeProgramFor } from '@/components/viewer/globe/modularBridgeProgram';
import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, Building2, Trees, Route, ParkingSquare, Upload } from 'lucide-react';
import { ImportGlbDialog } from './ImportGlbDialog';
import type { PlaceAssetId } from './catalogue';
import { STREET_ASSETS, PARKADE_BUILDING_ASSETS, PARKADE_TRIAL_ASSETS, type StreetAsset } from './assetRegistry';
import { CANONICAL_CHOICES, CLASSROOM_CHOICES, UNAVAILABLE_CATALOGUE_ENTRIES, filterCanonicalChoices, preferredCatalogueVariant, isBridgeChoice, type CanonicalSelection } from './canonicalCatalogue';
import { availablePickerCategories, pickerCategory } from './pickerCategories';
import { CanonicalCatalogueCard } from './CanonicalCatalogueCard';
import { StudioDialog } from '@/features/projects/StudioControls';
import { UserGeneratedBuildings } from './UserGeneratedBuildings';
import type { UserGeneratedBuilding } from '@/services/api';
import { CALGARY_GROUPS } from '@/features/calgaryCatalogue/guide';
import { CatalogueCategoryTiles } from './CatalogueCategoryTiles';
import { CatalogueFacetControls } from './CatalogueFacetControls';
import { choiceMatchesFacets, type CatalogueFacets } from './catalogueFacets';

const DesignCreator = lazy(() => import('../designCreator/DesignCreator').then(module=>({default:module.DesignCreator})));
const ArchitectureGenerator = lazy(() => import('../designCreator/ArchitectureGenerator'));
const ArchitectureStatus = lazy(() => import('../designCreator/ArchitectureStatus').then(m=>({default:m.ArchitectureStatus})));
const CustomSectionEditor = lazy(() => import('./CustomSectionEditor').then(module => ({ default: module.CustomSectionEditor })));

const sections = [
  { id: 'building', label: 'Buildings', icon: Building2 },
  { id: 'park_plaza', label: 'Parks', icon: Trees },
  { id: 'street_pathway', label: 'Streets', icon: Route },
] as const;
const classroomCount = (domain: typeof sections[number]['id']) => CLASSROOM_CHOICES.filter(choice => choice.domain === domain).length;
const classroomSummary = `${CLASSROOM_CHOICES.length} exact choices: ${classroomCount('building')} buildings, ${classroomCount('park_plaza')} parks, ${classroomCount('street_pathway')} streets. App validation in progress; fixed review models have explicit limits.`;
type Section = typeof sections[number]['id'];
const filterStyle = 'min-h-11 min-w-0 rounded-lg border border-slate-400 bg-white px-3 text-sm text-slate-900';
const browseButtonStyle = 'min-h-11 rounded-full border border-slate-400 bg-white px-3 font-semibold hover:bg-lime-100 aria-pressed:border-slate-900 aria-pressed:bg-lime-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

export function PlacementPalette({ projectId, projectZones=[], onPickPark, onCustomStreet, projectSections = [], selected, onPick, onCancel, status, message, onRetry, canRefreshDetail, onPickStreet, activeStreetVariant, onBrowseChange, onPickCanonical, onPickGenerated, primaryAction, onDrawPark, onDrawParkingLot }: {
  projectId?: string;
  projectZones?: import('@/types').SiteZone[];
  onPickPark?: (design:import('../designCreator/design').ParkPlan)=>void;
  onCustomStreet?: (section: CustomSection) => void;
  projectSections?: CustomSection[];
  onDrawPark?: () => void;
  onDrawParkingLot?: () => void;
  primaryAction?: ReactNode;
  selected: PlaceAssetId | null; onPick: (id: PlaceAssetId) => void; onCancel: () => void;
  status: string; message: string; onRetry: () => void; canRefreshDetail?: boolean;
  onPickStreet?: (asset: StreetAsset) => void; activeStreetVariant?: string;
  onBrowseChange?: (open: boolean) => void;
  onPickCanonical: (selection: CanonicalSelection) => void;
  onPickGenerated?: (model: UserGeneratedBuilding) => void;
}) {
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [importOpen,setImportOpen] = useState(false);
  const [creatingPark, setCreatingPark] = useState(false);
  const [architectureOpen, setArchitectureOpen] = useState(false);
  const [watch, setWatch] = useState<{project:string;account?:string;id:string}>();
  const student=useAuthStore(state=>state.user?.id);
  const canGenerate=useAuthStore(state=>state.user?.role==='admin' || state.user?.role==='cofounder')
    && import.meta.env.VITE_ASTRA_BUILDING_GENERATOR==='1';
  const canCreatePark = import.meta.env.VITE_DESIGN_CREATOR === '1' && Boolean(projectId && onPickGenerated && onPickPark);
  const launchPark = () => { setOpen(false); setCreatingPark(true); onBrowseChange?.(true); };
  const launchGenerator = () => { setOpen(false); setArchitectureOpen(true); onBrowseChange?.(true); };
  const [expanded, setExpanded] = useState(false);
  const [categoryView, setCategoryView] = useState(true);
  const [browseMode,setBrowseMode] = useState<'use'|'style'|'planning'|'era'>('use');
  const [section, setSection] = useState<Section>('building');
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState('');
  const [purposeId, setPurposeId] = useState('');
  const [facets, setFacets] = useState<CatalogueFacets>({ styleId: '', sizeId: '', planningId:'', eraId:'' });
  const [limit, setLimit] = useState(12);
  const [collection, setCollection] = useState<'starter' | 'explore'>('starter');
  const [showFixedStreetSegments, setShowFixedStreetSegments] = useState(false);
  const close = useCallback(() => { setOpen(false); onBrowseChange?.(false); }, [onBrowseChange]);
  const clearFilters = () => { setGroupId(''); setPurposeId(''); setQuery(''); setFacets({styleId:'',sizeId:'',planningId:'',eraId:''}); setLimit(12); };
  const showCategories = () => { clearFilters(); setBrowseMode('use'); setCategoryView(true); };
  const chooseSection = (id: Section) => { setSection(id); showCategories(); };
  const choosePurpose = (id: string) => { clearFilters(); setBrowseMode('use'); setPurposeId(id); setCategoryView(false); };
  const browseTeaching = (mode:'style'|'planning'|'era') => { clearFilters(); setBrowseMode(mode); setCategoryView(false); };
  const localStreets = import.meta.env.DEV && section === 'street_pathway';
  const choices = localStreets ? localStreetChoices : collection === 'starter' ? CLASSROOM_CHOICES : CANONICAL_CHOICES;
  const groups = availablePickerCategories(section, choices);
  const matchingAssets = useMemo(() => filterCanonicalChoices(section, query, purposeId, choices)
    .filter(choice => (!groupId || pickerCategory(choice) === groupId) && choiceMatchesFacets(choice, facets)), [section, query, purposeId, choices, groupId, facets]);
  const fixedStreetCount = section === 'street_pathway'
    ? matchingAssets.filter(choice => choice.placements[0]?.kind !== 'street' && !isBridgeChoice(choice)).length : 0;
  const assets = section === 'street_pathway' && !showFixedStreetSegments
    ? matchingAssets.filter(choice => choice.placements[0]?.kind === 'street' || isBridgeChoice(choice)) : matchingAssets;
  const visibleSections = sections.filter(item => onPickStreet || item.id !== 'street_pathway');
  const activeStreet = STREET_ASSETS.find(asset => asset.model.variantId === activeStreetVariant)
    ?? (import.meta.env.DEV && activeStreetVariant ? localStreetTrials.find(asset => asset.model.variantId === activeStreetVariant) : undefined);
  const activeBridge=modularBridgeProgramFor(activeStreet?.model.variantId);
  const userGenerated = section === 'building' && groupId === 'user-generated' && Boolean(onPickGenerated);
  return <section aria-label="Place 3D objects" className="space-y-2">
    <p className="text-sm font-bold text-slate-900">Add to your community</p>
    <div className="grid grid-cols-3 gap-1">
      {visibleSections.map(({ id, label, icon: Icon }) => <button key={id} aria-haspopup="dialog"
        data-tour={id === 'street_pathway' ? 'tool-streetsPaths' : id === 'building' ? 'place-infill_home' : 'place-neighbourhood_park'}
        onClick={() => { chooseSection(id); setOpen(true); onBrowseChange?.(true); }}
        className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg border-2 border-slate-900 bg-white text-xs font-bold text-slate-900 hover:bg-lime-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        <Icon size={22} />{label}
      </button>)}
    </div>
    {canGenerate && projectId && onPickGenerated && <button type="button" aria-haspopup="dialog"
      onClick={launchGenerator}
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-2 text-sm font-extrabold text-slate-950 shadow-[2px_2px_0_0_#151515] hover:bg-lime-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
      <Building2 size={20} aria-hidden="true"/>Generate Building
    </button>}
    {projectId && onPickGenerated && <div className={canCreatePark ? 'grid grid-cols-2 gap-1' : ''}>
      {canCreatePark && <button type="button" aria-haspopup="dialog" onClick={launchPark}
        className="min-h-12 rounded-lg border-2 border-slate-900 bg-white px-1 text-xs font-bold text-slate-900 hover:bg-lime-100">Create park</button>}
      <button type="button" aria-haspopup="dialog"
        onClick={() => { setImportOpen(true); onBrowseChange?.(true); }}
        className="flex min-h-12 w-full items-center justify-center gap-1 rounded-lg border-2 border-slate-900 bg-white px-1 text-xs font-bold text-slate-900 hover:bg-lime-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        <Upload size={16} className="shrink-0" aria-hidden="true"/>Import building
      </button>
    </div>}
    {creatingPark && projectId && onPickGenerated && onPickPark && <Suspense fallback={<p role="status">Opening creator…</p>}>
      <DesignCreator kind="park" projectId={projectId} zones={projectZones}
        onDrawPark={onDrawPark ? () => { setCreatingPark(false); close(); onDrawPark(); } : undefined}
        onClose={() => { setCreatingPark(false); close(); }}
        onBuilding={model => { setCreatingPark(false); close(); onPickGenerated(model); }}
        onPark={park => { setCreatingPark(false); close(); onPickPark(park); }}/>
    </Suspense>}
    {primaryAction}
    {importOpen && projectId && onPickGenerated && <ImportGlbDialog projectId={projectId}
      onClose={() => { setImportOpen(false); onBrowseChange?.(false); }}
      onImported={model => { setImportOpen(false); onBrowseChange?.(false); onPickGenerated(model); }}/>}
    {activeStreetVariant === CUSTOM_STREET_ID && <p role="status" className="text-sm font-medium">Draw route points, then press Enter to finish.</p>}
    {activeStreet && <p className="rounded-lg border border-lime-400 bg-lime-50 px-2 py-2 text-xs text-slate-900">
      <strong>{activeStreet.label} · {activeStreet.sectionWidth} m wide</strong><br />{activeBridge
        ? `Draw two endpoints. The bridge automatically fits a supported span (${Math.ceil(activeBridge.minLengthM)}–${Math.floor(activeBridge.maxLengthM)} m). Move the crosshair or pointer to preview it in 3D. Set the end, then tap Finish or press Enter.`
        : activeStreet.model.variantId === 'amsterdam_gracht_v1'
        ? 'Draw the canal to fit your site. Click route points to bend or extend it, then press Enter to finish. The banks stay 36 m wide; the arch stays its original size and fits on a straight stretch.'
        : 'Place the first point, then move to preview the street in 3D. Start near a site edge to snap an entrance, then draw inward. Enter finishes the route.'}
      {import.meta.env.DEV && !isSpecialistStreet(activeStreet.model.variantId) && <a
        className="mt-1 block underline" target="_blank" rel="noreferrer"
        href={'/four-way-trials.html?street=' + encodeURIComponent(activeStreet.model.variantId)}>Open intersection study</a>}
    </p>}
    {selected && <button onClick={onCancel} className="min-h-11 w-full rounded-lg border border-slate-500 bg-white text-sm text-slate-900">Cancel placement · Esc</button>}
    <div role="status" aria-live="polite" className={`rounded-lg px-2 py-1 text-xs ${status === 'error' ? 'bg-amber-50 text-amber-950' : 'bg-emerald-50 text-emerald-950'}`}>
      <p className="font-semibold">{status === 'updating' ? 'Updating 3D…' : status === 'error' ? '3D update needs attention' : status === 'ready' ? '3D saved' : '3D appears automatically'}</p>
      {message && <p className="mt-1">{message}</p>}
      {status === 'error' && <button onClick={onRetry} className="mt-1 min-h-11 underline">Retry 3D update</button>}
      {status === 'ready' && canRefreshDetail && <button onClick={onRetry} className="mt-1 min-h-11 underline">Refresh detailed models</button>}
    </div>
    {customOpen && onCustomStreet && (
      <Suspense fallback={<p role="status">Loading street editor…</p>}>
        <CustomSectionEditor projectId={projectId} presets={[...projectSections, ...customStreetPresets]}
          onClose={() => { setCustomOpen(false); setOpen(true); }}
          onApply={section => { setCustomOpen(false); close(); onCustomStreet(section); }} />
      </Suspense>
    )}
    {canGenerate && !architectureOpen && projectId && watch?.project===projectId && student===watch.account && <Suspense fallback={null}>
      <ArchitectureStatus projectId={projectId} id={watch.id} onOpen={launchGenerator}/>
    </Suspense>}
    {canGenerate && architectureOpen && projectId && onPickGenerated && <Suspense fallback={<p role="status">Opening generator…</p>}>
      <ArchitectureGenerator key={projectId} projectId={projectId}
        onWatch={id=>setWatch(id?{id,account:student,project:projectId}:undefined)}
        onClose={() => { setArchitectureOpen(false); close(); }}
        onPlace={model => { setArchitectureOpen(false); close(); onPickGenerated(model); }}/>
    </Suspense>}
    {open && <StudioDialog title="Community catalogue" onClose={close} layout="catalogue" expanded={expanded} onToggleExpand={() => setExpanded(value => !value)}>
      <div className="h-full min-h-0 space-y-3 overflow-y-auto overscroll-contain text-slate-900">
        <div className="shrink-0 space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold">Collection
            <select aria-label="Catalogue collection" value={collection} className={filterStyle}
              onChange={event => { setCollection(event.target.value as 'starter' | 'explore'); showCategories(); }}>
              <option value="starter">{localStreets ? 'Street catalogue (local trial)' : 'Approved & validation candidates'}</option>
            </select>
          </label>
          <p className="text-xs text-slate-600">{userGenerated ? 'Your private creations, separate from the reviewed catalogue.' : localStreets ? 'Choose a street, then draw its route on the project map.' : collection === 'starter'
            ? classroomSummary
            : 'Local validation catalogue.'}</p>
          {UNAVAILABLE_CATALOGUE_ENTRIES.length > 0 && <p role="status" className="text-xs text-amber-900">
            {UNAVAILABLE_CATALOGUE_ENTRIES.length} {UNAVAILABLE_CATALOGUE_ENTRIES.length === 1 ? 'design is' : 'designs are'} temporarily unavailable. You can still use the other designs.
          </p>}
          <nav aria-label="Catalogue sections" className="flex gap-2">
            {visibleSections.map(({ id, label, icon: Icon }) => <button key={id} aria-pressed={section === id} onClick={() => chooseSection(id)}
              className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border px-2 text-sm font-semibold ${section === id ? 'border-slate-900 bg-[#c9ff3d]' : 'border-slate-300 bg-white hover:bg-lime-50'}`}><Icon size={18} />{label}</button>)}
          </nav>
          {canCreatePark && section === 'park_plaza' && <button type="button" className={browseButtonStyle}
            onClick={launchPark}>Create park</button>}
          {section === 'street_pathway' && onCustomStreet && <button type="button" className={browseButtonStyle}
            onClick={() => { setOpen(false); setCustomOpen(true); }}>Custom cross-section</button>}
          {!userGenerated && <div role="group" aria-label="Ways to browse" className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold">Explore by</span>
            <button type="button" onClick={showCategories} aria-pressed={browseMode==='use'} className={browseButtonStyle}>Use</button>
            {section==='building' && <button type="button" aria-label="Browse by architectural style" aria-pressed={browseMode==='style'} onClick={()=>browseTeaching('style')} className={browseButtonStyle}>Architectural style</button>}
            <button type="button" aria-label="Browse by era" aria-pressed={browseMode==='era'} onClick={()=>browseTeaching('era')} className={browseButtonStyle}>Era</button>
            <button type="button" aria-label="Browse by planning idea" aria-pressed={browseMode==='planning'} onClick={()=>browseTeaching('planning')} className={browseButtonStyle}>Planning idea</button>
          </div>}
          <div className={categoryView ? 'grid gap-2' : 'grid gap-2 sm:grid-cols-2'}>
            <label className="sr-only" htmlFor="placement-search">Search objects or district code</label>
            <input id="placement-search" type="search" placeholder="Search names or district codes…" value={query} onChange={event => { setQuery(event.target.value); setCategoryView(false); setLimit(12); }} className={filterStyle} />
            <div className={categoryView ? 'hidden' : 'contents'}><label className="sr-only" htmlFor="placement-group">Object category</label>
            <select id="placement-group" value={groupId} onChange={event => { setGroupId(event.target.value); setCategoryView(false); setLimit(12); }} className={filterStyle}>
              <option value="">All {sections.find(item => item.id === section)?.label.toLowerCase()}</option>
              {groups.map(group => <option key={group.id} value={group.id}>{group.label}</option>)}
              {section === 'building' && onPickGenerated && <option value="user-generated">Your models</option>}
            </select></div>
          </div>
          {!categoryView && <div className="flex items-center gap-3"><button type="button" onClick={showCategories} className="flex min-h-11 items-center gap-2 rounded-full border-2 border-[#232323] bg-[#fff9ec] px-3 text-xs font-bold hover:bg-[#c9ff3d]"><ArrowLeft size={16} aria-hidden="true" />All categories</button><h3 className="text-lg font-extrabold">{userGenerated ? 'Your models' : CALGARY_GROUPS.find(group => group.id === purposeId)?.label ?? (query ? 'Search results' : `All ${sections.find(item => item.id === section)?.label.toLowerCase()}`)}</h3></div>}
          {!categoryView && !userGenerated && <>
            <CatalogueFacetControls domain={section} choices={choices} purposeId={purposeId} facets={facets}
              browseMode={browseMode}
              onPurpose={id => { setPurposeId(id); setLimit(12); }}
              onFacet={(key,id) => { setFacets(value => ({...value,[key]:id})); setLimit(12); }} />
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <p role="status">{assets.length} {assets.length === 1 ? 'choice' : 'choices'} · Choose a design, then place it or draw its outline.</p>
              {(query || groupId || purposeId || facets.styleId || facets.sizeId || facets.planningId || facets.eraId) && <button type="button" onClick={clearFilters} className="min-h-11 shrink-0 underline">Reset filters</button>}
            </div>
          </>}
          {!categoryView && section === 'street_pathway' && fixedStreetCount > 0 && <button type="button"
            aria-expanded={showFixedStreetSegments} onClick={() => setShowFixedStreetSegments(value => !value)}
            className="min-h-11 text-left text-xs font-semibold underline">
            {showFixedStreetSegments ? 'Hide' : 'Show'} {fixedStreetCount} fixed review segments (placement only)
          </button>}
        </div>
        <div key={`${section}:${categoryView ? 'categories' : purposeId || 'all'}`} aria-label="Available objects" className="p-1">
          {section === 'street_pathway' && <div className="mb-3 grid gap-2 sm:grid-cols-2">
          {PARKADE_BUILDING_ASSETS.length + PARKADE_TRIAL_ASSETS.length > 0 && <button type="button"
            aria-label="Browse parking structures" onClick={() => { setSection('building'); choosePurpose('parkades'); }}
            className="flex min-h-11 items-center gap-3 rounded-xl border-2 border-slate-900 bg-[#fff9ec] px-3 py-2 text-sm font-bold text-slate-950 hover:bg-lime-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
            <Building2 size={22} aria-hidden="true" />Parking structures <span className="ml-auto text-xs font-medium">Browse buildings →</span>
          </button>}
          {onDrawParkingLot && <button type="button" aria-label="Parking lots · Draw parking lot"
            onClick={() => { close(); onDrawParkingLot(); }}
            className="flex min-h-11 items-center gap-3 rounded-xl border-2 border-slate-900 bg-[#fff9ec] px-3 py-2 text-sm font-bold text-slate-950 hover:bg-lime-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
            <ParkingSquare size={22} aria-hidden="true" />Parking lots <span className="ml-auto text-xs font-medium">Draw outline →</span>
          </button>}
          </div>}
          {categoryView ? <CatalogueCategoryTiles domain={section} choices={choices} onChoose={choosePurpose}
            onBrowseAll={() => { clearFilters(); setCategoryView(false); }}
            onGenerated={section === 'building' && onPickGenerated ? () => { clearFilters(); setGroupId('user-generated'); setCategoryView(false); } : undefined} />
          : userGenerated && onPickGenerated ? <UserGeneratedBuildings query={query} onPick={model => { close(); onPickGenerated(model); }} /> : <>
          <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {assets.slice(0, limit).map(choice => <CanonicalCatalogueCard key={`${collection}:${choice.id}:${query}:${groupId}:${purposeId}:${facets.styleId}:${facets.sizeId}:${facets.planningId}:${facets.eraId}`} choice={choice}
              initialVariantId={preferredCatalogueVariant(choice, query, purposeId)}
              selected={selected} activeStreetVariant={activeStreetVariant}
              onPlacement={asset => { close(); if (asset.kind === 'street') onPickStreet?.(asset); else onPick(asset.id); }}
              onDraw={selection => { close(); onPickCanonical(selection); }} />)}
          </div>
          {!assets.length && <div className="p-4 text-sm">No available objects match.<button onClick={clearFilters} className="block min-h-11 underline">Clear filters</button></div>}
          {assets.length > limit && <button onClick={() => setLimit(value => value + 12)} className="mt-3 min-h-11 w-full rounded-lg border border-slate-400 font-semibold">Show more choices</button>}
          </>}
        </div>
      </div>
    </StudioDialog>}
  </section>;
}
