import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import App from '@/App';
import { useAuthStore } from '@/store';

vi.mock('@/services/api', () => ({
  authApi: { me: vi.fn() },
  subscribeAssetTicketChanges: () => () => {},
  getAssetTicketRevision: () => 0,
  refreshAssetTickets: async () => {},
}));
vi.mock('@/hooks/useGenerationPolling', () => ({ useGenerationPolling: () => {} }));

beforeEach(() => {
  localStorage.clear();
  useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: true });
});

it.each(['/login', '/login#studio'])('opens just the sign-in form at %s, including legacy bookmarks', async path => {
  render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
  </QueryClientProvider>);
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
  expect(screen.getAllByRole('heading')).toHaveLength(1);
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(screen.getByRole('link', { name: 'City Prompt home' }).getAttribute('href')).toBe('/');
  expect(screen.getByLabelText('Email')).toHaveProperty('autocomplete', 'username');
  expect(screen.getByLabelText('Password')).toHaveProperty('autocomplete', 'current-password');
  expect(screen.getByRole('button', { name: 'Show password' })).toHaveProperty('tabIndex', 0);
  expect(screen.getByRole('link', { name: 'Forgot password?' }).getAttribute('href')).toBe('/forgot-password');
  expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeDefined();
});
