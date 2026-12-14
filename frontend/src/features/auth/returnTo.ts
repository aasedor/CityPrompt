/** Only local app paths can be used as an authentication return destination. */
export function safeReturnTo(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')
    && !value.includes('\\') && !Array.from(value).some((char) => char.charCodeAt(0) < 32) ? value : '/projects';
}

/** Keep the destination from a shared link or the original protected route. */
export function loginDestination(location: { search: string; state: unknown }) {
  const source = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
  const query = new URLSearchParams(location.search).get('returnTo');
  const requested = safeReturnTo(query || (source && (source.pathname || '/projects') + (source.search || '') + (source.hash || '')));
  const dest = new URL(requested, 'https://cityprompt.ca');
  if (/^\/login\/*$/i.test(dest.pathname) || (dest.pathname === '/' && dest.hash === '#studio')) return '/projects';
  return requested;
}
