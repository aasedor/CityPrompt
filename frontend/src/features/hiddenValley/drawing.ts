export async function verifyBytes(response: Response, expected: string) {
  if (!response.ok) throw new Error('Missing comparison data');
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) throw new Error('Different comparison data');
  return bytes;
}
