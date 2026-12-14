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
