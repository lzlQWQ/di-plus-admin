import { describe, expect, it, vi } from 'vitest';
import { changes, display, issue, planAccess, tiers } from '../plan';
import type { PlanFields } from '/@/api/business/quality/plan/plan-model';
import { qualityPlanApi as api } from '/@/api/business/quality/plan/plan-api';
const transport = vi.hoisted(() => ({ getRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn(), postRequest: vi.fn() }));
vi.mock('/@/lib/axios', () => transport);

const key = { id: '90071992547419999', version: 0 };
const fabric: PlanFields = {
  name: '缸差标准',
  kind: 'FABRIC',
  customerId: '90071992547419123',
  effectiveDate: '2026-12-28',
  tolerance: '0.000001',
  requirement: '同缸抽检',
};
const tier: PlanFields = {
  name: '冬季抽检',
  kind: 'AQL',
  effectiveDate: '2026-12-28',
  samplingLevel: 'II',
  qualityLevel: '2.5',
  firstQty: 2,
  lastQty: 8,
  sampleQty: 2,
  acceptLimit: 0,
  rejectLimit: 1,
};
const yes = () => true;
function rights(...deny: string[]) {
  return planAccess({
    permissionsReady: true,
    hasPermission: (p) => !deny.includes(p),
    canViewField: (c, k) => !deny.includes(c + '.' + k),
    canEditField: (c, k) => !deny.includes(c + '.' + k + '.edit'),
  });
}
describe('品质参数与抽检版本', () => {
  it('客户名称需同时具备来源权限，显示值不回退为主键', () => {
    expect(rights().view('customerId')).toBe(true);
    for (const p of ['quality:plan:query', 'qualityPlan.customerId', 'customer:archive:query', 'customer.name']) {
      expect(rights(p).view('customerId')).toBe(false);
      expect(rights(p).write('customerId', true)).toBe(false);
    }
    expect(display(fabric, 'customerId')).toBe('—');
    expect(display({ createBy: key.id }, 'createBy')).toBe('—');
    expect(display({ tolerance: '0.000000' }, 'tolerance')).toBe('0');
    expect(display({}, 'published')).toBe('—');
  });
  it('成品范围同时检查来源权限和读写权，离开成品时只能显式清空可写项', () => {
    const scoped = { ...fabric, kind: 'FINISHED' as const, brandId: '78', categoryId: '54' };
    for (const p of ['product:category:query', 'productCategory.name', 'qualityPlan.categoryId']) {
      expect(rights(p).view('categoryId')).toBe(false);
    }
    for (const p of ['product:brand:query', 'productBrand.name', 'qualityPlan.brandId']) {
      expect(rights(p).write('brandId', false)).toBe(false);
    }
    expect(changes(fabric, scoped, yes)).toEqual({ kind: 'FABRIC', brandId: null, categoryId: null });
    expect(issue(fabric, scoped, yes, (key) => key !== 'brandId')).toContain('适用品牌');
    expect(display({ brandId: '78', brandName: '春日' }, 'brandId')).toBe('春日');
    expect(display({ categoryId: '54' }, 'categoryId')).toBe('—');
  });
  it('按类型区分物料分类与款号分类，校验抽检方式、数量及比例', () => {
    const rate = { ...fabric, minQty: '0', maxQty: '30', inspectionMethod: 'RATE', inspectionRate: '10', materialCategoryId: '23' };
    expect(issue(rate, undefined, yes, yes)).toBeUndefined();
    expect(issue({ ...rate, inspectionRate: '101' }, undefined, yes, yes)).toContain('抽检率');
    expect(issue({ ...rate, minQty: '31' }, undefined, yes, yes)).toContain('截止数量');
    expect(changes({ ...rate, kind: 'FINISHED' }, rate, yes)).toMatchObject({ materialCategoryId: null, inspectionRate: null });
    expect(rights('materialCategory.name').view('materialCategoryId')).toBe(false);
    expect(rights('materialCategory.kindId').write('materialCategoryId', true)).toBe(false);
  });
  it('发布权限独立，状态隐藏或已发布均不可执行', () => {
    const row = { ...key, ...fabric, published: false };
    expect(rights('quality:plan:update').publishable(row)).toBe(true);
    for (const p of ['quality:plan:query', 'quality:plan:publish', 'qualityPlan.published']) expect(rights(p).publishable(row)).toBe(false);
    for (const published of [true, undefined]) expect(rights().publishable({ ...row, published })).toBe(false);
  });
  it('新增与修改分权，草稿只送更改字段，保留清空和零值', () => {
    const access = rights('qualityPlanCreate.tolerance.edit', 'qualityPlan.requirement.edit');
    const patch = changes({ ...fabric, tolerance: '0', customerId: undefined, requirement: '新标准' }, fabric, (k) => access.write(k, false));
    expect(patch).toEqual({ tolerance: '0', customerId: null });
    const adding = changes(fabric, undefined, (k) => access.write(k, true));
    expect(adding).not.toHaveProperty('tolerance');
    expect(adding.requirement).toBe('同缸抽检');
  });
  it('切换大类显式清空互斥参数，无权修改客户时阻止切到 AQL', () => {
    expect(issue(tier, fabric, yes, (k) => k !== 'customerId')).toContain('适用客户');
    expect(changes(tier, fabric, yes)).toMatchObject({ customerId: null, tolerance: null, acceptLimit: 0 });
    for (const field of tiers) expect(changes(fabric, tier, yes)[field]).toBeNull();
    expect(issue({ ...fabric, kind: 'FINISHED' }, fabric, (k) => k !== 'sampleQty', yes)).toBeUndefined();
  });
  it('抽检档位完整且满足 Ac、Re、批量范围关系', () => {
    expect(issue(tier, undefined, yes, yes)).toBeUndefined();
    for (const field of tiers) {
      expect(issue(tier, undefined, yes, (k) => k !== field)).toContain('新增权限');
      expect(issue({ ...tier, [field]: undefined }, undefined, yes, yes)).toBeTruthy();
    }
    for (const invalid of [
      { firstQty: 1 },
      { firstQty: 9 },
      { lastQty: 100000000 },
      { sampleQty: 3 },
      { sampleQty: 1.5 },
      { rejectLimit: 2 },
      { acceptLimit: -1 },
      { acceptLimit: 1, rejectLimit: 3 },
    ]) {
      expect(issue({ ...tier, ...invalid }, undefined, yes, yes)).toBeTruthy();
    }
  });
  it('检验要求必填，色差容限和抽检水平可选且按范围校验', () => {
    expect(issue(fabric, undefined, yes, yes)).toBeUndefined();
    expect(issue({ ...fabric, tolerance: '99999999.999999' }, undefined, yes, yes)).toBeUndefined();
    for (const invalid of [
      { requirement: '   ' },
      { tolerance: '-1' },
      { tolerance: '100000000' },
      { tolerance: '0.0000001' },
      { samplingLevel: 'II' },
      { qualityLevel: '2.5' },
    ]) {
      expect(issue({ ...fabric, ...invalid }, undefined, yes, yes)).toBeTruthy();
    }
  });
  it('按送检日、客户长主键匹配，导出沿用动态筛选，发布只传主键和版本', async () => {
    const match = { kind: 'FABRIC' as const, customerId: key.id, inspectionDate: '2026-12-28' };
    await api.match(match);
    await api.baselines('II', '2.5');
    await api.history(key.id);
    expect(transport.getRequest).toHaveBeenCalledWith('/admin/quality/plan/matches', match);
    expect(transport.getRequest).toHaveBeenCalledWith('/admin/quality/plan/baselines', { samplingLevel: 'II', qualityLevel: '2.5' });
    expect(transport.getRequest).toHaveBeenCalledWith('/admin/quality/plan/' + key.id + '/history');
    const params = { pageNum: 1, pageSize: 20, customerId: key.id, published: false, extensionFilter: '{"ext_1":["厚"]}' };
    await api.exportExcel(params);
    expect(transport.getDownload).toHaveBeenCalledWith('/admin/quality/plan/exports', params);
    await api.publish({ ...fabric, ...key });
    expect(transport.putRequest).toHaveBeenCalledWith('/admin/quality/plan/publications', key);
  });
});
