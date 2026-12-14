import { useId, useState } from 'react';

type Series = { name: string; color: string; values: number[] };
type Datum = { name: string; value: number; color: string };

/** The dashboard only displays non-negative integer counts. Keep the labels and
 * hit targets in HTML so they stay legible when the two-column cards resize. */
export function CountChart({ periods, series, label }: {
  periods: string[]; series: Series[]; label: string;
}) {
  const fill = useId();
  const [active, setActive] = useState<number | null>(null);
  const count = periods.length;
  if (!count) return <p className="text-sm text-slate-500">No activity in this period</p>;
  const peak = Math.max(...series.flatMap(s => s.values));
  const step = Math.max(1, Math.ceil(peak / 4));
  const top = 4 * step;
  const area = series.length === 1;
  const x = (i: number) => (i + 0.5) * 100 / count;
  const y = (value: number) => 100 - 100 * value / top;
  const description = (i: number) => [periods[i], ...series.map(s => s.name + ' ' + s.values[i])].join(' · ');
  const ticks = [...new Set([0, Math.floor((count - 1) / 2), count - 1])];
  return (
    <div role="group" aria-label={label} className="flex h-full flex-col text-xs text-slate-500">
      <div className="relative mb-8 ml-12 mt-3 flex-1">
        {[0, 1, 2, 3, 4].map(n => (
          <div key={n} className="absolute w-full border-t border-dashed border-slate-200" style={{ bottom: n * 25 + '%' }}>
            <span className="absolute right-full mr-2 -translate-y-1/2">{(n * step).toLocaleString()}</span>
          </div>
        ))}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute h-full w-full overflow-visible">
          {area ? (
            <>
              <defs>
                <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={series[0].color} stopOpacity=".3" />
                  <stop offset="1" stopColor={series[0].color} stopOpacity="0" />
                </linearGradient>
              </defs>
              <polygon fill={`url(#${fill})`} points={[`${x(0)},100`, ...series[0].values.map((v, i) => `${x(i)},${y(v)}`), `${x(count - 1)},100`].join(' ')} />
              <polyline fill="none" stroke={series[0].color} strokeWidth="2" vectorEffect="non-scaling-stroke"
                points={series[0].values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
            </>
          ) : series.map((s, j) => s.values.map((value, i) => (
            <rect key={s.name + i} fill={s.color} x={x(i) + (j ? 2 : -38) / count}
              width={36 / count} y={y(value)} height={100 - y(value)} />
          )))}
        </svg>
        {ticks.map(i => (
          <span key={i} className="absolute top-full mt-2 whitespace-nowrap" style={{
            left: x(i) + '%', transform: count <= 1 || (i > 0 && i < count - 1)
              ? 'translateX(-50%)' : i ? 'translateX(-100%)' : undefined,
          }}>{periods[i]}</span>
        ))}
        {area && count === 1 && <span className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: '50%', top: y(series[0].values[0]) + '%', background: series[0].color }} />}
        <div className="absolute inset-0 flex" onMouseLeave={() => setActive(null)}>
          {periods.map((period, i) => (
            <button key={period + i} type="button" className="min-w-0 flex-1 p-0 hover:bg-slate-500/10 focus-visible:outline"
              tabIndex={i === (active !== null && active < count ? active : 0) ? 0 : -1}
              aria-label={description(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
              onMouseEnter={() => setActive(i)} onClick={() => setActive(i)}
              onKeyDown={event => {
                if (event.key === 'Escape') setActive(null);
                if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                event.preventDefault();
                const target = event.key === 'ArrowRight' ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
                if (target instanceof HTMLButtonElement) target.focus();
              }} />
          ))}
        </div>
        {active !== null && active < count && (
          <div role="tooltip" className="pointer-events-none absolute top-0 rounded-lg bg-slate-900 px-3 py-2 text-white"
            style={active < count / 2 ? { left: '0' } : { right: '0' }}>{description(active)}</div>
        )}
      </div>
      {!area && <div className="flex justify-center gap-4">{series.map(s => (
        <span key={s.name}><span style={{ color: s.color }}>■</span> {s.name}</span>
      ))}</div>}
    </div>
  );
}

export function StatusRing({ entries }: { entries: Datum[] }) {
  const total = entries.reduce((sum, item) => sum + item.value, 0);
  const [active, setActive] = useState<string | null>(null);
  const selected = entries.find(item => item.name === active);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3" role="group" aria-label="Generations by status">
      <svg className="h-40 w-40" viewBox="0 0 160 160" aria-hidden="true">
        <circle cx="80" cy="80" r="60" strokeWidth="30" fill="none" stroke="#f1f5f9" />
        {total > 0 && entries.map(({ name, value, color }, i) => {
          const start = entries.slice(0, i).reduce((sum, item) => sum + item.value, 0);
          return <circle key={name} cx="80" cy="80" r="60" transform="rotate(-90 80 80)" pathLength="100"
            strokeDasharray={`${100 * value / total} 100`} strokeDashoffset={-100 * start / total}
            strokeWidth={name === active ? 34 : 30} fill="none" stroke={color}
            onMouseEnter={() => setActive(name)} onMouseLeave={() => setActive(null)} />;
        })}
        <text x="80" y="85" textAnchor="middle" fontSize="14" fill="#334155">{selected?.value ?? total}</text>
      </svg>
      <div className="flex flex-wrap justify-center gap-2 text-xs text-slate-600">
        {entries.map(item => <button type="button" key={item.name} onFocus={() => setActive(item.name)}
          onBlur={() => setActive(null)} onMouseEnter={() => setActive(item.name)} onMouseLeave={() => setActive(null)}
          onClick={() => setActive(item.name)} className={active === item.name ? 'font-bold' : ''}>
          <span style={{ color: item.color }}>●</span> {item.name} {item.value}
        </button>)}
      </div>
    </div>
  );
}
