import { computed, effectScope, reactive, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '/@/test-utils/renderer';
import { financeOrigin, financeOriginId, useFinanceOrigins } from '../reference-fields';
import { canReadContractSource, hasContractSource } from '/@/components/business/contract/references';
import { voucherDocuments, voucherSource } from '/@/components/business/accounting/references';
import { tradeSourceRows, useTradeListReferences } from '/@/views/business/finance/tradefee/components/trade-references';
import { costReference, useCostReferences } from '/@/views/business/finance/month-cost/references';
import type { Line } from '/@/api/business/finance/finance-api';
import type { FeeRow, InvoiceItem } from '/@/api/business/finance/tradefee/tradefee-model';

const requests = vi.hoisted(() => ({ read: vi.fn() }));
const denied = reactive(new Set<string>());
const resources = new Set([
  'stockSale', 'stockSalereturn', 'cooperationSettle', 'financePayableexpense', 'basicTrade', 'qualityWorkshop', 'supplyInbound',
  'materialItem', 'materialAccessory', 'productItem',
]);
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: resources,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (source: string, key: string) => !denied.has(source + '.' + key),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/axios', () => ({ getRequest: requests.read, postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));

beforeEach(() => {
  denied.clear();
  requests.read.mockReset().mockImplementation(async (path: string, params: { ids?: string }) => {
    const source = path.split('/')[3];
    return { data: {
      columns: [{ code: 'ext_order', label: '业务标记' }],
      rows: (params.ids?.split(',') ?? []).map((id) => ({ id, values: { ext_order: source + '/' + id } })),
    } };
  });
});

describe('财务来源与授权', () => {
  it.each([
    ['SALE', 'stockSale'], ['SALE_RETURN', 'stockSalereturn'], ['COOP', 'cooperationSettle'],
  ])('%s 必须有原单键，明细键不能代替单头', (type, source) => {
    const row = { sourceType: type, sourceId: '9007199254740993110' };
    expect(financeOrigin(type)).toBe(source);
    expect(financeOriginId(row)).toBeUndefined();
    expect(financeOriginId({ ...row, sourceDocumentId: '9007199254740993111' })).toBe('9007199254740993111');
  });

  it.each([
    ['SUPPLY', 'supplySettlement'], ['BUY', 'cooperationBuy'], ['PROCESS', 'cooperationProcess'], ['MATERIAL', 'cooperationMaterial'],
    ['FABRIC_PURCHASE', 'fabricPurchase'], ['ACCESSORY_PURCHASE', 'accessoryPurchase'],
    ['payableexpense', 'financePayableexpense'], ['receivablestatement', 'financeReceivablestatement'],
    ['receivableopening', 'financeReceivableopening'], ['receivableadjust', 'financeReceivableadjust'],
    ['receivableexpense', 'financeReceivableexpense'], ['payablestatement', 'financePayablestatement'],
    ['payableopening', 'financePayableopening'], ['payableadjust', 'financePayableadjust'],
  ])('%s 按原单关联，不借用其他列中的键', (type, source) => {
    expect(financeOrigin(type)).toBe(source);
    expect(financeOriginId({ sourceType: type, sourceId: '11', sourceDocumentId: '93' })).toBe('11');
  });

  it('不同表同主键、同单多行、手录、未授权、来源切换和旧回调', async () => {
    const scope = effectScope();
    const rows: Line[] = [
      { sourceType: 'SALE', sourceId: '10', sourceDocumentId: '49', sourceLabel: '留存单号' },
      { sourceType: 'SALE', sourceId: '11', sourceDocumentId: '49' },
      { sourceType: 'SALE_RETURN', sourceId: '10', sourceDocumentId: '49' },
      { sourceType: 'SALE', sourceId: '49', sourceLabel: '未返回原单' },
      { sourceType: 'COOP', sourceId: '10', sourceDocumentId: '49' },
      { sourceType: 'toString', sourceId: '49' },
    ];
    const original = JSON.stringify(rows);
    const enabled = ref(true);
    try {
      const columns = scope.run(() => useFinanceOrigins(() => rows, () => enabled.value, (row) => row.sourceType !== 'COOP', 'detail'))!;
      await settle();
      expect(requests.read).toHaveBeenCalledTimes(2);
      expect(requests.read).toHaveBeenCalledWith('/admin/pageFields/stockSale/references', { ids: '49', view: 'detail' });
      expect(requests.read).toHaveBeenCalledWith('/admin/pageFields/stockSalereturn/references', { ids: '49', view: 'detail' });
      const [sale, credit] = columns.value;
      expect(sale.companyDisplay(rows[0])).toBe('stockSale/49');
      expect(sale.companyDisplay(rows[1])).toBe('stockSale/49');
      expect(credit.companyDisplay(rows[2])).toBe('stockSalereturn/49');
      expect(rows.slice(2).map((row) => sale.companyDisplay(row))).toEqual(['—', '—', '—', '—']);
      denied.add('stockSale.ext_order');
      expect(sale.companyDisplay(rows[0])).toBe('—');
      expect(columns.value).toHaveLength(1);
      enabled.value = false;
      expect(credit.companyDisplay(rows[2])).toBe('—');
      expect(columns.value).toHaveLength(0);
      expect(JSON.stringify(rows)).toBe(original);
    } finally {
      scope.stop();
    }
  });

  it('合同只读取真实主体、公司、供应商和加工厂，不把生产线或账户当主档', () => {
    expect(['partyId', 'companyId', 'supplierId', 'factoryId'].every(hasContractSource)).toBe(true);
    expect(['lineId', 'accountId', 'name', 'toString'].some(hasContractSource)).toBe(false);
    denied.add('basic:contractParty:query');
    denied.add('partnerFactory.code');
    expect(canReadContractSource('partyId')).toBe(false);
    expect(canReadContractSource('factoryId')).toBe(false);
    expect(canReadContractSource('supplierId')).toBe(true);
    expect(canReadContractSource('companyId')).toBe(true);
  });

  it('制证按合并原单顺序逐张显示，历史单号不反查，候选以已选键为准', () => {
    expect(voucherSource('costshare')).toBe('costShare');
    expect(voucherSource('receipt')).toBe('financeReceipt');
    expect(voucherSource('constructor')).toBeUndefined();
    const row = { sourceNumbers: ['旧号', '旧号'], sourceId: '36' };
    expect(voucherDocuments(row, []).map((item) => item.id)).toEqual(['36', undefined]);
    expect(voucherDocuments({ ...row, sourceDocumentIds: ['36', '48'] }, []).map((item) => item.id)).toEqual(['36', '48']);
    expect(voucherDocuments({ ...row, sourceDocumentIds: ['48', '36'] }, []).map((item) => item.id)).toEqual([undefined, undefined]);
    expect(voucherDocuments({ ...row, sourceDocumentIds: ['36'] }, []).map((item) => item.number)).toEqual(row.sourceNumbers);
    expect(voucherDocuments(row, [{ number: '现选', id: '12', version: 0 }])).toEqual([{ id: '12', number: '现选' }]);
  });

  it('成本盘点仅用当前账簿的授权原料、款号、SKU 主键，不从调拨或拆卷后批次 ID 推断', async () => {
    const row = { id: '109', itemCode: '同名', materialId: '30', styleId: '40', skuId: '50' };
    expect(costReference(row, 'material', 'materialItem')).toBeUndefined();
    expect(costReference(row, 'material', 'materialAccessory')).toBeUndefined();
    expect(costReference(row, 'material', 'productItem')).toBeUndefined();
    expect(costReference(row, 'finished', 'productItem')).toBe('40');
    expect(costReference(row, 'finished', 'productBarcode')).toBe('50');
    const scope = effectScope();
    const rows = [{ ...row, accessoryFlag: true }, { ...row, accessoryFlag: false }, { id: '30', itemCode: '同名' }];
    try {
      const fields = scope.run(() => useCostReferences(() => rows, () => 'material', () => true, 'list'))!;
      await settle();
      expect(requests.read).toHaveBeenCalledTimes(2);
      const [fabric, accessory] = fields.value;
      expect(rows.map(fabric.companyDisplay)).toEqual(['—', 'materialItem/30', '—']);
      expect(rows.map(accessory.companyDisplay)).toEqual(['materialAccessory/30', '—', '—']);
      denied.add('material:accessory:query');
      expect(fields.value.map((item) => item.companyDisplay(rows[1]))).toEqual(['materialItem/30']);
      denied.add('stockMaterialMonth.category');
      expect(fields.value).toHaveLength(0);
      expect(fabric.companyDisplay(rows[1])).toBe('—');
    } finally {
      scope.stop();
    }
  });

  it('跨出库单合票按单头去重，来源不可读或行信息不完整时不回退到首行', async () => {
    const line = (sourceId: string, sourceLineId: string): InvoiceItem => ({
      sourceId, sourceLineId, sourceNumber: 'SO-' + sourceId, sourceVersion: 1, quantity: '1', price: '3', goods: '样衣',
    });
    const row: FeeRow = {
      id: '11', kind: '出口发票', version: 2, itemized: true, sourceNumber: 'SO-1、SO-2',
      invoiceItems: [line('1', '100'), line('2', '101'), line('2', '102')],
    };
    expect(tradeSourceRows(row, '进口费用', true)).toEqual([]);
    expect(tradeSourceRows({ ...row, sourceId: '1', invoiceItems: undefined }, '出口发票', true)).toEqual([]);
    const scope = effectScope();
    try {
      const visible = ref(true);
      const groups = scope.run(() => useTradeListReferences(() => [row], (key) => visible.value && key === 'sourceNumber'))!;
      const fields = computed(() => groups.value.sourceNumber);
      await settle();
      expect(requests.read).toHaveBeenCalledOnce();
      expect(requests.read).toHaveBeenCalledWith('/admin/pageFields/stockSale/references', { ids: '1,2', view: 'list' });
      const column = fields.value[0];
      expect(column.companyDisplay(row)).toBe('SO-1 · stockSale/1、SO-2 · stockSale/2');
      denied.add('financeTradeFee.declarePrice');
      expect(column.companyDisplay(row)).toBe('—');
      expect(fields.value).toHaveLength(0);
      visible.value = false;
      expect(fields.value).toHaveLength(0);
    } finally {
      scope.stop();
    }
  });
});
