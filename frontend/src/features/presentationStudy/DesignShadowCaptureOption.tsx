import { useId } from 'react';
import type { StudyTime } from './solarPosition';
import { minuteLabel } from './shadowStudySettings';

export function DesignShadowCaptureOption({ time, checked, disabled, onChange }: {
  time: StudyTime;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const timeLabelId = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-xs">
      <label className="flex min-h-9 cursor-pointer items-center gap-2 font-semibold">
        <input
          type="checkbox"
          aria-describedby={timeLabelId}
          checked={checked}
          disabled={disabled}
          onChange={event => onChange(event.target.checked)}
          className="h-4 w-4 shrink-0 accent-teal-800"
        />
        Include design shadows
      </label>
      <span id={timeLabelId}>{time.date} · {minuteLabel(Math.round(time.hour * 60))} Alberta Time</span>
    </div>
  );
}
