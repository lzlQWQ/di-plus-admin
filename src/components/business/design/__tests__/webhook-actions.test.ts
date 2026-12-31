import { describe, expect, it, vi } from 'vitest';
import { provideDesign, markDetailOpened, openBusinessDetail, webhookPath, webhookPermission, listButtonTrigger, rowLabel } from '../page-design';
import { designRights, extensionOnly, modules, workspaceRights, type Module } from '../modules';
import { systemFields, systemFieldOptions } from '../required-fields';
import { archives, template } from '/@/views/system/webhook/hooks';
import { detailButtonTrigger } from '../detail-pick';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';

const { user, sendRequest } = vi.hoisted(() => ({
  user: { permissionsReady: false, hasPermission: vi.fn((key: string) => !!key) },
  sendRequest: vi.fn(async () => ({ data: 'test-request' })),
}));
vi.mock('/@/lib/axios', () => ({ postRequest: sendRequest }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({ message: { info: vi.fn(), warning: vi.fn(), success: vi.fn() } }));
vi.mock('vue', async (load) => ({ ...await load<typeof import('vue')>(), provide: vi.fn() }));

describe('业务页面 Webhook', () => {
  it('供方资料和申请分别设计，原业务校验评分、审批和报价，通用工作簿及通知不可用', () => {
    const rights = {
      permissionsReady: true,
      canViewField: () => true,
      hasPermission: (code: string) => !code.startsWith('design:srmProfileChange:'),
    };
    const resources = ['srmDirectory', 'srmProfile', 'srmProfileChange', 'srmRelation', 'srmRelationChange',
      'srmRules', 'srmScore', 'srmReview', 'srmBid', 'srmMigration'] as const;
    for (const resource of resources) {
      expect(extensionOnly(resource)).toBe(true);
      expect(modules[resource].source).toBe(resource);
      expect(workspaceRights(resource, rights)).toEqual({ query: true, update: false, export: false, import: false });
      expect(archives.some(({ value }) => value === resource)).toBe(false);
      expect(systemFields(resource).length).toBeGreaterThan(0);
      expect(systemFieldOptions(resource, []).every(({ label, value }) => label !== value)).toBe(true);
    }
    expect(modules.srmProfile.path).toBe(modules.srmProfileChange.path);
    expect(designRights('srmProfile', rights).publish).toBe(true);
    expect(designRights('srmProfileChange', rights).publish).toBe(false);
    expect(rowLabel('srmBid', 'lines')).toBe('询价需求明细');
    expect(rowLabel('srmBid', 'quotes')).toBe('供应商报价明细');
    expect(rowLabel('srmScore', 'items')).toBe('分类评分明细');
  });
  it('排产按原动作绑定，试排与产能维护不触发排产单通知', () => {
    for (const [key, trigger] of Object.entries({ 拆分排期: 'split', 锁排: 'lock', 解锁: 'unlock', 顺延: 'shift', 作废: 'void', 冲销: 'reverse' })) {
      expect(listButtonTrigger('supplySchedule', key)).toBe(trigger);
      expect(detailButtonTrigger(key, key)).toBe(trigger);
      expect(listButtonTrigger('supplyProgress', key)).toBeUndefined();
    }
    expect(listButtonTrigger('supplySchedule', '试排')).toBeUndefined();
    expect(listButtonTrigger('supplySchedule', '产能维护')).toBeUndefined();
    expect(systemFields('supplySchedule')).toEqual(['number', 'bizDate', 'productionId', 'factoryId', 'lineId', 'capacity', 'quantity']);
    expect(systemFieldOptions('supplySchedule', [])).toContainEqual({ value: 'bizDate', label: '排产日期' });
  });
  it('各报表汇总、明细和排产视图不共用个人列偏好', () => {
    const ids = TABLE_ID_CONST.BUSINESS;
    for (const id of [ids.ORDER_TRACK, ids.ORDER_TRACK_LINE, ids.ORDER_TRACK_DETAIL, ids.ORDER_TRACK_MATERIAL, ids.SUPPLY_SCHEDULE,
      ids.FINANCE_LEDGER, ids.FINANCE_BALANCE, ids.FINANCE_QUARTER, ids.FINANCE_TURNOVER, ids.MPS_COST]) {
      expect(Object.values(ids).filter((value) => value === id)).toHaveLength(1);
    }
  });
  it('独立保存和审核按完整分组名触发，草稿动作不能提前发送', () => {
    expect(detailButtonTrigger('配色分码·保存')).toBe('techConsumption');
    expect(detailButtonTrigger('定制量体·保存')).toBe('techFitting');
    expect(detailButtonTrigger('洗唛·保存')).toBe('techWash');
    for (const [title, key] of [['包装', 'techPack'], ['其他费用', 'techFee'], ['尺寸推码', 'techGrade'], ['充绒', 'techFill'], ['箱规', 'techBox']]) {
      expect(detailButtonTrigger(title + '·保存')).toBe(key);
      expect(detailButtonTrigger(title + '·审核')).toBe(key + 'Approve');
      expect(detailButtonTrigger(title + '·撤审')).toBe(key + 'Revoke');
      expect(detailButtonTrigger(title + '·添加')).toBeUndefined();
      expect(detailButtonTrigger(title, '明细·' + key)).toBe('manual');
    }
    expect(detailButtonTrigger('货品规格·启用')).toBe('skuEnable');
    expect(detailButtonTrigger('保存前草稿', undefined, 'saved')).toBe('saved');
    expect(detailButtonTrigger('恢复余量', '恢复余量')).toBe('reopen');
  });
  it('检验分批仅绑定两个检验入口，款号技术分组与客户地址各有独立标题', () => {
    expect(listButtonTrigger('supplyFabricQuality', '批量检验')).toBe('inspectionBatch');
    expect(listButtonTrigger('supplyAccessoryQuality', '批量检验')).toBe('inspectionBatch');
    expect(listButtonTrigger('supplyInbound', '批量检验')).toBeUndefined();
    expect(listButtonTrigger('supplyFabricQuality', '批量审核')).toBe('inspectionApprovalBatch');
    expect(listButtonTrigger('supplyAccessoryQuality', '批量审核')).toBe('inspectionApprovalBatch');
    expect(listButtonTrigger('supplyInbound', '批量审核')).toBeUndefined();
    expect(listButtonTrigger('cooperationProcess', '批量保存草稿')).toBe('allocationBatch');
    expect(listButtonTrigger('cooperationMaterial', '批量保存草稿')).toBeUndefined();
    expect(systemFields('supplyHold')).toEqual(['number', 'bizDate', 'sourceId', 'demand', 'quantity']);
    expect(systemFields('supplyTransit')).toEqual(['number', 'bizDate', 'purchaseId', 'demand', 'quantity']);
    expect(listButtonTrigger('supplyFabricQuality', '提交')).toBe('submit');
    expect(listButtonTrigger('supplyAccessoryQuality', '撤回')).toBe('unsubmit');
    for (const key of ['supplyHold', 'supplyTransit'] as const) {
      expect(listButtonTrigger(key, '批量保存')).toBe('reservationBatch');
      expect(listButtonTrigger(key, '批量审核')).toBe('reservationApprove');
      expect(listButtonTrigger(key, '批量作废')).toBe('reservationVoid');
      expect(listButtonTrigger(key, '批量冲销')).toBe('reservationReverse');
      expect(listButtonTrigger(key, '加入本批')).toBeUndefined();
    }
    expect(listButtonTrigger('stockAllocate', '关闭余量')).toBe('close');
    expect(listButtonTrigger('stockAllocate', '恢复余量')).toBe('reopen');
    expect(listButtonTrigger('stockSale', '关闭余量')).toBeUndefined();
    expect(rowLabel('customer', 'addresses')).toBe('收货地址');
    expect(rowLabel('partnerSupplier', 'addresses')).toBe('地址');
    expect(['techConsumption', 'techPack', 'techWash', 'techFee'].map((key) => rowLabel('productItem', key)))
      .toEqual(['配色分码', '包装', '洗唛', '其他费用']);
  });
  it('外协按资源分别授权，来源、仓库和业务必填列不可隐藏', () => {
    const resources = (Object.keys(modules) as Module[]).filter((key) => key.startsWith('cooperation') && !extensionOnly(key));
    expect(resources).toHaveLength(16);
    const permissions = new Set(['cooperation:buy:query', 'design:cooperationBuy:edit', 'design:cooperationBuy:rows']);
    for (const resource of resources) {
      const kind = resource.slice('cooperation'.length).toLowerCase();
      const meta = modules[resource];
      expect(meta.path).toBe('/business/cooperation/' + kind + '/list');
      expect(meta.source).toBe(resource);
      expect(meta.permission).toBe('cooperation:' + kind);
      expect(webhookPermission(resource)).toBe('design:' + resource + ':webhook');
      const rights = designRights(resource, { permissionsReady: true, hasPermission: (p) => permissions.has(p) });
      expect(rights.rows).toBe(kind === 'buy');
      expect(rights.publish).toBe(false);
      const required = systemFields(resource);
      expect(required).toEqual(expect.arrayContaining(['number', 'date', 'lines']));
      const sourced = !['buy', 'process', 'material'].includes(kind);
      expect(required.includes('sourceId')).toBe(sourced);
      expect(required.includes('warehouseId')).toBe(sourced && kind !== 'settle');
      expect(required.includes('dueDate')).toBe(!sourced);
    }
  });
  it('默认仓库规则与成品入库单独立设计，仓库和业务必填项不可隐藏', () => {
    expect(modules.basicWarehouseRule.permission).toBe('basic:warehouseRule');
    expect(modules.stockSelfin.permission).toBe('stock:selfin');
    expect(systemFields('basicWarehouseRule')).toEqual(['name', 'business', 'warehouseId']);
    expect(systemFields('stockSelfin')).toEqual(['number', 'date', 'warehouseId', 'lines']);
    const account = { permissionsReady: true, hasPermission: (key: string) => ['basic:warehouse:query', 'design:basicWarehouseRule:edit'].includes(key) };
    expect(designRights('basicWarehouseRule', account).edit).toBe(false);
  });
  it('销售单、送货单和往来单据独立配置，单号与业务必填项不可取消', () => {
    const cases = [
      ['salesOrder', 'sales/order', 'sales:order'],
      ['supplyFabricDelivery', 'supply/fabric-delivery', 'supply:fabricdelivery'],
      ['supplyAccessoryDelivery', 'supply/accessory-delivery', 'supply:accessorydelivery'],
      ['financeReceivablestatement', 'finance/receivablestatement', 'finance:receivablestatement'],
      ['financePayablestatement', 'finance/payablestatement', 'finance:payablestatement'],
      ['financeReceipt', 'finance/receipt', 'finance:receipt'],
      ['financePayout', 'finance/payout', 'finance:payout'],
      ['financePrepayment', 'finance/prepayment', 'finance:prepayment'],
    ] as const;
    const rights = new Set(['sales:order:query', 'design:salesOrder:edit', 'design:salesOrder:fields']);
    for (const [resource, path, permission] of cases) {
      expect(modules[resource]).toMatchObject({ path: '/business/' + path + '/list', source: resource, permission });
      const access = designRights(resource, { permissionsReady: true, hasPermission: (point) => rights.has(point) });
      expect(access.fields).toBe(resource === 'salesOrder');
      expect(access.publish).toBe(false);
      expect(systemFieldOptions(resource, []).every(({ label }) => /[\u4e00-\u9fa5]/.test(label))).toBe(true);
      expect(systemFields(resource)).toContain('number');
      if (resource.startsWith('finance')) {
        expect(systemFields(resource)).toEqual(expect.arrayContaining(['date', 'partnerType', 'partnerId', 'currencyId', 'exchangeRate', 'lines']));
        expect(systemFields(resource).includes('accountId')).toBe(['financePayout', 'financeReceipt', 'financePrepayment'].includes(resource));
      } else if (resource === 'salesOrder') {
        expect(systemFields(resource)).toEqual(['number', 'date', 'customerId', 'dueDate', 'lines']);
        expect(rowLabel(resource, 'lines')).toBe('销售明细');
      } else {
        expect(systemFields(resource)).toEqual(['number', 'bizDate', 'purchaseId', 'batch', 'quantity']);
      }
    }
  });
  it('制单、领料通知及日历共享布局但按资源独立发布，系统必填保持锁定', () => {
    const cases = [
      ['orderTask', 'tasks', 'order:task', ['number', 'productionId', 'title', 'assigneeId', 'dueDate']],
      ['finishedInspection', 'quality/finished', 'quality:finished', ['number', 'date', 'batchQty', 'inspectionQty', 'badQty', 'lines']],
      ['materialPricing', 'material/pricing', 'material:pricing', ['materialId', 'unitName', 'minQty', 'validFrom']],
      ['qualityPlan', 'quality/plan', 'quality:plan', ['name', 'kind', 'effectiveDate']],
      ['mpsOrder', 'mps/order', 'mps:order', ['number', 'date', 'productionId', 'dueDate', 'lines']],
      ['noticeFabric', 'notice/fabric', 'notice:fabric', ['number', 'date', 'sourceType', 'sourceId', 'warehouseId', 'lines']],
      ['noticeAccessory', 'notice/accessory', 'notice:accessory', ['number', 'date', 'sourceType', 'sourceId', 'warehouseId', 'lines']],
      ['workday', 'workday', 'basic:workday', ['day', 'kind']],
    ] as const;
    const permissions = ['notice:fabric:query', 'notice:accessory:query', 'design:noticeFabric:edit', 'design:noticeFabric:publish'];
    for (const [resource, path, permission, locked] of cases) {
      expect(modules[resource]).toMatchObject({ path: '/business/' + path + '/list', source: resource, permission });
      const access = designRights(resource, { permissionsReady: true, hasPermission: (code) => permissions.includes(code) });
      expect(access.publish).toBe(resource === 'noticeFabric');
      expect(systemFields(resource)).toEqual(locked);
      expect(systemFieldOptions(resource, []).every(({ label }) => /[\u4e00-\u9fa5]/.test(label))).toBe(true);
    }
    expect(systemFieldOptions('financePrepayment', [])).toContainEqual({ value: 'accountId', label: '付款账户' });
    expect(rowLabel('mpsOrder', 'lines')).toBe('制单明细');
    expect(rowLabel('noticeAccessory', 'lines')).toBe('通知明细');
  });
  it('独立操作按任务、成品检验、定价和品质方案区分，不能借用其他资源动作', () => {
    for (const [key, trigger] of [['提交调整', 'adjust'], ['审核通过', 'approveAdjustment'], ['驳回', 'rejectAdjustment']]) {
      expect(listButtonTrigger('cooperationProcess', key)).toBe(trigger);
      expect(listButtonTrigger('cooperationMaterial', key)).toBe(trigger);
      expect(detailButtonTrigger(key, key)).toBe(trigger);
      expect(listButtonTrigger('cooperationBuy', key)).toBeUndefined();
    }
    expect(rowLabel('finishedInspection', 'lines')).toBe('检验项目');
    expect(rowLabel('supplyFabricQuality', 'tests')).toBe('理化明细');
    expect(rowLabel('supplyAccessoryQuality', 'tests')).toBe('理化明细');
    for (const [resource, key, trigger] of [
      ['orderTask', '改派', 'assign'], ['orderTask', '接收', 'receive'], ['orderTask', '完成', 'complete'],
      ['orderTask', '设置办理仓库', 'warehouse'],
      ['orderTask', '撤销', 'cancel'], ['orderTask', '催办', 'remind'], ['qualityPlan', '复制换版', 'copy'],
      ['finishedInspection', '复检', 'recheck'], ['finishedInspection', '审核', 'approve'], ['finishedInspection', '反审核', 'unapprove'],
      ['finishedInspection', '作废', 'void'], ['materialPricing', '停用', 'disable'], ['qualityPlan', '发布', 'publish'],
    ] as const) {
      expect(listButtonTrigger(resource, key)).toBe(trigger);
      expect(listButtonTrigger(resource === 'orderTask' ? 'qualityPlan' : 'orderTask', key)).toBeUndefined();
    }
  });
  it('制单和通知不能过账或冲销，配库、取消配库及转领料仅在通知绑定', () => {
    for (const resource of ['mpsOrder', 'noticeFabric', 'noticeAccessory'] as const) {
      for (const key of ['过账', '冲销', '删除']) expect(listButtonTrigger(resource, key)).toBeUndefined();
      for (const [key, action] of Object.entries({ 审核: 'approve', 反审核: 'unapprove', 作废: 'void' })) {
        expect(listButtonTrigger(resource, key)).toBe(action);
      }
      for (const [key, action] of Object.entries({ 配库: 'allocate', 取消配库: 'release', 转领料: 'transfer' })) {
        expect(listButtonTrigger(resource, key)).toBe(resource === 'mpsOrder' ? undefined : action);
        expect(detailButtonTrigger(key, key)).toBe(action);
      }
    }
    for (const [key, action] of Object.entries({ 允许开裁: 'allowCut', 取消开裁: 'cancelCut' })) {
      expect(listButtonTrigger('mpsOrder', key)).toBe(action);
      expect(detailButtonTrigger(key, key)).toBe(action);
      expect(listButtonTrigger('noticeFabric', key)).toBeUndefined();
      expect(listButtonTrigger('salesOrder', key)).toBeUndefined();
    }
    expect(listButtonTrigger('mpsOrder', '从生产订单下达')).toBe('create');
    expect(listButtonTrigger('mpsOrder', '新建')).toBeUndefined();
    expect(listButtonTrigger('workday', '新建')).toBeUndefined();
    expect(listButtonTrigger('workday', '设置工作周')).toBeUndefined();
    expect(listButtonTrigger('workday', '保存')).toBe('save');
    expect(listButtonTrigger('financePrepayment', '过账')).toBe('post');
    expect(listButtonTrigger('financePrepayment', '冲销')).toBe('reverse');
  });
  it('销售结案和对账结算按单据类型绑定，送货不可过账，转单不重复发送', () => {
    for (const [key, action] of Object.entries({ 反审核: 'unapprove', 关闭余量: 'close', 恢复余量: 'reopen', 作废: 'void' })) {
      expect(listButtonTrigger('salesOrder', key)).toBe(action);
      expect(detailButtonTrigger(key, key)).toBe(action);
    }
    for (const key of ['过账', '冲销', '转配货']) expect(listButtonTrigger('salesOrder', key)).toBeUndefined();
    for (const [key, action] of Object.entries({ 结算: 'settle', 撤销结算: 'unsettle' })) {
      expect(listButtonTrigger('financeReceivablestatement', key)).toBe(action);
      expect(listButtonTrigger('financePayablestatement', key)).toBe(action);
      expect(listButtonTrigger('financeReceipt', key)).toBeUndefined();
      expect(listButtonTrigger('financePayout', key)).toBeUndefined();
      expect(detailButtonTrigger(key, key)).toBe(action);
    }
    expect(detailButtonTrigger('批量送货', '批量送货')).toBe('deliveryBatch');
    for (const resource of ['supplyFabricDelivery', 'supplyAccessoryDelivery'] as const) {
      expect(listButtonTrigger(resource, '批量送货')).toBe('deliveryBatch');
      expect(listButtonTrigger(resource, '批量检验')).toBeUndefined();
      expect(listButtonTrigger(resource, '冲销')).toBe('reverse');
      expect(listButtonTrigger(resource, '作废')).toBe('void');
      for (const key of ['过账', '反审核', '转采购收货', '转前置检验']) expect(listButtonTrigger(resource, key)).toBeUndefined();
    }
  });
  it('财务、库存和检验单独立登记操作和系统必填项，字段名可以直接搜索', () => {
    const finance = [
      'financePayableopening', 'financePayableadjust', 'financePayableexpense', 'financeAdvance', 'financeReceivableopening', 'financeReceivableadjust',
    ] as const;
    const stock = ['stockFactoryreject', 'stockAllocate', 'stockSalereturn'] as const;
    const inspections = ['supplyFabricQuality', 'supplyAccessoryQuality'] as const;
    for (const resource of [...finance, ...stock, ...inspections]) {
      const meta = modules[resource];
      const [group, kind] = meta.permission.split(':');
      expect(group + kind[0].toUpperCase() + kind.slice(1)).toBe(resource.replace('Quality', 'quality'));
      expect(meta.path).toBe('/business/' + group + '/' + kind.replace('quality', '-quality') + '/list');
      expect(meta.source).toBe(resource);
      expect(systemFieldOptions(resource, []).every((option) => /[\u4e00-\u9fa5]/.test(option.label))).toBe(true);
      for (const [key, trigger] of Object.entries({ 新建: 'create', 详情: 'click', 保存: 'save', 审核: 'approve', 作废: 'void', 冲销: 'reverse' })) {
        expect(listButtonTrigger(resource, key)).toBe(trigger);
      }
      expect(listButtonTrigger(resource, '删除')).toBeUndefined();
      expect(listButtonTrigger(resource, '过账')).toBe(group === 'supply' ? undefined : 'post');
      expect(listButtonTrigger(resource, '反审核')).toBe(group === 'supply' ? undefined : 'unapprove');
    }
    for (const resource of finance) {
      expect(systemFields(resource)).toContain('partnerType');
      expect(systemFields(resource).includes('accountId')).toBe(resource === 'financeAdvance');
    }
    for (const resource of stock) {
      expect(systemFields(resource)).toEqual(['number', 'date', 'warehouseId', resource === 'stockFactoryreject' ? 'factoryId' : 'customerId', 'lines']);
    }
    for (const resource of inspections) {
      expect(systemFields(resource)).toEqual(['number', 'bizDate', 'sourceId', 'quantity', 'rejected', 'inspectorId', 'inspectionType']);
    }
  });
  it('销售选行与样衣撤审仅匹配本单据的已登记动作', () => {
    for (const [label, trigger] of Object.entries({
      提交: 'submit', 撤回: 'withdraw', 财审: 'finance', 撤销财审: 'unfinance',
      按款财审: 'financeStyle', 按款撤销财审: 'unfinanceStyle',
      按款审核: 'approveStyle', 按款撤审: 'unapproveStyle', 关闭明细: 'closeLine', 恢复明细: 'reopenLine',
    })) {
      expect(listButtonTrigger('salesOrder', label)).toBe(trigger);
      expect(listButtonTrigger('sampleOrder', label)).toBe(['finance', 'unfinance'].includes(trigger) ? trigger : undefined);
    }
    expect(listButtonTrigger('salesOrder', '撤审')).toBeUndefined();
    expect(listButtonTrigger('sampleProgress', '关闭')).toBe('close');
    expect(listButtonTrigger('sampleOrder', '登记送厂')).toBe('sendFactory');
    expect(listButtonTrigger('sampleQuote', '撤销签名')).toBe('unsign');
    expect(listButtonTrigger('sampleReview', '复议')).toBe('reconsider');
    expect(listButtonTrigger('qualityPlan', '批量换版')).toBe('copyBatch');
    expect(listButtonTrigger('fabricPurchase', '复审')).toBe('purchaseRecheck');
    expect(listButtonTrigger('accessoryPurchase', '审后调价')).toBe('reprice');
    expect(listButtonTrigger('fabricRequisition', '财审')).toBe('finance');
    expect(listButtonTrigger('accessoryRequisition', '复审')).toBeUndefined();
    for (const key of (Object.keys(modules) as Module[]).filter((key) => key.startsWith('sample'))) {
      expect(listButtonTrigger(key, '撤审')).toBe('revoke');
    }
  });
  it('动态工作簿分别检查查询、修改、导入、转单、状态和来源导出', () => {
    const except = (...denied: string[]) => ({
      permissionsReady: true,
      hasPermission: (point: string) => !denied.includes(point),
      canViewField: (res: string, field: string) => !denied.includes(res + '.' + field),
    });
    for (const key of ['stockFinishedNote', 'qualityPhysical', 'financeLedgerNote'] as const) {
      expect(extensionOnly(key)).toBe(true);
      expect(workspaceRights(key, except())).toEqual({ query: true, export: false, update: false, import: false });
      expect(workspaceRights(key, except(modules[key].permission + ':query')).query).toBe(false);
    }
    for (const key of ['productBarcode', 'productPrice'] as const) {
      expect(modules[key].source).toBe('productItem');
      expect(workspaceRights(key, except())).toEqual({ query: true, export: true, update: false, import: false });
      expect(workspaceRights(key, except('product:item:query')).query).toBe(false);
      expect(workspaceRights(key, except('productItem.skus')).query).toBe(false);
      for (const field of [key + '.itemId', 'productItem.code']) {
        expect(workspaceRights(key, except(field))).toEqual({ query: false, update: false, import: false, export: false });
      }
      expect(workspaceRights(key, except('product:item:export')).export).toBe(false);
      expect(workspaceRights(key, except(modules[key].permission + ':export')).export).toBe(false);
      expect(listButtonTrigger(key, '详情')).toBeUndefined();
    }
    for (const [resource, requirements] of [
      ['materialPlan', ['materialPlan.orderNo', 'productionOrder.orderNo', 'productionOrder.status']],
      ['supplyInventory', ['basic:warehouse:query', 'basicWarehouse.code', 'basicWarehouse.name', 'supplyInbound.warehouseId', 'supplyInbound.materialId']],
    ] as const) {
      expect(workspaceRights(resource, except()).query).toBe(true);
      for (const denied of requirements) {
        expect(workspaceRights(resource, except(denied))).toEqual({ query: false, update: false, import: false, export: false });
      }
    }
    for (const key of ['financeReceivablestatement', 'financePayablestatement', 'financeReceipt', 'financePayout', 'financePrepayment'] as const) {
      const prefix = modules[key].permission;
      expect(workspaceRights(key, except(prefix + ':source'))).toEqual({ query: true, export: true, update: false, import: false });
      expect(workspaceRights(key, except()).import).toBe(true);
      expect(workspaceRights(key, except(key + '.status')).import).toBe(false);
      expect(workspaceRights(key, except(prefix + ':query')).export).toBe(false);
    }
    expect(workspaceRights('financeAdvance', except('finance:advance:source')).import).toBe(true);
    expect(workspaceRights('salesOrder', except('sales:order:transfer')).import).toBe(true);
    expect(workspaceRights('salesOrder', except('salesOrder.status')).update).toBe(false);
    for (const resource of ['supplySchedule', 'supplyProgress', 'supplyOutsource', 'supplyAccept', 'supplyIssue', 'supplyExtra', 'supplyRefund'] as const) {
      expect(workspaceRights(resource, except()).import).toBe(true);
      expect(workspaceRights(resource, except(resource + '.status')).update).toBe(false);
      expect(workspaceRights(resource, except(modules[resource].permission + ':transfer')).update).toBe(false);
    }
    for (const part of [
      'mpsOrder.status', 'mpsOrder.productionId', 'order:productionorder:query', 'productionOrder.orderNo', 'productionOrder.status',
      'productionOrder.adjustmentStatus', 'productionOrder.lines', 'productionOrderLine.itemId', 'product:item:query', 'productItem.code',
    ]) {
      expect(workspaceRights('mpsOrder', except(part))).toEqual({ query: true, export: true, update: false, import: false });
    }
    for (const key of ['mpsOrder', 'noticeFabric', 'noticeAccessory'] as const) {
      const prefix = modules[key].permission;
      expect(workspaceRights(key, except(prefix + ':transfer')).import).toBe(true);
      expect(workspaceRights(key, except(prefix + ':import')).import).toBe(false);
      expect(workspaceRights(key, except(key + '.status')).update).toBe(false);
    }
    for (const key of ['orderTask', 'finishedInspection', 'materialPricing', 'qualityPlan'] as const) {
      const state = key === 'qualityPlan' ? 'published' : 'status';
      expect(workspaceRights(key, except()).import).toBe(true);
      expect(workspaceRights(key, except(key + '.' + state))).toEqual({ query: true, export: true, update: false, import: false });
      expect(workspaceRights(key, except(modules[key].permission + ':import')).import).toBe(false);
      expect(workspaceRights(key, except(modules[key].permission + ':export')).export).toBe(false);
    }
    for (const part of ['orderTask.productionId', 'order:productionorder:query', 'productionOrder.adjustmentStatus']) {
      expect(workspaceRights('orderTask', except(part)).export).toBe(false);
    }
    for (const part of ['finishedInspection.mpsLineId', 'mps:order:query', 'mpsOrder.number', 'productItem.code']) {
      expect(workspaceRights('finishedInspection', except('sample:order:query', part)).query).toBe(false);
    }
    expect(workspaceRights('finishedInspection', except('mps:order:query')).import).toBe(true);
    expect(workspaceRights('finishedInspection', except('sample:order:query')).import).toBe(true);
    for (const part of ['finishedInspection.sampleId', 'finishedInspection.sampleLineId', 'sample:order:query',
      'sampleOrder.number', 'sampleOrder.status', 'sampleOrder.lines', 'sampleOrder.quantity', 'sampleOrder.styleId',
      'product:item:query', 'productItem.code', 'productItem.name']) {
      expect(workspaceRights('finishedInspection', except('mps:order:query', part)).query).toBe(false);
    }
    expect(workspaceRights('workday', except('workday.day'))).toEqual({ query: false, export: false, update: false, import: false });
    expect(workspaceRights('workday', except('basic:workday:generate')).import).toBe(true);
    for (const key of ['supplyFabricDelivery', 'supplyAccessoryDelivery'] as const) {
      const purchase = key === 'supplyFabricDelivery' ? 'fabricPurchase' : 'accessoryPurchase';
      for (const part of ['partner:supplier:query', 'partnerSupplier.name', purchase + '.partyId', purchase + 'Line.spec', purchase + 'Line.colorCode']) {
        expect(workspaceRights(key, except(part))).toEqual({ query: true, export: true, update: false, import: false });
      }
      const prefix = modules[key].permission;
      expect(workspaceRights(key, except()).import).toBe(true);
      expect(workspaceRights(key, except(prefix + ':transfer')).import).toBe(false);
      expect(workspaceRights(key, except(key + '.status')).update).toBe(false);
    }
    for (const part of ['basic:warehouse:query', 'basicWarehouse.name', 'basicWarehouse.code']) {
      expect(workspaceRights('basicWarehouseRule', except(part)).update).toBe(false);
    }
    for (const key of ['supplySubject', 'supplyBom', 'supplyRate', 'sampleOrder', 'cooperationProcess', 'cooperationMaterial',
      'cooperationBuy', 'supplyReceipt', 'supplyTransit', 'supplyInbound', 'cooperationProcessin', 'cooperationSettle'] as const) {
      const linked = ['supplyReceipt', 'supplyTransit', 'supplyInbound', 'cooperationProcessin', 'cooperationSettle'].includes(key);
      expect(workspaceRights(key, except(key + '.status')).update).toBe(false);
      expect(workspaceRights(key, except(modules[key].permission + ':transfer')).import).toBe(!linked);
    }
    for (const key of ['financeAdvance', 'stockFactoryreject', 'stockSalereturn', 'stockAllocate', 'supplyFabricQuality', 'supplyAccessoryQuality'] as const) {
      const prefix = modules[key].permission;
      expect(workspaceRights(key, except()).import).toBe(true);
      expect(workspaceRights(key, except(prefix + ':update')).import).toBe(false);
      expect(workspaceRights(key, except(prefix + ':import')).update).toBe(true);
      expect(workspaceRights(key, except(prefix + ':import')).import).toBe(false);
      expect(workspaceRights(key, except(key + '.status')).update).toBe(false);
      expect(workspaceRights(key, except(prefix + ':transfer')).import).toBe(['financeAdvance', 'stockAllocate'].includes(key));
    }
  });
  it('每个可设计的主记录自动进入配置目录，来源视图没有独立授权', () => {
    const resources = (Object.keys(modules) as Module[]).filter((resource) => modules[resource].source === resource && !extensionOnly(resource));
    expect(archives.map((entry) => entry.value)).toEqual(resources);
    expect(resources).not.toContain('materialPlan');
    expect(resources).not.toContain('supplyInventory');
    expect(resources).not.toContain('productBarcode');
    expect(resources).not.toContain('productPrice');
    for (const key of resources) {
      if (['productItem', 'materialItem', 'materialAccessory'].includes(key)) {
        expect(webhookPermission(key)).toBe(modules[key].permission + ':webhook');
        expect(webhookPath(key)).toMatch(/^\/admin\/(product|material)\/(item|accessory)\/webhook-events$/);
      } else {
        expect(webhookPermission(key)).toBe('design:' + key + ':webhook');
        expect(webhookPath(key)).toBe('/admin/pageFields/' + key + '/webhook-events');
      }
    }
  });
  it('详情成功加载同资源同记录才发送，不对取消、失败或其他选中行误发', async () => {
    const send = vi.fn();
    await openBusinessDetail('productionOrder', '11', () => undefined, send);
    await openBusinessDetail('productionOrder', '11', () => markDetailOpened('productionOrder', '22'), send);
    await openBusinessDetail('productionOrder', '11', () => markDetailOpened('fabricPurchase', '11'), send);
    await expect(openBusinessDetail('productionOrder', '11', async () => {
      markDetailOpened('productionOrder', '11');
      throw new Error('业务未完成');
    }, send)).rejects.toThrow('业务未完成');
    expect(send).not.toHaveBeenCalled();
    await openBusinessDetail('productionOrder', '11', () => markDetailOpened('productionOrder', '11'), send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('11');
  });
  it('同模块连续打开两条只能发送最后成功的记录', async () => {
    const send = vi.fn();
    await openBusinessDetail('customer', '1', async () => {
      await openBusinessDetail('customer', '2', async () => {
        markDetailOpened('customer', '1');
        markDetailOpened('customer', '2');
      }, send);
    }, send);
    expect(send.mock.calls).toEqual([['2']]);
  });
  it('运行前检查业务查询、独立调用和模块授权，拒绝隐藏、错组、重复、越界和多主单混选', async () => {
    user.permissionsReady = false;
    const design = provideDesign('productionOrder', true);
    const key = '明细·lines';
    const selection = { section: 'lines', ids: ['10000000000000001', '10000000000000002'] };
    design.schema.value = {
      fields: [], buttons: [], revision: 3,
      appearance: { buttons: [], hidden: [], formHidden: [], order: [], flows: {
        [key]: { kind: 'WEBHOOK', trigger: 'manual', hook: '123' },
        '详情·明细·复制': { kind: 'WEBHOOK', trigger: 'saved', hook: '124' },
      } },
    };
    expect(design.callable(key)).toBe(false);
    user.permissionsReady = true;
    for (const denied of ['system:webhook:send', 'design:productionOrder:webhook', modules.productionOrder.permission + ':query']) {
      user.hasPermission.mockImplementation((grant) => grant !== denied);
      await design.runHook(key, ['10'], selection);
    }
    user.hasPermission.mockReturnValue(true);
    design.schema.value.appearance.buttons = [key];
    await design.runHook(key, ['10'], selection);
    design.schema.value.appearance.buttons = [];
    await design.runHook(key, ['10'], { ...selection, section: 'milestones' });
    await design.runHook(key, ['10'], { ...selection, ids: ['1', '1'] });
    await design.runHook(key, ['10'], { ...selection, ids: Array.from({ length: 201 }, (_, i) => String(i + 1)) });
    await design.runHook(key, ['10', '11'], selection);
    await design.runHook('详情·明细·复制', ['10']);
    expect(sendRequest).not.toHaveBeenCalled();
    await design.runHook(key, ['10'], selection);
    expect(sendRequest).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/productionOrder/webhook-events', {
      ids: ['10'], revision: 3, selection, button: key,
    });
    design.queue('详情·明细·复制');
    design.queue('详情·明细·复制');
    expect(JSON.parse(design.actionConfig()!.params.pageActions)).toEqual({ revision: 3, copy: false, buttons: ['详情·明细·复制'] });
    user.hasPermission.mockReturnValue(false);
    expect(design.actionConfig()).toBeUndefined();
    user.hasPermission.mockReturnValue(true);
    design.reset({}, false);
    expect(design.actionConfig()).toBeUndefined();
  });
  it('没有编码或名称的单据也能按已授权字段生成有效的明细示例', () => {
    const nodes = template([
      { path: 'orderNo', label: '单号', type: 'String' },
      { path: 'expenses', label: '费用', type: 'ARRAY' },
      { path: 'expenses.amount', label: '金额', type: 'BigDecimal' },
    ], 'expenses');
    expect(nodes[1].children?.[0].path).toBe('orderNo');
    expect(nodes[1].children?.[1].children?.[0].path).toBe('expenses.amount');
  });
});
