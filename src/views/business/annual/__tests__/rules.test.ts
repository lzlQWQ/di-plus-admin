import { expect, it } from 'vitest';
import type { Draft, Line, Plan } from '/@/api/business/annual/annual-model';
import { access, capacity, changes, display, generation, isId, mayRemove, validate, type Rights } from '../rules';

const quota: Line = {
  id: '9007199254740997', seriesId: '4', seriesIdLabel: '基础', middleId: '12', middleIdLabel: '上装',
  categoryId: '17', categoryIdLabel: '衬衫', quantity: 4, allocated: 3, remaining: 1, tagPrice: '120.0000',
};
const plan: Plan = {
  id: '91', version: 8, status: 'DRAFT', name: '春季企划', productYear: 2027, seasonId: '2', brand: '品牌',
  remark: '原备注', lines: [quota],
};
const slot: Line = { id: '7', quotaId: quota.id, designerId: '22', designerIdLabel: '甲', itemName: '一号衬衫' };
const batch: Plan = {
  id: '70', version: 2, status: 'APPROVED', planId: '91', planIdLabel: 'YA001', lines: [slot],
};
const rights = (denied: string[] = []): Rights => ({
  permissionsReady: true,
  hasPermission: (key) => !denied.includes(key),
  canViewField: (resource, key) => !denied.includes(resource + '.' + key),
  canEditField: (resource, key) => !denied.includes('write.' + resource + '.' + key),
});
const writable = () => true;

it('不把十进制长主键转换为不精确数值', () => {
  expect(isId(quota.id)).toBe(true);
  expect(isId(Number(quota.id))).toBe(false);
  expect(capacity([slot], [quota])[0].value).toBe(quota.id);
});

it('编辑时把原批次占用先加回，再扣除当前名额', () => {
  expect(capacity([slot], [quota])[0].left).toBe(0);
  expect(capacity([slot], [quota], [slot])[0].left).toBe(1);
  expect(capacity([slot, slot], [quota], [slot])[0].left).toBe(0);
  expect(capacity([slot, slot, slot], [quota], [slot])[0].left).toBe(-1);
});

it('无权查看统计时不从局部名额猜测余额', () => {
  expect(capacity([slot], [{ ...quota, allocated: undefined, remaining: undefined }])[0].left).toBe(undefined);
  expect(capacity([slot], [{ ...quota, seriesIdLabel: undefined }])).toEqual([]);
});

it('不能从档案主键回退显示已隐藏的标签', () => {
  expect(display({ designerId: '88' }, 'designerId')).toBe('—');
  expect(display({ styleId: '99' }, 'styleId')).toBe('—');
  expect(display({ allocated: 0 }, 'allocated')).toBe('0');
});

it('新增和修改使用独立字段权限', () => {
  const reader = access(rights(['write.annualPlanCreate.quantity']), 'plan');
  expect(reader.add()).toBe(false);
  expect(reader.write('quantity', plan)).toBe(true);
  expect(reader.write('quantity', { ...plan, status: 'APPROVED' })).toBe(false);
  expect(reader.write('remaining', plan)).toBe(false);
});

it('年度、来源、系统用户与系列权限缺一不可', () => {
  for (const key of ['annual:plan:query', 'system:user:query', 'systemUser.realName', 'annualPlan.quantity',
    'productCategory.parentId', 'productItem.seriesId']) {
    expect(access(rights([key]), 'allocation').add()).toBe(false);
  }
  expect(access(rights(), 'allocation').add()).toBe(true);
  expect(access(rights(), 'allocation').write('planId', { ...batch, status: 'DRAFT' })).toBe(false);
});

it('分配审核权限不替代企划审批或生成建档', () => {
  expect(access(rights(['annual:plan:approve']), 'plan').permitted('approve', plan)).toBe(false);
  expect(access(rights(['annual:allocation:generate']), 'allocation').permitted('generate', batch)).toBe(false);
  expect(access(rights(['product:item:add']), 'allocation').permitted('generate', batch)).toBe(false);
  expect(access(rights(['productItem.designFlag']), 'allocation').permitted('generate', batch)).toBe(false);
  expect(access(rights(), 'allocation').permitted('generate', batch)).toBe(true);
});

it('生成时排除外来、重复、漏传、已生成和超出单批上限的行', () => {
  expect(generation(batch)).toEqual({ id: batch.id, version: 2, lineIds: ['7'] });
  for (const lines of [[slot, slot], [{ ...slot, id: undefined }], [{ ...slot, styleId: '40' }], [],
    Array.from({ length: 51 }, (_, i) => ({ ...slot, id: String(i + 1) }))]) {
    expect(generation({ ...batch, lines })).toBe(undefined);
  }
  expect(generation({ ...batch, status: 'DRAFT' })).toBe(undefined);
});

it('未获授权的成本和备注不随已授权款数一起回写', () => {
  const data = changes('plan', { ...plan, remark: '改写', lines: [{ ...quota, quantity: 5, tagPrice: '999' }] }, plan,
    (key) => key === 'lines' || key === 'quantity', true);
  expect(data.lines).toEqual([{ id: quota.id, quantity: 5 }]);
  expect(data.remark).toBe(undefined);
});

it('明确清空可选金额保留零值，二者含义不同', () => {
  const data = changes('plan', { ...plan, lines: [{ ...quota, targetCost: 0, tagPrice: undefined }] }, plan, writable, true);
  expect(data.lines).toEqual([{ id: quota.id, targetCost: 0, clearKeys: ['tagPrice'] }]);
});

it('明确删除才产生原行删除清单，少权限不得移除已有值', () => {
  expect(changes('plan', { ...plan, lines: [] }, plan, writable, true).removedIds).toEqual([quota.id]);
  expect(mayRemove('plan', quota, (key) => key !== 'tagPrice')).toBe(false);
  expect(mayRemove('allocation', { ...slot, styleId: '200' }, writable)).toBe(false);
});

it('重选设计师只回写已确认的关联，不携带姓名或生成款号', () => {
  const result = changes('allocation', { ...batch, lines: [{ ...slot, confirmed: ['designerId'], styleId: '101' }] }, batch, writable, true);
  expect(result.lines).toEqual([{ id: slot.id, designerId: '22' }]);
  expect(result.planId).toBe(undefined);
});

it('企划和分配的入口拒绝负数、错误类别、超配与错配', () => {
  expect(validate('plan', plan, undefined, [], writable)).toBe(undefined);
  for (const line of [{ ...quota, quantity: 0 }, { ...quota, tagPrice: '-1' }, { ...quota, listingMonth: 13 },
    { ...quota, categoryId: quota.middleId }, { ...quota, targetCost: '99.12345' }]) {
    expect(!!validate('plan', { ...plan, lines: [line] }, undefined, [], writable)).toBe(true);
  }
  const draft: Draft = { planId: '91', planVersion: 8, lines: [slot] };
  expect(validate('allocation', draft, undefined, [quota], writable)).toBe(undefined);
  expect(!!validate('allocation', { ...draft, lines: [slot, slot] }, undefined, [quota], writable)).toBe(true);
  expect(!!validate('allocation', { ...draft, lines: [{ ...slot, quotaId: '5' }] }, undefined, [quota], writable)).toBe(true);
});

it('重选小类时不顺带确认已改名的系列', () => {
  const result = changes('plan', { ...plan, lines: [{ ...quota, confirmed: ['categoryId'] }] }, plan, writable, true);
  expect(result.lines).toEqual([{ id: quota.id, categoryId: '17' }]);
});

it('重选同一季节时可明确核实其新名称，其他原字段仍沿用原值', () => {
  const result = changes('plan', { ...plan, confirmed: true }, plan, writable, false);
  expect(result).toEqual({ seasonId: '2' });
});

it('分配查询同时核对来源查询、上游单号和本单来源字段，年度企划本身仍可查阅', () => {
  for (const denied of ['annual:plan:query', 'annual:allocation:query', 'annualPlan.number', 'annualAllocation.planId']) {
    const user = rights([denied]);
    const reader = access(user, 'allocation');
    expect(reader.can('query')).toBe(false);
    expect(reader.canChoosePlan()).toBe(false);
    expect(reader.canLoadQuotas()).toBe(false);
    expect(reader.view('number')).toBe(false);
    expect(reader.permitted('unapprove', batch)).toBe(false);
    expect(access(user, 'plan').can('query')).toBe(denied !== 'annual:plan:query');
  }
});

it('撤企划状态时保留分配列表、已授权来源及独立撤审作废，停止已审候选和额度请求', () => {
  const denied: string[] = [];
  const reader = access(rights(denied), 'allocation');
  expect(reader.canChoosePlan()).toBe(true);
  expect(reader.canLoadQuotas()).toBe(true);
  denied.push('annualPlan.status');
  expect(reader.can('query')).toBe(true);
  expect(reader.view('planId')).toBe(true);
  expect(reader.canChoosePlan()).toBe(false);
  expect(reader.canLoadQuotas()).toBe(false);
  expect(reader.add()).toBe(false);
  expect(reader.permitted('unapprove', batch)).toBe(true);
  expect(reader.permitted('void', { ...batch, status: 'DRAFT' })).toBe(true);
  denied.pop();
  expect(reader.canChoosePlan()).toBe(true);
  expect(reader.canLoadQuotas()).toBe(true);
});

it('只撤额度明细时不越权取额度，仍可选择已审企划作为查询条件', () => {
  for (const denied of ['annualPlan.lines', 'annualAllocation.lines', 'annualAllocation.quotaId']) {
    const reader = access(rights([denied]), 'allocation');
    expect(reader.can('query')).toBe(true);
    expect(reader.canChoosePlan()).toBe(true);
    expect(reader.canLoadQuotas()).toBe(false);
  }
});

it('上游年度季节与本批必填列只在保存、审核和生成时共同校验', () => {
  const draft: Plan = { ...batch, status: 'DRAFT' };
  for (const denied of ['annualPlan.productYear', 'annualPlan.seasonId', 'annualAllocation.designerId',
    'annualAllocation.lines', 'annualAllocation.itemName', 'annualAllocation.quotaId']) {
    const reader = access(rights([denied]), 'allocation');
    expect(reader.can('query')).toBe(true);
    expect(reader.add()).toBe(false);
    expect(reader.permitted('update', draft)).toBe(false);
    expect(reader.permitted('approve', draft)).toBe(false);
    expect(reader.permitted('generate', batch)).toBe(false);
    expect(reader.permitted('void', draft)).toBe(true);
    expect(reader.permitted('unapprove', batch)).toBe(true);
  }
  for (const denied of ['annualPlan.productYear', 'annualPlan.seasonId', 'annualPlan.quantity', 'annualPlan.lines']) {
    const reader = access(rights([denied]), 'plan');
    expect(reader.can('query')).toBe(true);
    expect(reader.permitted('approve', plan)).toBe(false);
    expect(reader.permitted('void', plan)).toBe(true);
  }
});
