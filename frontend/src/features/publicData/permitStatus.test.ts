import { describe, expect, it } from 'vitest';
import type { ReferenceFeature } from '@/features/referenceLayers/api';
import { PERMIT_STACK_FIELD, PERMIT_STACK_LIST_FIELD, PERMIT_STATUS_GROUPS, permitStatusColor, permitStatusGroup, stackPermitPoints, PERMIT_GROUP_FIELD } from './permitStatus';

const point = (name: string, status: string, lng = -114.07, lat = 51.04): ReferenceFeature =>
  ({ type: 'Feature', id: name, geometry: { type: 'Point', coordinates: [lng, lat] }, properties: { name, Status: status } });

describe('permit status colours', () => {
  it.each([
    ['Issued Permit', 'issued'], ['Completed', 'completed'], ['Permit Finaled', 'completed'], ['In Progress', 'applied'],
    ['Application Under Review', 'applied'], ['Cancelled', 'other'], ['Expired', 'other'], ['', 'other'],
    ['New', 'applied'], ['Hold - Completeness Review', 'applied'], ['Pending Completeness Review', 'applied'],
    ['Pre Backfill Phase', 'issued'], ['Pre Board Phase', 'issued'], ['Final Phase', 'issued'], ['Work Restarted', 'issued'],
    ['Suspended-Expired', 'other'], ['File Closed', 'other'],
  ])('maps %s to %s', (status, group) => expect(permitStatusGroup(status)).toBe(group));

  it('gives each group a distinct colour and reads it back from a feature', () => {
    expect(new Set(PERMIT_STATUS_GROUPS.map(group => group.color)).size).toBe(PERMIT_STATUS_GROUPS.length);
    const feature = point('BP1', 'Issued Permit');
    feature.properties[PERMIT_GROUP_FIELD] = 'Issued';
    expect(permitStatusColor(feature)).toBe('#c2410c');
  });

  it('stacks permits at one address point into one marker that lists them all', () => {
    const stacked = stackPermitPoints([point('BP3', 'Issued Permit'), point('BP2', 'Completed'), point('BP1', 'Cancelled'), point('BP9', 'Completed', -114.08)]);
    expect(stacked).toHaveLength(2);
    expect(stacked[0].properties[PERMIT_STACK_FIELD]).toBe(3);
    expect(stacked[0].properties.name).toBe('BP3 +2 more');
    expect(stacked[0].properties[PERMIT_STACK_LIST_FIELD]).toBe('BP3 (Issued Permit); BP2 (Completed); BP1 (Cancelled)');
    expect(stacked[1].properties[PERMIT_STACK_FIELD]).toBeUndefined();
  });
});
