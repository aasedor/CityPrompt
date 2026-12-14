import { useId, useMemo, useState } from 'react';
import { checkPlanCompliance, COMPLIANCE_DISTRICTS, type ComplianceStatus } from './planCompliance';
import type { ReportMetric } from './studentReportsApi';

/** Hidden until classroom acceptance: set VITE_PLAN_COMPLIANCE=1 to show it. */
export const PLAN_COMPLIANCE_ENABLED = import.meta.env.VITE_PLAN_COMPLIANCE === '1';

const STATUS: Record<ComplianceStatus, { text: string; className: string }> = {
  within: { text: 'Within the limit', className: 'bg-emerald-50 text-emerald-800' },
  over: { text: 'Over the limit', className: 'bg-red-50 text-red-800' },
  below: { text: 'Below the minimum', className: 'bg-red-50 text-red-800' },
  'may-exceed': { text: 'Depends on the estimate', className: 'bg-amber-50 text-amber-900' },
  unknown: { text: 'Can’t tell yet', className: 'bg-slate-100 text-slate-700' },
  'no-limit': { text: 'No maximum', className: 'bg-slate-100 text-slate-700' },
  'not-set': { text: 'Needs the map value', className: 'bg-amber-50 text-amber-900' },
};

export function PlanComplianceCheck({ metrics }: { metrics: ReportMetric[] }) {
  const inputId = useId();
  const listId = useId();
  const [designation, setDesignation] = useState('');
  const result = useMemo(() => designation.trim() ? checkPlanCompliance(designation, metrics) : null, [designation, metrics]);

  return <section aria-labelledby={`${inputId}-heading`} className="rounded-xl border border-slate-200 bg-white p-4">
    <h3 id={`${inputId}-heading`} className="font-semibold text-slate-900">Does the plan fit a district?</h3>
    <p className="mt-1 text-sm text-slate-600">Enter the site’s land use district, or one you are proposing, exactly as the land use map shows it.</p>
    <label htmlFor={inputId} className="mt-3 block text-xs font-medium text-slate-700">District</label>
    <input id={inputId} list={listId} value={designation} onChange={event => setDesignation(event.target.value)}
      placeholder="For example M-C1 or MU-1 f3.0 h20" autoComplete="off"
      className="mt-1 min-h-11 w-full max-w-xs rounded-lg border border-slate-300 px-3 text-sm" />
    <datalist id={listId}>{COMPLIANCE_DISTRICTS.map(code => <option key={code} value={code} />)}</datalist>
    {result && 'error' in result && <p role="status" className="mt-3 text-sm text-amber-900">{result.error}</p>}
    {result && 'rows' in result && <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Plan compared with {result.designation}</caption>
        <thead className="text-xs text-slate-500"><tr><th className="pb-2">Rule</th><th className="pb-2">Plan</th><th className="pb-2">{result.code} limit</th><th className="pb-2">Result</th></tr></thead>
        <tbody>{result.rows.map(row => <tr key={row.topic} className="border-t border-slate-100 align-top">
          <th scope="row" className="py-2 pr-3 font-medium">{row.topic}
            {row.section && row.sourceUrl && <a className="ml-1 text-xs font-normal text-teal-800 underline" target="_blank" rel="noopener noreferrer"
              href={`${row.sourceUrl}#section${row.section.match(/^[\d.]+/)?.[0] ?? row.section}`}>s.{row.section}</a>}
            <p className="mt-1 text-xs font-normal text-slate-500">{row.note}</p>
          </th>
          <td className="whitespace-nowrap py-2 pr-3">{row.plan}</td>
          <td className="whitespace-nowrap py-2 pr-3">{row.limit}</td>
          <td className="py-2"><span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS[row.status].className}`}>{STATUS[row.status].text}</span></td>
        </tr>)}</tbody>
      </table>
      <p className="mt-3 text-xs text-slate-500">A screening check, not a zoning approval. The report measures the whole site, while the bylaw applies parcel by parcel, and relaxations can change the result. Confirm each rule on the City’s bylaw page.</p>
    </div>}
  </section>;
}
