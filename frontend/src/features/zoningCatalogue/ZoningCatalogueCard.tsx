import { draftDistrictInfo, DRAFT_ZONING_SOURCE } from '@/features/referenceLayers/draftZoning';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Building2, ExternalLink, Trees, X } from 'lucide-react';
import { CANONICAL_CHOICES } from '@/features/pickPlace/canonicalCatalogue';
import type { PlaceAsset } from '@/features/pickPlace/assetRegistry';
import { matchCatalogue, rulesForZone, RULES_REVIEWED_AT } from './matching';
import type { CatalogueMatch, DistrictRule, ZoneInspection } from './types';
import builtForm from './districtBuiltForm.json';

export const ZONING_CATALOGUE_BUILDINGS = [...new Map(CANONICAL_CHOICES.filter(c => c.domain === 'building')
  .flatMap(c => c.placements).filter((a): a is PlaceAsset => a.kind === 'object' && a.zoneType === 'building')
  .map(a => [a.model.variantId, a])).values()];
export const ZONING_CATALOGUE_PARKS = [...new Map(CANONICAL_CHOICES.filter(c => c.domain === 'park_plaza')
  .flatMap(c => c.placements).filter((a): a is PlaceAsset => a.kind === 'object' && a.zoneType === 'green_space')
  .map(a => [a.id, a])).values()];

export function CatalogueMatches({ zone }: { zone: ZoneInspection }) {
  const [category, setCategory] = useState<'buildings' | 'parks'>(() =>
    ['S-SPR', 'S-R', 'S-UN'].includes(zone.district?.designation ?? '') ? 'parks' : 'buildings');
  const parks = category === 'parks';
  const matches = useMemo(() => matchCatalogue(parks ? ZONING_CATALOGUE_PARKS : ZONING_CATALOGUE_BUILDINGS, zone), [parks, zone]);
  const district = rulesForZone(zone);
  if (zone.district?.bylaw === 'draft-2025') return <div className="space-y-2 text-sm leading-relaxed">
    <p>{draftDistrictInfo(zone.district.designation)?.summary}</p>
    <p>May 2025 discussion draft. Current-bylaw catalogue checks do not apply to this draft zone.</p>
    <a className="underline" href={draftDistrictInfo(zone.district.designation)?.source??DRAFT_ZONING_SOURCE} target="_blank" rel="noreferrer">Read draft zone purpose and rules</a>
  </div>;
  if (!district) return <p className="text-sm leading-relaxed">{zone.custom
    ? 'This is a custom zone. Choose a Calgary district to compare catalogue uses and heights.'
    : 'This designation needs a specific bylaw review. Direct Control districts have their own rules.'}</p>;
  const { rule } = district;
  const limit = rule.height.mode === 'mapped' ? district.height ?? rule.height.metres : rule.height.metres;
  return <div className="space-y-4 text-sm leading-relaxed">
    <div role="group" aria-label="Catalogue category" className="flex gap-2">
      {(['buildings', 'parks'] as const).map(value => <button key={value} type="button" aria-pressed={category === value}
        onClick={() => setCategory(value)} className={`min-h-11 flex-1 rounded-xl border px-3 text-xs font-semibold ${category === value ? 'border-[#37594b] bg-[#37594b] text-white' : 'border-stone-300 bg-white hover:bg-stone-100'}`}>
        {value === 'parks' ? `Parks (${ZONING_CATALOGUE_PARKS.length})` : `Buildings (${ZONING_CATALOGUE_BUILDINGS.length})`}
      </button>)}
    </div>
    <div className="rounded-xl bg-[#edf2ec] px-3 py-2 text-xs">
      <p className="font-semibold">{parks ? 'Park land uses' : limit !== undefined ? `${limit} m reference height` : rule.height.mode === 'unlimited' ? 'No district-wide height maximum' : 'Height needs a site-specific check'} · {matches.length} {parks ? 'layouts' : 'models'}</p>
      <p className="mt-1">{parks ? 'Land use only. Buildings, shelters and elevated structures need separate height and site checks.' : 'Use + height candidates at catalogue size. Site rules still apply.'}</p>
      <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-2">What this check covers</summary>
        <p>{parks ? 'New park programs only. Setbacks, access, facilities and operating conditions still need a site check. Tree height is not building height. A designed meadow or wetland does not automatically qualify as Natural Area.' : 'New buildings only. Setbacks, density, floor area, access and bylaw height measurement still need a site check.'}</p>
        {!parks && <p className="mt-2">{rule.height.note}</p>}
        {rule.note && <p className="mt-2">{rule.note}</p>}
      </details>
    </div>
    {(['permitted', 'discretionary'] as const).map(status => {
      const rows = matches.filter(m => m.status === status);
      return <section key={status} aria-label={`${status === 'permitted' ? 'Permitted' : 'Discretionary'} use candidates`}>
        <h3 className="font-bold">{status === 'permitted' ? 'Permitted' : 'Discretionary'} use candidates <span className="font-normal text-stone-500">({rows.length})</span></h3>
        {rows.length > 0 && <p className="mb-2 mt-1 text-xs text-stone-600">{status === 'permitted' ? 'Listed permitted use, subject to all applicable rules.' : 'Listed discretionary use; a development application requires assessment.'}</p>}
        {rows.length ? <ul className="space-y-2">{rows.map(row => <MatchRow key={row.asset.id} row={row} source={rule.source} />)}</ul>
          : <p className="mt-1 text-xs text-stone-600">No confirmed candidates in this catalogue.</p>}
      </section>;
    })}
    {(['review', 'outside'] as const).map(status => {
      const rows = matches.filter(m => m.status === status);
      return rows.length ? <details key={status} className="rounded-xl border border-stone-200 bg-white">
        <summary className="min-h-11 cursor-pointer p-3 text-xs font-semibold">{status === 'review' ? 'More information needed' : 'Outside this screening'} ({rows.length})</summary>
        <ul className="space-y-2 px-3 pb-3">{rows.map(row => <MatchRow key={row.asset.id} row={row} source={rule.source} />)}</ul>
      </details> : null;
    })}
    <p className="text-xs text-stone-600">{parks ? 'A park can appear in several districts. Adding a café, sports facility or performance venue can change its required uses.' : 'A building can appear in several districts. Uses here follow the stated teaching program; changing its occupancy or size requires a new check.'}</p>
    <a href={rule.source} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 text-xs font-semibold text-[#37594b] underline">Read {district.code} bylaw rules <ExternalLink size={13} aria-hidden /></a>
    <p className="text-[10px] text-stone-500">Bylaw snapshot reviewed {RULES_REVIEWED_AT} · {matches.length} current catalogue models · Use sources are linked on each result.</p>
  </div>;
}

interface BuiltFormRule { topic: string; rule: string; section: string; value?: number; unit?: string }
export const BUILT_FORM_REVIEWED_AT = builtForm.reviewedAt;
/** S7: cited setback, coverage and density rules for the most-used districts. Others return none. */
export function builtFormRules(code: string): BuiltFormRule[] {
  return (builtForm.districts as Record<string, BuiltFormRule[]>)[code] ?? [];
}

/** S7: what the district allows, shown before any catalogue matching. */
export function heightSummary(rule: DistrictRule, mappedHeight?: number): string {
  const h = rule.height;
  switch (h.mode) {
    case 'fixed': return h.metres !== undefined ? `${h.metres} m maximum` : 'Maximum set in the bylaw';
    case 'mapped': return mappedHeight !== undefined ? `${mappedHeight} m (from this area's map designation)` : h.metres !== undefined ? `${h.metres} m` : 'Set by the height (h) number on the land use map';
    case 'contextual': return h.metres !== undefined ? `${h.metres} m${h.upperMetres !== undefined ? `, or contextual up to ${h.upperMetres} m` : ''}` : 'Depends on neighbouring buildings';
    case 'parcel': return 'Depends on the parcel';
    case 'unlimited': return 'No district-wide maximum';
    default: return 'Needs a site-specific check';
  }
}

export function DistrictRules({ zone, onShowCatalogue }: { zone: ZoneInspection; onShowCatalogue: () => void }) {
  const district = rulesForZone(zone);
  if (!district?.rule) return null;
  const { rule } = district;
  // First section number only: "583(1)–(3)" and "1170, 1171" both link to their first section.
  const section = (value: string) => `${rule.source}#section${value.match(/^[\d.]+/)?.[0] ?? value}`;
  const uses = (category: 'permitted' | 'discretionary') => [...new Map(rule.rules.filter(item => item.category === category)
    .map(item => [item.use, item])).values()];
  return <div className="space-y-4 text-sm leading-relaxed">
    <section aria-label="District height">
      <h3 className="font-bold">Height</h3>
      <p><a className="underline underline-offset-2" href={section(rule.height.section)} target="_blank" rel="noreferrer">{heightSummary(rule, district.height)} · s.{rule.height.section}</a></p>
      {rule.height.note && <p className="text-xs text-stone-600">{rule.height.note}</p>}
    </section>
    {(['permitted', 'discretionary'] as const).map(category => {
      const rows = uses(category);
      return <section key={category} aria-label={`${category === 'permitted' ? 'Permitted' : 'Discretionary'} uses`}>
        <h3 className="font-bold">{category === 'permitted' ? 'Permitted uses' : 'Discretionary uses'} <span className="font-normal text-stone-500">({rows.length})</span></h3>
        <p className="text-xs text-stone-600">{category === 'permitted' ? 'Allowed if the development meets all rules.' : 'Possible, but the City decides on each application.'}</p>
        {rows.length ? <ul className="mt-1 space-y-1">{rows.map(row => <li key={row.use}>
          <a className="underline underline-offset-2" href={section(row.section)} target="_blank" rel="noreferrer">{row.use} · s.{row.section}</a>
          {row.review && <p className="text-[11px] text-amber-900">{row.review}</p>}
        </li>)}</ul> : <p className="mt-1 text-xs text-stone-600">None in the reviewed list.</p>}
      </section>;
    })}
    <p className="text-xs text-stone-600">These are the uses reviewed for CityPrompt's catalogue (snapshot {RULES_REVIEWED_AT}). The bylaw lists more uses for this district.</p>
    <section aria-label="Built form rules">
      <h3 className="font-bold">Setbacks, coverage and floor area</h3>
      {builtFormRules(district.code).length ? <>
        <dl className="mt-1 space-y-1.5">{builtFormRules(district.code).map(rule => <div key={`${rule.topic}-${rule.section}`}>
          <dt className="font-semibold">{rule.topic}</dt>
          <dd>{rule.rule} <a className="underline underline-offset-2" href={section(rule.section)} target="_blank" rel="noreferrer">s.{rule.section}</a></dd>
        </div>)}</dl>
        <p className="mt-1 text-xs text-stone-600">Read from the online bylaw on {BUILT_FORM_REVIEWED_AT}. The district-wide rule only: map modifiers, exceptions and relaxations can change it.</p>
      </> : <p className="text-xs text-stone-600">Not checked here yet. See the bylaw for built form rules.</p>}
    </section>
    <a href={rule.source} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 text-xs font-semibold text-[#37594b] underline">Open {district.code} in Land Use Bylaw 1P2007 <ExternalLink size={13} aria-hidden /></a>
    <button type="button" onClick={onShowCatalogue} className="min-h-11 w-full rounded-xl border border-[#151515] bg-[#c9ff3d] px-3 text-sm font-semibold">Which catalogue buildings and parks fit?</button>
  </div>;
}

function CardBody({ zone }: { zone: ZoneInspection }) {
  const [catalogue, setCatalogue] = useState(false);
  const hasRules = Boolean(rulesForZone(zone)?.rule) && zone.district?.bylaw !== 'draft-2025';
  if (!hasRules || catalogue) return <>
    {hasRules && <button type="button" onClick={() => setCatalogue(false)} className="mb-3 min-h-11 text-xs font-semibold underline">← District rules</button>}
    <CatalogueMatches zone={zone} />
  </>;
  return <DistrictRules zone={zone} onShowCatalogue={() => setCatalogue(true)} />;
}

function MatchRow({ row, source }: { row: CatalogueMatch; source: string }) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const park = row.asset.zoneType === 'green_space';
  const PreviewIcon = park ? Trees : Building2;
  return <li className="rounded-xl border border-stone-200 bg-white p-3">
    <div className="flex items-start gap-3">
      {failedImage === row.asset.thumbnail ? <span aria-label="Preview unavailable" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-400"><PreviewIcon size={25} aria-hidden /></span>
        : <img src={row.asset.thumbnail} alt="" loading="lazy" onError={() => setFailedImage(row.asset.thumbnail)} className="h-16 w-16 shrink-0 rounded-lg bg-stone-100 object-cover" />}
      <div className="min-w-0"><h4 className="text-xs font-bold leading-snug">{row.asset.label}</h4>
        <p className="mt-1 text-[11px] text-stone-600">{park ? 'Land use only · structures need a site check' : <>{row.height === undefined ? 'Height unverified' : `${row.height.toFixed(1)} m model height`}{row.limit !== undefined ? ` · ${row.limit} m limit` : ''}</>}</p>
        {row.program && row.program.components.length > 0 && <p className="mt-1 text-[11px] text-stone-600">Intended uses: {row.program.components.map(alternatives => alternatives.join(' / ')).join(' + ')}</p>}
        {row.uses.map(use => <p key={`${use.use}:${use.section}`} className="mt-1 text-[11px]"><a className="underline underline-offset-2" href={`${source}#section${use.section.split('(')[0]}`} target="_blank" rel="noreferrer">{use.use} · s.{use.section}</a></p>)}
      </div>
    </div>
    {row.program && <p className="mt-2 text-[11px] text-stone-600">{row.program.assumption}</p>}
    {row.program?.conditions?.map(condition => <p key={condition} className="mt-2 text-[11px] text-stone-700"><strong>Program condition:</strong> {condition}</p>)}
    {row.program?.classification && <details className="mt-1 text-[11px] text-stone-600">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-2">{row.program.classification.basis === 'teaching' ? 'Classroom program · basis' : 'Model evidence · basis'}</summary>
      <p>{row.program.classification.evidence}</p>
    </details>}
    {row.uses.map(use => <a key={`definition:${use.use}`} className="mt-1 flex min-h-11 items-center text-[11px] text-[#37594b] underline" href={`https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html?part=4&div=2&alpha=${use.use[0]}#section${use.definition}`} target="_blank" rel="noreferrer">What “{use.use}” means · s.{use.definition}</a>)}
    {row.reasons.map(reason => <p key={reason} className="mt-2 text-[11px] text-amber-900">{reason}</p>)}
  </li>;
}

export function ZoningCatalogueCard({ zone, onClose }: { zone: ZoneInspection | null; onClose: () => void }) {
  const heading = useId();
  const card = useRef<HTMLElement>(null);
  const key = zone ? `${zone.layerId ?? 'city'}:${zone.id}` : null;
  useEffect(() => { if (key) card.current?.focus({ preventScroll: true }); }, [key]);
  if (!zone) return null;
  return <section ref={card} role="region" aria-labelledby={heading} tabIndex={-1}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}
    className="absolute bottom-16 right-3 z-40 max-h-[72vh] w-[min(26rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl border border-[#151515]/25 bg-[#fffdf6] text-[#151515] shadow-2xl focus:outline-none sm:bottom-20 sm:right-4">
    <header className="sticky top-0 z-10 flex items-start gap-3 border-b border-stone-200 bg-[#fffdf6] p-4">
      <span aria-hidden className="mt-1 h-5 w-5 shrink-0 rounded border border-black/20" style={{ backgroundColor: zone.color ?? '#fff7da' }} />
      <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-widest text-stone-600">{zone.source}</p><h2 id={heading} className="mt-1 text-lg font-bold">{zone.district?.designation ?? zone.label}</h2><p className="text-xs text-stone-600">{zone.district?.description ?? 'District rules'}</p></div>
      <button type="button" aria-label="Close zoning catalogue" onClick={onClose} className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-stone-100"><X size={18} aria-hidden /></button>
    </header>
    <div className="p-4"><CardBody key={key} zone={zone} /></div>
  </section>;
}
