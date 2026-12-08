import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { ProjectExportButton } from './ProjectExportButton';

const site = { id: 's', project_id: 'p', zone_type: 'site_boundary', color: '#888', sort_order: 0, created_at: '', updated_at: '',
  coordinates: [[-114.07, 50.95], [-114.069, 50.95], [-114.069, 50.951], [-114.07, 50.951]] } as SiteZone;

describe('Export plan', () => {
  it('downloads a ZIP of the drawing and reports what it exported', () => {
    const createObjectURL = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<ProjectExportButton projectName="Group 3" zones={[site]} />);
    fireEvent.click(screen.getByRole('button', { name: /Export plan/ }));
    expect(screen.getByText(/Google 3D city can't be exported/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Download ZIP' }));
    expect(click).toHaveBeenCalledOnce();
    expect(screen.getByRole('status')).toHaveTextContent('Exported 1 shapes to Group-3-export.zip.');
  });
  it('explains when there is nothing to export', () => {
    render(<ProjectExportButton projectName="Empty" zones={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /Export plan/ }));
    expect(screen.getByRole('button', { name: 'Download ZIP' })).toBeDisabled();
  });
});
