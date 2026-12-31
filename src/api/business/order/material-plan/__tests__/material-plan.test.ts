import { describe, expect, it, vi } from 'vitest';
import { type PlanLine, groupDemand, transferLine, hasDemand } from '/@/api/business/order/material-plan/material-plan-model';
import { canPlanConsumption, canSelectConsumption, consumptionScopes, grossDemand } from '../plan-consumption';
import { queryPlan } from '/@/api/business/order/material-plan/material-plan-api';
import { getRequest } from '/@/lib/axios';
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn() }));
const row: PlanLine = {
  sourceOrderId: '9007199254740993',
  sourceLineIds: ['9007199254740995'],
  sourceOrderVersion: 0,
  sourceBomId: '9007199254740996',
  po: '春季,增补',
  sourceOrderNo: 'DEMO-MO-001',
  orderColor: '焦糖',
  orderSize: 'L',
  orderQty: '100',
  itemId: '9007199254740997',
  itemName: '全棉斜纹布',
  accessoryFlag: false,
  plannedQty: '123.6',
  pendingQty: '23.6',
  purchasedQty: '100',
  remainingQty: '0',
  singleQty: '1.2',
  lossRate: '3',
  unitName: '米',
  usageName: '身片',
};
const part = {
  ...row,
  sourceLineIds: ['9007199254740994'],
  po: '常用',
  orderColor: '藏青',
  orderQty: '200',
  plannedQty: '247.2',
  pendingQty: '50',
  purchasedQty: '197.19999989',
  remainingQty: '0.00000011',
};
const yes = () => true;
describe('订单物料计划', () => {
  it('分批生成采购草稿保留来源和单耗，拒绝无权、超额、非正和精度溢出', () => {
    expect(transferLine(part, yes, yes, '0.00000001')).toMatchObject({
      quantity: '0.00000001', sourceLineIds: part.sourceLineIds, sourceBomId: row.sourceBomId, singleQty: row.singleQty,
    });
    expect(transferLine(part, yes, yes, '')).toMatchObject({ quantity: part.remainingQty });
    expect(part.remainingQty).toBe('0.00000011');
    for (const value of ['0.00000012', '-1', '0', '0.000000001', '1E-8', 'x']) {
      expect(() => transferLine(part, yes, yes, value)).toThrow('本次数量');
    }
    expect(() => transferLine(part, yes, key => key !== 'quantity', '0.00000001')).toThrow('新增权限');
    expect(() => transferLine({ ...part, purchaseClosed: true }, yes, yes, '0.00000001')).toThrow('需求已覆盖');
  });
  it('按每条配码四舍五入后汇总，兼容后端指数文本和极小数量', () => {
    expect(grossDemand(['0.5', '0.5'], '1E-8', '0')).toBe('0.00000002');
    expect(grossDemand(['100', '200'], '1.2', '3')).toBe('370.8');
    expect(grossDemand(['100'], '1.2')).toBe('120');
    expect(grossDemand(['100'], '0', '3')).toBeUndefined();
    expect(grossDemand(['100'], '1', '-2')).toBeUndefined();
  });
  it('不凭原有查询权限绕过款号阶段、损耗及确认查看权', () => {
    const denied = new Set<string>();
    const user = {
      permissionsReady: true, hasPermission: (key: string) => !denied.has(key),
      canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    };
    expect(canPlanConsumption(user)).toBe(true);
    for (const key of ['materialPlanLine.confirmed', 'productionOrderBom.lossRate', 'materialPlanLine.issuedQty', 'order:materialplan:query']) {
      denied.add(key);
      expect(canPlanConsumption(user)).toBe(false);
      denied.clear();
    }
    denied.add('product:item:queryFormalItem');
    denied.add('product:item:queryDesignItem');
    expect(canPlanConsumption(user)).toBe(false);
  });
  it('只点一条配码时重算包含同用料的其他配码，跨单、重复、缺失和已占用一律不允许保存', () => {
    const free = { pendingQty: '0', purchasedQty: '0', offsetQty: '0', issuedQty: '0', purchaseClosed: false, confirmed: false, approved: false };
    const first = { ...row, ...free }, other = { ...part, ...free };
    const order = {
      id: row.sourceOrderId, version: 0, status: 'APPROVED',
      productionBom: [{ id: row.sourceBomId, materialId: row.itemId, quantity: '1.2', lossRate: '3', unitName: '米', accessoryFlag: false }],
    };
    const plan = { id: order.id, version: 0, orderNo: row.sourceOrderNo, approved: false, partialApproved: false, lines: [first, other] };
    expect(canSelectConsumption(plan, [first])).toBe(true);
    expect(canSelectConsumption(plan, [{ ...first, sourceOrderVersion: 1 }])).toBe(false);
    expect(consumptionScopes(order, plan, [first])?.get(row.sourceBomId)).toMatchObject({ pieces: ['100', '200'], quantity: '300', gross: '370.8' });
    expect(consumptionScopes(order, plan, groupDemand([first, other]))?.size).toBe(1);
    expect(consumptionScopes(order, { ...plan, version: 1 }, [first])).toBeUndefined();
    expect(consumptionScopes(order, { ...plan, partialApproved: true }, [first])).toBeUndefined();
    expect(consumptionScopes(order, { ...plan, lines: [other] }, [first])).toBeUndefined();
    expect(consumptionScopes(order, { ...plan, lines: [first, first] }, [first])).toBeUndefined();
    expect(consumptionScopes(order, plan, [first, first])).toBeUndefined();
    for (const change of [
      { sourceOrderId: '2' }, { confirmed: true }, { approved: true }, { offsetQty: '0.00000001' }, { pendingQty: '1' },
      { issuedQty: '2' }, { purchaseClosed: true }, { plannedQty: '1' }, { purchasedQty: undefined }, { itemId: '7' }, { lossRate: '1' },
    ]) {
      expect(consumptionScopes(order, { ...plan, lines: [first, { ...other, ...change }] }, [first])).toBeUndefined();
    }
  });
  it('已审赠量按同一 BOM 精确汇总，失权不补零，也不增加可采购数量', () => {
    const first = { ...row, deliveryGiftQty: '1.0000000001' };
    const second = { ...part, deliveryGiftQty: '0.0000000002' };
    const [total] = groupDemand([first, second]);
    expect(total.deliveryGiftQty).toBe('1.0000000003');
    expect(total.remainingQty).toBe(part.remainingQty);
    expect(groupDemand([first, part])[0].deliveryGiftQty).toBeUndefined();
    expect(transferLine(total, yes, yes)).not.toHaveProperty('deliveryGiftQty');
  });
  it('按生产订单分页，面料条件 false 与未选分开', () => {
    const params = { orderId: row.sourceOrderId, pageSize: 10, pageNum: 1, accessoryFlag: false, po: '春季,增补' };
    void queryPlan(params);
    expect(getRequest).toHaveBeenCalledWith('/admin/order/material-plan/page', params);
  });
  it('按订单和 BOM 分组，精确累加各类量，保留 PO 原文、行键和单耗', () => {
    const groups = groupDemand([row, part, { ...row, sourceBomId: '2' }, { ...row, sourceOrderId: '3' }]);
    expect(groups).toHaveLength(3);
    expect(groups[0]).toMatchObject({
      po: '春季,增补,常用',
      sourceLineIds: ['9007199254740995', '9007199254740994'],
      orderColor: '焦糖,藏青',
      orderSize: 'L',
      orderQty: '300',
      plannedQty: '370.8',
      singleQty: '1.2',
      pendingQty: '73.6',
      purchasedQty: '297.19999989',
      remainingQty: '0.00000011',
    });
  });
  it('不可见量不作零，覆盖的生产行不再转单', () => {
    expect(groupDemand([row, { ...part, remainingQty: undefined }])[0].remainingQty).toBeUndefined();
    expect(hasDemand(row)).toBe(false);
    expect(() => transferLine(row, yes, yes)).toThrow('需求已覆盖');
    const line = transferLine(groupDemand([row, part].filter(hasDemand))[0], yes, yes);
    expect(line).toMatchObject({
      productionNo: row.sourceOrderNo,
      sourceOrderVersion: 0,
      sourceLineIds: part.sourceLineIds,
      quantity: '0.00000011',
      po: '常用',
      orderQty: '200',
      part: '身片',
      usageUnit: '米',
    });
    expect(line).not.toHaveProperty('plannedQty');
  });
  it('物料颜色与色号独立带入，不借用成衣颜色', () => {
    const selected = { ...part, orderColor: '焦糖', color: '藏青', colorCode: 'DEMO-01' };
    expect(transferLine(selected, yes, yes)).toMatchObject({ color: '藏青', colorCode: 'DEMO-01', orderColor: '焦糖' });
    expect(transferLine(selected, (k) => k !== 'color', yes)).not.toHaveProperty('color');
  });
  it('采购余料已结案时不再占用，同一 BOM 的缺失状态不从其他生产行推断', () => {
    const closed = { ...part, purchaseClosed: true };
    expect(hasDemand(closed)).toBe(false);
    expect(() => transferLine(closed, yes, yes)).toThrow('需求已覆盖');
    expect(groupDemand([closed, { ...row, purchaseClosed: true }])[0].purchaseClosed).toBe(true);
    expect(groupDemand([closed, row])[0].purchaseClosed).toBeUndefined();
  });
  it('拒绝缺失来源、无新增权限和过长 PO 的转单', () => {
    expect(() => transferLine({ ...part, sourceLineIds: [] }, yes, yes)).toThrow();
    expect(() => transferLine(part, yes, (k) => k !== 'productionNo')).toThrow();
    expect(() => transferLine({ ...part, po: '1'.repeat(501) }, yes, yes)).toThrow('分批');
    const line = transferLine(
      part,
      (k) => k !== 'itemName',
      (k) => k !== 'orderColor'
    );
    expect(line).not.toHaveProperty('itemName');
    expect(line).not.toHaveProperty('orderColor');
  });
});
