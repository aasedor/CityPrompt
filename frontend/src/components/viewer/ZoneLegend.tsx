import { useId, useMemo, useState, type FormEvent } from 'react';
import type { PlanMapLabelEdit, SiteZone } from '@/types';
import { automaticPlanMapLabel, PLAN_MAP_CATEGORIES, planMapCategory, type PlanMapCategory } from './planMapZones';

interface ZoneLegendProps {
  siteZones: SiteZone[];
  hiddenCategories: ReadonlySet<PlanMapCategory>;
  showLabels: boolean;
  onToggleCategory: (category: PlanMapCategory) => void;
  onToggleLabels: () => void;
  selectedZone?: SiteZone;
  onSaveLabel?: (zoneId: string, edit: PlanMapLabelEdit) => Promise<unknown>;
}

function CategorySwatch({ category }: { category: PlanMapCategory }) {
  const { color } = PLAN_MAP_CATEGORIES[category];
  return <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm"
    style={category === 'site_boundary' ? { border: `2px solid ${color}`, backgroundColor: 'white' } : { backgroundColor: color }} />;
}

function MapLabelEditor({ zone, onSave }: {
  zone: SiteZone;
  onSave: NonNullable<ZoneLegendProps['onSaveLabel']>;
}) {
  const savedLabel = zone.properties?.map_label ?? '';
  const savedHidden = zone.properties?.map_label_hidden === true;
  const [labelDraft, setLabelDraft] = useState<string>();
  const [hiddenDraft, setHiddenDraft] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  const label = labelDraft ?? savedLabel;
  const trimmedLabel = label.trim();
  const hidden = hiddenDraft ?? savedHidden;
  const dirty = trimmedLabel !== savedLabel || hidden !== savedHidden;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || saving) return;
    const edit: PlanMapLabelEdit = {};
    if (trimmedLabel !== savedLabel) edit.map_label = trimmedLabel || null;
    if (hidden !== savedHidden) edit.map_label_hidden = hidden;
    setSaving(true);
    try {
      await onSave(zone.id, edit);
      setLabelDraft(undefined);
      setHiddenDraft(undefined);
    } catch {
      // The zone save reports its error. Keep this draft available to retry.
    } finally {
      setSaving(false);
    }
  }

  return <form onSubmit={save} className="mt-2 space-y-2 border-t border-white/15 pt-2">
    <label className="block space-y-1 font-medium">
      <span>Map label</span>
      <input value={label} onChange={event => setLabelDraft(event.target.value)}
        placeholder={automaticPlanMapLabel(zone)} disabled={saving}
        className="block w-full rounded-md border border-gray-500 bg-gray-800 px-2 py-1.5 text-sm text-white" />
    </label>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={hidden} disabled={saving} onChange={event => setHiddenDraft(event.target.checked)} />
        Hide this label
      </label>
      <button type="submit" disabled={!dirty || saving}
        className="min-h-8 rounded-md bg-white px-2 font-semibold text-gray-900 disabled:opacity-50">
        {saving ? 'Saving…' : 'Save label'}
      </button>
    </div>
  </form>;
}

export function ZoneLegend({
  siteZones, hiddenCategories, showLabels, onToggleCategory, onToggleLabels, selectedZone, onSaveLabel,
}: ZoneLegendProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const panelId = useId();
  const entries = useMemo(() => {
    const counts = new Map<PlanMapCategory, number>();
    for (const zone of siteZones) {
      const category = planMapCategory(zone);
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
    return (Object.keys(PLAN_MAP_CATEGORIES) as PlanMapCategory[])
      .filter(category => counts.has(category))
      .map(category => ({ category, count: counts.get(category) }));
  }, [siteZones]);

  if (entries.length === 0) return null;
  return (
    <div onKeyDown={event => event.stopPropagation()} className="absolute bottom-9 left-3 z-10 flex max-h-[80%] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-lg border border-gray-600 bg-gray-900/95 text-gray-100 shadow-lg backdrop-blur-sm">
      <button type="button" aria-expanded={isExpanded} aria-controls={panelId}
        onClick={() => setIsExpanded(value => !value)}
        className="flex min-h-9 shrink-0 items-center gap-2 px-3 text-sm font-semibold hover:bg-gray-800">
        {!isExpanded && entries.slice(0, 4).map(({ category }) => <CategorySwatch key={category} category={category} />)}
        Legend
        <span aria-hidden="true" className="ml-auto pl-1">{isExpanded ? '−' : '+'}</span>
      </button>
      <div id={panelId} hidden={!isExpanded} className="w-64 max-w-full overflow-y-auto border-t border-white/15 px-3 pb-3 text-sm">
        <ul className="py-1">
          {entries.map(({ category, count }) => <li key={category}>
            <label className="flex min-h-8 items-center gap-2">
              <input type="checkbox" checked={!hiddenCategories.has(category)} onChange={() => onToggleCategory(category)} />
              <CategorySwatch category={category} />
              <span>{PLAN_MAP_CATEGORIES[category].label} ×{count}</span>
            </label>
          </li>)}
        </ul>
        <label className="flex min-h-8 items-center gap-2 border-t border-white/15 pt-1">
          <input type="checkbox" checked={showLabels} onChange={onToggleLabels} />
          Show map labels
        </label>
        {selectedZone && onSaveLabel
          ? <MapLabelEditor key={selectedZone.id} zone={selectedZone} onSave={onSaveLabel} />
          : <p className="mt-1 text-xs text-gray-300">Select an object on the map to edit its label.</p>}
      </div>
    </div>
  );
}
