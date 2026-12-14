import { useId } from 'react';
import { SHADOW_SEASONS } from './solarPosition';

const MS_PER_DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_MARKS = [['Jan', '01-01'], ['Mar', '03-01'], ['Jun', '06-01'], ['Sep', '09-01'], ['Dec', '12-01']];
const presetButton = 'min-h-11 rounded-md border border-slate-400 px-2 text-xs font-semibold hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:opacity-50';

const utcMidnight = (date: string) => Date.parse(date + 'T00:00:00Z');

export default function ShadowCalendarControl({ date, onChange, disabled }: {
  date: string;
  onChange: (date: string) => void;
  disabled?: boolean;
}) {
  const sliderId = useId();
  const year = date.slice(0, 4);
  const start = utcMidnight(year + '-01-01');
  const end = utcMidnight(year + '-12-31');
  const selectedDay = new Date(utcMidnight(date));
  const dayOfYear = (selectedDay.getTime() - start) / MS_PER_DAY + 1;
  const daysInYear = (end - start) / MS_PER_DAY + 1;
  const dateLabel = [selectedDay.getUTCDate(), MONTHS[selectedDay.getUTCMonth()], year].join(' ');

  return (
    <div className="space-y-2">
      <div>
        <div className="flex items-baseline justify-between gap-2 text-xs font-semibold">
          <label htmlFor={sliderId}>Time of year</label>
          <output htmlFor={sliderId} aria-live="off">{dateLabel}</output>
        </div>
        <input id={sliderId} type="range" min={1} max={daysInYear} step={1}
          value={dayOfYear} disabled={disabled} aria-valuetext={dateLabel}
          className="block h-10 w-full accent-teal-800 focus-visible:outline-2 focus-visible:outline-teal-800"
          onChange={event => {
            const dayOffset = event.currentTarget.valueAsNumber - 1;
            onChange(new Date(start + dayOffset * MS_PER_DAY).toISOString().slice(0, 10));
          }} />
        <div aria-hidden="true" className="relative mx-2 h-5 text-[10px] leading-tight text-slate-600">
          {MONTH_MARKS.map(([label, monthDay]) => {
            const position = (utcMidnight(year + '-' + monthDay) - start) / (end - start) * 100;
            return (
              <span key={monthDay} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: position + '%' }}>
                <span className="mx-auto block h-1 w-px bg-slate-400" />
                {label}
              </span>
            );
          })}
        </div>
      </div>
      <label className="block text-xs font-semibold">Study date
        <input type="date" value={date} disabled={disabled}
          className="mt-1 block min-h-11 w-full min-w-0 rounded border border-slate-400 p-1"
          onChange={event => {
            const nextDate = event.currentTarget.value;
            if (/^\d{4}-\d{2}-\d{2}$/.test(nextDate) && Number.isFinite(utcMidnight(nextDate))) onChange(nextDate);
          }} />
      </label>
      <div className="grid grid-cols-2 gap-1">
        {SHADOW_SEASONS.map(([label, monthDay]) => (
          <button key={monthDay} type="button" className={presetButton} disabled={disabled}
            onClick={() => onChange(year + '-' + monthDay)}>{label}</button>
        ))}
      </div>
    </div>
  );
}
