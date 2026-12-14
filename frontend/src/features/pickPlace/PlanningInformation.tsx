import { useId, type ReactNode } from 'react';

export interface PlanningFact {
  label: string;
  value: string;
  href?: string;
}

export interface PlanningSummary {
  facts: PlanningFact[];
  details: PlanningFact[];
  notes?: string[];
}

function FactList({ facts }: { facts: PlanningFact[] }) {
  return <dl className="divide-y divide-slate-200">
    {facts.map(({ label, value, href }) => <div key={label} className="py-1.5">
      <dt className="text-[11px] font-medium leading-tight text-slate-600">{label}</dt>
      <dd className="mt-0.5 break-words text-xs font-semibold leading-snug text-slate-900">
        {href ? <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">{value}</a> : value}
      </dd>
    </div>)}
  </dl>;
}

export function PlanningInformation({ summary, children, preview }: { summary: PlanningSummary; children?: ReactNode; preview?: boolean }) {
  const heading = useId();
  if (!summary.facts.length && !summary.details.length && !summary.notes?.length && !children) return null;
  return <section aria-labelledby={heading} className="mt-2 rounded-lg border border-slate-300 bg-white p-2.5 text-slate-900">
    <div className="mb-1 flex items-center justify-between gap-1">
      <h3 id={heading} className="text-sm font-bold">Planning information</h3>
      {preview && <span className="rounded bg-amber-100 px-1.5 text-[11px] font-medium text-amber-950">Preview</span>}
    </div>
    <FactList facts={summary.facts} />
    {(summary.details.length > 0 || Boolean(summary.notes?.length) || children) &&
      <details className="mt-1 border-t border-slate-200">
        <summary className="min-h-10 cursor-pointer py-2.5 text-xs font-semibold text-slate-700">Planning details</summary>
        <FactList facts={summary.details} />
        {summary.notes?.map(note => <p key={note} className="mt-1.5 text-[11px] leading-snug text-slate-600">{note}</p>)}
        {children}
      </details>}
  </section>;
}
