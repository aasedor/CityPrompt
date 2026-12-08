import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SiteZone } from '@/types';
import { mergeLegendEntries, ZoneLegend } from './ZoneLegend';

const road = (id: string, name = 'Local street') => ({ id, zone_type: 'road', name, color: '#6B7280', properties: {}, coordinates: [] }) as unknown as SiteZone;

describe('plan legend (P4)', () => {
  it('shows one row per label and colour with a count instead of repeating entries', () => {
    render(<ZoneLegend siteZones={[road('a'), road('b'), road('c'), road('d', 'Lane')]} />);
    fireEvent.click(screen.getByRole('button', { name: /Legend/ }));
    expect(screen.getByText('Local street ×3')).toBeInTheDocument();
    expect(screen.getByText('Lane')).toBeInTheDocument();
    expect(screen.queryAllByText(/Local street/)).toHaveLength(1);
  });

  it('keeps entries apart when the colour differs', () => {
    const merged = mergeLegendEntries([
      { key: '1', label: 'Park', color: '#16a34a' }, { key: '2', label: 'park', color: '#16A34A' }, { key: '3', label: 'Park', color: '#65a30d' },
    ]);
    expect(merged.map(entry => [entry.label, entry.count])).toEqual([['Park', 2], ['Park', 1]]);
  });
});
