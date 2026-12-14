import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/store';
import { LandingPage } from './LandingPage';
import { guideExample } from '@/components/viewer/renderStyleGuideData';

vi.mock('./aerialStudy', () => ({
  aerialStudy: { project: 'District', views: [
    { title: 'Hill', label: 'Photo Realistic', style: 'photorealistic', image: '/hill.webp', source: '/hill-view.webp' },
    { title: 'Market', label: 'Autumn', style: 'autumn', image: '/market.webp', source: '/market-view.webp' },
  ] },
}));

afterEach(cleanup);

it('keeps the selected camera when switching between the AI study and the editor view', () => {
  useAuthStore.setState({ isAuthenticated: false, isLoading: false });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><LandingPage /></MemoryRouter></QueryClientProvider>);
  expect(screen.getByAltText(/District · Hill/).getAttribute('src')).toBe('/hill.webp');
  fireEvent.click(screen.getByRole('link', {name: /View 2 AI studies/}));
  fireEvent.click(screen.getByRole('button', {name: /Market/}));
  expect(screen.getByAltText('Market · Autumn AI render').getAttribute('src')).toBe('/market.webp');
  fireEvent.click(screen.getByRole('button', {name: 'In the app'}));
  expect(screen.getByAltText('Market · Original 3D view').getAttribute('src')).toBe('/market-view.webp');
});

it('uses the same pair in the aerial guide and leaves street examples alone', () => {
  expect(guideExample('autumn', 'aerial')).toMatchObject({ image: '/market.webp', source: '/market-view.webp' });
  expect(guideExample('autumn', 'street')?.source).toContain('quay-street');
});
