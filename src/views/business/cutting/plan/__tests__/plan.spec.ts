import { describe, expect, it } from 'vitest';
import { access, changes, bundleSummary } from '/@/constants/business/cutting/plan/plan-const';

describe('裁剪工票', () => {
  it('区分新建字段、修改和工票专用操作', () => {
    const guard = access({
      permissionsReady: true,
      hasPermission: (key: string) => key !== 'cutting:plan:unapprove',
      canViewField: () => true,
      canEditField: (resource: string, key: string) => resource === 'cuttingPlanCreate' || key === 'marker',
    });
    expect(guard.write('actualQty', true)).toBe(true);
    expect(guard.write('actualQty', false)).toBe(false);
    expect(guard.act('split')).toBe(false);
    expect(guard.act('unapprove')).toBe(false);
    expect(guard.act('scan')).toBe(true);
  });
  it('忽略未修改和无权字段，保留有权清空', () => {
    expect(
      changes({ marker: 'A', actualQty: 10, remark: '' }, { marker: 'A', actualQty: 5, remark: '原备注' }, (key) => key !== 'actualQty')
    ).toEqual({ remark: '' });
  });
  it('按实裁预测扎数和尾扎，计划量不能代替实裁', () => {
    const row = { quantity: 20, layers: 6, ratio: 4, bundleSize: 10 };
    expect(bundleSummary(row)).toBe('');
    expect(bundleSummary({ ...row, actualQty: 24 })).toBe('共 3 扎，末扎 4 件');
    expect(bundleSummary({ ...row, actualQty: 23 })).toContain('不一致');
  });
});
