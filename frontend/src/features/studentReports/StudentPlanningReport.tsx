import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Download, FileText, Printer, RefreshCw } from 'lucide-react';
import type { ParkAccessSnapshot } from '@/components/viewer/globe/parkAccessConnections';
import { PLAN_COMPLIANCE_ENABLED, PlanComplianceCheck } from './PlanComplianceCheck';
import { useAuthStore } from '@/store';
import {
  reportError, safeSourceUrl, studentReportsApi,
  type BuildingScheduleRow, type PlanningSelection, type PublicSpaceRow, type ScheduleFact, type ReportMetric, type ReportSummary, type ScheduledQuantity, type StudentReport,
} from './studentReportsApi';

interface Props {
  projectId: string;
  zoneIds?: string[];
  planChangeToken?: unknown;
  canEdit?: boolean;
  onSelectZone?: (zoneId: string) => void;
  getSelections?: (access?: ParkAccessSnapshot) => PlanningSelection[];
  getParkAccessSnapshot?: () => ParkAccessSnapshot | undefined;
  getPolicyMapEvidence?: () => Promise<import('./policyMapEvidence').PolicyMapEvidence>;
}

const primaryMetrics = ['building_count', 'gfa_m2', 'gfa_ft2', 'residential_units', 'retail_units', 'site_area_m2',
  'floor_area_ratio', 'units_per_hectare', 'open_space_share',
  'park_count', 'park_area_m2', 'street_count', 'street_area_m2', 'ground_surface_count', 'ground_surface_area_m2',
  'detail_benches', 'detail_trees', 'detail_props', 'detail_surfaces'];
const scenarioMetrics = new Set(['gfa_m2', 'gfa_ft2', 'floor_area_ratio', 'residential_units', 'units_per_hectare']);
const quantityNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
type MeasuredMetric = ReportMetric & { value: number };

function hasQuantity(metric: ReportMetric | undefined): metric is MeasuredMetric {
  return metric !== undefined && typeof metric.value === 'number' && Number.isFinite(metric.value)
    && (metric.upper_value == null || (Number.isFinite(metric.upper_value) && metric.upper_value >= metric.value));
}

function quantityText(value: number, upper: number | null | undefined, unit: string) {
  const lower = quantityNumber.format(value);
  const amount = upper != null && upper > value ? `${lower}–${quantityNumber.format(upper)}` : lower;
  return unit ? `${amount} ${unit}` : amount;
}

function quantityStatus(metric: MeasuredMetric) {
  if (metric.label.includes('incomplete')) return metric.key === 'tallest_building_m' ? 'Partial' : 'Subtotal';
  if (metric.upper_value != null && metric.upper_value > metric.value) return 'Planning range';
  if (metric.key.startsWith('planning_')) return 'Planning estimate';
  if (metric.key === 'retail_units') return 'Recorded';
  return metric.confidence < 1 ? 'Estimate' : 'Calculated';
}

function ScheduleQuantity({ quantity, unit }: { quantity?: ScheduledQuantity; unit: string }) {
  if (!quantity) return null;
  return <li className="flex flex-wrap items-baseline gap-x-2">
    <span>{quantityText(quantity.value, quantity.upper_value, unit)}</span>
    <span className="text-xs text-slate-500">{quantity.basis}</span>
  </li>;
}

function ScheduleFacts({ facts }: { facts?: ScheduleFact[] }) {
  if (!facts?.length) return null;
  return <dl className="mt-1 space-y-1 text-xs font-normal leading-relaxed text-slate-700">
    {facts.map(({ label, value }) => <div key={label} className="break-words sm:grid sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-2">
      <dt className="font-medium text-slate-500">{label}</dt>
      <dd>{value}</dd>
    </div>)}
  </dl>;
}

function PublicSpaceSchedule({ title, column, rows }: { title: string; column: string; rows?: PublicSpaceRow[] }) {
  if (!rows?.length) return null;
  return <section className="rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="mb-3 font-semibold text-slate-900">{title}</h3>
    <table aria-label={title} className="w-full table-fixed text-left text-sm">
      <thead className="text-xs text-slate-500"><tr>
        <th className="w-1/3 pb-2">{column}</th><th className="pb-2">Planning information</th>
      </tr></thead>
      <tbody>{rows.map(row => <tr key={row.id} className="border-t border-slate-100">
        <th scope="row" className="break-words py-3 pr-3 align-top font-medium">{row.name}</th>
        <td className="py-2"><ScheduleFacts facts={row.facts} /></td>
      </tr>)}</tbody>
    </table>
  </section>;
}

function BuildingSchedule({ buildings }: { buildings: BuildingScheduleRow[] }) {
  const withFacts = buildings.some(row => row.facts?.length);
  return <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="mb-3 font-semibold text-slate-900">Building schedule</h3>
    <table aria-label="Building schedule" className="w-full table-fixed text-left text-sm">
      <thead className="text-xs text-slate-500"><tr><th className="w-1/3 pb-2">Building or area</th><th className="pb-2">{withFacts ? 'Quantities and planning information' : 'Quantities'}</th></tr></thead>
      <tbody>{buildings.map((building) => {
        const { dwellings, floor_area_m2, retail_units } = building;
        const singleDwelling = dwellings?.value === 1 && (dwellings.upper_value ?? 1) === 1;
        return <tr key={building.id} className="border-t border-slate-100">
          <th scope="row" className="break-words py-2 pr-3 align-top font-medium">{building.name}</th>
          <td className="py-2"><ul className="space-y-1">
            <ScheduleQuantity quantity={dwellings} unit={singleDwelling ? 'dwelling' : 'dwellings'} />
            <ScheduleQuantity quantity={floor_area_m2} unit="m² gross floor area" />
            <ScheduleQuantity quantity={retail_units} unit="retail units" />
          </ul><ScheduleFacts facts={building.facts} /></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function openReportPrintDialog(blob: Blob, isCurrent: () => boolean) {
  return new Promise<void>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const preview = document.createElement('iframe');
    preview.title = 'Planning report print preview';
    preview.setAttribute('aria-hidden', 'true');
    preview.setAttribute('sandbox', 'allow-modals allow-same-origin');
    preview.tabIndex = -1;
    preview.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;border:0';

    const cleanup = () => {
      window.clearTimeout(timeout);
      preview.remove();
      URL.revokeObjectURL(url);
    };
    const fail = () => {
      cleanup();
      reject(new Error('The planning report print preview could not open.'));
    };
    const timeout = window.setTimeout(fail, 20_000);

    preview.addEventListener('load', () => {
      window.clearTimeout(timeout);
      if (!isCurrent()) {
        cleanup();
        resolve();
        return;
      }
      const printWindow = preview.contentWindow;
      if (!printWindow) {
        fail();
        return;
      }
      printWindow.addEventListener('afterprint', cleanup, { once: true });
      try {
        printWindow.print();
        resolve();
      } catch {
        fail();
      }
    }, { once: true });
    preview.addEventListener('error', fail, { once: true });
    preview.src = url;
    document.body.appendChild(preview);
  });
}

export function StudentPlanningReport(props: Props) {
  // A project switch must immediately discard the previous project's visible
  // report and busy flags, even before a new request completes.
  const account = useAuthStore(state => state.user?.id ?? 'anonymous');
  return <ProjectPlanningReport key={`${account}:${props.projectId}`} {...props} />;
}

function ProjectPlanningReport({ projectId, zoneIds, planChangeToken, canEdit = true, getParkAccessSnapshot, getPolicyMapEvidence, getSelections }: Props) {
  const [report, setReport] = useState<StudentReport | null>(null);
  const [history, setHistory] = useState<ReportSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedId = useRef<string | null>(null);
  const derivationId = useId();
  const hasQuantitativeTotals = report?.analysis.metrics.some(metric => metric.key === 'building_count');
  const allMetrics = report?.analysis.metrics.filter(hasQuantity) ?? [];
  const byKey = new Map(allMetrics.map(metric => [metric.key, metric]));
  const metricKeys = report?.presentation?.metric_keys ?? (hasQuantitativeTotals ? primaryMetrics.map(key => (
    scenarioMetrics.has(key) && byKey.has(`planning_${key}`) ? `planning_${key}` : key
  )) : allMetrics.map(metric => metric.key));
  const metrics = metricKeys.map(key => byKey.get(key)).filter(hasQuantity);
  const visibleMeasures = new Set(metricKeys.map(key => key.replace(/^planning_/, '')));
  const methodMetrics = report?.analysis.building_schedule && report.presentation
    ? allMetrics.filter(metric => visibleMeasures.has(metric.key.replace(/^planning_/, '')))
    : allMetrics;
  const buildings = report?.analysis.building_schedule ?? [];
  const reviewIds = new Set(report?.presentation?.review_finding_ids);
  const reviewItems = report?.analysis.findings.filter(finding => reviewIds.has(finding.id)) ?? [];
  const sourceIds = report?.presentation && new Set(report.presentation.source_finding_ids);
  const sourcedFindings = report?.analysis.findings.filter(finding => !sourceIds || sourceIds.has(finding.id)) ?? [];
  const sources = [...new Map(sourcedFindings.flatMap(finding => finding.sources)
    .map(source => [`${source.title}:${source.url ?? ''}:${source.page ?? ''}`, source])).values()];
  const requestSequence = useRef(0);
  const lifecycle = useRef(0);
  useLayoutEffect(() => {
    lifecycle.current += 1;
    return () => {
      lifecycle.current += 1;
      requestSequence.current += 1;
    };
  }, []);
  const refresh = useCallback(async (id?: string) => {
    const lifetime = lifecycle.current;
    const sequence = ++requestSequence.current;
    const isCurrent = () => lifetime === lifecycle.current && sequence === requestSequence.current;
    setLoading(true);
    setError(null);
    try {
      const [next, versions] = await Promise.all([
        id ? studentReportsApi.get(id) : studentReportsApi.latest(projectId), studentReportsApi.history(projectId),
      ]);
      if (!isCurrent()) return;
      selectedId.current = next?.id ?? null;
      setReport(next);
      setHistory(versions);
    } catch (err) {
      if (isCurrent()) setError(reportError(err));
    } finally { if (isCurrent()) setLoading(false); }
  }, [projectId]);
  useEffect(() => {
    selectedId.current = null;
    setReport(null);
    setHistory([]);
    void refresh();
    return () => { requestSequence.current += 1; };
  }, [refresh]);
  useEffect(() => {
    if (selectedId.current) void refresh(selectedId.current);
  }, [planChangeToken, refresh]);

  const create = async () => {
    const lifetime = lifecycle.current;
    setWorking(true);
    setError(null);
    const sequence = ++requestSequence.current;
    try {
      const mapEvidence = getPolicyMapEvidence ? await getPolicyMapEvidence() : undefined;
      if (lifetime !== lifecycle.current || sequence !== requestSequence.current) return;
      const access = getParkAccessSnapshot?.();
      const selections = getSelections?.(access);
      const next = await (selections?.length
        ? studentReportsApi.create(projectId, zoneIds, access, mapEvidence, selections)
        : mapEvidence ? studentReportsApi.create(projectId, zoneIds, access, mapEvidence)
          : studentReportsApi.create(projectId, zoneIds, access));
      if (lifetime !== lifecycle.current || sequence !== requestSequence.current) return;
      selectedId.current = next.id;
      setReport(next);
      setHistory((previous) => [next, ...previous]);
    } catch (err) {
      if (lifetime === lifecycle.current && sequence === requestSequence.current) setError(reportError(err));
    } finally {
      if (lifetime === lifecycle.current) {
        setWorking(false);
        if (sequence === requestSequence.current) setLoading(false);
      }
    }
  };
  const exportReport = async (format: 'html' | 'print') => {
    if (!report) return;
    const lifetime = lifecycle.current;
    const reportId = report.id;
    setWorking(true);
    setError(null);
    try {
      const blob = await studentReportsApi.export(reportId);
      const isCurrent = () => lifetime === lifecycle.current && selectedId.current === reportId;
      if (!isCurrent()) return;
      if (format === 'print') {
        await openReportPrintDialog(blob, isCurrent);
        return;
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `planning-report-${reportId}.html`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { if (lifetime === lifecycle.current) setError(reportError(err)); }
    finally { if (lifetime === lifecycle.current) setWorking(false); }
  };
  return <section aria-label="Planning report" className="h-full overflow-y-auto bg-slate-50 p-4 sm:p-6">
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="rounded-xl border border-teal-100 bg-white p-5">
        <div className="flex items-center gap-2 text-teal-800"><FileText size={22} /><h2 className="text-xl font-semibold">Planning report</h2></div>
        <p className="mt-2 text-sm text-slate-600">Quantities and measurement sources for your saved proposal.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {canEdit && <button onClick={() => void create()} disabled={working || loading} className="min-h-11 rounded-lg bg-teal-800 px-4 py-2 text-sm font-medium text-white hover:bg-teal-900 disabled:opacity-50">{working ? 'Preparing…' : report ? 'Request a new report' : 'Request report'}</button>}
          {report && <>
            <button type="button" onClick={() => void exportReport('print')} disabled={working} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50"><Printer size={16} />Print / save PDF</button>
            <button type="button" onClick={() => void exportReport('html')} disabled={working} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50"><Download size={16} />Download printable report</button>
          </>}
          <button onClick={() => void refresh(selectedId.current ?? undefined)} disabled={loading || working} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50"><RefreshCw size={16} />Refresh</button>
        </div>
        {report && <p className="mt-2 text-xs text-slate-500">Choose Save as PDF in your browser’s print dialog. Earlier saved responses are retained in the archive.</p>}
      </header>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {loading && <p role="status" className="text-sm text-slate-500">Checking saved report…</p>}
      {!report && !loading && !error && <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Your first report will capture the current saved proposal and its quantities.</p>}
      {report && <>
        {history.length > 1 && <label className="block text-sm text-slate-700">Saved reports
          <select aria-label="Saved reports" value={report.id} disabled={working} onChange={(event) => void refresh(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white p-2">
            {history.map((version) => <option key={version.id} value={version.id}>{new Date(version.created_at).toLocaleString()} · {version.plan_version.slice(0, 8)} · {version.requested_by_name}</option>)}
          </select>
        </label>}
        {report.is_stale && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><strong>The proposal has changed.</strong> These quantities describe the earlier saved plan. Request a new report to measure the current design; earlier reports stay in history.</div>}
        {report.analysis.method_version === 'student-review-v1' && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">This saved report predates the separation of placement plots from building footprints. Its building and floor-area quantities may include yards or paving. Request a new report for corrected quantities; this version and your responses stay in history.</p>}
        {report.analysis.method_version === 'student-review-v2-placement-plots' && <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">{canEdit ? 'Request' : 'A project editor can request'} a new report to include catalogue floor-area and housing estimates where the saved design supports them.</p>}
        {!hasQuantitativeTotals && <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">This earlier report includes the quantities available when it was saved. Request a new report for building, unit and detail totals.</p>}
        <div className="text-xs text-slate-500">Plan {report.plan_version.slice(0, 12)} · {report.analysis.scope_zone_count} proposal areas · {new Date(report.created_at).toLocaleString()} · requested by {report.requested_by_name}</div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="mb-3 font-semibold text-slate-900">Proposal quantities</h3>
          {metrics.length ? <table aria-label="Proposal quantities" className="w-full text-left text-sm"><thead className="text-xs text-slate-500"><tr><th className="pb-2">Measure</th><th className="pb-2">Value</th><th className="pb-2">Status</th></tr></thead>
            <tbody>{metrics.map((metric) => <tr key={metric.key} className="border-t border-slate-100"><th scope="row" className="py-2 pr-3 font-medium">{metric.label}</th><td className="whitespace-nowrap py-2 pr-4" aria-describedby={`${derivationId}-${metric.key}`}>{quantityText(metric.value, metric.upper_value, metric.unit)}</td><td className="py-2 text-xs text-slate-500">{quantityStatus(metric)}</td></tr>)}</tbody>
          </table> : <p className="text-sm text-slate-600">This saved version has no reportable quantities.</p>}
          {report.analysis.dwelling_count_note && <p className="mt-3 rounded-md bg-teal-50 p-3 text-sm text-teal-900">{report.analysis.dwelling_count_note}</p>}
        </div>
        {buildings.length > 0 && <BuildingSchedule buildings={buildings} />}
        <PublicSpaceSchedule title="Park schedule" column="Park or open space" rows={report.analysis.park_schedule} />
        <PublicSpaceSchedule title="Street schedule" column="Street or route" rows={report.analysis.street_schedule} />
        {Boolean(report.analysis.schedule_notes?.length) && <aside aria-label="Schedule notes"
          className="space-y-1 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
          {report.analysis.schedule_notes?.map(note => <p key={note}>{note}</p>)}
        </aside>}
        {reviewItems.length > 0 && <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-semibold text-slate-900">Items to review</h3>
          <ul className="mt-3 space-y-3 text-sm">{reviewItems.map(finding => <li key={finding.id}>
            <h4 className="font-medium text-slate-900">{finding.title} <span className="text-xs font-normal text-slate-500">· {finding.location.label}</span></h4>
            <p className="mt-1 text-slate-700">{finding.observation}</p>
            <p className="mt-1 text-slate-600">{finding.recommendation}</p>
          </li>)}</ul>
        </section>}
        {PLAN_COMPLIANCE_ENABLED && <PlanComplianceCheck metrics={report.analysis.metrics} />}
        {methodMetrics.length > 0 && <details className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium">How totals are calculated</summary>
          <dl className="mt-3 space-y-3">{methodMetrics.map(metric => <div key={metric.key}><dt className="font-semibold">{metric.label} · {quantityText(metric.value, metric.upper_value, metric.unit)}</dt><dd id={`${derivationId}-${metric.key}`} className="mt-1 text-xs">{metric.derivation}</dd></div>)}</dl>
        </details>}
        <details className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600"><summary className="cursor-pointer font-medium">Scope and limitations</summary><ul className="mt-2 list-disc space-y-2 pl-5">{report.analysis.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul></details>
        {sources.length > 0 && <details className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium">Sources</summary>
          <ul className="mt-2 space-y-2">{sources.map((source, index) => <li key={index}>
            {safeSourceUrl(source.url) ? <a className="text-teal-800 underline" href={safeSourceUrl(source.url)} target="_blank" rel="noopener noreferrer">{source.title}</a> : <strong>{source.title}</strong>}
            {source.page != null && <span> · p. {source.page}</span>}
            {source.excerpt && <p className="mt-1 whitespace-pre-wrap text-xs">{source.excerpt}</p>}
          </li>)}</ul>
        </details>}
        {Object.keys(report.decisions).length > 0 && <details className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium">Earlier saved responses</summary>
          {Object.entries(report.decisions).map(([id, decision]) => <article key={id} className="mt-3 border-t pt-3">
            <p className="text-xs">{decision.author_name} · {new Date(decision.updated_at).toLocaleString()} · {decision.choice}</p>
            <p className="mt-1 whitespace-pre-wrap">{decision.rationale}</p>
            {decision.follow_through && <p className="mt-1 whitespace-pre-wrap">{decision.follow_through}</p>}
          </article>)}
        </details>}
      </>}
    </div>
  </section>;
}
