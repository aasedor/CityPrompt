import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { ProjectExportButton } from './ProjectExportButton';

vi.mock('./projectGlb',()=>({
  buildProjectGlb: vi.fn(async()=>({ bytes: new Uint8Array([0x67,0x6c,0x54,0x46]), notices: [] })),
}));

const site = { id: 's', project_id: 'p', zone_type: 'site_boundary', color: '#888', sort_order: 0, created_at: '', updated_at: '',
  coordinates: [[-114.07, 50.95], [-114.069, 50.95], [-114.069, 50.951], [-114.07, 50.951]] } as SiteZone;

describe('Export plan', () => {
  it('downloads a ZIP of the drawing and reports what it exported', async () => {
    const createObjectURL = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<ProjectExportButton projectName="Group 3" zones={[site]} />);
    fireEvent.click(screen.getByRole('button', { name: /Export project/ }));
    expect(screen.getByLabelText('SVG and PDF scale')).toHaveValue('1000');
    expect(screen.getByText(/flat site datum/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Download ZIP' }));
    await waitFor(()=>expect(click).toHaveBeenCalledOnce());
    expect(await screen.findByRole('status')).toHaveTextContent('Exported 1 shape to Group-3-export.zip.');
    click.mockRestore();
    vi.unstubAllGlobals();
  });
  it('explains when there is nothing to export', () => {
    render(<ProjectExportButton projectName="Empty" zones={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /Export project/ }));
    expect(screen.getByRole('button', { name: 'Download ZIP' })).toBeDisabled();
  });
});
