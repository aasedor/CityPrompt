import { expect, it } from 'vitest';
import { readStudy } from './aerialStudy';

const view = { title: 'Station', style: 'development', label: 'Development', detail: 'A pedestrian plaza',
  source: 'station-3d.webp', image: 'station.webp' };
const study = { project: 'Infill', views: [view] };

it('keeps review material out of released pages and permits an empty review folder', () => {
  expect(readStudy(study, false)).toBeNull();
  expect(readStudy(undefined, true)).toBeNull();
  expect(readStudy({ ...study, views: [] }, true)).toBeNull();
});

it('requires a separate local original for each render', () => {
  const result = readStudy({ ...study, views: [view, { ...view, image: view.source },
    { ...view, source: '../other.webp' }, { ...view, image: 'https://other.test/x.webp' }] }, true);
  expect(result?.views).toEqual([{ ...view,
    source: '/src/features/landing/review/station-3d.webp', image: '/src/features/landing/review/station.webp' }]);
});
