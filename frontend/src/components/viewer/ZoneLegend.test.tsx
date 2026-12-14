import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { planMapZoneFeatures } from './planMapZones';
import { ZoneLegend } from './ZoneLegend';

function zone(id: string, zone_type: SiteZone['zone_type'], name: string, color = '#6B7280'): SiteZone {
  return { id, zone_type, name, color, properties: {}, coordinates: [[0, 0], [1, 0], [1, 1]],
    project_id: 'project', sort_order: 0, created_at: '', updated_at: '' };
}

const legendProps = {
  showLabels: true,
  hiddenCategories: new Set<never>(),
  onToggleCategory: () => {},
  onToggleLabels: () => {},
};

describe('plan legend (P4)', () => {
  it('lists each category once, even when object labels and colours differ', () => {
    const zones = [
      zone('a', 'road', 'Local street'), zone('b', 'road', 'Lane', '#592c3a'),
      zone('c', 'building', 'Library'), zone('d', 'residential', 'Row houses'),
    ];
    render(<ZoneLegend {...legendProps} siteZones={zones} />);
    fireEvent.click(screen.getByRole('button', { name: /Legend/ }));
    const streets = screen.getByRole('checkbox', { name: 'Streets and paths ×2' });
    const buildings = screen.getByRole('checkbox', { name: 'Buildings ×2' });
    expect(streets).toBeChecked();
    expect(buildings).toBeChecked();
    expect(screen.queryByText('Lane')).not.toBeInTheDocument();
    const [street, lane, building] = planMapZoneFeatures(zones);
    expect(street.properties?.color).toBe(lane.properties?.color);
    expect(street.properties?.color).not.toBe(building.properties?.color);
    expect(streets.closest('label')?.querySelector('[aria-hidden="true"]')).toHaveStyle({ backgroundColor: street.properties?.color });
  });

  it('keeps a hidden category listed and controls overall label visibility', () => {
    const onToggleCategory = vi.fn();
    const onToggleLabels = vi.fn();
    render(<ZoneLegend {...legendProps} siteZones={[zone('a', 'road', 'Local street')]}
      hiddenCategories={new Set(['road'])} showLabels={false}
      onToggleCategory={onToggleCategory} onToggleLabels={onToggleLabels} />);
    fireEvent.click(screen.getByRole('button', { name: /Legend/ }));
    const streets = screen.getByRole('checkbox', { name: 'Streets and paths ×1' });
    const labels = screen.getByRole('checkbox', { name: 'Show map labels' });
    expect(streets).not.toBeChecked();
    expect(labels).not.toBeChecked();
    fireEvent.click(streets);
    fireEvent.click(labels);
    expect(onToggleCategory).toHaveBeenCalledWith('road');
    expect(onToggleLabels).toHaveBeenCalledOnce();
  });

  it('submits the selected zone’s label settings as a display-only edit', async () => {
    const selectedZone = zone('a', 'road', 'Local street');
    const onSaveLabel = vi.fn().mockResolvedValue(undefined);
    render(<ZoneLegend {...legendProps} siteZones={[selectedZone]} selectedZone={selectedZone}
      onSaveLabel={onSaveLabel} />);
    fireEvent.click(screen.getByRole('button', { name: /Legend/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Map label' }), { target: { value: '  Market Lane  ' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hide this label' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save label' }));
    await waitFor(() => expect(onSaveLabel).toHaveBeenCalledWith('a', { map_label: 'Market Lane', map_label_hidden: true }));
  });

  it('uses saved labels and hides a single label without hiding its polygon', () => {
    const defaultStreet = zone('a', 'road', 'Local street');
    const renamedStreet = { ...zone('b', 'road', 'Local street'), properties: { map_label: 'Market Lane' } };
    const hiddenStreet = { ...zone('c', 'road', 'Service street'), properties: { map_label_hidden: true } };
    const features = planMapZoneFeatures([defaultStreet, renamedStreet, hiddenStreet]);
    expect(features.map(feature => feature.properties?.label)).toEqual(['Local street', 'Market Lane', '']);
    expect(features[2].geometry.coordinates).toEqual([[[0, 0], [1, 0], [1, 1], [0, 0]]]);
  });
});
