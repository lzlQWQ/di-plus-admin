import { describe, it, expect, vi } from 'vitest';
import { effectScope, reactive } from 'vue';
import type { Line, Order } from '/@/api/business/order/order-api';
import {
  categoryOptions,
  pricingAccess,
  pricingPatch,
  ruleMatch,
  lossMatch,
  purchaseMatch,
  canChangePrice,
  colorNumber,
  supplierColorLabels,
} from '../rules';
import { usePriceDefaults } from '../defaults';

const permission = (denied: string[] = []) =>
  pricingAccess({
    permissionsReady: true,
    hasPermission: (key) => !denied.includes(key),
    canViewField: (resource, key) => !denied.includes(resource + '.' + key),
    canEditField: (resource, key) => !denied.includes(resource + '.' + key + '.edit'),
  });
const id = '900719925474099312';
describe('阶梯损耗与采购价权限', () => {
  it('保留物料档案原色号，改其他字段时不重复提交色号', () => {
    expect(pricingPatch({ colorCode: ' 01 ' }, {}, () => true)).toEqual({ colorCode: ' 01 ' });
    expect(pricingPatch({ colorCode: ' 01 ', price: '12' }, { colorCode: ' 01 ' }, () => true)).toEqual({ price: '12' });
  });
  it('保留长主键和 8 位小数，只上送授权且变化的字段', () => {
    const patch = pricingPatch(
      { materialId: id, unitName: ' 米 ', lossRate: '0.00000001', price: '100', minQty: '0', validTo: '' },
      { price: '99', minQty: '0.00000000', validTo: '2027-01-01' },
      (key) => key !== 'price'
    );
    expect(patch).toEqual({ materialId: id, unitName: '米', lossRate: '0.00000001', validTo: null });
  });
  it('新增权限与草稿调价分离，已审禁改', () => {
    const draft = { id, status: 'DRAFT' as const };
    const api = permission(['material:pricing:adjust']);
    expect(api.write('price', {})).toBe(true);
    expect(api.write('price', draft)).toBe(false);
    expect(api.write('lossRate', draft)).toBe(true);
    expect(permission(['materialPricingCreate.price.edit']).write('price', {})).toBe(false);
    expect(permission().write('price', { id, status: 'APPROVED' })).toBe(false);
    expect(canChangePrice({ id }, false)).toBe(false);
    expect(canChangePrice({ id, price: '0' }, false)).toBe(false);
    expect(canChangePrice({ id }, true)).toBe(true);
    expect(canChangePrice({}, false)).toBe(true);
  });
  it('不以编码、标签、试算或采购历史泄露不可见字段', () => {
    expect(permission(['materialPricing.materialId']).view('materialCode')).toBe(false);
    expect(permission(['partnerSupplier.name']).view('supplierName')).toBe(false);
    expect(permission(['materialPricing.currencyId']).match(true, true)).toBe(false);
    expect(permission(['materialPricing.status']).match(false, true)).toBe(false);
    expect(permission(['materialPricing.orderNo']).history(true)).toBe(false);
    expect(permission(['fabricPurchaseLine.price']).history(false)).toBe(false);
    expect(permission(['material:item:query']).history(false)).toBe(false);
    expect(permission(['material:item:query']).history(true)).toBe(true);
  });
});
describe('询报价授权', () => {
  it('采购审核生成的报价锁定供方与物料，仅有停用授权才能主动解除草稿', () => {
    const row = { id, version: 1, status: 'DRAFT' as const, purchaseDraft: true, disableAllowed: true };
    expect(permission().write('supplierId', row)).toBe(false);
    expect(permission().write('materialId', row)).toBe(false);
    expect(permission().write('price', row)).toBe(true);
    expect(permission().canReview(row, 'disable')).toBe(true);
    expect(permission().canReview({ ...row, purchaseDraft: false }, 'disable')).toBe(false);
    expect(permission().canReview({ ...row, purchaseDraft: undefined }, 'disable')).toBe(false);
    expect(permission().canReview({ ...row, disableAllowed: false }, 'disable')).toBe(false);
    expect(permission().canReview({ ...row, status: 'SUBMITTED' }, 'disable')).toBe(false);
    expect(permission(['material:pricing:disable']).canReview(row, 'disable')).toBe(false);
  });
  it('停用按每条记录的独立授权办理，隐藏字段、审核权和状态均不能替代停用提示', () => {
    const active = { id, version: 1, status: 'APPROVED' as const, reviewActions: ['unapprove' as const] };
    expect(permission().canReview(active, 'disable')).toBe(false);
    expect(permission().canReview({ ...active, disableAllowed: false }, 'disable')).toBe(false);
    const eligible = { id, version: 1, status: 'FINANCED' as const, disableAllowed: true };
    expect(permission(['material:pricing:approve', 'material:pricing:finance']).canReview(eligible, 'disable')).toBe(true);
    expect(permission().canReview({ ...eligible, status: 'APPROVED' }, 'disable')).toBe(true);
    expect(permission(['materialPricing.status']).canReview(eligible, 'disable')).toBe(false);
    expect(permission(['material:pricing:query']).canReview(eligible, 'disable')).toBe(false);
    for (const status of ['DRAFT', 'REVIEWED', 'FIN_WAIT', 'WAIT_SYNC', 'SUBMITTED', 'DISABLED', undefined] as const) {
      expect(permission().canReview({ ...eligible, status }, 'disable')).toBe(false);
    }
  });
  it('只展示同规格同色号、同供应商的已授权供方资料', () => {
    const row = { id, version: 1, supplierId: id, spec: '150cm', colorCode: '02', supplierColorCode: 'B01', supplierColor: '靛蓝' };
    const query = { supplierId: id, spec: ' 150cm ', colorCode: ' 02 ' };
    expect(supplierColorLabels(row, query, permission().view)).toEqual(['供方色号 B01', '供方颜色 靛蓝']);
    expect(supplierColorLabels(row, query, permission(['materialPricing.supplierColor']).view)).toEqual(['供方色号 B01']);
    expect(supplierColorLabels(row, query, permission(['partnerSupplier.name']).view)).toEqual([]);
    for (const mismatch of [{ spec: '' }, { colorCode: '' }, { colorCode: '01' }, { supplierId: '123' }]) {
      expect(supplierColorLabels({ ...row, ...mismatch }, query, permission().view)).toEqual([]);
    }
  });
  it('刷新供方颜色同时复核草稿、来源权限和目标字段修改权', () => {
    const row = { id, version: 1, accessoryFlag: true, status: 'DRAFT' as const, colorCode: 'B01', price: '0' };
    expect(permission().canReview(row, 'refreshColor')).toBe(true);
    expect(permission(['material:accessory:query']).canReview(row, 'refreshColor')).toBe(false);
    expect(permission(['materialPricing.supplierColor.edit']).canReview(row, 'refreshColor')).toBe(false);
    expect(permission(['materialPricing.supplierColorCode']).canReview(row, 'refreshColor')).toBe(false);
    expect(permission(['materialPricing.spec']).canReview(row, 'refreshColor')).toBe(false);
  });
  it('财审、同步与审批、调价权限独立，且受可行动作约束', () => {
    const row = { id, version: 1, status: 'REVIEWED' as const, reviewActions: ['finance' as const] };
    expect(permission(['material:pricing:finance']).canReview(row, 'finance')).toBe(false);
    expect(permission(['material:pricing:approve', 'material:pricing:adjust']).canReview(row, 'finance')).toBe(true);
    expect(permission().canReview(row, 'sync')).toBe(false);
    expect(permission(['materialPricing.status']).canReview(row, 'finance')).toBe(false);
  });
  it('批量引价同时复核独立授权、原价和历史价权限', () => {
    expect(permission().canImport('PRODUCTION_ORDER')).toBe(true);
    expect(permission(['material:pricing:importPrice']).canImport('PRODUCTION_ORDER')).toBe(false);
    expect(permission(['productionOrderBom.price']).canImport('PRODUCTION_ORDER')).toBe(false);
    expect(permission(['material:pricing:history']).canImport('ACCESSORY_PURCHASE')).toBe(false);
    expect(permission(['accessoryRequisitionLine.price']).canImport('ACCESSORY_REQUISITION')).toBe(false);
  });
});
describe('阶梯适用条件', () => {
  it('分类只列当前物料的有效祖先，隐藏上级时不允许选取', () => {
    const groups = [
      { id: '1', name: '面料', version: 1, parentId: '2' },
      { id: '2', name: '梭织', version: 1, parentId: '1' },
      { id: '3', name: '辅料', version: 1 },
    ];
    expect(categoryOptions(groups, '2').map((o) => o.value)).toEqual(['2', '1']);
    expect(categoryOptions([{ ...groups[0], disabledFlag: true }, groups[1]], '2')).toHaveLength(1);
    expect(permission(['materialCategory.parentId']).view('categoryName')).toBe(false);
    expect(permission(['materialAccessory.categoryId']).category(true)).toBe(false);
  });
  it('试算区间采用右端点，支持固定量及按授权提交空值', () => {
    expect(ruleMatch({ id, version: 0, minQty: '20', maxQty: '40' }, '2026-12-28').quantity).toBe('40');
    expect(ruleMatch({ id, version: 0, minQty: '20', fixedLoss: '0' }, '2026-12-28').quantity).toBe('21');
    expect(pricingPatch({ fixedLoss: '0', categoryId: id }, { maxQty: '3' }, (k) => k !== 'categoryId')).toEqual({ fixedLoss: '0', maxQty: null });
  });
  it('最小量边界原样试算，通用档零起点默认试算 1', () => {
    expect(ruleMatch({ id, version: 0, minQty: '20' }, '2026-12-28').quantity).toBe('20');
    expect(ruleMatch({ id, version: 0, minQty: '0' }, '2026-12-28').quantity).toBe('1');
  });
  it('只合并同款、同 PO 和适用款色码，名称与编码按档案映射', () => {
    const order: Order = {
      orderDate: '2026-12-28',
      lines: [
        { itemId: '1', po: 'A', color: '蓝', colorCode: '旧色号', sizeName: '小', quantity: '20' },
        { itemId: '1', po: 'A', colorCode: 'B', sizeName: 'S', quantity: '30' },
        { itemId: '1', po: 'A', color: '红', colorCode: 'B', sizeName: 'S', quantity: '900' },
        { itemId: '1', po: 'B', color: '蓝', sizeName: 'S', quantity: '100' },
        { itemId: '2', po: 'A', color: '蓝', sizeName: 'S', quantity: '100' },
      ],
    };
    const bom = { itemId: '1', materialId: id, po: 'A', styleColor: 'B', styleSize: 'S', colorNumber: '藏青 （C01）', unitName: '米' };
    const style = { colors: [{ code: 'B', name: '蓝' }], sizes: [{ code: 'S', name: '小' }] };
    expect(lossMatch(order, { ...bom, quantity: '1.25' }, style).singleQty).toBe('1.25');
    expect(lossMatch(order, bom, style)).toMatchObject({ quantity: '50', date: order.orderDate, materialId: id, colorCode: 'C01' });
    expect(lossMatch(order, { ...bom, po: '未指定' }, style).quantity).toBeUndefined();
    expect(() => lossMatch(order, bom, { ...style, colors: [...style.colors, { code: 'B2', name: '蓝' }] })).toThrow('重名');
    expect(colorNumber('藏青 (C01)')).toEqual('C01');
    expect(colorNumber('藏青 (C01）')).toEqual('藏青 (C01）');
  });
  it('采购使用开单日期和采购量，供应商换算量不参与规则，空币种保持为空', () => {
    expect(purchaseMatch({ partyId: id, orderDate: '2026-12-28' }, { itemId: '2', quantity: '30', supplierQty: '5', unitName: '米' })).toMatchObject({
      supplierId: id,
      materialId: '2',
      quantity: '30',
      unitName: '米',
      date: '2026-12-28',
      currencyId: undefined,
    });
  });
});
describe('手工选料新行取价', () => {
  function setup(lookup: (query: unknown) => Promise<string | undefined>) {
    const scope = effectScope();
    const order = reactive<Order>({
      orderDate: '2026-12-28',
      partyId: id,
      lines: [
        { itemId: '2', unitName: '米', quantity: '30' },
        { id: '9', price: '25' },
      ],
    });
    const defaults = scope.run(() =>
      usePriceDefaults(
        () => order,
        () => true,
        lookup
      )
    )!;
    const [line, old] = order.lines as Line[];
    defaults.remember(line, () => (line.spec === '150cm' ? '28' : '24'));
    defaults.remember(old, () => '100');
    return { scope, defaults, line, old, order };
  }
  it('无匹配时保留档案价，切换数量后取匹配价，旧行不回刷', async () => {
    const api = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce('20.00000000');
    const { scope, defaults, line, old } = setup(api);
    await defaults.settle();
    expect(line.price).toBe('24');
    line.quantity = '50';
    await defaults.settle();
    expect(line.price).toBe('20');
    expect(old.price).toBe('25');
    expect(api).toHaveBeenCalledTimes(2);
    scope.stop();
  });
  it('异步匹配完成前明细已落库时禁止覆盖原价', async () => {
    let resolve!: (s: string) => void;
    const { scope, defaults, line } = setup(
      () =>
        new Promise<string>((done) => {
          resolve = done;
        })
    );
    const pending = defaults.settle();
    line.id = '88';
    resolve('20');
    await pending;
    expect(line.price).toBe('24');
    scope.stop();
  });
  it('迟到的匹配响应不得覆盖人为修改或清空', async () => {
    let resolve!: (s: string) => void;
    const { scope, defaults, line } = setup(
      () =>
        new Promise<string>((done) => {
          resolve = done;
        })
    );
    const pending = defaults.settle();
    defaults.forget(line);
    line.price = '21.5';
    resolve('22');
    await pending;
    expect(line.price).toBe('21.5');
    scope.stop();
  });
  it('无规则时回落规格价，换单位或币种不套用档案值', async () => {
    const { scope, defaults, line, order } = setup(async () => undefined);
    line.spec = '150cm';
    await defaults.settle();
    expect(line.price).toBe('28');
    line.unitName = '码';
    await defaults.settle();
    expect(line.price).toBeUndefined();
    line.unitName = '米';
    order.currencyId = '3';
    await defaults.settle();
    expect(line.price).toBeUndefined();
    scope.stop();
  });
  it('同一条件重新试算时，旧响应不能覆盖新报价', async () => {
    const pending: ((s: string) => void)[] = [];
    const { scope, defaults, line } = setup(() => new Promise<string>((resolve) => pending.push(resolve)));
    const a = defaults.settle();
    line.quantity = '60';
    const b = defaults.settle();
    line.quantity = '30';
    const latest = defaults.settle();
    pending[2]('21');
    pending[0]('22');
    pending[1]('20');
    await Promise.all([a, b, latest]);
    expect(line.price).toBe('21');
    scope.stop();
  });
  it('供应商价零价有效', async () => {
    const { scope, defaults, line } = setup(async () => '0');
    await defaults.settle();
    expect(line.price).toBe('0');
    scope.stop();
  });
});
