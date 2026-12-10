import { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { CalgaryGuideDetails } from '@/features/calgaryCatalogue/CatalogueBrowser';
import { classifyCalgaryVariant, streetCardClassification } from '@/features/calgaryCatalogue/guide';
import { StreetCrossSection } from './StreetCrossSection';
import type { CatalogueAsset } from './assetRegistry';
import type { CanonicalChoice, CanonicalSelection } from './canonicalCatalogue';
import { pickerHeroImage } from './pickerHeroImages';
import { cataloguePresentationFor } from './cataloguePresentation';
import { catalogueSizeLabel, catalogueStyleIds, catalogueStyleLabel } from './catalogueFacets';
import catalogueQuantities from '@/data/catalogueBuildingQuantities.json';
import { lessonForChoice } from '@/features/catalogueLearning/teaching';
import { CatalogueTeachingDetails } from '@/features/catalogueLearning/CatalogueTeachingDetails';

type CatalogueBuildingQuantity = {
  variant_id: string;
  revision: string;
  gross_floor_area_m2?: number | null;
  dwellings?: number | null;
  estimated_gross_floor_area_m2?: number;
  estimated_dwellings_range?: readonly number[];
};

const buildingQuantities: readonly CatalogueBuildingQuantity[] = catalogueQuantities.records;
const quantityNumber = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 0 });

function formatDwellingRange([minimum, maximum]: readonly number[]) {
  const lower = quantityNumber.format(minimum);
  return minimum === maximum ? lower : `${lower}–${quantityNumber.format(maximum)}`;
}

function CatalogueThumbnail({ sources, label }: { sources: string[]; label: string }) {
  const [index, setIndex] = useState(0);
  return index < sources.length
    ? <img loading="lazy" src={sources[index]} alt="" onError={() => setIndex(value => value + 1)}
      className="aspect-video w-full bg-slate-100 object-contain" />
    : <span role="img" aria-label={`${label}: preview image unavailable`}
      className="flex aspect-video w-full items-center justify-center bg-slate-100 px-4 text-center text-sm text-slate-600">Preview image unavailable</span>;
}

export function CanonicalCatalogueCard({ choice, selected, activeStreetVariant, onPlacement, onDraw, initialVariantId }: {
  choice: CanonicalChoice; selected: string | null; activeStreetVariant?: string;
  initialVariantId?: string;
  onPlacement: (asset: CatalogueAsset) => void; onDraw: (selection: CanonicalSelection) => void;
}) {
  const { option, placements } = choice;
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const [variantId, setVariantId] = useState(initialVariantId ?? placements[0]?.model.variantId ?? option.variants?.[0]?.id ?? '');
  const variant = option.variants?.find(v => v.id === variantId);
  const placement = placements.find(a => a.model.variantId === variantId);
  const building = choice.domain === 'building' && placement?.kind === 'object' ? placement : undefined;
  const quantities = building && buildingQuantities.find(record =>
    record.variant_id === building.model.variantId && record.revision === building.model.revision);
  const authoredGrossFloorArea = quantities?.gross_floor_area_m2;
  const grossFloorArea = authoredGrossFloorArea ?? quantities?.estimated_gross_floor_area_m2;
  const dwellings = quantities?.dwellings;
  const dwellingRange = quantities?.estimated_dwellings_range;
  const referenceLotArea = building && (building.referenceLotAreaM2 ?? building.width * building.depth);
  const variantGuide = classifyCalgaryVariant(option.id, variantId);
  const guide = placement?.calgaryGuide ?? variantGuide ?? option.calgaryGuide;
  const streetClass = choice.domain === 'street_pathway' && streetCardClassification(option.id, guide?.groupId);
  const thumbnail = pickerHeroImage(placement?.id,
    (choice.groupedVariants ? variant?.thumbnailUrl || placement?.thumbnail : undefined)
      || option.photoUrl || option.catalogCardImageUrl || variant?.thumbnailUrl || placement?.thumbnail || '');
  const presentation = cataloguePresentationFor(placement?.id);
  const lesson=lessonForChoice(choice,variantId);
  const styles=catalogueStyleIds(choice,variantId);
  const label = choice.groupedVariants ? option.label : presentation?.label ?? placement?.label ?? option.label;
  const placementAction = placement?.kind === 'street' ? 'Choose & draw route'
    : placement?.kind === 'object' && placement.properties.pick_place_flexible_park ? 'Choose & draw park'
    : choice.domain === 'street_pathway' ? 'Place fixed review segment' : 'Choose & place';
  const imageSources = [...new Set([thumbnail, option.photoUrl, variant?.thumbnailUrl].filter((url): url is string => Boolean(url)))];
  return <article className="overflow-hidden rounded-xl border border-slate-300 bg-white">
    <button type="button" aria-label={`${label} · ${placementAction}`} title={placementAction}
      aria-describedby={streetClass ? `${detailsId}-street-class` : undefined}
      aria-pressed={placement ? (placement.kind === 'street' ? activeStreetVariant === variantId : selected === placement.id) : false}
      onClick={() => placement ? onPlacement(placement) : onDraw({ choice, variant })}
      className="group w-full text-left hover:bg-lime-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px]">
      <CatalogueThumbnail key={JSON.stringify(imageSources)} sources={imageSources} label={label} />
      <span className="block p-3">
        <span className="block text-sm font-bold">{label}</span>
        {streetClass && <span id={`${detailsId}-street-class`} className="mt-1 block text-[11px] font-medium text-slate-600"
          title="Functional group and comparable Calgary Transportation Plan street type">{streetClass}</span>}
        {choice.domain==='building' && <span className="mt-1 block text-[11px] font-medium text-slate-600">{lesson && lesson.status!=='classified' ? 'Style to be confirmed' : styles.map(id=>catalogueStyleLabel(id)).join(' · ') || 'Style not catalogued'}</span>}
      </span>
    </button>
    <button type="button" aria-expanded={expanded} aria-controls={expanded ? detailsId : undefined}
      aria-label={`${expanded ? 'Collapse' : 'Expand'} details for ${label}`} onClick={() => setExpanded(value => !value)}
      className="flex min-h-11 w-full items-center justify-between gap-2 border-t border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-lime-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px]">
      {expanded ? 'Less information' : 'Expand details'}
      {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
    </button>
    {expanded && <div id={detailsId} className="space-y-2 border-t border-slate-200 bg-slate-50 px-3 py-3">
      <p className="text-sm text-slate-700">{presentation?.description ?? placement?.description ?? variant?.description ?? option.description}</p>
      <p className="text-xs font-medium text-slate-700">{placement?.kind === 'object' && placement.properties.pick_place_flexible_park ? 'Flexible 3D · draw your outline' : placement ? 'Detailed 3D' : choice.domain === 'building' ? 'Design massing · detailed model depends on size and availability' : 'Design reference · layout depends on available 3D support'}</p>
      <p className="text-[11px] text-slate-600">{catalogueSizeLabel(placement)}</p>
      {building && <dl className="space-y-1 text-xs text-slate-700">
        <div>
          <dt className="font-semibold">{grossFloorArea != null && authoredGrossFloorArea == null ? 'Estimated gross floor area' : 'Gross floor area'}</dt>
          <dd>{grossFloorArea != null
            ? `${quantityNumber.format(grossFloorArea)} m² · ${quantityNumber.format(grossFloorArea * 10.7639104167)} ft²`
            : 'Pending'}</dd>
        </div>
        <div>
          <dt className="font-semibold">{dwellings != null ? 'Modelled dwellings' : dwellingRange ? 'Estimated dwellings' : 'Dwellings'}</dt>
          <dd>{dwellings != null ? quantityNumber.format(dwellings) : dwellingRange ? formatDwellingRange(dwellingRange) : 'Pending'}</dd>
        </div>
        <div>
          <dt className="font-semibold">Estimated FAR on reference lot</dt>
          <dd>{grossFloorArea == null ? 'Floor area pending'
            : referenceLotArea && referenceLotArea > 0 && Number.isFinite(referenceLotArea)
              ? `${(grossFloorArea / referenceLotArea).toFixed(2)} on ${quantityNumber.format(referenceLotArea)} m²`
              : 'Reference lot area pending'}</dd>
        </div>
      </dl>}
      {building && (quantities?.estimated_gross_floor_area_m2 != null || (dwellingRange && dwellingRange[1] > 0)) &&
        <p className="text-[11px] text-slate-600">Concept estimates approximate enclosed floor area and use typical dwelling sizes.</p>}
      <CatalogueTeachingDetails choice={choice} variantId={variantId} />
      {choice.domain === 'building' && !lesson && <p className="text-[11px] text-slate-600">{styles.map(id => catalogueStyleLabel(id)).join(' · ') || 'Style not catalogued'}</p>}
      {Boolean(option.variants?.length) && <label className="block text-xs font-medium">Design variant
        <select aria-label={`Variant for ${label}`} value={variantId} onChange={event => setVariantId(event.target.value)}
          className="mt-1 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-2 text-sm text-slate-900">
          {placements.filter(a => !option.variants?.some(v => v.id === a.model.variantId)).map(a => <option key={a.model.variantId} value={a.model.variantId}>{cataloguePresentationFor(a.id)?.label ?? a.label}</option>)}
          {option.variants?.map(v => <option key={v.id} value={v.id}>{cataloguePresentationFor(placements.find(a => a.model.variantId === v.id)?.id)?.label ?? v.label}</option>)}
        </select>
      </label>}
      {placement?.kind === 'street' && <StreetCrossSection asset={placement} />}
      {guide && <CalgaryGuideDetails classification={guide} />}
      <button type="button" onClick={() => placement ? onPlacement(placement) : onDraw({choice, variant})}
        className="min-h-11 w-full rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-3 text-sm font-bold text-slate-950 hover:bg-lime-200">
        {placementAction}
      </button>
    </div>}
  </article>;
}
