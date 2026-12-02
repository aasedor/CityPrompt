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
