import builtForm from '@/features/zoningCatalogue/districtBuiltForm.json';
import { DISTRICT_RULES, parseDesignation } from '@/features/zoningCatalogue/matching';
import type { ReportMetric } from './studentReportsApi';

/** Screening comparison of a saved report against one Land Use Bylaw 1P2007
 * district. The report measures the whole site; the bylaw measures each parcel,
 * so every result is a prompt to check, never an approval. */

export type ComplianceStatus = 'within' | 'over' | 'below' | 'may-exceed' | 'unknown' | 'no-limit' | 'not-set';

export interface ComplianceRow {
  topic: string;
  plan: string;
  limit: string;
  status: ComplianceStatus;
  note: string;
  section?: string;
  sourceUrl?: string;
}

export interface ComplianceResult {
  code: string;
  designation: string;
  rows: ComplianceRow[];
}

interface FormRule { topic: string; rule: string; section: string; value?: number; unit?: string }

const FORM = (builtForm as { districts: Record<string, FormRule[]> }).districts;

/** District codes students can check: those with reviewed built-form rules. */
export const COMPLIANCE_DISTRICTS = Object.keys(FORM);

const metricByKey = (metrics: ReportMetric[], ...keys: string[]) => {
  for (const key of keys) {
    const metric = metrics.find(m => m.key === key);
    if (metric && metric.value != null && Number.isFinite(metric.value)) return metric;
  }
  return undefined;
};

const fmt = (value: number, digits = 2) => Number(value.toFixed(digits)).toLocaleString('en-CA');
const isIncomplete = (metric: ReportMetric) => /incomplete/i.test(metric.label);

function compareMax(value: number, upper: number | null | undefined, limit: number): ComplianceStatus {
  if (value > limit + 1e-9) return 'over';
  if (upper != null && upper > limit + 1e-9) return 'may-exceed';
  return 'within';
}

function modifier(designation: string, letter: 'F' | 'D'): number | undefined {
  const match = designation.toUpperCase().replace(/\s+/g, '').match(new RegExp(`${letter}(\\d+(?:\\.\\d+)?)`));
  return match ? Number(match[1]) : undefined;
}

export function checkPlanCompliance(designation: string, metrics: ReportMetric[]): ComplianceResult | { error: string } {
  const parsed = parseDesignation(designation);
  if (!parsed) return { error: 'Enter a district from the land use map, for example M-C1 or MU-1 f3.0 h20. Direct Control (DC) districts have their own bylaw and cannot be checked here.' };
  const { code } = parsed;
  const form = FORM[code];
  if (!form) return { error: `${code} is not one of the ${COMPLIANCE_DISTRICTS.length} districts with checked built-form rules yet. Open its bylaw page from the district card.` };
  const source = DISTRICT_RULES[code]?.source;
  const rows: ComplianceRow[] = [];
  const unknownPlan = 'Not measured';

  // Height: the map's h modifier, or the district's fixed maximum.
  const heightRule = DISTRICT_RULES[code].height;
  const tallest = metricByKey(metrics, 'tallest_building_m');
  const heightLimit = parsed.height ?? (heightRule.mode === 'fixed' || heightRule.mode === 'mapped' ? heightRule.metres : undefined);
  const heightPlan = tallest ? `${fmt(tallest.value!, 1)} m` : unknownPlan;
  if (heightRule.mode === 'unlimited') {
    rows.push({ topic: 'Building height', plan: heightPlan, limit: 'No district maximum', status: 'no-limit', note: heightRule.note, section: heightRule.section, sourceUrl: source });
  } else if (heightLimit === undefined) {
    rows.push({ topic: 'Building height', plan: heightPlan, limit: 'Set on the map', status: 'not-set', note: 'Add the h number from the land use map to the designation, for example h20 for 20 m.', section: heightRule.section, sourceUrl: source });
  } else {
    const status = !tallest ? 'unknown' : tallest.value! > heightLimit + 0.01 ? 'over' : isIncomplete(tallest) ? 'unknown' : 'within';
    rows.push({
      topic: 'Building height', plan: heightPlan, limit: `${fmt(heightLimit, 1)} m maximum`, status,
      note: !tallest ? 'Record building heights in metres to check this.' : isIncomplete(tallest) && status !== 'over'
        ? 'Some buildings have no measured height, so a taller one may be missing.' : 'Measured to the model top. Grade, roof features and lower height planes at parcel edges can change the bylaw height.',
      section: heightRule.section, sourceUrl: source,
    });
  }

  // Floor area ratio: the map's f modifier, or the district's base FAR.
  const farRule = form.find(r => r.topic === 'Floor area ratio' && r.value != null);
  const farLimit = modifier(designation, 'F') ?? farRule?.value;
  if (farLimit !== undefined) {
    const far = metricByKey(metrics, 'floor_area_ratio', 'planning_floor_area_ratio');
    const base = farRule?.unit?.includes('base') && modifier(designation, 'F') === undefined;
    rows.push({
      topic: 'Floor area ratio', plan: far ? `${fmt(far.value!)}${far.key.startsWith('planning_') ? ' (estimate)' : ''}` : unknownPlan,
      limit: `${fmt(farLimit, 1)}${base ? ' base' : ''} maximum`, status: far ? compareMax(far.value!, far.upper_value, farLimit) : 'unknown',
      note: (far ? 'Gross site FAR; the bylaw measures each parcel, which usually gives a higher number.' : 'Record storeys for every building to measure floor area.')
        + (base ? ' Bonus density may allow more than the base.' : ''),
      section: farRule?.section, sourceUrl: source,
    });
  }

  // Density: the map's d modifier or the district's maximum, and any minimum.
  const density = metricByKey(metrics, 'units_per_hectare', 'planning_units_per_hectare');
  const densityPlan = density ? `${fmt(density.value!, 1)}${density.upper_value != null ? `–${fmt(density.upper_value, 1)}` : ''} units/ha` : unknownPlan;
  const maxRule = form.find(r => r.topic === 'Density' && r.unit === 'units/ha');
  const maxDensity = modifier(designation, 'D') ?? maxRule?.value;
  if (maxDensity !== undefined) {
    rows.push({
      topic: 'Density', plan: densityPlan, limit: `${fmt(maxDensity, 0)} units/ha maximum`,
      status: density ? compareMax(density.value!, density.upper_value, maxDensity) : 'unknown',
      note: density ? 'Gross density over the whole site, including streets and parks.' : 'Record dwelling units to check this.',
      section: maxRule?.section, sourceUrl: source,
    });
  }
  const minRule = form.find(r => r.topic === 'Density' && r.unit === 'units/ha minimum');
  if (minRule?.value != null) {
    const top = density ? density.upper_value ?? density.value! : undefined;
    rows.push({
      topic: 'Minimum density', plan: densityPlan, limit: `${fmt(minRule.value, 0)} units/ha minimum`,
      status: !density ? 'unknown' : top! < minRule.value ? 'below' : density.value! < minRule.value ? 'may-exceed' : 'within',
      note: 'Gross density over the whole site; parcel density is usually higher.', section: minRule.section, sourceUrl: source,
    });
  }

  // Parcel coverage, where the district states a single percentage.
  const coverageRule = form.find(r => r.topic === 'Parcel coverage' && r.value != null && r.unit === '%');
  if (coverageRule?.value != null) {
    const footprint = metricByKey(metrics, 'building_footprint_m2');
    const site = metricByKey(metrics, 'site_area_m2');
    const share = footprint && site && site.value! > 0 ? footprint.value! / site.value! * 100 : undefined;
    rows.push({
      topic: 'Parcel coverage', plan: share !== undefined ? `${fmt(share, 1)}%` : unknownPlan, limit: `${fmt(coverageRule.value, 0)}% maximum`,
      status: share === undefined ? 'unknown' : share > coverageRule.value + 1e-9 ? 'over' : isIncomplete(footprint!) ? 'unknown' : 'within',
      note: 'Building footprints over the whole site; the bylaw measures each parcel.', section: coverageRule.section, sourceUrl: source,
    });
  }

  return { code, designation: designation.trim(), rows };
}
