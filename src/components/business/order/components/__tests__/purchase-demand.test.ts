import { describe, expect, it, vi } from 'vitest';
import { availableDemand, canPickDemand, checkedDemand, sameDemand } from '../purchase-demand';
import { readableDemand } from '/@/api/business/order/material-plan/plan-source';
import type { PlanLine, PlanOrder } from '/@/api/business/order/material-plan/material-plan-model';

vi.mock('/@/api/business/order/order-api', () => ({
  kinds: { fabricPurchase: { perm: 'order:fabricpurchase' }, accessoryPurchase: { perm: 'order:accessorypurchase' } },
}));

function operator(...deny: string[]) {
  return {
    permissionsReady: true,
    hasPermission: (key: string) => !deny.includes(key),
    canViewField: (resource: string, key: string) => !deny.includes(resource + '.' + key),
    canEditField: (resource: string, key: string) => !deny.includes(resource + '.edit.' + key),
  };
}
const sourceId = '9007199254740993051';
const row: PlanLine = {
  sourceOrderId: sourceId, sourceOrderNo: 'PO-1', sourceOrderVersion: 0,
  sourceBomId: '9007199254740993052', sourceLineIds: ['9007199254740993053'],
  itemId: '9007199254740993054', accessoryFlag: false, itemCode: 'WL-01', itemName: '用料甲',
  unitName: '米', po: 'PO-A', plannedQty: '12', remainingQty: '3.2500000000', usageName: '大身',
  orderSize: 'XL', spec: '宽幅', approved: true,
};
function plan(...lines: PlanLine[]): PlanOrder {
  return { id: sourceId, orderNo: row.sourceOrderNo, version: 0, lines, approved: true, approvalRequired: true };
}

describe('面辅料采购选用未覆盖需求', () => {
  it.each(['fabricPurchase', 'accessoryPurchase'] as const)('%s 按实际物料类别、精确配码及零版本带入，保留原始精度', kind => {
    const user = operator();
    const detail = { ...row, accessoryFlag: kind === 'accessoryPurchase' };
    const order = plan(detail, { ...detail, accessoryFlag: !detail.accessoryFlag, sourceLineIds: ['92'] });
    const selected = availableDemand(order, kind, user, []);
    expect(selected).toHaveLength(1);
    const [line] = checkedDemand(selected, availableDemand(order, kind, user, []), kind, user, false);
    expect(line).toMatchObject({ itemId: row.itemId, sourceOrderId: sourceId, sourceOrderVersion: 0,
      sourceBomId: row.sourceBomId, sourceLineIds: row.sourceLineIds, quantity: '3.25', part: '大身', productionNo: 'PO-1' });
    expect(line).not.toHaveProperty('price');
    expect(checkedDemand(selected, selected, kind, user, true, '1.125')[0].quantity).toBe('1.125');
    for (const qty of ['0', '3.25000001', '1e-1', '-1', '0.123456789'])
      expect(() => checkedDemand(selected, selected, kind, user, true, qty)).toThrow();
  });
  it('采购草稿按修改授权，新增单另查新增权，来源、目标、阶段与显示字段均不能互相替代', () => {
    const editor = operator('order:fabricpurchase:add', 'fabricPurchaseCreate.edit.lines');
    expect(canPickDemand(editor, 'fabricPurchase', true)).toBe(true);
    expect(canPickDemand(editor, 'fabricPurchase', false)).toBe(false);
    expect(canPickDemand(operator(), 'fabricRequisition', true)).toBe(false);
    for (const key of ['order:fabricpurchase:query', 'order:fabricpurchase:update', 'order:materialplan:query',
      'order:materialplan:transfer', 'order:productionorder:query', 'material:item:query', 'fabricPurchaseLineCreate.edit.unitName',
      'fabricPurchase.edit.lines', 'productionOrderBom.lossRate', 'productionOrderBom.quantity', 'productionOrderLine.quantity',
      'productionOrderBom.accessoryFlag', 'materialPlanLine.remainingQty', 'materialPlan.lines', 'materialPlanLine.po'])
      expect(canPickDemand(operator(key), 'fabricPurchase', true), key).toBe(false);
    expect(canPickDemand(operator('product:item:queryFormalItem', 'product:item:queryDesignItem'), 'fabricPurchase', true)).toBe(false);
    expect(canPickDemand(operator('material:item:query'), 'accessoryPurchase', true)).toBe(true);
  });
  it('计划与原 BOM 任一侧缺权均不带入可选列，撤权恢复前不透传旧展示结果', () => {
    const old = availableDemand(plan(row), 'fabricPurchase', operator(), []);
    const user = operator('productionOrderBom.specName', 'materialPlanLine.usageName', 'fabricPurchaseLine.itemName');
    const rows = availableDemand(plan(row), 'fabricPurchase', user, []);
    expect(rows[0].spec).toBeUndefined();
    expect(rows[0].usageName).toBeUndefined();
    expect(rows[0].itemName).toBeUndefined();
    expect(() => checkedDemand(old, rows, 'fabricPurchase', user, false)).toThrow();
    const [line] = checkedDemand(rows, rows, 'fabricPurchase', user, false);
    expect(line.spec).toBeUndefined();
    expect(line.part).toBeUndefined();
    expect(line.itemName).toBeUndefined();
  });
  it('按公司逐行审核，关闭采购或不同版的生产单不能混入，原始分配行必须唯一', () => {
    const user = operator();
    const partial = { ...plan(row, { ...row, approved: false, sourceLineIds: ['73'] }), approved: false, partialApproved: true };
    expect(readableDemand(partial, user)).toEqual([row]);
    expect(readableDemand(partial, operator('materialPlanLine.approved'))).toHaveLength(0);
    expect(() => readableDemand({ ...partial, partialApproved: false }, user)).toThrow();
    expect(() => readableDemand({ ...partial, approvalRequired: undefined }, user)).toThrow();
    expect(() => readableDemand(plan(row, { ...row }), user)).toThrow();
    for (const override of [{ sourceLineIds: [] }, { sourceLineIds: ['39', '40'] }, { sourceOrderVersion: 1 },
      { sourceOrderId: '15' }, { sourceOrderNo: 'PO-2' }, { purchaseClosed: true }, { remainingQty: '0' },
      { remainingQty: '1e3' }, { itemId: '' }, { unitName: '' }, { sourceBomId: '' }])
      expect(availableDemand(plan({ ...row, ...override }), 'fabricPurchase', user, [])).toHaveLength(0);
  });
  it('原配码在草稿中即排除，与相同物料其他 PO 分开，复核时任一行变化整批失败', () => {
    const user = operator();
    const second = { ...row, sourceLineIds: ['9007199254740993063'], po: 'PO-B', remainingQty: '2' };
    const selected = availableDemand(plan(row, second), 'fabricPurchase', user, []);
    const lines = checkedDemand(selected, [...selected].reverse(), 'fabricPurchase', user, true);
    expect(lines.map(r => r.quantity)).toEqual(['3.25', '2']);
    expect(sameDemand({ ...lines[0], part: '改部位', spec: '改规格' }, lines[0])).toBe(true);
    expect(sameDemand(lines[0], lines[1])).toBe(false);
    expect(availableDemand(plan(row, second), 'fabricPurchase', user, [lines[0]])).toEqual([selected[1]]);
    for (const override of [{ remainingQty: '1' }, { unitName: '码' }, { sourceOrderVersion: 2 }, { purchaseClosed: true }]) {
      const refreshed = availableDemand(plan(row, { ...second, ...override }), 'fabricPurchase', user, []);
      expect(() => checkedDemand(selected, refreshed, 'fabricPurchase', user, true)).toThrow();
    }
    expect(() => checkedDemand(selected, selected, 'fabricPurchase', operator('order:materialplan:transfer'), true)).toThrow();
    expect(() => checkedDemand([selected[0], selected[0]], selected, 'fabricPurchase', user, true)).toThrow();
  });
});
