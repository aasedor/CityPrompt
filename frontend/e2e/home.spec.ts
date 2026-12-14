import { test, expect } from './fixtures/test';

test('explore a plan, compare settings and continue to sign in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'How City Prompt works' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Explore places and plans' }).selectOption({ label: 'East Village' });
  await expect(page.getByRole('link', { name: /East Village Master Plan/ }))
    .toHaveAttribute('href', 'https://www.calgarymlc.ca/projects/east-village-master-plan');
  await page.getByRole('button', { name: 'Close plan details' }).click();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const split = page.getByRole('slider', { name: 'Percentage of existing setting' });
  await split.press('ArrowLeft');
  await expect(split).toHaveValue('49');
  await page.getByRole('button', { name: 'Expand panorama' }).click();
  await expect(page.getByRole('dialog', { name: 'Bow River 360°' })).toBeVisible();
  await page.getByRole('button', { name: 'Turn right' }).click();
  await expect(split).toHaveValue('49');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
});

test('old sign-in bookmarks on phones open the standalone form', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login#studio');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeInViewport();
  await expect(page.getByRole('heading', { name: 'How City Prompt works' })).toHaveCount(0);
  await page.getByRole('link', { name: 'City Prompt home' }).click();
  await page.getByRole('link', { name: 'Open City Prompt' }).click();
  await expect(page.getByLabel('Email', { exact: true })).toBeInViewport();
});

test('switches both sides together without resetting the location, zoom or split', async ({ page }) => {
  const meshes: string[] = [];
  page.on('request', req => {
    if (req.resourceType() === 'fetch' && new URL(req.url()).pathname.endsWith('.mesh')) meshes.push(req.url());
  });
  await page.goto('/');
  const choose = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(choose('Documentary')).toHaveAttribute('aria-pressed', 'true');
  expect(meshes).toHaveLength(0);
  await choose('Compare').click();
  const picker = page.getByRole('combobox', { name: 'Look toward' });
  const split = page.getByRole('slider', { name: 'Percentage of existing setting' });
  await picker.selectOption({ label: 'Grand Central' });
  await split.press('ArrowRight');
  await choose('Isometric').click();
  await expect(choose('Isometric')).toHaveAttribute('aria-busy', 'false');
  await expect(choose('Isometric')).toHaveAttribute('aria-pressed', 'true');
  expect(meshes).toHaveLength(11);
  expect(meshes.some(url => url.includes('/existing'))).toBeTruthy();
  expect(meshes.some(url => url.includes('/fort'))).toBeTruthy();
  await expect(page.getByLabel(/Bow River isometric model/)).toBeVisible();
  await expect(page.getByRole('link', { name: /OpenStreetMap/ })).toBeVisible();
  await expect(picker.locator('option:checked')).toHaveText('Grand Central');
  await expect(split).toHaveValue('51');
  await choose('Turn right').click();
  await choose('Zoom in').click();
  const bearing = await picker.locator('option:checked').innerText();
  await choose('Documentary').click();
  await expect(picker.locator('option:checked')).toHaveText(bearing);
  await expect(split).toHaveValue('51');
  await choose('Isometric').click();
  await choose('Expand panorama').click();
  await expect(choose('Isometric')).toHaveAttribute('aria-pressed', 'true');
  await expect(choose('Isometric')).toHaveAttribute('aria-busy', 'false');
  await expect(split).toHaveValue('51');
  await split.press('Home');
  await expect(page.getByText('Existing setting', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Proposal', { exact: true })).toBeVisible();
  await split.press('End');
  await expect(page.getByText('Existing setting', { exact: true })).toBeVisible();
  await expect(page.getByText('Proposal', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(split).toHaveValue('100');
  await expect(choose('Isometric')).toHaveAttribute('aria-pressed', 'true');
});

test('keeps both sides in Documentary if a district layer fails on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.route('**/existing*.mesh*', route => route.request().resourceType() === 'fetch'
    ? route.fulfill({ status: 200, contentType: 'application/octet-stream', body: 'invalid geometry' })
    : route.continue());
  await page.goto('/');
  const iso = page.getByRole('button', { name: 'Isometric', exact: true });
  await expect(iso).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Expand panorama' })).toBeInViewport({ratio: .99});
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await iso.click();
  await expect(page.getByText(/Isometric unavailable/)).toBeVisible();
  await expect(page.getByRole('button', {name:'Documentary',exact:true})).toHaveAttribute('aria-pressed','true');
  const split = page.getByRole('slider');
  await split.press('ArrowLeft');
  await expect(split).toHaveValue('49');
  await page.unroute('**/existing*.mesh*');
  await iso.click();
  await expect(iso).toHaveAttribute('aria-busy','false');
  await expect(iso).toHaveAttribute('aria-pressed','true');
  await expect(split).toHaveValue('49');
});

test('the same drag, keyboard and turn controls keep both views on the same heading', async ({ page }) => {
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Compare').click();
  const picker = page.getByRole('combobox', { name: 'Look toward' });
  const bearing = picker.locator('option:checked');
  const slider = page.getByRole('slider');
  await slider.press('ArrowRight');
  const drag = async () => {
    await picker.selectOption({ label: 'Overview' });
    const canvas = page.getByLabel(/Bow River (panorama\.|isometric model)/);
    const box = await canvas.boundingBox();
    if (!box) throw new Error('Missing tour surface');
    const y = box.y + box.height * 0.32;
    await page.mouse.move(box.x + box.width * 0.4, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, y, { steps: 8 });
    await page.mouse.up();
    await expect(bearing).toHaveText(/^\d+°/);
    return bearing.innerText();
  };
  const original = await drag();
  expect(parseInt(original, 10)).toBeLessThan(232);
  await button('Isometric').click();
  const model = page.getByLabel(/Bow River isometric model/);
  await expect(model).toBeVisible();
  await expect(bearing).toHaveText(original);
  expect(await drag()).toEqual(original);
  await model.press('ArrowLeft');
  await button('Turn right').click();
  const next = parseInt(original, 10) - 10 + 32;
  await expect(bearing).toHaveText(`${next}° · Look toward`);
  await button('Documentary').click();
  await expect(bearing).toHaveText(`${next}° · Look toward`);
  await expect(slider).toHaveValue('51');
});

test('isometric orbits actual geometry and exposes the matching plan', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Isometric', exact: true }).click();
  const scene = page.locator('canvas.cp-district');
  await expect(scene).toHaveCSS('opacity', '1');
  const location = page.getByRole('combobox', { name: 'Explore places and plans' });
  await location.selectOption({ label: 'The Confluence' });
  await page.getByRole('button', { name: 'Close plan details' }).click();
  const view = page.getByLabel(/Bow River isometric model/);
  await view.click();
  await expect(page.getByRole('complementary', { name: 'The Confluence planning source' })).toBeVisible();
  await page.getByRole('button', { name: 'Close plan details' }).click();
  // Exclude the compass, focus rings and buttons so a label change alone cannot pass.
  const model = () => scene.screenshot({
    style: '.cp-tour > :not(.cp-district) { visibility: hidden !important }',
  });
  const first = await model();
  await page.getByRole('button', { name: 'Turn right' }).click();
  await expect.poll(async () => first.equals(await model())).toBe(false);
  await page.getByRole('button', { name: 'Documentary' }).click();
  await expect(scene).toHaveCount(0);
  await expect(page.getByLabel(/Bow River panorama\./)).toBeVisible();
});
