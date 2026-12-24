import { describe, expect, it } from 'vitest';
import { itemGroups, extraSections, sectionOf, technicalSections } from '../components/item-sections';

describe('款号字段定位', () => {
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
