import { ChevronDown, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CALGARY_DISTRICTS, CALGARY_DISTRICT_SOURCE } from '@/features/referenceLayers/calgaryBylaw';
import { CALGARY_BYLAW } from '@/features/referenceLayers/calgaryDistricts';
import { draftDistrictInfo, DRAFT_ZONING_SOURCE } from '@/features/referenceLayers/draftZoning';
import guideSnapshot from './districtGuides.json';
import checkedForm from './districtBuiltForm.json';
import directControlUrl from './directControlBylaws.json?url';
import { rulesForZone } from './matching';
import type { DistrictRule, UseRule, ZoneInspection } from './types';

type UseGroup = { section: string; condition?: string; uses: string[] };
type RuleSummary = { section: string; label: string; summary: string; source?: string };
type DistrictGuide = {
  reviewedAt?: string;
  purpose: string;
  purposeSection: string;
  part: number;
  permitted: UseGroup[];
  discretionary: UseGroup[];
  setbacks: RuleSummary[];
  limits: RuleSummary[];
  site: RuleSummary[];
};

const guides: Record<string, DistrictGuide | undefined> = guideSnapshot.districts;
const directControlIndex = 'https://www.calgary.ca/planning/land-use/direct-control-districts.html';
const directControlFiles = 'https://www.calgary.ca/content/dam/www/pda/pd/documents/direct-control-districts/';
const districtNames = new Map(CALGARY_DISTRICTS.map(district => [district.code, district.description]));

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer"
    className="inline-flex items-center gap-1 rounded text-xs font-semibold text-[#37594b] underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
    {children}<ExternalLink size={12} className="shrink-0" aria-hidden />
  </a>;
}

function SectionLink({ source, section }: { source: string; section: string }) {
  const anchor = section.match(/^[\d.]+/)?.[0] ?? section;
  return <SourceLink href={`${source}#section${anchor}`}>s.{section}</SourceLink>;
}

function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return <details className="group rounded-xl border border-stone-200 bg-white">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#37594b] [&::-webkit-details-marker]:hidden">
      {title}<ChevronDown size={17} className="shrink-0 text-stone-600 group-open:rotate-180" aria-hidden />
    </summary>
    <div className="space-y-3 border-t border-stone-200 px-3 py-3">{children}</div>
  </details>;
}

function UseList({ title, description, groups, source }: {
  title: string; description: string; groups: UseGroup[]; source: string;
}) {
  return <section aria-label={title} className="space-y-2">
    <h3 className="font-semibold">{title}</h3>
    <p className="text-xs leading-relaxed text-stone-600">{description}</p>
    {groups.map(group => <div key={`${group.section}:${group.condition ?? ''}`} className="rounded-lg bg-stone-50 px-3 py-2">
      {group.condition && <p className="mb-1 text-xs font-medium leading-relaxed text-stone-700">{group.condition}</p>}
      <ul className="list-disc space-y-0.5 pl-4 text-xs leading-relaxed">
        {group.uses.map(use => <li key={use}>{use}</li>)}
      </ul>
      <div className="mt-1"><SectionLink section={group.section} source={source} /></div>
    </div>)}
  </section>;
}

function RuleList({ rows, source }: { rows: RuleSummary[]; source: string }) {
  return <dl className="space-y-2">
    {rows.map(rule => <div key={`${rule.section}:${rule.label}`} className="border-b border-stone-100 pb-2 last:border-0 last:pb-0">
      <dt className="text-xs font-semibold">{rule.label}</dt>
      <dd className="space-y-1">
        <p className="text-xs leading-relaxed text-stone-700">{rule.summary}</p>
        <SectionLink section={rule.section} source={rule.source ?? source} />
      </dd>
    </div>)}
  </dl>;
}

function siteLimits(code: string, designation: string, limits: RuleSummary[]): RuleSummary[] {
  const modifiers = designation.replace(/\s/g, '').toLowerCase().slice(code.length);
  const mappedValues = new Map([...modifiers.matchAll(/([dhf])(\d+(?:\.\d+)?)/g)].map(match => [match[1], match[2]]));
  return limits.map(rule => {
    if (code === 'M-C1' && rule.section === '590' && mappedValues.has('d')) {
      return { ...rule, summary: `The mapped density limit is ${mappedValues.get('d')} units/ha for this designation.` };
    }
    if (code === 'C-COR1' && rule.section === '780' && mappedValues.has('f')) {
      return { ...rule, summary: `The mapped floor area ratio limit is ${mappedValues.get('f')}.` };
    }
    if (code === 'C-COR1' && rule.section === '781' && mappedValues.has('h')) {
      return { ...rule, summary: `The mapped maximum height is ${mappedValues.get('h')} m.` };
    }
    return rule;
  });
}

function catalogueUseGroups(rules: UseRule[], category: UseRule['category']): UseGroup[] {
  const groups = new Map<string, UseGroup>();
  for (const row of rules) {
    if (row.category !== category) continue;
    const key = `${row.section}:${row.review ?? ''}`;
    const group = groups.get(key) ?? { section: row.section, condition: row.review, uses: [] };
    if (!group.uses.includes(row.use)) group.uses.push(row.use);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function combineRules(guide: RuleSummary[], extra: RuleSummary[]): RuleSummary[] {
  const sections = new Set(guide.map(row => row.section));
  return [...guide, ...extra.filter(row => !sections.has(row.section))];
}

function districtHeight(rule: DistrictRule, mapped?: number): string {
  const { mode, metres, upperMetres } = rule.height;
  switch (mode) {
    case 'fixed': return metres !== undefined ? `${metres} m maximum` : 'Maximum set in the bylaw';
    case 'mapped': return mapped !== undefined ? `${mapped} m from the map designation` : metres !== undefined ? `${metres} m` : 'See the height modifier on the district map';
    case 'contextual': return metres !== undefined ? `${metres} m${upperMetres !== undefined ? `, or contextual up to ${upperMetres} m` : ''}` : 'Depends on neighbouring buildings';
    case 'parcel': return 'Depends on the parcel';
    case 'unlimited': return 'No district-wide maximum';
    default: return 'Requires a site-specific check';
  }
}

function DirectControlGuide({ bylawNumber }: { bylawNumber?: string }) {
  const [document, setDocument] = useState<string>();
  useEffect(() => {
    if (!bylawNumber) return;
    let active = true;
    // The historical index is only needed on Direct Control selections.
    const controller = new AbortController();
    fetch(directControlUrl, { signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const index: { documents: Record<string, string> } = await response.json();
      if (active) setDocument(index.documents[bylawNumber]);
    }).catch(() => { /* Keep the City index available if the local lookup fails. */ });
    return () => { active = false; controller.abort(); };
  }, [bylawNumber]);

  return <div className="space-y-2 text-sm leading-relaxed">
    <p>This Direct Control district has site-specific rules for uses and development.</p>
    {document
      ? <SourceLink href={`${directControlFiles}${document}`}>Read Direct Control bylaw {bylawNumber}</SourceLink>
      : <SourceLink href={directControlIndex}>Find {bylawNumber ?? 'this district'} in Calgary’s Direct Control index</SourceLink>}
  </div>;
}

export function DistrictBylawGuide({ zone }: { zone: ZoneInspection }) {
  const { district } = zone;
  if (zone.custom || !district) {
    return <p className="text-sm leading-relaxed">{zone.custom
      ? 'This is a custom study zone. Choose a Calgary district to reference its bylaw rules.'
      : 'This selection has no Calgary district designation.'}</p>;
  }

  const { designation } = district;
  const introClass = 'space-y-2 text-sm leading-relaxed';
  if (district.bylaw === 'draft-2025') {
    const draft = draftDistrictInfo(designation);
    return <div className={introClass}>
      <p className="text-xs font-semibold text-stone-700">May 2025 discussion draft</p>
      {draft && <p>{draft.summary}</p>}
      <SourceLink href={draft?.source ?? DRAFT_ZONING_SOURCE}>Read draft district rules</SourceLink>
    </div>;
  }

  const normalized = designation.toUpperCase().replace(/[\s()]/g, '');
  // The City appends subsite identifiers (e.g. SITE3, SITE1A or SITEB) to the parent bylaw.
  const parentDesignation = normalized.replace(/-?SITE(?:\d+[A-Z]?|[A-Z])$/, '');
  const directControlNumber = parentDesignation.match(/^(?:DC-?)?(\d{1,4}[DZ](?:\d{4}|\d{2}))(?:-?DC)?$/)?.[1];
  if (directControlNumber || /^DC(?:\b|\d)/.test(normalized) || district.code?.toUpperCase() === 'DC') {
    return <DirectControlGuide key={directControlNumber} bylawNumber={directControlNumber} />;
  }

  const selection = rulesForZone(zone);
  if (!selection) return <div className={introClass}>
    <p>Find this designation in Calgary’s district directory for its purpose and development rules.</p>
    <SourceLink href={CALGARY_DISTRICT_SOURCE}>Open Calgary’s district directory</SourceLink>
  </div>;

  const { code, rule, height } = selection;
  const { source } = rule;
  const guide = guides[code];
  const part = guide?.part ?? new URL(source).searchParams.get('part');
  const checked = (checkedForm.districts as Record<string, {topic: string; rule: string; section: string}[]>)[code] ?? [];
  const supplemental = checked.map(row => ({ section: row.section, label: row.topic, summary: row.rule }));
  const setbacks = combineRules(guide?.setbacks ?? [], supplemental.filter(row => /setback/i.test(row.label)));
  const limits = combineRules(siteLimits(code, designation, guide?.limits ?? []),
    supplemental.filter(row => !/setback|landscaping/i.test(row.label)));
  const site = combineRules(guide?.site ?? [], supplemental.filter(row => /landscaping/i.test(row.label)));
  const heightText = districtHeight(rule, height);
  return <div className="space-y-3">
    <div className="space-y-1">
      {!district.description && districtNames.get(code) && <p className="text-xs font-semibold text-stone-700">{districtNames.get(code)}</p>}
      {guide && <>
        <p className="text-sm leading-relaxed text-stone-800">{guide.purpose}</p>
        <SectionLink section={guide.purposeSection} source={source} />
      </>}
    </div>
    <Disclosure title="Uses">
      {!guide && <p className="text-xs text-stone-600">These uses have been reviewed for the CityPrompt catalogue. The district bylaw lists all uses and conditions.</p>}
      <UseList title="Permitted uses" description="Listed as permitted when the applicable rules are met."
        groups={guide?.permitted ?? catalogueUseGroups(rule.rules, 'permitted')} source={source} />
      <UseList title="Discretionary uses" description="The Development Authority assesses each proposal."
        groups={guide?.discretionary ?? catalogueUseGroups(rule.rules, 'discretionary')} source={source} />
      {!guide && <SourceLink href={source}>Check the complete district use lists</SourceLink>}
    </Disclosure>
    <Disclosure title="Setbacks">
      {setbacks.length ? <RuleList rows={setbacks} source={source} /> : <SourceLink href={source}>Check the setback rules for this parcel</SourceLink>}
    </Disclosure>
    <Disclosure title="Parcel and building limits">
      <section aria-label="District height" className="space-y-1">
        <h3 className="text-xs font-semibold">Building height</h3>
        <SourceLink href={`${source}#section${rule.height.section.match(/^[\d.]+/)?.[0] ?? rule.height.section}`}>{heightText} · s.{rule.height.section}</SourceLink>
        {rule.height.note && <p className="text-xs text-stone-600">{rule.height.note}</p>}
      </section>
      <RuleList rows={limits} source={source} />
    </Disclosure>
    <Disclosure title="Parking, access and landscaping">
      <RuleList rows={site} source={source} />
      <div className="flex flex-wrap gap-x-3 gap-y-2">
        {part && <SourceLink href={`${CALGARY_BYLAW}?part=${part}&div=1`}>General rules for this district family</SourceLink>}
        <SourceLink href={`${CALGARY_BYLAW}?part=3&div=6`}>Citywide parking, bicycle and loading rules</SourceLink>
      </div>
    </Disclosure>
    <Disclosure title="How approval works">
      <p className="text-xs leading-relaxed text-stone-700">A redesignation changes the district on the map. A development permit reviews the use and design of a specific proposal.</p>
      <div className="flex flex-wrap gap-x-3 gap-y-2">
        <SourceLink href={`${CALGARY_BYLAW}?part=2&div=2`}>Land use amendments</SourceLink>
        <SourceLink href={`${CALGARY_BYLAW}?part=2&div=3`}>Development permits</SourceLink>
      </div>
    </Disclosure>
    <div className="space-y-1 border-t border-stone-200 pt-2">
      <SourceLink href={source}>Read {designation} district bylaw</SourceLink>
      <p className="text-xs text-stone-600">Land Use Bylaw 1P2007 · Source checked {guide?.reviewedAt ?? (guide ? guideSnapshot.reviewedAt : checkedForm.reviewedAt)}</p>
    </div>
  </div>;
}
