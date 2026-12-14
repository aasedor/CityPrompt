import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/store';
import { LandingPage } from './LandingPage';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function home() {
  useAuthStore.setState({ isAuthenticated: false, isLoading: false });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><LandingPage /></MemoryRouter></QueryClientProvider>);
}

const marker = { format: 'rivers-v1', stops: 'hill game hall bow coach passage festival station mews market fort riff sky pool boarding'.split(' ') };

it('uses no tour requests in the ordinary student build', () => {
  vi.stubEnv('VITE_RIVERS_TOUR', '');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  home();
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.queryByRole('link', { name: /Explore Rivers District/ })).toBeNull();
});

it.each(['<html>SPA fallback</html>', JSON.stringify({ ...marker, stops: Array(15).fill('hill') }), '{}'])(
  'preserves the course homepage when the exhibit is missing or incomplete (%#)', async body => {
    vi.stubEnv('VITE_RIVERS_TOUR', '1');
    const json = vi.fn(async () => JSON.parse(body));
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json })));
    home();
    await waitFor(() => expect(json).toHaveBeenCalled());
    expect(screen.queryByRole('link', { name: /Explore Rivers District/ })).toBeNull();
    expect(screen.getByAltText(/Kensington Courtyard/)).toBeTruthy();
  },
);

it('opens a chosen stop in a new tab without fetching panorama data on sign-in', async () => {
  vi.stubEnv('VITE_RIVERS_TOUR', '1');
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ...marker, url: 'https://invalid.example' }) }));
  vi.stubGlobal('fetch', fetch);
  home();
  fireEvent.click(await screen.findByRole('link', { name: /Explore Rivers District/ }));
  expect(document.activeElement?.id).toBe('rivers-tour');
  expect(screen.getByAltText(/Rivers District proposal/).getAttribute('src')).toBe('/showcase/rivers-v1/skyline.jpg');
  expect(document.querySelector('iframe')).toBeNull();
  const map = screen.getByRole('link', { name: /Map of all 15 stops/ });
  expect(map.getAttribute('href')).toBe('/showcase/rivers-v1/calgary-next.html');
  for (const [name, slug] of [['Scotsman’s Hill', 'hill'], ['Scotia Place', 'game'], ['Grand Central', 'hall'], ['East Village', 'bow']]) {
    const button = screen.getByRole('button', { name: new RegExp(name) });
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    const link = screen.getByRole('link', { name: new RegExp('Open ' + name) });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('href')).toBe('/showcase/rivers-v1/cp12-' + slug + '.html#field');
  }
  expect(fetch).toHaveBeenCalledTimes(1);
});
