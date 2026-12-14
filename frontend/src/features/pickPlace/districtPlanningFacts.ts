import { CALGARY_BYLAW } from '@/features/referenceLayers/calgaryDistricts';
import { DISTRICT_RULES, rulesForZone, RULES_REVIEWED_AT } from '@/features/zoningCatalogue/matching';
import type { CatalogueMatch, ZoneInspection } from '@/features/zoningCatalogue/types';
import type { PlanningSummary } from './PlanningInformation';

const statusText = {
  permitted: 'permitted use in screen',
  discretionary: 'discretionary use in screen',
  outside: 'conflict in screen',
  review: 'review required',
};

function outcome(result: CatalogueMatch) {
  return result.status === 'outside' && result.limit !== undefined && result.height !== undefined && result.height > result.limit + 0.01
    ? `above ${result.limit} m height screen` : statusText[result.status];
}

function referenceDistrict(code: string): ZoneInspection {
  return { id: code, label: code, source: 'Calgary Land Use Bylaw', district: { designation: code } };
}

export function districtPlanningFacts(
  district: ZoneInspection | undefined,
  calgary: boolean,
  match?: (district: ZoneInspection) => CatalogueMatch,
  park = false,
  preferred: string[] = [],
): PlanningSummary {
  const summary: PlanningSummary = { facts: [], details: [], notes: [] };
  if (!district && (!calgary || !match)) return summary;
  const check = district && match?.(district);
  if (district) {
    const designation = district.district?.designation ?? district.label;
    summary.facts.push({ label: district.layerId ? 'Study district screening' : 'Land-use screening', value: `${designation} · ${check ? outcome(check) : 'review required'}` });
    summary.details.push({ label: 'District source', value: district.source });
    const bylaw = rulesForZone(district)?.rule;
    if (bylaw) summary.details.push({ label: 'District bylaw', value: designation, href: bylaw.source });
    if (check?.uses.length) summary.details.push({
      label: 'Screened uses',
      value: check.uses.map(use => `${use.use} (${use.category})`).join(' · '),
    });
    summary.notes?.push(...(check?.reasons ?? []));
  } else if (match) {
    const candidates = Object.keys(DISTRICT_RULES).map(code => ({ code, result: match(referenceDistrict(code)) }));
    const potential = candidates.filter(({result}) => result.status === 'permitted' || result.status === 'discretionary')
      .sort((a,b) => Number(a.result.status === 'discretionary') - Number(b.result.status === 'discretionary'));
    const relevant = candidates.filter(({result}) => result.uses.length > 0 && result.reasons.length > 0);
    // Guide examples only affect ordering. Every displayed code passes through the exact-use screen.
    const suggested = preferred.flatMap(code => candidates.filter(c => c.code === code && c.result.uses.length &&
      (c.result.status !== 'outside' || (c.result.limit !== undefined && (c.result.height ?? 0) > c.result.limit))));
    const compatible = suggested.filter(entry => entry.result.status !== 'outside');
    const visible = compatible.length ? compatible.slice(0, 2) : suggested.length ? suggested.slice(0, 1)
      : (potential.length ? potential : relevant.filter(({ result }) => result.status === 'review')).slice(0, 2);
    const value = visible.map(({code, result}) => result.status === 'outside' ? `${code} · ${outcome(result)}`
      : `${code} (${result.status})`).join(' · ');
    if (value) summary.facts.push({ label: 'Calgary district examples', value });
    for (const status of ['permitted', 'discretionary', 'review'] as const) {
      const codes = [...potential, ...relevant].filter(entry => entry.result.status === status).map(entry => entry.code);
      if (codes.length) summary.details.push({ label: status === 'review' ? 'Additional review required' :
        status === 'permitted' ? 'Permitted use in screen' : 'Discretionary use in screen', value: codes.join(' · ') });
    }
    const rcg = relevant.find(entry => entry.code === 'R-CG' && entry.result.status === 'outside');
    if (rcg && !visible.includes(rcg)) summary.details.push({ label: 'R-CG', value: outcome(rcg.result), href: DISTRICT_RULES['R-CG'].source });
    if (summary.details.length || value) summary.details.push({ label: 'Bylaw reference', value: 'Calgary Land Use Bylaw', href: CALGARY_BYLAW });
  }
  if (!district && summary.facts.length) summary.notes?.push('Examples only. Confirm the mapped district and parcel rules before relying on this screening.');
  if (summary.details.length && match) summary.notes?.push(park
    ? `Park use only. Check structures separately. Rules reviewed ${RULES_REVIEWED_AT}.`
    : `Use and height rules reviewed ${RULES_REVIEWED_AT}. Check current parcel standards and grade.`);
  return summary;
}
