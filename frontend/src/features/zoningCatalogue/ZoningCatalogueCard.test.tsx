import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CatalogueMatches, ZoningCatalogueCard } from './ZoningCatalogueCard';
import directControlBylaws from './directControlBylaws.json';
import type { ZoneInspection } from './types';

const zone = (designation: string): ZoneInspection => ({ id: 'zone', label: 'Homes', source: 'Proposed land-use study', district: { designation } });

describe('zoning catalogue panel', () => {
  it('updates both lists when a student rezones, preserving the correct bylaw links', () => {
    const { rerender } = render(<CatalogueMatches zone={zone('R-CG')} />);
    const list = screen.getByRole('region', { name: 'Discretionary use candidates' });
    expect(within(list).getByRole('heading', { name: 'Discretionary use candidates (6)' })).toBeInTheDocument();
    expect(within(list).getByRole('heading', { name: 'Juniper Courtyard Cottages' })).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: 'Semi-detached Dwelling · s.527(2)' })).toHaveAttribute('href', expect.stringContaining('#section527'));
    rerender(<CatalogueMatches zone={zone('R-G')} />);
    expect(within(screen.getByRole('region', { name: 'Permitted use candidates' })).getByRole('heading', { name: 'Permitted use candidates (10)' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Discretionary use candidates' })).getByRole('heading', { name: 'Discretionary use candidates (0)' })).toBeInTheDocument();
  });
  it('shows the declared program, conditions and evidence alongside the actual use definition', () => {
    render(<CatalogueMatches zone={zone('R-G')} />);
    const list = screen.getByRole('region', { name: 'Permitted use candidates' });
    const row = within(list).getByRole('heading', { name: 'Charcoal Gable Fourplex' }).closest('li')!;
    expect(within(row).getByText(/Classroom program: four side-by-side/)).toBeInTheDocument();
    expect(within(row).getByText(/every home must face a public street/)).toBeInTheDocument();
    fireEvent.click(within(row).getByText('Classroom program · basis'));
    expect(row.querySelector('details')).toHaveAttribute('open');
    expect(within(row).getByRole('link', { name: 'What “Rowhouse Building” means · s.287' })).toHaveAttribute('href', expect.stringContaining('#section287'));
  });
  it('shows the shared C-COR1 qualification once and keeps both cited uses', () => {
    render(<CatalogueMatches zone={zone('C-COR1')} />);
    fireEvent.click(screen.getByText(/^More information needed/));
    const row = within(screen.getByRole('heading', { name: 'Inglewood Corner Merchants' }).closest('li')!);
    expect(row.getByRole('link', { name: 'Office · s.777(2)' })).toBeInTheDocument();
    expect(row.getByRole('link', { name: 'Retail and Consumer Service · s.777(2)' })).toBeInTheDocument();
    expect(row.getAllByText(/^This route depends on an existing building/)).toHaveLength(1);
  });
  it('focuses on selection and supports Escape and the close button', () => {
    const close = vi.fn();
    const { rerender } = render(<ZoningCatalogueCard zone={zone('M-C1')} onClose={close} />);
    const panel = screen.getByRole('region', { name: 'M-C1' });
    expect(panel).toHaveFocus();
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Close zoning catalogue' }));
    expect(close).toHaveBeenCalledTimes(2);
    rerender(<ZoningCatalogueCard zone={null} onClose={close} />);
    expect(screen.queryByRole('region', { name: 'M-C1' })).not.toBeInTheDocument();
  });
  it('explains custom and Direct Control designations without fabricated matches', () => {
    const { rerender } = render(<CatalogueMatches zone={zone('DC106Z82')} />);
    expect(screen.getByText(/Direct Control districts have their own rules/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Permitted use candidates' })).not.toBeInTheDocument();
    rerender(<CatalogueMatches zone={{ ...zone('R-G'), custom: true }} />);
    expect(screen.getByText(/This is a custom zone/)).toBeInTheDocument();
  });
  it.each([
    ['DC128D2014SITE3', '128D2014', '2014/2014d128.pdf'],
    ['DC100Z2006SITE1A', '100Z2006', '2006/2006z100.pdf'],
    ['DC72Z86SITEB', '72Z86', '1986/1986z72.pdf'],
    ['106Z82 (DC)', '106Z82', '1982/1982z106.pdf'],
  ])('links the selected Direct Control designation %s to its indexed City bylaw', async (designation, bylaw, file) => {
    const fetchIndex = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(directControlBylaws));
    try {
      render(<ZoningCatalogueCard zone={zone(designation)} onClose={() => {}} />);
      const card = screen.getByRole('region', { name: designation });
      const link = await within(card).findByRole('link', { name: `Read Direct Control bylaw ${bylaw}` });
      expect(link).toHaveAttribute('href', `https://www.calgary.ca/content/dam/www/pda/pd/documents/direct-control-districts/${file}`);
    } finally {
      fetchIndex.mockRestore();
    }
  });
  it('keeps missing thumbnails from becoming broken-image cards', () => {
    const { container } = render(<CatalogueMatches zone={zone('R-G')} />);
    const img = container.querySelector('img')!;
    const label = img.closest('li')!.querySelector('h4')!.textContent!;
    fireEvent.error(img);
    expect(screen.getByLabelText('Preview unavailable')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: label })).toBeInTheDocument();
  });
  it('opens park districts on the park list with cited use definitions and an explicit height scope', () => {
    render(<CatalogueMatches zone={zone('S-SPR')} />);
    expect(screen.getByRole('button', { name: 'Parks (58)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'Permitted use candidates (44)' })).toBeInTheDocument();
    const review = screen.getByText(/^More information needed/).closest('details')!;
    fireEvent.click(within(review).getByText(/^More information needed/));
    expect(within(review).getByRole('heading', { name: 'Basketball court only' })).toBeInTheDocument();
    expect(screen.getByText(/Land use only\. Buildings, shelters/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'What “Park” means · s.249' })[0]).toHaveAttribute('href', expect.stringContaining('&alpha=P#section249'));
    expect(screen.getAllByRole('link', { name: 'What “Outdoor Recreation Area” means · s.248' })[0]).toHaveAttribute('href', expect.stringContaining('&alpha=O#section248'));
    expect(screen.queryByText('Height unverified')).not.toBeInTheDocument();
  });
  it('updates park permission lists on rezoning and keeps buildings separately selectable', () => {
    const { rerender } = render(<CatalogueMatches zone={zone('R-CG')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Parks (58)' }));
    expect(screen.getByRole('heading', { name: 'Permitted use candidates (31)' })).toBeInTheDocument();
    rerender(<CatalogueMatches zone={zone('S-R')} />);
    expect(screen.getByRole('heading', { name: 'Discretionary use candidates (14)' })).toBeInTheDocument();
    const discretionary = screen.getByRole('region', { name: 'Discretionary use candidates' });
    expect(within(discretionary).getByRole('heading', { name: 'Basketball park' })).toBeInTheDocument();
    expect(within(discretionary).getByRole('heading', { name: 'Terraced performance lawn' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Buildings \(\d+\)$/ }));
    expect(screen.queryByRole('heading', { name: 'Basketball park' })).not.toBeInTheDocument();
  });
  it('keeps full downtown use lists, conditional rules and permitting in five closed dropdowns', () => {
    render(<ZoningCatalogueCard zone={zone('CR20-C20/R20')} onClose={vi.fn()} />);
    for (const title of ['Uses', 'Setbacks', 'Parcel and building limits', 'Parking, access and landscaping', 'How approval works']) {
      expect(screen.getByText(title, { exact: true }).closest('details')).not.toHaveAttribute('open');
    }
    fireEvent.click(screen.getByText('Uses', { exact: true }));
    const uses = screen.getByRole('region', { name: 'Permitted uses' });
    expect(within(uses).getByText('Protective and Emergency Service')).toBeVisible();
    expect(within(uses).getByText('Veterinary Clinic')).toBeVisible();
    expect(within(uses).getByText('Inside an existing approved building.')).toBeVisible();
    fireEvent.click(screen.getByText('Parcel and building limits'));
    expect(screen.getByText(/base floor area ratio is 3\.0/i)).toBeVisible();
    expect(screen.getByRole('link', { name: /1332/ })).toHaveAttribute('href', expect.stringMatching(/div=3.*#section1332/));
  });
  it('resets the open section when the same drawing is assigned a different district', () => {
    const { rerender } = render(<ZoningCatalogueCard zone={zone('M-C1 d75')} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Parcel and building limits'));
    expect(screen.getByText(/mapped density limit is 75 units\/ha/i)).toBeVisible();
    rerender(<ZoningCatalogueCard zone={zone('CR20-C20/R20')} onClose={vi.fn()} />);
    expect(screen.getByText('Parcel and building limits').closest('details')).not.toHaveAttribute('open');
    expect(screen.queryByText(/mapped density limit is 75/i)).not.toBeInTheDocument();
  });
  it('opens on the district rules, with height and uses linked to the bylaw, then the catalogue one click away (S7)', () => {
    render(<ZoningCatalogueCard zone={zone('R-CG')} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Parcel and building limits'));
    expect(screen.getByRole('link', { name: '10 m maximum · s.541' })).toHaveAttribute('href', expect.stringContaining('#section541'));
    fireEvent.click(screen.getByText('Uses', { exact: true }));
    const permitted = screen.getByRole('region', { name: 'Permitted uses' });
    expect(within(permitted).getAllByRole('link').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('Setbacks', { exact: true }));
    expect(screen.getByRole('link', { name: 's.537' })).toHaveAttribute('href', expect.stringContaining('#section537'));
    expect(screen.getByRole('link', { name: /Read R-CG district bylaw/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Permitted use candidates' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Which catalogue buildings and parks fit?' }));
    expect(screen.getByRole('region', { name: 'Permitted use candidates' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '← District rules' }));
    expect(screen.getByText('Uses', { exact: true }).closest('details')).not.toHaveAttribute('open');
  });
  it('links a multi-section built-form rule to its first section', () => {
    render(<ZoningCatalogueCard zone={zone('C-N2')} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Setbacks', { exact: true }));
    expect(screen.getByRole('link', { name: 's.731, 732' })).toHaveAttribute('href', expect.stringMatching(/#section731$/));
  });
});

