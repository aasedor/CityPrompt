import type { ReactNode } from 'react';

/** The Site menu, in the order Andrew set for the January 2027 release (S1). */
export const SITE_MENU_SECTIONS = [
  { id: 'site-context', title: 'Site Context', intro: 'What exists in and around your site.' },
  { id: 'land-use', title: 'Land Use', intro: 'What the land-use bylaw allows, and your own rezoning study.' },
  { id: 'policy', title: 'Policy', intro: 'Plans and policies for your site and its surroundings.' },
] as const;

export type SiteMenuSectionId = typeof SITE_MENU_SECTIONS[number]['id'];

/**
 * Renders the three Site sections, Site Context open and the others closed.
 * The same component is used in the Site step and in the Map layers drawer so
 * both always show the same order. Each section's items render in the order
 * given; empty items are skipped.
 */
export function SiteMenuSections({ sections, className = 'rounded-2xl border border-slate-300 bg-white/95 p-3', onOpen }: {
  sections: Record<SiteMenuSectionId, ReactNode[]>; className?: string;
  /** Called when a closed section is opened, e.g. to start loading its maps early. */
  onOpen?: Partial<Record<SiteMenuSectionId, () => void>>;
}) {
  return <>
    {SITE_MENU_SECTIONS.map(section => {
      const items = sections[section.id].filter(Boolean);
      if (items.length === 0) return null;
      return <details key={section.id} open={section.id === 'site-context'} className={className} aria-label={section.title} data-site-section={section.id}
        onToggle={event => { if ((event.currentTarget as HTMLDetailsElement).open) onOpen?.[section.id]?.(); }}>
        <summary className="min-h-11 cursor-pointer text-sm font-bold">{section.title}</summary>
        <p className="mb-3 text-xs text-slate-600">{section.intro}</p>
        <div className="space-y-3">{items.map((item, index) => <div key={index}>{item}</div>)}</div>
      </details>;
    })}
  </>;
}
