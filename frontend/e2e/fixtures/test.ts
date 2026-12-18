import { test as base, expect, type Page } from '@playwright/test';

type CityPromptFixtures = {
  browserErrors: string[];
  deterministicApiMocks: void;
};

export const test = base.extend<CityPromptFixtures>({
  deterministicApiMocks: [async ({ page }, use) => {
    // Model discovery is read-only and must not reach a real provider in UI tests.
    await page.route('**/api/v1/render/image-models', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          default_model: 'gpt-image-2',
          models: [
            { id: 'gpt-image-2', available: true },
            { id: 'gpt-image-2.5-flare', available: false },
            { id: 'gpt-image-2.5-sunburst', available: false },
          ],
        }),
      });
    });
    // Workspace tests intentionally run without the backend. Keep terrain
    // startup deterministic instead of allowing Vite's proxy to return 500.
    await page.route('**/api/v1/elevation?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          elevation: 0,
          ellipsoidal_height: -25,
          resolution: 1000,
        }),
      });
    });
    await page.route('**/api/v1/elevation/batch', async (route) => {
      const body = route.request().postDataJSON() as { points?: unknown[] } | null;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ elevations: body?.points?.map(() => -25) ?? [] }),
      });
    });
    await page.route('**/api/v1/projects/?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '[]',
      });
    });
    await page.route('**/api/v1/projects/*/views360', route => route.fulfill({ json: [] }));
    await page.route('**/api/v1/projects/*/views360/render-status', route =>
      route.fulfill({ json: { enabled: true, credits: 312, edits: 12, latest: null } }),
    );
    await page.route('**/api/v1/projects/*/versions', route =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 201, json: { id: 'daily-version', kind: 'auto' } })
        : route.fulfill({ json: { versions: [], can_edit: true, can_delete: true } }));
    await page.route('**/api/v1/projects/*/activity', route => route.fulfill({ json: { zones: [], details_revision: 0 } }));
    await page.route('**/api/v1/projects/*/details', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ version: 1, revision: 0, can_edit: true,
          benches: [], trees: [], props: [], surfaces: [] }) });
    });
    await page.route('**/api/v1/local-render/presets', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ presets: [], credit_cost: 0 }) });
    });
    await page.route('**/api/v1/render/direct-3d-attempts/capabilities', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ enabled: true, images_enabled: true, video_enabled: false }) });
    });
    // Reference layers are optional project context, loaded on workspace entry.
    await page.route('**/api/v1/reference-layers/projects/*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ layers: [], can_edit: true }),
      });
    });

    await use();
  }, { auto: true }],
  browserErrors: [async ({ page }, use) => {
    const browserErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      if (message.text().startsWith('Failed to load resource: the server responded with a status of')) return;
      browserErrors.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => browserErrors.push(`page: ${error.message}`));
    page.on('response', (response) => {
      if (response.status() < 400) return;
      const expectedInvalidLogin = response.status() === 401
        && response.url().endsWith('/api/v1/auth/login');
      if (!expectedInvalidLogin) {
        browserErrors.push(`http ${response.status()}: ${response.url()}`);
      }
    });

    await use(browserErrors);

    expect(browserErrors, 'unexpected browser errors').toEqual([]);
  }, { auto: true }],
});

export { expect };

/** Reveal optional tools in both the Google globe and the fallback map. */
export async function revealPlanningTools(page: Page) {
  await page.getByRole('navigation', { name: 'Community workflow' }).getByRole('button', { name: '2 Design', exact: true }).click();
  await page.getByRole('button', { name: 'More Tools', exact: true }).click();
  const customTools = page.locator('summary').filter({ hasText: /Project steps & custom 3D|3D tools for custom drawings/ });
  if (await customTools.count()) await customTools.click();
}
