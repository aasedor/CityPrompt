import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { RenderStyleGuideButton } from './RenderStyleGuideButton';
import type { RenderStyleGuideProps, StyleGroup } from './renderStyleGuideData';

export function RenderPanelHeading({ title, icon, description, onClose, closeLabel, children }: {
  title: string;
  icon: ReactNode;
  description?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  children?: ReactNode;
}) {
  return <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-current/20 px-3 py-2">
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span aria-hidden className="street-view-badge flex h-8 w-8 shrink-0 items-center justify-center rounded-full">{icon}</span>
      <div>
        <h3 className="text-sm font-black">{title}</h3>
        {description && <p className="text-xs opacity-75">{description}</p>}
      </div>
    </div>
    {(children || onClose) && <div className="flex flex-wrap items-center gap-2">
      {children}
      {onClose && <button type="button" aria-label={closeLabel ?? 'Close'} onPointerDown={event => event.stopPropagation()}
        onClick={event => { event.stopPropagation(); onClose(); }}
        className="street-view-close-button flex h-9 w-9 items-center justify-center rounded-full transition max-sm:h-11 max-sm:w-11">
        <X size={16} aria-hidden />
      </button>}
    </div>}
  </header>;
}

export function RenderStyleChoices({ groups, disabled, ...guide }: RenderStyleGuideProps & {
  groups: readonly StyleGroup[];
  disabled?: boolean;
}) {
  const { styles, selectedStyle, onStyle, isStyleDisabled, styleHint } = guide;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <h4 className="text-xs font-black">Style</h4>
      <RenderStyleGuideButton {...guide} groups={groups} disabled={disabled} />
    </div>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] items-start gap-x-4 gap-y-2">
      {groups.map(group => <fieldset key={group.label} className="min-w-0 border-t border-current/20">
        <legend className="pr-2 text-xs font-bold">{group.label}</legend>
        <div className="flex flex-wrap gap-1 pt-1">
        {group.ids.map(id => {
          const option = styles.find(choice => choice.id === id);
          return option && <button key={id} type="button" aria-pressed={selectedStyle === id}
            disabled={disabled || isStyleDisabled?.(id)} title={styleHint?.(id)} onClick={() => onStyle(id)}
            className={`street-view-style-pill min-h-8 rounded-full px-2 text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-40 max-sm:min-h-10 ${selectedStyle === id ? 'street-view-style-pill--active' : 'street-view-style-pill--idle'}`}>
            {option.label}
          </button>;
        })}
        </div>
      </fieldset>)}
    </div>
  </>;
}

export function RenderEntourageControls({ people, vehicles, onPeople, onVehicles, disabled }: {
  people: boolean;
  vehicles: boolean;
  onPeople: (checked: boolean) => void;
  onVehicles: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return <fieldset className="flex flex-wrap gap-x-4 gap-y-1" disabled={disabled}>
    <legend className="sr-only">People and vehicles</legend>
    {[
      { label: 'Add People', checked: people, onChange: onPeople },
      { label: 'Add Vehicles', checked: vehicles, onChange: onVehicles },
    ].map(({ label, checked, onChange }) => <label key={label} className="flex min-h-8 cursor-pointer items-center gap-1.5 text-xs font-semibold max-sm:min-h-11">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} className="h-4 w-4 accent-[#ff9f0a]" />
      {label}
    </label>)}
  </fieldset>;
}

export function RenderPrompt({ value, onChange, disabled }: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return <label htmlFor={id} className="block text-xs font-bold">
    Custom prompt <span className="font-normal opacity-65">(optional)</span>
    <textarea id={id} rows={1} spellCheck lang="en-CA" value={value} disabled={disabled}
      placeholder="Describe the lighting, atmosphere, or details you want…"
      onChange={event => onChange(event.target.value)}
      className="mt-1 block min-h-9 max-h-28 w-full resize-y rounded-lg border-2 border-slate-400 bg-white px-2 py-1.5 text-xs font-normal text-slate-900 [field-sizing:content] placeholder:text-slate-500 focus:min-h-16 focus:border-amber-600 disabled:opacity-60" />
  </label>;
}

export function RenderMoreOptions({ children }: { children: ReactNode }) {
  return <details className="shrink-0 border-y border-current/20">
    <summary className="min-h-9 cursor-pointer px-3 py-2.5 text-xs font-bold max-sm:min-h-11">More options</summary>
    <div className="bg-slate-900 text-white">{children}</div>
  </details>;
}

export function RenderPrimaryButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} type="button"
    className={`street-view-generate-button flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-black transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${className}`} />;
}

export function RenderResultCard({ imageUrl, alt, label, error, onOpen, compact, children }: {
  imageUrl: string;
  alt: string;
  label?: string;
  error?: string;
  onOpen: () => void;
  compact?: boolean;
  children?: ReactNode;
}) {
  const image = <img src={imageUrl} alt={alt}
    className={`w-full object-contain ${compact ? 'h-28' : 'max-h-[42dvh]'}`} />;
  return <figure className="relative overflow-hidden rounded-lg border border-slate-600 bg-slate-950 text-white">
    {error ? image : <button type="button" onClick={onOpen} className="block w-full cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-amber-300" title="Click to enlarge">
      {image}
    </button>}
    {label && <figcaption className={`pointer-events-none absolute left-2 top-2 rounded px-2 py-1 text-[10px] font-bold ${error ? 'bg-red-700' : 'bg-black/75'}`}>{label}</figcaption>}
    {(children || error) && <div className="flex items-center justify-between gap-2 bg-black/90 px-2 py-1.5 text-xs">
      {error ? <span className="text-red-200">{error}</span> : children}
    </div>}
  </figure>;
}
