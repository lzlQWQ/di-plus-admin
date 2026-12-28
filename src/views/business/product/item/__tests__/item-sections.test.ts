import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { itemGroups, extraSections, sectionOf, technicalSections } from '../components/item-sections';

describe('款号字段定位', () => {
  it('用料与包装、关联使用等固定页签不与自动生成的工艺和资料页签重名', () => {
    const form = readFileSync(new URL('../form.vue', import.meta.url), 'utf8');
    const keys = Array.from(form.matchAll(/<a-tab-pane\b[^>]*?\skey="([^"]+)"/g), match => match[1]);
    expect(keys).toContain('usageAndPack');
    const all = [...keys, ...technicalSections.map(row => row.key), ...extraSections.map(row => row.key)];
    expect(new Set(all).size).toBe(all.length);
  });
  it('每个字段只属于一个可到达的分组', () => {
    const sections = ['base', ...extraSections.map((row) => row.key)];
    const fields = itemGroups.flatMap((group) => group.fields);
    expect(new Set(fields).size).toBe(fields.length);
    for (const group of itemGroups) {
      expect(sections).toContain(group.section);
      for (const key of group.fields) expect(sectionOf(key)).toBe(group.section);
    }
    for (const group of technicalSections) {
      for (const key of group.fields) expect(sectionOf(key)).toBe(group.key);
    }
  });
  it('区分基本资料、价格设计、生产、工艺、尺寸和附件', () => {
    expect(['sizeGroupId', 'designer', 'tagPrice', 'washing', 'crafts', 'operations', 'measurements', 'attachments'].map(sectionOf)).toEqual([
      'base',
      'prices',
      'prices',
      'production',
      'tech',
      'tech',
      'measurements',
      'attachments',
    ]);
    expect(sectionOf('unknown')).toBeUndefined();
  });
});
