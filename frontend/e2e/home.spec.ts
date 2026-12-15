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

test('the homepage and fullscreen use only the Documentary panorama and keep the comparison', async ({ page }) => {
  const meshes: string[] = [];
  page.on('request', req => {
    if (new URL(req.url()).pathname.endsWith('.mesh')) meshes.push(req.url());
  });
  await page.goto('/');
  const choose = (name: string) => page.getByRole('button', { name, exact: true });
  const view = page.getByLabel(/Bow River panorama\./);
  await expect(view).toBeVisible();
  await expect(choose('Isometric')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Panorama style' })).toHaveCount(0);
  await choose('Compare').click();
  const picker = page.getByRole('combobox', { name: 'Look toward' });
  const split = page.getByRole('slider', { name: 'Percentage of existing setting' });
  await picker.selectOption({ label: 'Grand Central' });
  await split.press('ArrowRight');
  await choose('Turn right').click();
  await choose('Zoom in').click();
  const bearing = await picker.locator('option:checked').innerText();
  await choose('Expand panorama').click();
  await expect(choose('Isometric')).toHaveCount(0);
  await expect(picker.locator('option:checked')).toHaveText(bearing);
  await expect(split).toHaveValue('51');
  await split.press('Home');
  await expect(page.getByText('Existing setting', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Proposal', { exact: true })).toBeVisible();
  await split.press('End');
  await expect(page.getByText('Existing setting', { exact: true })).toBeVisible();
  await expect(page.getByText('Proposal', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(split).toHaveValue('100');
  expect(meshes).toHaveLength(0);
});

test('panorama controls and comparison fit a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Expand panorama' })).toBeInViewport({ratio: .99});
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const split = page.getByRole('slider');
  await split.press('ArrowLeft');
  await expect(split).toHaveValue('49');
  await expect(page.getByRole('button', {name:'Isometric',exact:true})).toHaveCount(0);
});

test('drag, keyboard and turn controls keep the panorama comparison intact', async ({ page }) => {
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Compare').click();
  const picker = page.getByRole('combobox', { name: 'Look toward' });
  const bearing = picker.locator('option:checked');
  const slider = page.getByRole('slider');
  await slider.press('ArrowRight');
  await picker.selectOption({ label: 'Overview' });
  const canvas = page.getByLabel(/Bow River panorama\./);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Missing tour surface');
  const y = box.y + box.height * 0.32;
  await page.mouse.move(box.x + box.width * 0.4, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, y, { steps: 8 });
  await page.mouse.up();
  await expect(bearing).toHaveText(/^\d+°/);
  const original = parseInt(await bearing.innerText(), 10);
  expect(original).toBeLessThan(232);
  await canvas.press('ArrowLeft');
  await button('Turn right').click();
  await expect(bearing).toHaveText(`${original - 10 + 32}° · Look toward`);
  await expect(slider).toHaveValue('51');
});

test('selecting the panorama itself opens the matching plan', async ({ page }) => {
  await page.goto('/');
  const location = page.getByRole('combobox', { name: 'Explore places and plans' });
  await location.selectOption({ label: 'The Confluence' });
  await page.getByRole('button', { name: 'Close plan details' }).click();
  await page.getByLabel(/Bow River panorama\./).click();
  await expect(page.getByRole('complementary', { name: 'The Confluence planning source' })).toBeVisible();
});
