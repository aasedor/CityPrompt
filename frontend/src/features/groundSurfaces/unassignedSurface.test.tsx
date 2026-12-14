import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { ZONE_TYPE_CONFIG } from '@/types';
import { NEW_GROUND_SURFACE_PROPERTIES, chooseGroundSurface, groundSurfaceFor, isUnassignedGroundSurface } from './groundSurfaces';
import { authoredSurfaceSourceIdentity } from './groundSurfaceCapture';
import { GroundSurfacePanel } from './GroundSurfacePanel';
import { StudentStepPanel } from '@/features/projects/StudentWorkflow';

const surface = (properties: SiteZone['properties']): SiteZone => ({ id: 'g', project_id: 'p', zone_type: 'development_area', color: '#0891B2',
  sort_order: 0, created_at: '', updated_at: '', properties, coordinates: [[0, 0], [0.0001, 0], [0.0001, 0.0001], [0, 0.0001]] });

describe('unassigned ground surfaces', () => {
  it('start as stored grass with an unassigned flag, so captures and the server see a valid finish', () => {
    const zone = surface(NEW_GROUND_SURFACE_PROPERTIES);
    expect(groundSurfaceFor(zone)?.id).toBe('grass');
    expect(isUnassignedGroundSurface(zone)).toBe(true);
    expect(authoredSurfaceSourceIdentity(zone)).toContain('"grass"');
  });
  it('drop the flag once a finish is chosen', () => {
    const next = chooseGroundSurface(NEW_GROUND_SURFACE_PROPERTIES, 'asphalt');
    expect(next).toEqual({ ground_surface_material: 'asphalt' });
    expect(isUnassignedGroundSurface(surface(next))).toBe(false);
  });
  it('use a ground colour that no longer reads as the amber site boundary', () => {
    expect(ZONE_TYPE_CONFIG.development_area.color.toLowerCase()).not.toBe(ZONE_TYPE_CONFIG.site_boundary.color.toLowerCase());
    expect(ZONE_TYPE_CONFIG.development_area.color).toBe('#0891B2');
  });
  it('ask for a finish in the panel and save the chosen one without the flag', () => {
    const onChange = vi.fn();
    render(<GroundSurfacePanel zone={surface(NEW_GROUND_SURFACE_PROPERTIES)} disabled={false} onChange={onChange} onClose={vi.fn()} onDelete={vi.fn()} onCopy={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('no finish is chosen yet');
    expect(screen.getByRole('combobox', { name: 'Surface finish' })).toHaveValue('');
    fireEvent.change(screen.getByRole('combobox', { name: 'Surface finish' }), { target: { value: 'red_brick' } });
    expect(onChange).toHaveBeenCalledWith({ ground_surface_material: 'red_brick' });
  });
  it('warn in Present and offer to use grass for all', () => {
    const onUseGrassForAll = vi.fn(), onDesign = vi.fn();
    render(<StudentStepPanel step="present" hasSite canRender renderReason="" unassignedSurfaceCount={2} onUseGrassForAll={onUseGrassForAll}
      onSite={vi.fn()} onDesign={onDesign} onImage={vi.fn()} onVideo={vi.fn()} onRefreshLandscape={vi.fn()} />);
    expect(screen.getByText(/2 ground surfaces have no finish yet/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Use grass for all' }));
    expect(onUseGrassForAll).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Choose finishes' }));
    expect(onDesign).toHaveBeenCalledOnce();
  });
});
