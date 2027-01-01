import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRequest, getDownload, postRequest, putRequest } from '/@/lib/axios';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { modules, designRights } from '/@/components/business/design/modules';
import { systemFields } from '/@/components/business/design/required-fields';
import { allowed, canView, canViewRemainder, canWrite, captions, changes, configs, labelKey, stockApi, type Kind } from '/@/api/business/stock/stock-api';
import { fromLot } from '/@/components/business/stock/components/detail-lines';
import { stockExcelApi } from '../stock-excel-api';

const user = vi.hoisted(() => ({
  permissionsReady: true,
  denied: new Set<string>(),
  hasPermission(key: string) {
    return !this.denied.has(key);
  },
  canViewField(resource: string, key: string) {
    return !this.denied.has(resource + '.' + key);
  },
  canEditField(resource: string, key: string) {
    return !this.denied.has('write:' + resource + '.' + key);
  },
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/axios', () => ({
  getRequest: vi.fn(async () => ({ data: [] })),
  getDownload: vi.fn(),
  postRequest: vi.fn(async () => ({ data: { status: 'SUCCESS' } })),
  putRequest: vi.fn(),
}));
beforeEach(() => {
  user.permissionsReady = true;
  user.denied.clear();
  vi.clearAllMocks();
});
const kinds = Object.keys(configs) as Kind[];
const row = { id: '9007199254740993123', version: 0, status: 'APPROVED', remark: '不随操作请求发送' };

describe('库存单据 API 与 Excel', () => {
  it('成品入库单沿用报工来源、页面设计权限和个人列设置，区分外购及外协入库', () => {
    expect(configs.selfin).toMatchObject({
      title: '成品入库单', resource: 'stockSelfin', tableId: 30737, sourceKey: 'progressId', permission: 'stock:selfin:',
    });
    expect(modules.stockSelfin).toMatchObject({ title: configs.selfin.title, path: '/business/stock/selfin/list', permission: 'stock:selfin' });
    expect(modules.cooperationBuyin.title).toBe('外购入库单');
    expect(modules.cooperationProcessin.title).toBe('外协入库单');
  });

  it('库存单据、报表和批次流水不共用列偏好，单据的页面设计授权独立', () => {
    const ids = Object.entries(TABLE_ID_CONST.BUSINESS).filter(([key]) => key.startsWith('STOCK_'));
    const documents = Object.keys(TABLE_ID_CONST.STOCK_LINES);
    const reports = [
      'FINISHED', 'SUMMARY', 'REPORT', 'WARNING', 'EVENTS', 'SUMMARY_LOTS', 'REPORT_LOTS', 'WARNING_LOTS',
      'MONTH', 'MATERIAL_MONTH', 'WARNING_PURCHASE', 'TOOL', 'CONSUME', 'TOOL_LOTS', 'CONSUME_LOTS', 'INCOMING',
      'PACKING', 'PACKING_LABELS', 'PACKING_CODES', 'TRANSPORT', 'TRANSPORT_LINES', 'TRANSPORT_SOURCE', 'TRANSPORT_SELECTED',
      'MOVEMENT', 'BATCH_NOTE', 'RECEIPT_CARTON_PREVIEW', 'ALLOCATION_RATIOS',
    ];
    expect(ids.map(([key]) => key).sort()).toEqual([...documents, ...reports].map(key => 'STOCK_' + key.toUpperCase()).sort());
    expect(ids).toContainEqual(['STOCK_WARNING_PURCHASE', 31050]);
    expect(ids).toContainEqual(['STOCK_MONTH', 30741]);
    expect(ids).toContainEqual(['STOCK_MATERIAL_MONTH', 30977]);
    expect(ids).toContainEqual(['STOCK_RECEIPT_CARTON_PREVIEW', 31991]);
    expect(ids).toContainEqual(['STOCK_ALLOCATION_RATIOS', 32265]);
    for (const [, id] of ids) expect(Object.values(TABLE_ID_CONST.BUSINESS).filter((x) => x === id)).toHaveLength(1);
    expect([...kinds].sort()).toEqual(documents.sort());
    expect(new Set(kinds.map(kind => configs[kind].tableId)).size).toBe(kinds.length);
    for (const kind of kinds) {
      const { title, resource, permission, headers, columns, derived, required } = configs[kind];
      expect(ids).toContainEqual(['STOCK_' + kind.toUpperCase(), configs[kind].tableId]);
      expect(TABLE_ID_CONST.STOCK_LINES[kind]).toBeGreaterThan(0);
      expect(TABLE_ID_CONST.STOCK_LINES[kind]).not.toBe(configs[kind].tableId);
      expect(modules[resource]).toEqual({ title, path: '/business/stock/' + kind + '/list', source: resource, permission: 'stock:' + kind });
      expect(permission).toBe(modules[resource].permission + ':');
      expect(systemFields(resource)).toEqual(expect.arrayContaining(['lines', 'number', ...headers.filter((key) => required.includes(key))]));
      expect([...headers, ...columns]).toEqual(expect.arrayContaining(required));
      for (const key of [...headers, ...columns, ...derived]) expect(captions[key], key).toBeTruthy();
      user.denied.add('design:' + resource + ':rows');
      expect(designRights(resource, user).rows).toBe(false);
      expect(designRights(resource, user).edit).toBe(true);
    }
    expect(labelKey('targetBinId')).toBe('targetBinName');
  });
  it.each(kinds)('%s 不丢精度、保存及状态操作保留版本、导出保留筛选', async (kind) => {
    const api = stockApi(kind);
    const excel = stockExcelApi(kind);
    const path = '/admin/stock/' + kind;
    const query = { warehouseId: row.id, pageNum: 3, pageSize: 100, extensionFilter: '{"priority":["0"]}' };
    api.page(query);
    expect(getRequest).toHaveBeenLastCalledWith(path + '/page', query);
    api.detail(row.id);
    expect(getRequest).toHaveBeenLastCalledWith(path + '/' + row.id);
    api.history(row.id);
    expect(getRequest).toHaveBeenLastCalledWith(path + '/' + row.id + '/history');
    api.save({ lines: [{ quantity: '0.00000011' }] });
    expect(postRequest).toHaveBeenLastCalledWith(path, { lines: [{ quantity: '0.00000011' }] }, undefined);
    api.save(row);
    expect(putRequest).toHaveBeenLastCalledWith(path, row, undefined);
    api.transition('unapprove', row);
    expect(postRequest).toHaveBeenLastCalledWith(path + '/transitions/unapprove', { id: row.id, version: 0 });
    excel.exportExcel(query);
    expect(getDownload).toHaveBeenLastCalledWith(path + '/exports', { ...query, pageNum: 1, pageSize: 20 });
    excel.importer.downloadTemplate();
    expect(getDownload).toHaveBeenLastCalledWith(path + '/import-template');
    await excel.columns();
    expect(getRequest).toHaveBeenLastCalledWith(path + '/import-columns');
    const rows = [{ rowNumber: 2, data: { warehouseId: '001', quantity: '0.00000011' } }];
    await excel.importer.importRows(rows);
    expect(postRequest).toHaveBeenLastCalledWith(path + '/imports', { rows });
  });
  it('卷标重新请求打印授权，批次按仓库、款色按款号查找', () => {
    stockApi('roll').detail(row.id, true);
    expect(getRequest).toHaveBeenLastCalledWith('/admin/stock/roll/' + row.id, { print: true });
    stockApi('count').options('lotId', '2026', undefined, row.id);
    expect(getRequest).toHaveBeenLastCalledWith(
      '/admin/stock/count/options/lotId',
      expect.objectContaining({ keyword: '2026', warehouseId: row.id })
    );
    stockApi('otherin').options('color', '', row.id);
    expect(getRequest).toHaveBeenLastCalledWith('/admin/stock/otherin/options/color', expect.objectContaining({ parent: row.id }));
  });
  it('清空传 null，零实盘与负调整保留原文，只包含可写字段的差异', () => {
    expect(changes({ price: '81', quantity: '0', lineRemark: ' ' }, { quantity: '4', lineRemark: '待查' }, ['quantity', 'lineRemark'])).toEqual({
      quantity: '0',
      lineRemark: null,
    });
    expect(changes({ quantity: '-0.00000011' }, undefined, ['quantity'])).toEqual({ quantity: '-0.00000011' });
  });
});

describe('库存单据业务授权', () => {
  it('同一入库草稿有无凭图时，凭图审核和上传授权分别生效', () => {
    const draft = { id: '8', version: 4, status: 'DRAFT' };
    const withImage = { ...draft, receiptImage: '88' };
    expect(allowed('selfin', withImage, 'approve')).toBe(true);
    for (const denied of ['stock:selfin:proofApprove', 'stockSelfin.receiptImage']) {
      user.denied.add(denied);
      expect(allowed('selfin', withImage, 'approve')).toBe(false);
      expect(allowed('selfin', draft, 'approve')).toBe(true);
      expect(canView('selfin', 'receiptImage')).toBe(denied !== 'stockSelfin.receiptImage');
      user.denied.delete(denied);
      expect(allowed('selfin', withImage, 'approve')).toBe(true);
    }
    user.denied.add('support:file:upload');
    expect(allowed('selfin', withImage, 'approve')).toBe(true);
    user.denied.add('stock:selfin:approve');
    expect(allowed('selfin', withImage, 'approve')).toBe(false);
    expect(allowed('selfin', draft, 'approve')).toBe(false);
  });

  it.each(['product:barcode:query', 'productBarcode.itemId', 'productBarcode.itemColorId', 'productBarcode.itemSizeId', 'productItem.skus'])(
    '仅撤 %s 后不解析原 SKU 和候选 SKU 的引用，恢复后再次读取',
    async (denied) => {
      const { stockChoice } = await import('/@/components/business/stock/stock-references');
      const line = { id: '9', progressId: '10', styleId: '11', skuId: '12', color: '红', size: 'M' };
      const choice = { value: '13', label: 'DEMO-SKU' };
      const selected = () => stockChoice('selfin', 'skuId', line);
      const proposed = () => stockChoice('selfin', 'skuId', line, choice);
      expect(selected()).toMatchObject({ source: 'productBarcode', id: '12' });
      expect(proposed()).toMatchObject({ source: 'productBarcode', id: '13' });
      user.denied.add(denied);
      expect(canView('selfin', 'progressId', line)).toBe(true);
      expect(canView('selfin', 'skuId', line)).toBe(false);
      expect(canWrite('selfin', 'skuId', true, line)).toBe(false);
      expect(selected()).toBeUndefined();
      expect(proposed()).toBeUndefined();
      expect(stockChoice('selfin', 'progressId', line)).toMatchObject({ source: 'supplyProgress', id: '10' });
      user.denied.delete(denied);
      expect(selected()).toMatchObject({ id: '12' });
      expect(proposed()).toMatchObject({ id: '13' });
      expect(line.skuId).toBe('12');
    }
  );

  it.each([
    'stockSelfin.skuId',
    'stockSelfin.color',
    'stockSelfin.size',
    'productItem.colors',
    'productItem.sizes',
    'productionOrderLine.color',
    'productionOrderLine.sizeName',
  ])('SKU 引用其余前置权限 %s 单独撤权也只停用 SKU 引用，报工引用与恢复重读正常', async (denied) => {
    const { stockChoice } = await import('/@/components/business/stock/stock-references');
    const line = { id: '9', progressId: '10', styleId: '11', skuId: '12', color: '红', size: 'M' };
    const choice = { value: '13', label: 'DEMO-SKU' };
    const selected = () => stockChoice('selfin', 'skuId', line);
    const proposed = () => stockChoice('selfin', 'skuId', line, choice);
    expect(selected()).toMatchObject({ source: 'productBarcode', id: '12' });
    expect(proposed()).toMatchObject({ source: 'productBarcode', id: '13' });
    user.denied.add(denied);
    try {
      expect(canView('selfin', 'progressId', line)).toBe(true);
      expect(canView('selfin', 'skuId', line)).toBe(false);
      expect(canWrite('selfin', 'skuId', true, line)).toBe(false);
      expect(canWrite('selfin', 'skuId', false, line)).toBe(false);
      expect(selected()).toBeUndefined();
      expect(proposed()).toBeUndefined();
      expect(stockChoice('selfin', 'progressId', line)).toMatchObject({ source: 'supplyProgress', id: '10' });
    } finally {
      user.denied.delete(denied);
    }
    expect(selected()).toMatchObject({ source: 'productBarcode', id: '12' });
    expect(proposed()).toMatchObject({ source: 'productBarcode', id: '13' });
    expect(line.skuId).toBe('12');
  });

  it('子款报工带入唯一规格和只读标记，制单或规格撤权后不再带入，保存只传可写字段', () => {
    const choice = {
      value: '48',
      label: '报工',
      take: '3',
      mpsLineId: '9007199254740999',
      styleId: '111',
      skuId: '9007199254740998',
      skuName: '衬衣 · 红 · S',
    };
    const pick = () => fromLot('selfin', choice, (key) => canView('selfin', key, choice));
    const row = pick();
    expect(row).toMatchObject({ skuId: choice.skuId, skuName: choice.skuName, skuPinned: true });
    expect(changes(row, undefined, configs.selfin.columns)).toEqual({ progressId: '48', skuId: choice.skuId, quantity: '3' });
    user.denied.add('supplyProgress.mpsLineId');
    expect(pick()).not.toHaveProperty('skuId');
    user.denied.clear();
    user.denied.add('stockSelfin.skuId');
    expect(pick()).not.toHaveProperty('skuPinned');
    expect(pick()).not.toHaveProperty('skuName');
    expect(fromLot('selfin', { ...choice, mpsLineId: undefined }, () => true)).not.toHaveProperty('skuId');
  });

  it('成品继承授权制单号，历史批次不推断，客户端提交不得指定制单行', () => {
    const choice = { value: '42', label: '报工', take: '1', mpsLineId: '9007199254740999', mpsLineName: 'ZD-10' };
    const row = fromLot('selfin', choice, (key) => canView('selfin', key));
    expect(row).toMatchObject({ mpsLineId: choice.mpsLineId, mpsLineName: 'ZD-10', progressId: '42' });
    expect(changes(row, undefined, configs.selfin.columns)).toEqual({ progressId: '42', quantity: '1' });
    for (const kind of ['selfin', 'sale', 'allocate', 'transfer', 'salereturn', 'otherout'] as const) {
      expect(canView(kind, 'mpsLineId')).toBe(true);
      expect(canWrite(kind, 'mpsLineId', true)).toBe(false);
      expect(canWrite(kind, 'mpsLineId', false)).toBe(false);
    }
    expect(fromLot('sale', { value: '4', label: '旧批号' }, () => true)).not.toHaveProperty('mpsLineId');
    user.denied.add('stockFinished.mpsNo');
    expect(canView('sale', 'mpsLineId')).toBe(false);
    expect(canView('selfin', 'mpsLineId')).toBe(true);
    user.denied.add('supplyProgress.mpsLineId');
    expect(fromLot('selfin', choice, (key) => canView('selfin', key))).not.toHaveProperty('mpsLineName');
    user.denied.clear();
    user.denied.add('mps:order:query');
    expect(canView('sale', 'mpsLineId')).toBe(false);
    expect(canView('selfin', 'mpsLineId')).toBe(false);
  });

  it('退厂限定原加工厂、外协加工单和入库来源，不允许物料批次混入', () => {
    for (const key of ['partnerFactory.code', 'partner:factory:query', 'cooperation:processin:query', 'cooperationProcessin.sourceLineId', 'cooperationProcess.factoryId', 'stockFinished.batch']) {
      user.denied.add(key);
      expect(canView('factoryreject', 'lotId'), key).toBe(false);
      expect(canWrite('factoryreject', 'quantity', true), key).toBe(false);
      user.denied.delete(key);
    }
    user.denied.add('stock:factoryreject:transfer');
    expect(canView('factoryreject', 'lotId')).toBe(true);
    expect(canWrite('factoryreject', 'lines', false)).toBe(false);
    for (const kind of ['allocate', 'factoryreject', 'salereturn'] as const) expect(canView(kind, 'lotId', { materialId: '4' })).toBe(false);
  });
  it('可转与可退量独立于台账余量，撤销配货权限不影响直接销售', () => {
    user.denied.add('stockAllocate.color');
    expect(canView('sale', 'color', { styleId: '33', sourceLineId: '4' })).toBe(false);
    expect(canView('sale', 'color', { styleId: '33' })).toBe(true);
    user.denied.add('stockSale.po');
    expect(canView('salereturn', 'po')).toBe(false);
    user.denied.add('stockFinished.available');
    expect(canView('sale', 'available')).toBe(false);
    expect(canViewRemainder('sale')).toBe(true);
    expect(canViewRemainder('salereturn')).toBe(true);
    user.denied.add('stock:sale:transfer');
    expect(canView('sale', 'sourceLineId')).toBe(true);
    expect(canWrite('sale', 'sourceLineId', true)).toBe(false);
    expect(canWrite('sale', 'lotId', true)).toBe(true);
    user.denied.add('stockAllocate.quantity');
    expect(canView('sale', 'sourceLineId')).toBe(false);
    expect(canViewRemainder('sale')).toBe(false);
    expect(canWrite('sale', 'lotId', false)).toBe(true);
  });
  it('原价无权则退货单隐藏金额，销售来源无权禁止带入及新建', () => {
    user.denied.add('stockSale.price');
    for (const key of ['price', 'amount', 'totalAmount']) expect(canView('salereturn', key)).toBe(false);
    expect(canWrite('salereturn', 'quantity', true)).toBe(true);
    for (const key of ['stock:sale:query', 'stockSale.lines', 'stockSale.lotId', 'stockSale.customerId', 'stockSale.quantity', 'stockSale.status']) {
      user.denied.add(key);
      expect(canView('salereturn', 'sourceLineId'), key).toBe(false);
      expect(canView('salereturn', 'lotId'), key).toBe(false);
      expect(canWrite('salereturn', 'quantity', false), key).toBe(false);
      user.denied.delete(key);
    }
  });
  it('成品入库单复核排产、报工、生产订单和款号，转单权与查看权独立', () => {
    for (const key of ['supply:schedule:query', 'supplyProgress.quantity', 'productionOrderLine.itemId', 'productItem.code']) {
      user.denied.add(key);
      expect(canView('selfin', 'progressId')).toBe(false);
      expect(canView('selfin', 'styleId')).toBe(false);
      expect(canView('selfin', 'available')).toBe(false);
      expect(canWrite('selfin', 'lines', true)).toBe(false);
      user.denied.delete(key);
    }
    user.denied.add('productionOrderLine.color');
    expect(canView('selfin', 'color')).toBe(false);
    expect(canView('selfin', 'size')).toBe(true);
    user.denied.add('stock:selfin:transfer');
    expect(canView('selfin', 'progressId')).toBe(true);
    expect(canWrite('selfin', 'progressId', true)).toBe(false);
    expect(canWrite('selfin', 'quantity', false)).toBe(false);
    expect(canWrite('otherin', 'quantity', true)).toBe(true);
  });
  it.each(kinds)('%s 独立授权查看、新建、修改、明细及计算字段', (kind) => {
    const { resource, permission, headers, columns, derived } = configs[kind];
    for (const key of [...headers, ...columns, 'lines']) {
      expect(canWrite(kind, key, true), key).toBe(true);
      expect(canWrite(kind, key, false), key).toBe(true);
    }
    for (const key of ['number', 'status', 'totalQuantity', 'createByName', 'updateTime', ...derived]) {
      expect(canWrite(kind, key, true), key).toBe(false);
      expect(canWrite(kind, key, false), key).toBe(false);
    }
    user.denied.add('write:' + resource + 'Create.quantity');
    expect(canWrite(kind, 'quantity', true)).toBe(false);
    expect(canWrite(kind, 'quantity', false)).toBe(true);
    user.denied.add('write:' + resource + '.lines');
    expect(canWrite(kind, 'quantity', false)).toBe(false);
    expect(canWrite(kind, 'date', false)).toBe(true);
    user.denied.add(resource + '.lines');
    for (const key of [...columns, ...derived, 'totalQuantity']) expect(canView(kind, key), key).toBe(false);
    user.denied.add(permission + 'query');
    expect(canWrite(kind, 'date', false)).toBe(false);
  });
  it.each(kinds)('%s 状态流转需独立操作权及当前版本，安全库存审核即生效', (kind) => {
    const draft = { ...row, status: 'DRAFT' };
    const posted = { ...row, status: 'POSTED' };
    expect(allowed(kind, draft, 'approve')).toBe(true);
    expect(allowed(kind, row, 'post')).toBe(kind !== 'safety');
    expect(allowed(kind, posted, 'reverse')).toBe(kind !== 'safety');
    expect(allowed(kind, posted, 'void')).toBe(false);
    expect(allowed(kind, row, 'delete')).toBe(false);
    expect(allowed(kind, { ...draft, version: undefined }, 'approve')).toBe(false);
    user.denied.add(configs[kind].permission + 'approve');
    expect(allowed(kind, draft, 'approve')).toBe(false);
    expect(allowed(kind, row, 'unapprove')).toBe(true);
    user.permissionsReady = false;
    expect(allowed(kind, row, 'unapprove')).toBe(false);
  });
  it('智能调拨禁止手工反审核，仍可冲销或作废以释放占用', () => {
    const approved = { id: '1', version: 1, status: 'APPROVED', manualEditLocked: true };
    expect(allowed('transfer', approved, 'unapprove')).toBe(false);
    expect(allowed('transfer', approved, 'void')).toBe(true);
    expect(allowed('transfer', { ...approved, status: 'POSTED' }, 'reverse')).toBe(true);
    expect(allowed('transfer', { ...approved, manualEditLocked: undefined }, 'unapprove')).toBe(true);
  });
  it('成品与物料批次按来源隔离，库位、客户和衍生字段不会越权', () => {
    user.denied.add('stockSale.price');
    expect(canView('sale', 'amount')).toBe(false);
    expect(canView('sale', 'totalAmount')).toBe(false);
    user.denied.add('stockCount.bookQuantity');
    expect(canView('count', 'difference')).toBe(false);
    user.denied.add('basicLocation.code');
    expect(canView('transfer', 'targetBinId')).toBe(false);
    user.denied.add('customer.name');
    expect(canView('sale', 'customerId')).toBe(false);
    user.denied.add('stockFinished.batch');
    expect(canView('sale', 'lotId')).toBe(false);
    expect(canView('roll', 'lotId')).toBe(true);
    expect(canView('count', 'lotId')).toBe(true);
    user.denied.add('supply:inbound:inventory');
    expect(canView('count', 'lotId')).toBe(false);
    expect(canView('roll', 'lotId')).toBe(false);
    user.denied.clear();
    user.denied.add('basic:warehouse:query');
    expect(canView('count', 'lotId')).toBe(false);
    expect(canView('transfer', 'targetBinId')).toBe(false);
  });
  it('按当前行区分款号、面料和辅料，盘点差异不能反推出未授权的台账数', () => {
    const fabric = { materialId: '18', materialType: 'fabric' };
    const accessory = { materialId: '19', materialType: 'accessory' };
    const product = { styleId: '20' };
    user.denied.add('materialAccessory.colors');
    user.denied.add('productItem.sizes');
    user.denied.add('stockFinished.balance');
    expect(canWrite('otherin', 'color', true, fabric)).toBe(true);
    expect(canWrite('otherin', 'color', true, accessory)).toBe(false);
    expect(canWrite('otherin', 'size', true, product)).toBe(false);
    expect(canWrite('otherin', 'po', true, fabric)).toBe(false);
    expect(canWrite('otherin', 'spec', true, product)).toBe(false);
    expect(canView('count', 'difference', fabric)).toBe(true);
    expect(canView('count', 'difference', product)).toBe(false);
    user.denied.add('supplyInbound.balance');
    expect(canView('count', 'difference')).toBe(false);
    user.denied.add('stockCount.lotId');
    expect(canView('count', 'styleId')).toBe(false);
    expect(canView('count', 'available', fabric)).toBe(false);
  });
});
