import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useAuthStore } from '@/store';
import { AtlasPage } from './AtlasPage';
import { loginDestination } from '@/features/auth/returnTo';
import { places, placeAt, overviewCamera } from './places';
import { project } from './sphere';

function renderHome(entry = '/') {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/" element={<AtlasPage />} />
        <Route path="/login" element={<h1>Account access</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => useAuthStore.setState({ isLoading: false, user: null, isAuthenticated: false }));

it('uses the same sign-in route above and below the tour without embedding a second form', async () => {
  renderHome('/?returnTo=%2Fprojects%2Fabc%3Fpanel%3Dshow%23view');
  for (const name of ['Sign in', 'Open City Prompt']) {
    const link = screen.getByRole('link', { name });
    expect(link.getAttribute('href')).toBe('/login?returnTo=%2Fprojects%2Fabc%3Fpanel%3Dshow%23view');
    expect(link.getAttribute('target')).toBeNull();
  }
  expect(screen.queryByLabelText('Password')).toBeNull();
  expect(screen.queryByText('Design studies')).toBeNull();
  expect(screen.getAllByRole('img').filter((img) => img.closest('article'))).toHaveLength(3);
  expect(screen.getByAltText(/Westbrook Local Area Plan/)).toBeDefined();
  expect(screen.getByAltText(/Documentary Street View/)).toBeDefined();
  await userEvent.setup().click(screen.getByRole('link', { name: 'Sign in' }));
  expect(screen.getByText('Account access')).toBeDefined();
});

it('keeps the legacy studio fragment working', () => {
  renderHome('/#studio');
  expect(screen.getByText('Account access')).toBeDefined();
});

it('directs signed-in users to projects', () => {
  useAuthStore.setState({ isAuthenticated: true });
  renderHome();
  expect(screen.getByRole('link', { name: 'Projects' }).getAttribute('href')).toBe('/projects');
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
});

it.each(['/login', '/login#studio', '/#studio', '//example.org', '/\\example.org'])(
  'rejects login loops and external destinations %s',
  (value) => {
    expect(loginDestination({ search: '?returnTo=' + encodeURIComponent(value), state: null })).toBe(
      '/projects',
    );
  },
);

describe('planning sources', () => {
  it('offers nine labelled links without permanent map labels', () => {
    expect(places).toHaveLength(9);
    for (const place of places) {
      expect(place.href).toMatch(/^https:\/\//);
      expect(place.source.length).toBeGreaterThan(0);
      expect(place.description).not.toMatch(/City Prompt/);
    }
    expect(placeAt({ ...overviewCamera, pitch: 60 }, 0.5, 0.5, 1)).toBeUndefined();
  });
  it.each(places)('keeps $name aligned when the camera or frame changes', (place) => {
    for (const aspect of [366 / 654, 1280 / 620, 1670 / 740, 1, 1.5]) {
      for (const view of [
        overviewCamera,
        place,
        { ...place, yaw: (place.yaw + 23) % 360, pitch: place.pitch - 4, fov: 86 },
        { ...place, yaw: place.yaw - 17, pitch: place.pitch + 7, fov: 53 },
      ]) {
        const pt = project(view, place.yaw, place.pitch, aspect);
        if (pt && pt.x >= 0 && pt.x <= 1 && pt.y >= 0 && pt.y <= 1)
          expect(placeAt(view, pt.x, pt.y, aspect)?.name).toBe(place.name);
      }
    }
  });
});
