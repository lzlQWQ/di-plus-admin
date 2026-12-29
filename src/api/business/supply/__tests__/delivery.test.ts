import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deliveryAccess, deliveryAllocation, deliveryBatch, deliveryDisplay, deliveryIssue, deliveryKinds } from '../delivery-model';
import { deliveryExcel } from '../delivery-excel';
import { supplyApi, type SupplyRow } from '../supply-api';

const { denied, getRequest, postRequest, getDownload } = vi.hoisted(() => ({
  denied: new Set<string>(),
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  getDownload: vi.fn(),
}));
vi.mock('/@/lib/axios', () => ({ getRequest, postRequest, getDownload, putRequest: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    hasPermission: (key: string) => !denied.has(key),
  }),
}));
const first = { bizDate: '2026-12-26', quantity: '0.0000000001', batch: 'A', purchaseId: '9007199254740993', rollNumber: 'R01' };
const allow = () => true;
beforeEach(() => {
  denied.clear();
  vi.resetAllMocks();
});
describe.each(deliveryKinds)('%s 供应商送货', (kind) => {
  it('按累计比例预览，赠量按分配后实物数量校验，提交保留原比例', () => {
    const rows = [{ ...first, quantity: '2', giftQuantity: '3' }, { ...first, quantity: '3', rollNumber: 'R02' }];
    expect(deliveryAllocation('1', [first, first, first])).toEqual(['0.3333333333', '0.3333333334', '0.3333333333']);
    expect(deliveryAllocation('10', rows)).toEqual(['4', '6']);
    expect(deliveryBatch(kind, rows, allow, '10')[0].values.quantity).toBe('2');
    expect(() => deliveryBatch(kind, rows, allow, '5')).toThrow(/赠量/);
    expect(() => deliveryBatch(kind, rows, allow, '0.0000000001')).toThrow(/分配总量/);
  });
  it('条码、拆批和签收只在当前送货类型上办理，主键不转换为浮点数', () => {
    const api = supplyApi(kind);
    const root = '/admin/supply/' + kind;
    const target = { id: '9007199254740999', version: 1 };
    const split = { ...target, batch: 'A2', quantity: '0.0000000001' };
    const sign = { ...target, inboundId: '9007199254741000', processId: '201', processLineId: '202' };
    const cancel = { ...target, inboundId: '9007199254741001' };
    api.deliveryLots(target.id);
    api.deliverySignatures(target.id);
    api.createDeliveryBarcode(target);
    api.splitDelivery(split);
    api.signDelivery(sign);
    api.cancelDeliverySignature(target);
    api.cancelDeliverySignature(cancel);
    api.deliveries([{ values: first }], undefined, '3.5');
    expect(getRequest).toHaveBeenCalledWith(root + '/' + target.id + '/delivery-lots');
    expect(getRequest).toHaveBeenCalledWith(root + '/' + target.id + '/delivery-signatures');
    expect(postRequest.mock.calls).toEqual([
      [root + '/delivery-barcodes', target],
      [root + '/delivery-splits', split],
      [root + '/delivery-signatures', sign],
      [root + '/delivery-cancellations', target],
      [root + '/delivery-cancellations', cancel],
      [root + '/deliveries', { rows: [{ values: first }], allocation: '3.5' }, undefined],
    ]);
  });
  it('已审核的部分签收可以继续签收或撤销一批，不根据空值推断状态', () => {
    const { canAct } = deliveryAccess(kind);
    const row = { id: '11', number: 'SH01', status: 'APPROVED', version: 3 };
    const allowed = (data: SupplyRow) => [canAct('sign', data), canAct('unsign', data)];
    expect(allowed(row)).toEqual([false, false]);
    expect(allowed({ ...row, signed: '未签收' })).toEqual([true, false]);
    expect(allowed({ ...row, signed: '部分签收' })).toEqual([true, true]);
    expect(allowed({ ...row, signed: '已签收' })).toEqual([false, true]);
    expect(allowed({ ...row, signed: '部分签收', status: 'REVERSED' })).toEqual([false, false]);
  });
  it('签收和撤签独立授权，缺少来源字段时都不能查看候选', () => {
    const { canAct, resource } = deliveryAccess(kind);
    const row = { id: '11', number: 'SH01', status: 'APPROVED', version: 3, signed: '部分签收' };
    const allowed = () => [canAct('sign', row), canAct('unsign', row)];
    const prefix = 'supply:' + kind.toLowerCase() + ':';
    denied.add(prefix + 'sign');
    expect(allowed()).toEqual([false, true]);
    denied.clear();
    denied.add(prefix + 'unsign');
    expect(allowed()).toEqual([true, false]);
    for (const key of [resource + '.signed', 'supplyReceipt.sourceId', 'supplyInbound.quantity', 'supplyInbound.batch',
      'basicWarehouse.code', 'supply:receipt:query', 'supply:inbound:query', 'basic:warehouse:query']) {
      denied.clear();
      denied.add(key);
      expect(allowed()).toEqual([false, false]);
    }
  });
  it('订单用料要求有权采购和计划来源，不影响普通按采购行送货', () => {
    const access = deliveryAccess(kind);
    expect(access.view('demand')).toBe(true);
    denied.add('order:materialplan:query');
    expect(access.view('demand')).toBe(false);
    expect(access.create()).toBe(true);
  });

  it('赠量包含在送货实物量内，保留十位小数并拒绝多赠', () => {
    expect(deliveryIssue({ quantity: '2', giftQuantity: '2.0000000001' })).toContain('赠量');
    expect(deliveryIssue({ quantity: '2', giftQuantity: '2.0000000000' })).toBeUndefined();
    expect(deliveryIssue({ quantity: '2', giftQuantity: '-1' })).toContain('赠量');
    const row = { id: '101', number: 'DEMO', version: 0, status: 'DRAFT', demand: '101/102/103', deliveryImages: '101,103' };
    expect(deliveryDisplay(row, 'demand')).toBe('—');
    expect(deliveryDisplay(row, 'deliveryImages')).toBe('有图片');
  });

  it('复核采购明细及送货新增权，转收货另查来源及目标权限', () => {
    const { create, operations, receipt, view, resource } = deliveryAccess(kind);
    expect(create()).toBe(true);
    expect(receipt()).toBe(true);
    expect(operations({ status: 'APPROVED' } as SupplyRow)).toEqual(['reverse']);
    denied.add(resource + 'Create.batch');
    expect(create()).toBe(false);
    expect(receipt()).toBe(true);
    denied.clear();
    denied.add('supplyReceiptCreate.sourceId');
    expect(receipt()).toBe(false);
    expect(create()).toBe(true);
    denied.clear();
    denied.add((kind === 'FabricDelivery' ? 'fabric' : 'accessory') + 'PurchaseLine.itemName');
    expect(view('purchaseId')).toBe(false);
    expect(create()).toBe(false);
    expect(receipt()).toBe(false);
    denied.add(resource + '.status');
    expect(operations({ status: 'DRAFT' } as SupplyRow)).toEqual([]);
  });
  it('逐项复核上游快照权限，撤权后阻断单条、批量、修改与已打开的导入面板', async () => {
    const { create, update, canImport, write, view } = deliveryAccess(kind);
    const purchase = kind === 'FabricDelivery' ? 'fabricPurchase' : 'accessoryPurchase';
    const excel = deliveryExcel(kind);
    const draft = { status: 'DRAFT' } as SupplyRow;
    expect(update(draft)).toBe(true);
    expect(update({ ...draft, status: 'APPROVED' })).toBe(false);
    for (const key of ['Line.unitName', 'Line.colorCode', 'Line.color', 'Line.spec', '.partyId'].map((key) => purchase + key)
      .concat('partner:supplier:query', 'partnerSupplier.name')) {
      denied.add(key);
      expect(view('number')).toBe(true);
      expect(create()).toBe(false);
      expect(update(draft)).toBe(false);
      expect(canImport()).toBe(false);
      expect(() => deliveryBatch(kind, [first], write)).toThrow(/权限/);
      await expect(excel.columns()).rejects.toThrow(/权限/);
      await expect(excel.importer.downloadTemplate()).rejects.toThrow(/权限/);
      await expect(excel.importer.importExcel({} as File)).rejects.toThrow(/权限/);
      await expect(excel.importer.importRows([])).rejects.toThrow(/权限/);
      denied.clear();
    }
    expect(getDownload).not.toHaveBeenCalled();
    expect(getRequest).not.toHaveBeenCalled();
    expect(postRequest).not.toHaveBeenCalled();
    denied.add('supply:' + kind.toLowerCase() + ':import');
    expect(create()).toBe(true);
    expect(update(draft)).toBe(true);
    expect(canImport()).toBe(false);
  });
  it('一行一单，保留精度，禁止同采购行重复卷号、漏填和越权字段', () => {
    const rows = [
      { ...first, supplierNo: 'secret', number: '伪造' },
      { ...first, purchaseId: '2' },
    ];
    expect(deliveryBatch(kind, rows, (key) => key !== 'supplierNo')).toEqual([{ values: first }, { values: rows[1] }]);
    expect(() => deliveryBatch(kind, [first, { ...first, rollNumber: ' r01 ' }], allow)).toThrow(/第 2 行.*重复卷号/);
    expect(() => deliveryBatch(kind, [first, { ...first, purchaseId: '' }], allow)).toThrow(/第 2 行.*采购明细/);
    expect(() => deliveryBatch(kind, Array(101).fill(first), allow)).toThrow(/100/);
    expect(() => deliveryBatch(kind, [first], (key) => key !== 'batch')).toThrow(/权限/);
  });
  it('日期、正数、非负重量和精度约束', () => {
    expect(deliveryIssue(first)).toBeUndefined();
    expect(deliveryIssue({ rollNumber: 'X'.repeat(65) })).toMatch(/64/);
    for (const quantity of ['-1', '0', '0.00000000001', '100000000000000', '1e5']) expect(deliveryIssue({ quantity })).toBeTruthy();
    expect(deliveryIssue({ ...first, dueDate: '2026-12-25' })).toMatch(/预计到货/);
    expect(deliveryIssue({ grossWeight: '0.0000000001', netWeight: '0.0000000002' })).toMatch(/毛重/);
    expect(deliveryIssue({ grossWeight: '1', netWeight: '0' })).toBeUndefined();
    expect(deliveryDisplay(first as unknown as SupplyRow, 'purchaseId')).toBe('—');
  });
  it('批量保存、模板、导入、导出均使用独立业务路由', async () => {
    const path = '/admin/supply/' + kind;
    const excel = deliveryExcel(kind);
    const rows = [{ values: first }];
    await supplyApi(kind).deliveries(rows);
    expect(postRequest).toHaveBeenCalledWith(path + '/deliveries', { rows }, undefined);
    await excel.columns();
    expect(getRequest).toHaveBeenCalledWith(path + '/import-columns');
    await excel.importer.downloadTemplate();
    expect(getDownload).toHaveBeenCalledWith(path + '/import-template');
    postRequest.mockResolvedValueOnce({ data: { status: 'SUCCESS' } });
    const imports = [{ rowNumber: 2, data: { purchaseNo: 'PO01', lineNo: '1' } }];
    await excel.importer.importRows(imports);
    expect(postRequest).toHaveBeenCalledWith(path + '/imports', { rows: imports });
    await excel.exportExcel({ status: 'DRAFT' });
    expect(getDownload).toHaveBeenCalledWith(path + '/exports', { status: 'DRAFT' });
  });
});
