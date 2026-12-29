import { describe, expect, it, vi } from 'vitest';
import { wageSource } from '/@/api/business/sample/wage/wage-api';

vi.mock('/@/lib/axios', () => ({ postRequest: vi.fn() }));

describe('样衣工资计价来源', () => {
  it('选中版次后不再提交旧手填价格或界面名称', () => {
    const entry = { id: '101', version: 2, kind: 'progress' as const, price: '2.00', patternId: '202', patternVersion: 0, label: '进度' };
    expect(wageSource(entry)).toEqual({ id: '101', version: 2, kind: 'progress', patternId: '202', patternVersion: 0 });
  });

  it('手工核价保持原有精度和请求字段', () => {
    const entry = { id: '102', version: 1, kind: 'capacity' as const, price: '0.00001234' };
    expect(wageSource(entry)).toEqual(entry);
  });
});
