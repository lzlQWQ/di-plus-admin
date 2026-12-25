import { describe, expect, it, vi } from 'vitest';
import { childSources, example, sampleId, template, type Source } from './hooks';
vi.mock('/@/lib/axios', () => ({}));
const fields: Source[] = [
  { path: 'records', type: 'ARRAY', label: '主记录' },
  { path: 'id', type: 'String', label: '主键' },
  { path: 'sizes', type: 'ARRAY', label: '款码' },
  { path: 'sizes.name', type: 'String', label: '尺码' },
  { path: 'sizes.rowExtensions.ext_2', type: 'NUMBER', label: '数值' },
];
describe('Webhook 映射示例', () => {
  it('主记录数组不能递归，明细字段只能在所属数组内选', () => {
    expect(childSources(fields, '', 0).map((s) => s.path)).toEqual(['records', 'id', 'sizes']);
    expect(childSources(fields, '', 1).map((s) => s.path)).toEqual(['id', 'sizes']);
    expect(childSources(fields, 'sizes', 2).map((s) => s.path)).toEqual(['sizes.name', 'sizes.rowExtensions.ext_2']);
  });
  it('单条和多选保留主子层次、请求 ID 和字符串主键', () => {
    const config = template(fields, 'sizes');
    expect(example(config, fields, 0, false)).toEqual({ requestId: sampleId, records: [{ id: '10001', sizes: [{ name: 'S' }, { name: 'M' }] }] });
    expect(example(config, fields, 0, true).records).toHaveLength(2);
  });
});
