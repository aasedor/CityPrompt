import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('edit, undo, reopen and export both junction studies',async({page})=>{
 await page.goto('/junction-trials.html');
 const control=page.getByLabel('Attach on inside of bend');
 await control.check(); await page.getByRole('button',{name:'Save trial'}).click();
 await control.uncheck();await page.getByRole('button',{name:'Undo edit'}).click();await expect(control).toBeChecked();
 await page.reload();await page.getByRole('button',{name:'Reopen saved trial'}).click();await expect(control).toBeChecked();
 for(const scene of ['collector','station']){
  await page.getByLabel('Scene',{exact:true}).selectOption(scene);
  const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Export GLB'}).click();
  const download=await pending;const bytes=await readFile((await download.path())!);
  expect(bytes.toString('ascii',0,4)).toBe('glTF');
  const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  expect(doc.meshes.length).toBeGreaterThan(4);
  if(scene==='station')expect(doc.nodes.find((n:{name:string})=>n.name==='Elevated rail deck')).toBeDefined();
 }
});

test('move, widen, undo and reopen the curved arterial study',async({page})=>{
  await page.goto('/four-way-trials.html');
  await page.getByRole('button',{name:'Load curved arterial · 65°'}).click();
  const station=page.locator('#station'), arterial=page.locator('#first');
  await station.fill('12');
  await station.dispatchEvent('change');
  await page.locator('#widen').click();
  await expect(arterial).toHaveValue('calgary_arterial_6lane_manual_v1');
  await page.locator('#undo').click();
  await expect(arterial).toHaveValue('calgary_arterial_4lane_50_manual_v1');
  await page.locator('#redo').click();
  await page.locator('#save').click();
  await page.reload();
  await expect(arterial).toHaveValue('calgary_arterial_6lane_manual_v1');
  await expect(station).toHaveValue('12');
  await expect(page.locator('#angle')).toHaveValue('65');
  await expect(page.locator('#arms')).toHaveValue('3');
});
