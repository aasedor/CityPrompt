import { describe, expect, it, vi } from 'vitest';
import { checkPack, hasDestination, openTour, primaryCamera } from './streetStations';

// Keep Node-only inspection out of the browser dependency graph.
const { readFileSync, readdirSync } = await vi.importActual<{
  readFileSync(path: string): Uint8Array;
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string): string[];
}>('node:fs');
const { createHash } = await vi.importActual<{
  createHash(name: string): { update(bytes: Uint8Array): { digest(encoding: 'hex'): string } };
}>('node:crypto');
const root = 'review/hidden-valley';
const data = root + '/data';
const read = (name: string) => readFileSync(data + '/' + name);

describe('Hidden Valley review distribution', () => {
  it('keeps guest pages out of search results and limits the referrer to the host', () => {
    const html = readFileSync(root + '/index.html', 'utf8');
    expect(html).toMatch(/name="robots" content="noindex,nofollow,/);
    expect(html).toContain('name="referrer" content="strict-origin"');
    expect(html).not.toMatch(/\/auth\/|\/login|\/projects|google-analytics|googletagmanager/);
  });

  it('includes only the published plan comparisons and the registered overlay data', () => {
    const plans = Array.from({length:7}, (_,i) => [
      'plan'+(i+1)+'.jpg', (i+1)+'-base.webp', (i+1)+'-plan.webp',
    ]).flat();
    const files = [...plans, 'streets-r14.json','crossing.glb','r10-pantego.glb','atlas.json','inlets.json'];
    expect(readdirSync(data).sort()).toEqual(files.sort());
    for (const name of plans) {
      const bytes = read(name);
      if (name.endsWith('.jpg')) expect([...bytes.slice(0,2)]).toEqual([255,216]);
      else expect(String.fromCharCode(...bytes.slice(8,12))).toBe('WEBP');
    }
  });

  it('ships all 21 dated street cameras with all 33 groups and 80 temporary units', () => {
    const pack = checkPack(JSON.parse(readFileSync(data+'/streets-r14.json','utf8')));
    expect(pack.cameras).toHaveLength(21);
    const sheets = [1,2,3,4,5,6,7].map(n => pack.cameras.filter(c => c.sheet === n));
    expect(sheets.map(cameras => cameras.length)).toEqual([2,4,3,7,2,1,2]);
    // Drive and Point each have two headings from the same panorama.
    expect(sheets.map(cameras => new Set(cameras.map(c => c.id)).size)).toEqual([2,4,3,6,2,1,1]);
    expect(new Set(pack.cameras.map(c => c.id + '/' + c.pose[0])).size).toBe(21);
    for (const site of pack.cameras) {
      expect(site.photo?.id).toBeTruthy();
      expect(site.photo?.date.localeCompare(site.date)).toBeGreaterThan(0);
      const { site: selected, pose } = openTour(pack.cameras,'?camera='+site.k+'&split=50');
      expect(selected).toBe(site);
      expect(pose).toMatchObject({ mode:'street', stop:site.sheet, treatment:'temporary', split:50 });
    }
  });

  it('starts unselected on the map and preserves every direct view', () => {
    const { cameras } = checkPack(JSON.parse(readFileSync(data+'/streets-r14.json','utf8')));
    for (const search of ['', '?utm_source=email', '?split=30', '?camera=unknown', '?mode=plan']) {
      expect(hasDestination(cameras,search)).toBe(false);
    }
    expect(hasDestination(cameras,'?mode=render')).toBe(true);
    for (const {k} of cameras) {
      for (const mode of ['street','still','plan']) {
        const search = '?camera='+k+'&mode='+mode+'&split=67';
        expect(hasDestination(cameras,search)).toBe(true);
        const state = openTour(cameras,search);
        expect(state.site.k).toBe(k);
        expect(state.pose).toMatchObject({mode, split:67});
      }
    }
    const keys = ['gate','rise','boulevard','drive','place','circle','point'];
    keys.forEach((k,i) => expect(primaryCamera(cameras,i+1)).toMatchObject({k,sheet:i+1}));
  });

  it.each([
    ['streets-r14.json', '219eb715a3d5d803148e9970bb52b6306b9467ffd935118b806a049b3d8b86d0'],
    ['crossing.glb', 'e07c4a3dd7245ab62c8c37f8b3f13df4330668aa502049b835638c8a9aadedc7'],
    ['r10-pantego.glb', 'd82fd27f2b935bc314f63efaec6750f2de5f45ad1d267bafe9d8f064a8a028e1'],
  ])('checks bytes for %s before release', (name, expected) => {
    expect(createHash('sha256').update(read(name)).digest('hex')).toBe(expected);
  });
});
