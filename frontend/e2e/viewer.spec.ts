import type { Page } from '@playwright/test';
import type { SiteZone } from '../src/types';
import { test, expect, revealPlanningTools } from './fixtures/test';

/**
 * Helper: mock auth endpoints and seed localStorage with a fake token
 * so the ProtectedRoute grants access to the viewer.
 */
async function authenticateUser(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('access_token', 'fake-access-token');
    localStorage.setItem('refresh_token', 'fake-refresh-token');
  });

  await page.route('**/api/v1/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'user-1',
        email: 'testuser@example.com',
        full_name: 'Test User',
        role: 'user',
        is_active: true,
        render_credits: 500,
        created_at: new Date().toISOString(),
      }),
    });
  });

  await page.route('**/api/v1/render/projects/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.route('**/api/v1/video/projects/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"attempts":[]}' });
  });
  await page.route('**/api/v1/site-zones/projects/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
}

/**
 * Helper: mock all API endpoints the ViewerPage queries on load.
 */
async function mockViewerAPIs(page: Page) {
  await page.route('**/api/v1/projects/proj-1', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'proj-1',
        name: 'Riverside Development',
        description: 'Phase 1 of the riverside residential complex.',
        status: 'draft',
        location: null,
        buildings: [
          {
            id: 'bldg-1',
            name: 'Tower A',
            height_meters: 45,
            floor_count: 12,
            floor_height_meters: 3.5,
            roof_type: 'flat',
            model_url: null,
            construction_phase: 1,
            specifications: {},
          },
        ],
        documents: [],
        construction_phases: [],
        created_at: '2025-06-01T10:00:00Z',
        updated_at: '2025-06-15T14:30:00Z',
      }),
    });
  });

  const designs=new Map<string,{id:string;revision:number;design:unknown}>();
  await page.route('**/api/v1/projects/proj-1/street-designs', r=>r.fulfill({json:[...designs.values()]}));
  await page.route('**/api/v1/projects/proj-1/street-designs/*',r=>{
    const id=r.request().url().split('/').pop()!;
    const body=r.request().postDataJSON();
    const record={id,revision:body.revision+1,design:body.design};
    designs.set(id,record);return r.fulfill({json:record});
  });

  await page.route('**/api/v1/annotations/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  // The collaboration websocket will fail silently in tests — that is fine.
}

test.describe('Integrated project workspace', () => {
  test.beforeEach(async ({ page }) => {
    await authenticateUser(page);
    await mockViewerAPIs(page);
  });

  test('loads the project in the integrated workspace', async ({ page }) => {
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);

    await expect(page).toHaveURL(/\/projects\/proj-1$/);
    await expect(page.getByText('Riverside Development', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '2 Design', exact: true })).toHaveAttribute('aria-current', 'step');
    for (const name of ['Buildings', 'Parks', 'Streets', 'Import building']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }
  });

  test('keeps project tools usable if the saved views endpoint returns a project object', async ({ page }) => {
    await page.route('**/api/v1/projects/proj-1/views360', route => route.fulfill({ json: { id: 'proj-1' } }));
    const response = page.waitForResponse(r => r.url().endsWith('/proj-1/views360'));
    await page.goto('/projects/proj-1');
    await response;
    await revealPlanningTools(page);
    await expect(page.getByRole('button', { name: 'Import building', exact: true })).toBeVisible();
  });

  for (const viewport of [{width:1366,height:768}, {width:390,height:844}]) {
    test(`Help spotlights each classroom control at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.route('**/api/v1/projects/proj-1/versions', async route => {
        if (route.request().method() === 'POST') {
          await route.fulfill({ status: 201, json: { id: 'daily-version', kind: 'auto' } });
        } else {
          await route.fulfill({ json: { versions: [], can_edit: true, can_delete: true } });
        }
      });
      await page.goto('/projects/proj-1');
      const projectTools = page.getByRole('navigation', { name: 'Project tools' });
      await projectTools.getByRole('button', { name: 'Help' }).click();
      const guide = page.getByRole('dialog');
      const steps = [
        ['Draw the site boundary', '[data-tour="workflow-site"]'],
        ['Read the city context', '[data-tour="workflow-site"]'],
        ['Place buildings and parks', '[data-tour="workflow-design"]'],
        ['Connect and finish the site', '[data-tour="workflow-design"]'],
        ['Import and export', '[data-tour="workflow-design"]'],
        ['Frame and preview', '[data-tour="workflow-present"]'],
        ['Review the planning report', 'button[aria-label="Planning report"]'],
        ['Share the project', 'button[aria-label="Share"]'],
        ['Save a version', 'button[aria-label="Versions"]'],
      ];
      for (const [index, [title, target]] of steps.entries()) {
        await expect(guide).toHaveAccessibleName(title);
        const box = await page.locator(target).boundingBox();
        expect(box).not.toBeNull();
        await expect(page.locator('#tour-mask rect').last()).toHaveAttribute('width', String(box!.width + 16));
        await guide.getByRole('button', { name: index < steps.length - 1 ? 'Next' : 'Done', exact: true }).click();
      }
      await expect(guide).toHaveCount(0);
      await expect(projectTools.getByRole('button', { name: 'Help' })).toBeFocused();
    });
  }

  test('saves the site surface from Review site boundary and restores it on reload', async ({ page }) => {
    const boundary: SiteZone = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      project_id: 'proj-1',
      name: 'Riverside site',
      zone_type: 'site_boundary',
      is_active_boundary: true,
      coordinates: [[-114.071, 51.0445], [-114.069, 51.0445], [-114.069, 51.0455], [-114.071, 51.0455]],
      color: '#F59E0B',
      properties: { community_3d_mask_existing_tiles: true, terrain_elevation_m: 1045 },
      sort_order: 0,
      created_at: '2025-06-01T10:00:00Z',
      updated_at: '2025-06-01T10:00:00Z',
    };
    await page.route('**/api/v1/site-zones/projects/proj-1/zones', route =>
      route.fulfill({ json: [boundary] }));
    await page.route(`**/api/v1/site-assessments/zones/${boundary.id}`, route =>
      route.fulfill({ json: null }));
    await page.route(`**/api/v1/site-zones/${boundary.id}`, async route => {
      expect(route.request().method()).toBe('PUT');
      boundary.properties = route.request().postDataJSON().properties;
      boundary.updated_at = '2025-06-01T10:01:00Z';
      await route.fulfill({ json: boundary });
    });

    const surface = page.getByLabel('Site surface', { exact: true });
    const openBoundary = async () => {
      await page.getByRole('button', { name: '1 Site', exact: true }).click();
      await page.getByRole('button', { name: 'Review site boundary', exact: true }).click();
    };
    await page.goto('/projects/proj-1');
    await openBoundary();
    await expect(surface).toHaveValue('default');
    await surface.selectOption('concrete');
    await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
    await expect.poll(() => boundary.properties?.site_boundary_surface).toBe('concrete');

    await page.reload();
    await openBoundary();
    await expect(surface).toHaveValue('concrete');
  });

  test('shows the current plan, 3D, image, and video workflow controls', async ({ page }) => {
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);

    await expect(page.getByText('3D appears automatically', { exact: true })).toBeVisible();
    // Rendering lives only in the Present step; Design has no render shortcut.
    await expect(page.getByRole('button', { name: 'Render this view', exact: true })).toHaveCount(0);
    await page.locator('[data-tour="workflow-present"]').click();
    await expect(page.getByRole('button', { name: 'Image', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Video preview · free', exact: true })).toBeVisible();
    // An empty design must explain what is missing before offering capture.
    await expect(page.getByRole('button', { name: 'Image', exact: true })).toBeDisabled();
    await expect(page.getByText('Add a building, park, street, or detail first. A site boundary is optional.')).toBeVisible();
  });

  test('starts a project road directly from its regular Streets card', async ({ page }) => {
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({contentType:'text/css',body:''}));
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);
    await page.getByRole('button',{name:'Streets',exact:true}).click();
    await page.getByRole('searchbox').fill('student_school_street_v1');
    await page.getByRole('button', { name: /Playful School Street.*Choose & draw route/i }).click();
    await expect(page.getByText('Playful School Street · 18 m wide')).toBeVisible();
  });

  test('draws a custom section from the Streets catalogue', async ({ page }) => {
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);
    await page.getByRole('button', { name: 'Streets', exact: true }).click();
    await page.getByRole('button', { name: 'Custom cross-section', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Custom cross-section' });
    await editor.getByLabel('Start from a street').selectOption({ label: 'Calgary Collector · 20 m' });
    await expect(editor.getByText('Right-of-way filled')).toBeVisible();
    await editor.getByRole('button', { name: 'Flip section' }).click();
    await editor.getByRole('button', { name: 'Draw this street' }).click();
    await expect(editor).toBeHidden();
    await expect(page.getByText('Draw route points, then press Enter to finish.')).toBeVisible();
  });

  test('keeps street figures at metric scale and width advice independent of fit', async ({ page }) => {
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);
    await page.getByRole('button', { name: 'Streets', exact: true }).click();
    await page.getByRole('button', { name: 'Custom cross-section', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Custom cross-section' });
    await editor.getByLabel('Start from a street').selectOption({ label: 'Calgary Collector · 20 m' });
    const canopy = editor.getByLabel('Canopy preview');
    const tree = editor.locator('image[data-section-figure="boulevard"]').first();
    for (const viewport of [{width:1440,height:1150},{width:390,height:844}]) {
      await page.setViewportSize(viewport);
      for (const [stage, height, spread] of [['young',5,2],['mature',15,9]] as const) {
        await canopy.selectOption(stage);
        const band = await editor.locator('button[aria-label^="Travel lane"][aria-pressed]').first().boundingBox();
        const box = await tree.boundingBox();
        const pixelsPerMetre = band!.width / 3.3;
        expect(box!.width / pixelsPerMetre).toBeCloseTo(spread, 1);
        expect(box!.height / pixelsPerMetre).toBeCloseTo(height, 1);
      }
    }
    await page.setViewportSize({width:1440,height:1150});
    await canopy.selectOption('young');
    const lanes = editor.locator('button[aria-pressed][aria-label^="Travel lane"]');
    const size = editor.getByLabel('Component width (m)');
    await lanes.nth(0).click();
    await size.fill('2.2');
    await lanes.nth(1).click();
    await size.fill('4.4');
    await expect(editor.getByLabel('Component width feedback').getByRole('button')).toHaveCount(2);
    await expect(editor.getByText('Right-of-way filled')).toBeVisible();
    await expect(editor.getByRole('button', {name:'Draw this street'})).toBeEnabled();
    for (const viewport of [{width:1440,height:1150},{width:390,height:844}]) {
      await page.setViewportSize(viewport);
      const figures = editor.locator('image[data-section-figure="travel_lane"]');
      const [left, right, band] = await Promise.all([figures.nth(0).boundingBox(), figures.nth(1).boundingBox(), lanes.nth(0).boundingBox()]);
      expect(left!.width).toBeCloseTo(right!.width, 1);
      const pixelsPerMetre = band!.width / 2.2;
      expect(left!.width / pixelsPerMetre).toBeCloseTo(1.94, 1);
      expect(left!.height / pixelsPerMetre).toBeCloseTo(1.49, 1);
    }
    await size.fill('4.5');
    await expect(editor.getByText('0.1 m over width')).toBeVisible();
    await expect(editor.getByRole('button', {name:'Draw this street'})).toBeDisabled();
  });

  test('authors, exports and reopens a block study', async ({page})=>{
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({contentType:'text/css',body:''}));
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);
    await page.getByRole('button',{name:'Streets',exact:true}).click();
    await page.getByRole('button',{name:'Custom cross-section',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Custom cross-section'});
    await dialog.getByRole('button',{name:/New street/}).click();
    await dialog.getByLabel('Right-of-way (m)').fill('6');
    for(let i=0;i<2;i++)await dialog.getByRole('button',{name:'+ Travel lane'}).click();
    await dialog.getByRole('button',{name:'Clay brick pavers'}).click();
    await dialog.getByText('Comparison and export',{exact:true}).click();
    await dialog.getByRole('button',{name:'Capture existing baseline'}).click();
    await dialog.getByText('Along the block and fixed boundaries',{exact:true}).click();
    await dialog.getByRole('button',{name:'Lock property lines'}).click();
    await dialog.getByLabel('Right-of-way (m)').fill('7');
    await expect(dialog.getByLabel('Right-of-way (m)')).toHaveValue('6');
    await dialog.getByRole('button',{name:'Add block section'}).click();
    await dialog.getByLabel('Direction',{exact:true}).selectOption('both');
    await dialog.getByLabel('Raised 0.15 m').check();
    await dialog.getByLabel('Furniture or planting').selectOption('bench');
    await expect(dialog.getByText(/Widest clear strip/)).toContainText('1.18 m');
    const filePromise=page.waitForEvent('download');
    await dialog.getByRole('button',{name:'Save editable file'}).click();
    const file=await filePromise;
    const path=(await file.path())!;
    await dialog.locator('input[type=file]').setInputFiles(path);
    await expect(dialog.getByText('Opened editable design.')).toBeVisible();
    await dialog.getByLabel('Editing section').selectOption('50');
    await dialog.getByLabel('Component',{exact:true}).selectOption('1');
    await expect(dialog.getByLabel('Furniture or planting')).toHaveValue('bench');
    for(const label of ['Export PNG','Export PDF','Export 50 m sample GLB']){
      const pending=page.waitForEvent('download');
      await dialog.getByRole('button',{name:label,exact:true}).click();
      const download=await pending;expect(await download.failure()).toBeNull();
      const bytes=await (await import('node:fs/promises')).readFile((await download.path())!);
      if(label.includes('GLB')){
        expect(bytes.toString('ascii',0,4)).toBe('glTF');
        const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
        expect(json.meshes.length).toBeGreaterThan(1);
        expect(json.materials.find((m:{name:string})=>m.name==='Clay brick pavers').pbrMetallicRoughness.baseColorTexture).toBeDefined();
      }else if(label.includes('PDF'))expect(bytes.toString('ascii',0,4)).toBe('%PDF');
      else expect(bytes.toString('ascii',1,4)).toBe('PNG');
    }
    await dialog.getByRole('button',{name:'Draw this street'}).click();
    await expect(dialog).toBeHidden();
  });

  test('saves and reopens an unfinished project street after reload',async({page})=>{
    await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
    const open=async()=>{
      await revealPlanningTools(page);
      await page.getByRole('button',{name:'Streets',exact:true}).click();
      await page.getByRole('button',{name:'Custom cross-section',exact:true}).click();
    };
    await page.goto('/projects/proj-1');await open();
    const editor=page.getByRole('dialog',{name:'Custom cross-section'});
    await editor.getByLabel('Start from a street').selectOption('blank');
    await editor.getByLabel('Street name').fill('Studio draft');
    await editor.getByRole('button',{name:'+ Sidewalk'}).click();
    await editor.getByRole('button',{name:'Stone pavers'}).click();
    await editor.getByRole('button',{name:'Save design',exact:true}).click();
    await expect(editor.getByText('Saved to this project.')).toBeVisible();
    await page.reload();await open();
    await editor.getByLabel('Saved project designs').selectOption({label:'Studio draft'});
    await expect(editor.getByLabel('Street name')).toHaveValue('Studio draft');
    await expect(editor.getByRole('button',{name:'Stone pavers'})).toHaveAttribute('aria-pressed','true');
    await expect(editor.getByText('18 m remaining')).toBeVisible();
    await expect(editor.getByRole('button',{name:'Draw this street'})).toBeDisabled();
  });

  test('moves one sidewalk shelter and exports its selected placement count',async({page})=>{
    // Catalogue thumbnails are served separately from this offline editor test.
    await page.route('**/park-kits/**/*.webp', route => route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
    }));
    await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
    await page.goto('/projects/proj-1');await revealPlanningTools(page);
    await page.getByRole('button',{name:'Streets',exact:true}).click();
    await page.getByRole('button',{name:'Custom cross-section',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'Custom cross-section'});
    await editor.getByRole('button',{name:/New street/}).click();
    await editor.getByLabel('Right-of-way (m)').fill('4');
    await editor.getByRole('button',{name:'+ Sidewalk'}).click();
    await editor.getByLabel('Component width (m)').fill('4');
    await editor.getByRole('button',{name:'Add details',exact:true}).click();
    await editor.getByLabel('Search furnishings').fill('bus shelter');
    await editor.getByRole('button',{name:'Place Neighbourhood bus shelter',exact:true}).click();
    await expect(editor.getByText('1 placement on 50 m sample')).toBeVisible();
    await editor.getByRole('button',{name:'Move Neighbourhood bus shelter',exact:true}).click();
    const handle=editor.getByRole('slider',{name:'Move furnishing across component'});
    const strip=editor.getByText(/Ground-level clear strip/);
    const before=await strip.textContent();
    const box=(await handle.boundingBox())!;
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
    await page.mouse.move(box.x+box.width/2+45,box.y+box.height/2,{steps:12});await page.mouse.up();
    await expect(strip).not.toHaveText(before!);
    await editor.getByText('Comparison and export',{exact:true}).click();
    async function countInGlb(){
      const pending=page.waitForEvent('download');
      await editor.getByRole('button',{name:'Export 50 m sample GLB'}).click();
      const bytes=await (await import('node:fs/promises')).readFile((await (await pending).path())!);
      const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
      return doc.nodes.filter((n:{name?:string})=>n.name?.startsWith('furnishing-')).length;
    }
    expect(await countInGlb()).toBe(1);
    await editor.getByLabel('Placement along block').selectOption('repeat');
    await editor.getByLabel('Spacing (m)').fill('10');await editor.getByLabel('Spacing (m)').press('Enter');
    await expect(editor.getByText('5 placements on 50 m sample')).toBeVisible();
    expect(await countInGlb()).toBe(5);
  });

  test('keeps section selection thin and deletes a figure independently of the street', async ({page}) => {
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);
    await page.getByRole('button',{name:'Streets',exact:true}).click();
    await page.getByRole('button',{name:'Custom cross-section',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'Custom cross-section'});
    const cars=editor.getByRole('button',{name:/Swap Car in Travel lane/i});
    await expect(cars).toHaveCount(2);
    await cars.first().click();
    await expect(cars.first()).toHaveCSS('outline-style','none');
    const ring=cars.first().locator('[data-pick-ring]');
    await expect(ring).toHaveCSS('vector-effect','non-scaling-stroke');
    await expect(ring).toHaveCSS('visibility','visible');
    await expect(ring).toHaveCSS('fill','none');
    await page.keyboard.press('Delete');
    await expect(cars).toHaveCount(1);
    const lanes=editor.getByLabel('Street bands',{exact:true}).getByRole('button',{name:/^Travel lane/});
    await expect(lanes).toHaveCount(2);
    await lanes.first().click();
    await editor.getByRole('button',{name:'Restore illustration'}).click();
    await expect(cars).toHaveCount(2);
    await editor.getByRole('button',{name:'Add details',exact:true}).click();
    await editor.getByLabel('Search furnishings').fill('batting cage');
    await expect(editor.getByText('No matching details')).toBeVisible();
  });

  test('reverses one selected SUV and restores its forward elevation',async({page})=>{
    await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
    await page.goto('/projects/proj-1');await revealPlanningTools(page);
    await page.getByRole('button',{name:'Streets',exact:true}).click();
    await page.getByRole('button',{name:'Custom cross-section',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'Custom cross-section'});
    const lanes=editor.getByLabel('Street bands',{exact:true}).getByRole('button',{name:/^Travel lane/});
    const other=await lanes.nth(1).getAttribute('aria-label');
    await editor.getByRole('button',{name:/Swap Car in Travel lane/i}).first().click();
    const picker=editor.getByRole('region',{name:'Object replacements'});
    await picker.getByLabel('Search furnishings').fill('Family SUV');
    await picker.getByRole('button',{name:'Replace with Family SUV'}).click();
    const suv=editor.getByRole('button',{name:/Swap Family SUV in Travel lane/});
    const image=suv.locator('image');
    await suv.click();
    await editor.getByRole('button',{name:'↑ Forward',exact:true}).click();
    await expect(image).toHaveAttribute('href',/^data:image/);
    const front=await image.getAttribute('href');
    await editor.getByRole('button',{name:'↓ Reverse',exact:true}).click();
    await expect(image).toHaveAttribute('href',/^data:image/);
    expect(await image.getAttribute('href')).not.toBe(front);
    await expect(editor.getByLabel('Direction',{exact:true})).toHaveValue('reverse');
    await editor.getByRole('button',{name:'↑ Forward',exact:true}).click();
    await expect(image).toHaveAttribute('href',front!);
    await expect(lanes.nth(1)).toHaveAttribute('aria-label',other!);
    await editor.getByRole('button',{name:/Swap Car in Travel lane/i}).click();
    await editor.getByRole('button',{name:'↓ Reverse',exact:true}).click();
    await expect(editor.getByRole('button',{name:/Swap Car in Travel lane/i}).locator('image[href$="sedan-reverse.webp"]')).toHaveCount(1);
    await expect(image).toHaveAttribute('href',front!);
    await editor.getByText('Comparison and export',{exact:true}).click();
    const pending=page.waitForEvent('download');
    await editor.getByRole('button',{name:'Save editable file'}).click();
    const path=(await (await pending).path())!;
    const saved=JSON.parse(await (await import('node:fs/promises')).readFile(path,'utf8'));
    expect(saved.bands.filter((b:{type:string})=>b.type==='travel_lane').map((b:{direction:string})=>b.direction)).toEqual(['forward','reverse']);
    await expect(editor.getByText('Right-of-way filled')).toBeVisible();
  });

  test('replaces street illustrations in place with related catalogue objects',async({page})=>{
    await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
    await page.goto('/projects/proj-1');await revealPlanningTools(page);
    await page.getByRole('button',{name:'Streets',exact:true}).click();
    await page.getByRole('button',{name:'Custom cross-section',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'Custom cross-section'});
    const replacements=editor.getByRole('region',{name:'Object replacements'});
    await editor.getByRole('button',{name:/Swap Car in Travel lane/i}).first().click();
    await replacements.getByLabel('Search furnishings').fill('spruce');
    await expect(replacements.getByText('No matching details')).toBeVisible();
    await replacements.getByLabel('Search furnishings').fill('Family SUV');
    await replacements.getByRole('button',{name:'Replace with Family SUV'}).click();
    await expect(editor.getByRole('button',{name:/Swap Family SUV in Travel lane/})).toHaveCount(1);
    await editor.getByRole('button',{name:/Swap Trembling aspen in Planted boulevard/}).first().click();
    await replacements.getByLabel('Search furnishings').fill('shrub');
    await replacements.getByRole('button',{name:/Replace with .*shrub/i}).first().click();
    await expect(editor.getByRole('button',{name:/Swap .*shrub in Planted boulevard/i})).toHaveCount(1);
    await expect(editor.getByText('Right-of-way filled')).toBeVisible();
    await editor.getByText('Comparison and export',{exact:true}).click();
    const pending=page.waitForEvent('download');
    await editor.getByRole('button',{name:'Save editable file'}).click();
    const path=(await (await pending).path())!;
    await editor.locator('input[type=file]').setInputFiles(path);
    await expect(editor.getByRole('button',{name:/Swap Family SUV in Travel lane/})).toHaveCount(1);
    await expect(editor.getByRole('button',{name:/Swap .*shrub in Planted boulevard/i})).toHaveCount(1);
  });

  test('drops a catalogue furnishing on the targeted component and round-trips it', async ({page})=>{
    await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
    await page.goto('/projects/proj-1');await revealPlanningTools(page);
    await page.getByRole('button',{name:'Streets',exact:true}).click();
    await page.getByRole('button',{name:'Custom cross-section',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'Custom cross-section'});
    await editor.getByRole('button',{name:/New street/}).click();
    await editor.getByLabel('Right-of-way (m)').fill('5');
    await editor.getByRole('button',{name:'+ Sidewalk'}).click();
    await editor.getByRole('button',{name:'+ Travel lane'}).click();
    await editor.getByRole('button',{name:'Add details',exact:true}).click();
    await editor.getByLabel('Search furnishings').fill('Three-space bicycle rack');
    const card=editor.getByRole('button',{name:'Place Three-space bicycle rack'});
    const band=editor.getByLabel('Street bands',{exact:true}).getByRole('button').first();
    await card.scrollIntoViewIfNeeded();
    const a=(await card.boundingBox())!, b=(await band.boundingBox())!;
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
    // A tall elevation extends behind the sticky header. Aim at the visible pavement.
    await page.mouse.move(b.x+b.width*.75,b.y+b.height-28,{steps:12});await page.mouse.up();
    await expect(editor.getByRole('button',{name:'Remove Three-space bicycle rack'})).toBeVisible();
    await expect(editor.getByText('Right-of-way filled')).toBeVisible();
    await editor.getByText('Comparison and export',{exact:true}).click();
    const pending=page.waitForEvent('download');
    await editor.getByRole('button',{name:'Save editable file'}).click();
    const path=(await (await pending).path())!;
    const design=JSON.parse(await (await import('node:fs/promises')).readFile(path,'utf8'));
    expect(design.bands[0].details[0].id).toBe('bike-rack-three-stall');
    expect(design.bands[0].details[0].position).toBeCloseTo(.75,1);
    expect(design.bands[1].details).toBeUndefined();
    await editor.getByRole('button',{name:'Remove Three-space bicycle rack'}).click();
    await editor.locator('input[type=file]').setInputFiles(path);
    await expect(editor.getByRole('button',{name:'Remove Three-space bicycle rack'})).toBeVisible();
    const glb=page.waitForEvent('download');
    await editor.getByRole('button',{name:'Export 50 m sample GLB'}).click();
    const bytes=await (await import('node:fs/promises')).readFile((await (await glb).path())!);
    expect(JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12))).meshes.length).toBeGreaterThan(2);
  });

  test('swaps and stretches a selected street component in place', async ({page})=>{
    await page.route('https://fonts.googleapis.com/**', r=>r.fulfill({contentType:'text/css',body:''}));
    await page.goto('/projects/proj-1');await revealPlanningTools(page);
    await page.getByRole('button',{name:'Streets',exact:true}).click();
    await page.getByRole('button',{name:'Custom cross-section',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'Custom cross-section'});
    await editor.getByRole('button',{name:/New street/}).click();
    for(const name of ['+ Sidewalk','+ Travel lane'])await editor.getByRole('button',{name}).click();
    const bands=editor.getByLabel('Street bands',{exact:true}).getByRole('button');
    await bands.nth(1).click();
    const quick=editor.getByRole('region',{name:'Component quick edit'});
    await quick.getByRole('button',{name:'Swap component'}).click();
    await quick.getByRole('button',{name:'Cycle track'}).click();
    await expect(bands.nth(1)).toHaveAccessibleName(/Cycle track 2, 3 m/);
    const handle=editor.getByRole('slider',{name:'Stretch selected component'});
    await handle.scrollIntoViewIfNeeded();
    const box=(await handle.boundingBox())!, lane=(await bands.nth(1).boundingBox())!;
    const x=box.x+box.width/2,y=box.y+box.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+lane.width/3,y,{steps:6});
    await expect(handle).toHaveAttribute('aria-valuenow','4');
    await page.mouse.up();
    await expect(editor.getByText('14 m remaining')).toBeVisible();
    await editor.getByRole('button',{name:'Undo',exact:true}).click();
    await expect(handle).toHaveAttribute('aria-valuenow','3');
    await handle.press('ArrowLeft');
    await expect(bands.nth(1)).toHaveAccessibleName(/Cycle track 2, 2.9 m/);
    await expect(bands.nth(0)).toHaveAccessibleName(/Sidewalk 1, 2 m/);
  });

  test('inserts illustrated components at the marked gap and reorders them', async ({page})=>{
    await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
    await page.goto('/projects/proj-1');await revealPlanningTools(page);
    await page.getByRole('button',{name:'Streets',exact:true}).click();
    await page.getByRole('button',{name:'Custom cross-section',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'Custom cross-section'});
    await editor.getByLabel('Start from a street').selectOption('blank');
    await editor.getByRole('button',{name:'+ Sidewalk'}).click();
    await editor.getByRole('button',{name:'+ Travel lane'}).click();
    const bands=editor.getByLabel('Street bands',{exact:true}).getByRole('button');
    const drag=async(source:typeof bands,target:typeof bands,side:number)=>{
      const a=(await source.boundingBox())!,b=(await target.boundingBox())!;
      await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
      await page.mouse.move(b.x+b.width*side,b.y+b.height*.6,{steps:12});
      await expect(editor.getByLabel('Insertion point')).toBeVisible();
      await page.mouse.up();
    };
    await drag(editor.getByRole('button',{name:'+ Cycle track'}),bands.nth(1),.2);
    await expect(bands.nth(1)).toHaveAccessibleName(/Cycle track 2/);
    await drag(bands.nth(2),bands.nth(0),.1);
    await expect(bands.nth(0)).toHaveAccessibleName(/Travel lane 1/);
    await expect(bands).toHaveCount(3);
  });

  test('opens the building uploader and closes it without a file', async ({ page }) => {
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);

    await page.getByRole('button', { name: 'Import building', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Import your building', exact: true });
    await expect(dialog.getByLabel('Building model file')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Upload', exact: true })).toBeDisabled();
    await expect(dialog.getByLabel('Building name (optional)', { exact: true })).toBeHidden();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Import building', exact: true })).toBeVisible();
  });

  test('converts an OBJ from the building dialog and hands the upload to project placement', async ({page}) => {
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({contentType:'text/css',body:''}));
    await page.route('**/api/v1/model-library/projects/proj-1/import-glb', async route => {
      const body = route.request().postDataBuffer()!;
      expect(body.includes(Buffer.from('filename="house.glb"'))).toBe(true);
      expect(body.includes(Buffer.from('glTF'))).toBe(true);
      await route.fulfill({status:201,json:{id:'house',project_id:'proj-1',name:'House',preview_url:null,
        model_url:'/api/v1/files/projects/proj-1/models/house.glb',width_m:8,depth_m:12,height_meters:5,
        floor_count:null,size_estimated:false,source_kind:'imported_glb'}});
    });
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);
    await page.getByRole('button',{name:'Import building',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Import your building'});
    await dialog.getByLabel('Building model file').setInputFiles({name:'house.obj',mimeType:'text/plain',
      buffer:Buffer.from(['v 0 0 0','v 8 0 0','v 0 5 0','v 0 0 12','f 1 2 3','f 1 3 4','f 1 4 2','f 2 4 3'].join('\n'))});
    await dialog.getByRole('button',{name:'Upload',exact:true}).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Click to place your saved model/)).toBeVisible();
  });

  test('provides a route back to the project list', async ({ page }) => {
    await page.goto('/projects/proj-1');
    await revealPlanningTools(page);

    const projectsLink = page.locator('a[href="/projects"]').first();
    await expect(projectsLink).toBeVisible();
    await projectsLink.click();
    await expect(page).toHaveURL(/\/projects$/);
  });
});
