import { describe, expect, it, vi } from 'vitest';
import { type PlanLine, groupDemand, transferLine, hasDemand } from '/@/api/business/order/material-plan/material-plan-model';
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
