import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deliveryAccess, deliveryBatch, deliveryDisplay, deliveryIssue, deliveryKinds } from '../delivery-model';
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
