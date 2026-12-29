import { describe, expect, it } from 'vitest';
import { hasGeneratorConfig } from '../../../generator-model';

describe('代码预览和下载的配置检查', () => {
  it('未保存的表不会尝试生成代码', () => {
    expect(hasGeneratorConfig(undefined)).toBe(false);
    expect(hasGeneratorConfig({})).toBe(false);
  });

  it('缺少基础配置或字段列表时不能生成代码', () => {
    expect(hasGeneratorConfig({ fields: [{ columnName: 'id' }] })).toBe(false);
    expect(hasGeneratorConfig({ basic: { moduleName: 'demo' }, fields: [] })).toBe(false);
  });

  it('基础配置和列均存在时不依赖列表的配置时间', () => {
    expect(hasGeneratorConfig({ basic: { moduleName: 'demo' }, fields: [{ columnName: 'id' }] })).toBe(true);
  });
});