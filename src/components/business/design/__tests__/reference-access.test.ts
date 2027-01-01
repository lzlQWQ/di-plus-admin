import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectScope, reactive } from 'vue';
import { settle } from '/@/test-utils/renderer';
import { modules, type Module } from '../modules';
import { canReferenceSource, useReferenceFields } from '../reference-fields';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => current }));

// 默认仅有读权。按场景限定操作或撤回一项字段，不能用编辑、导出或设计权补足。
function reader(source: Module, denied: string[] = [], only?: string[]) {
  return {
    permissionsReady: true,
    permissionVersion: '1',
    fieldPermissionMap: new Map(),
    dynamicResources: new Set<string>([modules[source].source]),
    denied: new Set(denied),
    hasPermission(code: string): boolean {
      return !this.denied.has(code) && (only ? only.includes(code) : /:(query|queryFormalItem|queryDesignItem|inventory|detail|accountQuery)$/.test(code));
    },
    canViewField(resource: string, code: string): boolean {
      return !this.denied.has(resource + '.' + code);
    },
  };
}

describe('引用来源和字段授权', () => {
  it('未授两种款号范围时，不读取现款、条码、路线和用料动态引用，单权即可依服务端范围查询', () => {
    for (const source of ['productItem', 'productBarcode', 'productItemRoute', 'supplyBom'] as const) {
      const role = reader(source, ['product:item:queryFormalItem', 'product:item:queryDesignItem']);
      expect(canReferenceSource(source, role)).toBe(false);
      role.denied.delete('product:item:queryFormalItem');
      expect(canReferenceSource(source, role)).toBe(true);
    }
  });
  it('逐项核验查询权、原档动态字段和权限就绪状态，排除报表组合备注及未知键', () => {
    const notes = new Set<Module>([
      'stockFinishedNote', 'stockMaterialMonthNote', 'stockMonthNote', 'stockReportNote', 'stockSummaryNote', 'stockWarningNote',
      'orderTrackNote', 'purchaseProgressNote', 'cooperationOutsideNote', 'mpsCostNote', 'financeLedgerNote', 'financeMonthCost',
    ]);
    for (const source of Object.keys(modules) as Module[]) {
      const user = reader(source);
      expect(canReferenceSource(source, user), source).toBe(!notes.has(source));
      if (notes.has(source)) continue;
      const meta = modules[source];
      const query = source === 'supplyInventory' ? 'supply:inbound:inventory' : meta.permission + ':query';
      for (const op of new Set([query, modules[meta.source].permission + ':query'])) {
        expect(canReferenceSource(source, reader(source, [op])), source + ' ' + op).toBe(false);
      }
      user.permissionsReady = false;
      expect(canReferenceSource(source, user), source).toBe(false);
      user.permissionsReady = true;
      user.dynamicResources.delete(meta.source);
      if (source !== meta.source) user.dynamicResources.add(source);
      expect(canReferenceSource(source, user), source).toBe(false);
    }
    for (const key of ['report_note', '__proto__', 'constructor', 'toString', '', undefined]) {
      expect(canReferenceSource(key, reader('productItem'))).toBe(false);
    }
  });

  it('标准库存单据须有仓库编码和名称，独立装箱、运输和来料不套用同一规则', () => {
    const documents: Module[] = [
      'stockTransfer', 'stockCount', 'stockAdjust', 'stockOtherin', 'stockOtherout', 'stockSale', 'stockRoll', 'stockSafety',
      'stockSelfin', 'stockFactoryreject', 'stockAllocate', 'stockSalereturn', 'stockConsumecount', 'stockConsumein',
      'stockConsumeout', 'stockConsumetransfer', 'stockFrame', 'stockToolcount', 'stockToolin', 'stockToolout', 'stockTooltransfer',
    ];
    for (const field of ['basic:warehouse:query', 'basicWarehouse.code', 'basicWarehouse.name']) {
      for (const source of documents) expect(canReferenceSource(source, reader(source, [field])), source + ' ' + field).toBe(false);
      for (const source of ['stockPacking', 'stockTransport'] as const) {
        expect(canReferenceSource(source, reader(source, [field])), source).toBe(true);
      }
    }
    expect(canReferenceSource('stockIncoming', reader('stockIncoming', ['basicWarehouse.code']))).toBe(true);
  });

  it('逐一撤销关联来源操作或必需字段都不能取列', () => {
    const dependencies: Partial<Record<Module, string[]>> = {
      mpsSample: ['stock:otherout:query', 'stock:finished:query', 'basic:warehouse:query', 'mps:order:query'],
      attendanceRecord: ['personnel:employee:query', 'personnelEmployee.name'],
      workpaySheet: ['personnel:employee:query', 'personnelEmployee.name', 'workpaySheet.employeeId'],
      personnelCapacity: ['personnel:team:query', 'personnelTeam.name', 'personnelCapacity.teamId'],
      supplyInventory: ['basic:warehouse:query', 'basicWarehouse.code', 'basicWarehouse.name', 'supplyInbound.warehouseId', 'supplyInbound.materialId'],
      stockIncoming: ['basic:warehouse:query', 'basicWarehouse.name', 'customer:archive:query', 'customer.name'],
      pieceStock: ['cutting:plan:query', 'basic:warehouse:query', 'basicWarehouse.code', 'basicWarehouse.name', 'basicWarehouse.type'],
      dispatchJob: ['cutting:plan:query', 'personnel:employee:query', 'process:operation:query', 'cuttingPlan.ticketNo', 'personnelEmployee.name', 'processOperation.name'],
      cuttingPlan: ['mps:order:query', 'order:productionorder:query', 'product:item:query', 'cuttingPlan.mpsLineId',
        'mpsOrder.number', 'mpsOrder.status', 'mpsOrder.lines', 'mpsOrder.productionId', 'mpsOrder.productionLineId', 'mpsOrder.quantity',
        'productionOrder.orderNo', 'productionOrder.status', 'productionOrder.adjustmentStatus', 'productionOrder.lines',
        'productionOrderLine.itemId', 'productionOrderLine.quantity', 'productItem.code'],
      productPriceRatio: ['basic:warehouse:query', 'product:category:query', 'basicWarehouse.name', 'productCategory.name'],
      productPattern: ['product:item:query', 'productItem.code', 'productPattern.itemId'],
      productLabel: ['product:item:query', 'product:barcode:query'],
      productBarcode: ['productItem.skus', 'productBarcode.itemId', 'productItem.code'],
      productPrice: ['productItem.skus', 'productPrice.itemId', 'productItem.code'],
      partnerSupplierAddress: ['partner:supplier:query', 'partnerSupplier.name', 'partnerSupplierAddress.supplierId'],
      basicLocation: ['basic:warehouse:query'],
      qualityPhysical: ['qualityPhysical.sourceId', 'qualityPhysical.sourceType'],
      orderTask: ['order:productionorder:query', 'orderTask.productionId', 'productionOrder.orderNo', 'productionOrder.status', 'productionOrder.adjustmentStatus'],
      materialPlan: ['materialPlan.orderNo', 'productionOrder.orderNo', 'productionOrder.status'],
      workday: ['workday.day'],
    };
    for (const source of ['productItemRoute', 'supplyBom', 'supplySubstitute'] as const) {
      dependencies[source] = ['product:item:query', 'productItem.code', 'productItem.name'];
    }
    for (const source of Object.keys(dependencies) as Module[]) {
      for (const access of dependencies[source]!) {
        expect(canReferenceSource(source, reader(source, [access])), source + ' ' + access).toBe(false);
      }
    }
  });

  it('供方申请与原档必须为同一身份，账户、编码及详情不能跨身份拼接', () => {
    for (const source of ['srmProfile', 'srmProfileChange'] as const) {
      const rights = ['srm:profile:query', 'partner:supplier:query', 'partner:factory:detail'];
      expect(canReferenceSource(source, reader(source, [], rights))).toBe(false);
      rights.push('partner:supplier:detail');
      expect(canReferenceSource(source, reader(source, [], rights))).toBe(true);
      expect(canReferenceSource(source, reader(source, ['srmProfile.archiveType'], rights))).toBe(false);
      expect(canReferenceSource(source, reader(source, ['srmProfile.admitted'], rights))).toBe(source === 'srmProfileChange');
    }
    for (const source of ['srmRelation', 'srmRelationChange', 'srmScore', 'partnerAccountChange'] as const) {
      const rights = [modules[source].permission + ':query', 'partner:factory:query', 'partner:supplier:accountQuery'];
      expect(canReferenceSource(source, reader(source, [], rights))).toBe(source !== 'partnerAccountChange');
      rights.push('partner:factory:accountQuery');
      expect(canReferenceSource(source, reader(source, [], rights))).toBe(true);
      expect(canReferenceSource(source, reader(source, ['partnerFactory.code'], rights))).toBe(false);
      rights.push('partner:supplier:query');
      expect(canReferenceSource(source, reader(source, ['partnerFactory.name'], rights))).toBe(true);
      expect(canReferenceSource(source, reader(source, ['partnerFactory.code', 'partnerSupplier.name'], rights))).toBe(false);
    }
  });
});

let current = reactive(reader('mpsOrder'));
let scope = effectScope();
const row = { id: '89' };
function open(source: Module, denied: string[], ready = true) {
  current = reactive(reader(source, denied));
  current.permissionsReady = ready;
  api.get.mockImplementation((_url: string, query: { ids?: string }) => Promise.resolve({ data: {
    columns: [{ code: 'ext_1', label: '说明' }], rows: query.ids ? [{ id: row.id, values: { ext_1: '有效' } }] : [],
  } }));
  return scope.run(() => useReferenceFields<typeof row>({
    source, label: '来源', slot: 'reference', enabled: () => true, rows: () => [row], id: item => item.id,
  }))!;
}
afterEach(() => {
  scope.stop();
  scope = effectScope();
  api.get.mockReset();
});

describe('职务等级引用与来源权限', () => {
  it('最小查询权能读取等级引用，员工关联和最低薪资授权相互独立', () => {
    const role = reader('personnelGrade', ['personnelGrade.salary'], ['personnel:grade:query']);
    expect(canReferenceSource('personnelGrade', role)).toBe(true);
    expect(canReferenceSource('personnelGrade', reader('personnelGrade', [], ['personnel:employee:gradeQuery']))).toBe(false);
  });

  it.each(['personnel:grade:query', 'personnelGrade.code', 'personnelGrade.name', 'personnelGrade.enabled'])(
    '空列读取缺少 %s 时不发请求，恢复后重新读取，撤回时移除列',
    async (field) => {
      current = reactive(reader('personnelGrade', [field]));
      api.get.mockResolvedValue({ data: { columns: [{ code: 'ext_1', label: '等级说明' }], rows: [] } });
      const state = scope.run(() => useReferenceFields<typeof row>({
        source: 'personnelGrade', slot: 'reference', label: '等级', enabled: () => true, rows: () => [], id: item => item.id,
      }))!;
      await settle();
      expect(state.available.value).toBe(false);
      expect(api.get).not.toHaveBeenCalled();
      current.denied.delete(field);
      await settle();
      expect(state.available.value).toBe(true);
      expect(api.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/personnelGrade/references', { view: 'list' });
      expect(state.columns.value).toHaveLength(1);
      current.denied.add(field);
      expect(state.columns.value).toEqual([]);
      await settle();
      expect(state.available.value).toBe(false);
      expect(api.get).toHaveBeenCalledTimes(1);
    },
  );
});

describe('授权列与实际来源键分开检查', () => {
  it.each([
    'stockOtherout.lines', 'stockOtherout.mpsLineId', 'stockFinished.mpsNo', 'stockFinished.skuId', 'basicWarehouse.code',
    'product:barcode:query', 'productBarcode.itemColorId', 'productItem.skus', 'productionOrderLine.sizeName', 'mpsOrder.status',
  ])('原借出单缺少 %s 时只读列，撤权后保留授权标题且旧值立即失效', async (key) => {
    const state = open('mpsSample', [key]);
    const url = '/admin/pageFields/mpsSample/references';
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith(url, { view: 'list' });
    expect(state.columns.value[0].companyDisplay(row)).toBe('—');
    current.denied.clear();
    await settle();
    const column = state.columns.value[0];
    expect(api.get).toHaveBeenLastCalledWith(url, { view: 'list', ids: row.id });
    expect(column.companyDisplay(row)).toBe('有效');
    current.denied.add(key);
    expect(column.companyDisplay(row)).toBe('—');
    await settle();
    expect(api.get).toHaveBeenLastCalledWith(url, { view: 'list' });
    expect(state.columns.value[0].companyDisplay(row)).toBe('—');
    current.denied.add('mps:order:query');
    await settle();
    expect(state.columns.value).toEqual([]);
    expect(api.get).toHaveBeenCalledTimes(3);
  });
  it.each([
    ['partnerSupplierAddress', 'partnerSupplier.name', 'partnerSupplier.code'],
    ['partnerSupplierAddress', 'partnerSupplierAddress.supplierId', 'partnerSupplier.code'],
    ['basicLocation', 'basic:warehouse:query', 'basicWarehouse.name'],
    ['personnelGrade', 'personnelGrade.code', 'personnelGrade.salary'],
    ['personnelGrade', 'personnelGrade.name', 'personnelGrade.salary'],
    ['personnelGrade', 'personnelGrade.enabled', 'personnelGrade.salary'],
  ] as const)('撤回 %s 所需的 %s 时清除旧回调且不再发请求', async (source, required, optional) => {
    const state = open(source, [required, optional]);
    await settle();
    expect(api.get).not.toHaveBeenCalled();
    current.denied.delete(required);
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/' + source + '/references', { view: 'list', ids: row.id });
    const first = state.columns.value[0];
    expect(first.companyDisplay(row)).toBe('有效');
    current.denied.add(required);
    expect(first.companyDisplay(row)).toBe('—');
    await settle();
    expect(state.columns.value).toEqual([]);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('待授权时无请求，制单取值必须可见明细和生产订单，撤回后旧回调也立即失效', async () => {
    const state = open('mpsOrder', ['mpsOrder.lines'], false);
    await settle();
    expect(api.get).not.toHaveBeenCalled();
    current.permissionsReady = true;
    await settle();
    const url = '/admin/pageFields/mpsOrder/references';
    expect(api.get).toHaveBeenCalledExactlyOnceWith(url, { view: 'list' });
    expect(state.columns.value[0].companyDisplay(row)).toBe('—');
    current.denied.clear();
    await settle();
    expect(api.get).toHaveBeenLastCalledWith(url, { view: 'list', ids: row.id });
    const column = state.columns.value[0];
    expect(column.companyDisplay(row)).toBe('有效');
    current.denied.add('productionOrder.adjustmentStatus');
    expect(column.companyDisplay(row)).toBe('—');
    await settle();
    expect(api.get).toHaveBeenLastCalledWith(url, { view: 'list' });
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('阶梯采购价仅传入能查看物料来源且同类编码、名称均可见的键', async () => {
    const url = '/admin/pageFields/materialPricing/references';
    const state = open('materialPricing', ['materialPricing.materialId', 'materialItem.code', 'materialAccessory.name']);
    await settle();
    current.denied.delete('materialPricing.materialId');
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith(url, { view: 'list' });
    expect(state.columns.value[0].companyDisplay(row)).toBe('—');
    current.denied.delete('materialAccessory.name');
    await settle();
    expect(api.get).toHaveBeenLastCalledWith(url, { view: 'list', ids: row.id });
    current.denied.add('material:accessory:query');
    await settle();
    expect(api.get).toHaveBeenLastCalledWith(url, { view: 'list' });
    current.denied.delete('materialItem.code');
    await settle();
    expect(state.columns.value[0].companyDisplay(row)).toBe('有效');
  });

  it('成品检验按来源核验，样单不要求生产单，启用制单范围后另查生产订单', async () => {
    const url = '/admin/pageFields/finishedInspection/references';
    const state = open('finishedInspection', ['order:productionorder:query', 'mps:order:query']);
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith(url, { view: 'list', ids: row.id });
    current.denied.delete('mps:order:query');
    await settle();
    expect(api.get).toHaveBeenLastCalledWith(url, { view: 'list' });
    current.denied.add('sample:order:query');
    current.denied.delete('order:productionorder:query');
    await settle();
    expect(state.columns.value[0].companyDisplay(row)).toBe('有效');
    current.denied.add('mpsOrder.productionLineId');
    await settle();
    expect(state.available.value).toBe(false);
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('订单任务缺生产来源权限不发请求，具备权限才按任务键取值', async () => {
    const state = open('orderTask', ['orderTask.productionId']);
    await settle();
    expect(api.get).not.toHaveBeenCalled();
    current.denied.clear();
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/orderTask/references', { view: 'list', ids: row.id });
    expect(state.columns.value[0].companyDisplay(row)).toBe('有效');
  });
});
