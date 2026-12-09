import { describe, expect, it } from 'vitest';
import builtForm from './districtBuiltForm.json';
import rules from './districtRules.json';

describe('district built-form rules (S7)', () => {
  const districts = builtForm.districts as Record<string, { topic: string; rule: string; section: string; value?: number; unit?: string }[]>;

  it('cites a bylaw section for every rule and every number', () => {
    for (const [code, list] of Object.entries(districts)) {
      expect(list.length, code).toBeGreaterThan(0);
      for (const rule of list) {
        expect(rule.section, `${code} ${rule.topic}`).toMatch(/^\d+(\.\d+)?/);
        expect(rule.rule.trim().length).toBeGreaterThan(10);
        if (rule.value !== undefined) expect(rule.unit, `${code} ${rule.topic}`).toBeTruthy();
      }
    }
  });

  it('only covers districts the use rules know, and records when it was read', () => {
    expect(builtForm.reviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const code of Object.keys(districts)) expect((rules.districts as Record<string, unknown>)[code], code).toBeDefined();
  });
});
