import { describe, expect, it, vi, beforeEach } from 'vitest';
import { getRequest } from '/@/lib/axios';
import { processingProgress, type ProcessingLine } from '/@/api/business/cooperation/processing-api';
import { groupDemand, type PlanLine } from '/@/api/business/order/material-plan/material-plan-model';
import {
  canUsePlan,
  copyPlan,
  canPurchase,
  processingTarget,
  purchaseLine,
  validProcessingPurchase,
} from '/@/components/business/cooperation/components/processing';
import { resolveMaterials } from '/@/components/business/cooperation/components/processing-archive';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn() }));
vi.mock('/@/store/modules/system/dict', () => ({
  useDictStore: () => ({
    getDictData: () => [
      { id: '6', dataLabel: '米' },
      { id: '7', dataLabel: '粒', disabledFlag: true },
    ],
  }),
}));
const denied = new Set<string>();
const user = {
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key),
};
const write = (key: string) => !denied.has('cooperationMaterialCreate.' + key);
const plan: PlanLine = {
  sourceOrderId: '112358',
  sourceBomId: '14',
  sourceOrderVersion: 2,
  sourceLineIds: ['41'],
  itemId: '950000000002342120',
  itemName: '全棉',
  itemCode: 'ML-01',
  spec: '150cm',
  unitName: '米',
  plannedQty: '26.78000001',
  remainingQty: '0',
  accessoryFlag: false,
};
const row: ProcessingLine = {
  id: '999999999999999999',
  lineType: 'BOM',
  materialId: plan.itemId,
  materialName: '全棉',
  spec: '150cm',
  quantity: '26.78000001',
  availablePurchaseQty: '19.78000001',
  price: '999',
  accessoryFlag: false,
};
const cloth = { name: '全棉', code: 'ML-01', unitName: '米' };
beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
});

describe('加工用料', () => {
  it('已覆盖生产需求仍可复制 BOM 毛需求，不带订单占用、来源主键、工价或未授权列', () => {
    const group = groupDemand([plan, { ...plan, sourceLineIds: ['42'], plannedQty: '1E-8' }])[0];
    expect(copyPlan(user, group, write, '米')).toEqual({
      lineType: 'BOM',
      materialId: plan.itemId,
      materialName: 'ML-01 · 全棉',
      quantity: '26.78000002',
      spec: '150cm',
    });
    denied.add('productionOrderBom.materialCode');
    denied.add('cooperationMaterialCreate.spec');
    expect(copyPlan(user, plan, write, '米')).toEqual({ lineType: 'BOM', materialId: plan.itemId, materialName: '全棉', quantity: plan.plannedQty });
  });
  it('未确认采购单位或单位不同均需人工核对数量', () => {
    expect(copyPlan(user, plan, write, '码')).not.toHaveProperty('quantity');
    denied.add('materialPlanLine.unitName');
    expect(copyPlan(user, plan, write, '米')).not.toHaveProperty('quantity');
  });
  it.each([
    'order:materialplan:query',
    'productionOrderBom.quantity',
    'cooperationMaterialCreate.lineType',
    'productionOrder.lines',
    'materialPlanLine.itemId',
  ])('缺少 %s 不带入', (key) => {
    denied.add(key);
    expect(canUsePlan(user, write)).toBe(false);
    expect(() => copyPlan(user, plan, write, '米')).toThrow();
  });
  it('同一物料只读取一次，严格保留长主键，过期结果不回填', async () => {
    vi.mocked(getRequest).mockResolvedValue({ data: { id: plan.itemId, purchaseUnitId: '6', code: cloth.code, name: cloth.name } } as never);
    const rows = [plan, plan];
    const source = () => ({ id: plan.itemId!, accessory: false });
    expect(await resolveMaterials(rows, source, () => true)).toEqual([cloth, cloth]);
    expect(getRequest).toHaveBeenCalledExactlyOnceWith('/admin/material/item/' + plan.itemId);
    let active = true;
    const pending = resolveMaterials(rows, source, () => active);
    active = false;
    expect(await pending).toBeUndefined();
  });
});
describe('加工进度和转采购', () => {
  it('已有草稿不依赖新增授权，仍须更新和加工来源查看权', () => {
    denied.add('fabricPurchaseLineCreate.processingLineId');
    denied.add('order:fabricpurchase:add');
    expect(canPurchase(user, 'fabricPurchase', true)).toBe(true);
    denied.add('order:fabricpurchase:update');
    expect(canPurchase(user, 'fabricPurchase', true)).toBe(false);
    denied.clear();
    denied.add('cooperation:material:purchase');
    expect(canPurchase(user, 'fabricPurchase', true)).toBe(false);
  });
  it('进度按原单键获取，产出、隐藏余量、零余量均不得转单', async () => {
    await processingProgress(row.id);
    expect(getRequest).toHaveBeenCalledExactlyOnceWith('/admin/cooperation/material/' + row.id + '/progress');
    expect(processingTarget({ ...row, lineType: 'OUTPUT' })).toBeUndefined();
    expect(processingTarget({ ...row, availablePurchaseQty: undefined })).toBeUndefined();
    expect(processingTarget({ ...row, availablePurchaseQty: '0' })).toBeUndefined();
    expect(processingTarget({ ...row, accessoryFlag: true })).toBe('accessoryPurchase');
    expect(() => purchaseLine(user, 'accessoryPurchase', row, 'JG-1', cloth)).toThrow();
    expect(() => purchaseLine(user, 'fabricPurchase', row, 'JG-1', {})).toThrow();
  });
  it.each([
    'cooperation:material:purchase',
    'cooperation:material:progress',
    'cooperationMaterial.returnedQty',
    'cooperationMaterial.reservedQty',
    'fabricPurchaseLineCreate.processingLineId',
    'fabricPurchaseLine.spec',
    'fabricPurchase.status',
    'fabricPurchaseCreate.lines',
    'materialItem.purchaseUnitId',
  ])('缺少 %s 禁止转单', (key) => {
    denied.add(key);
    expect(canPurchase(user, 'fabricPurchase')).toBe(false);
    expect(() => purchaseLine(user, 'fabricPurchase', row, 'JG-1', cloth)).toThrow();
  });
  it('草稿保留采购来源和单位，允许减量，不共享加工价格，不混用生产订单或申购来源', () => {
    denied.add('fabricPurchaseLine.itemCode');
    const line = purchaseLine(user, 'fabricPurchase', row, 'JG-1', cloth);
    expect(line).toEqual({
      itemId: row.materialId,
      itemName: cloth.name,
      spec: row.spec,
      processingLineId: row.id,
      processingNo: 'JG-1',
      unitName: '米',
      quantity: row.availablePurchaseQty,
    });
    const limits = new Map([[row.id, row.availablePurchaseQty!]]);
    const valid = (extra: object) => validProcessingPurchase(user, 'fabricPurchase', [{ ...line, ...extra }], limits);
    expect(valid({})).toBe(true);
    expect(valid({ quantity: '0.00000001' })).toBe(true);
    for (const invalid of [
      { quantity: '19.78000002' },
      { quantity: '0' },
      { processingLineId: '1' },
      { requisitionLineId: '2' },
      { sourceLineIds: ['1'] },
      { productionNo: 'MO-2' },
    ])
      expect(valid(invalid)).toBe(false);
    expect(validProcessingPurchase(user, 'fabricPurchase', [line, line], limits)).toBe(false);
    denied.add('cooperation:material:purchase');
    expect(valid({})).toBe(false);
  });
});
