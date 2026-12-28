import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';
import type { Action, Kind, Notice, Source } from '/@/api/business/notice/notice-model';

export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', ALLOCATED: '已配库', TRANSFERRED: '已转领料', VOID: '已作废' };
export const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'processing', ALLOCATED: 'cyan', TRANSFERRED: 'success', VOID: 'default' };
export const sources: Record<Source, string> = { plan: '生产订单', process: '外协加工', material: '物料加工' };
export const actions: Record<Action, string> = {
  autoAllot: '智能调拨',
  approve: '审核',
  unapprove: '反审核',
  allocate: '配库',
  release: '取消配库',
  transfer: '转领料',
  void: '作废',
  delete: '删除',
};
export const effects: Record<Action, string> = {
  autoAllot: '先扣发料仓可用量，再按缺口分仓生成调拨单。审核、过账按公司设置执行，缺货整单撤回。请在通知详情查看调拨单号。',
  approve: '审核后可按发料仓配库，通知数量暂不扣减库存。',
  unapprove: '返回草稿，仍占用来源需求。',
  allocate: '按批次预占可用库存，不产生出库流水。',
  release: '释放已配批次的库存预占，通知仍占用来源需求。',
  transfer: '整单生成领料草稿，沿用当前预占。领料单过账后才扣减库存。',
  void: '释放需求和未转出的库存预占。已转生产领料须先冲销，外协及加工领料须先作废。',
  delete: '删除后不可恢复，有过下游的通知不能删除。',
};
export const operations = Object.keys(actions) as Action[];
export const fromStatus: Record<Action, string[]> = {
  autoAllot: ['DRAFT'],
  approve: ['DRAFT'],
  unapprove: ['APPROVED'],
  allocate: ['APPROVED'],
  release: ['ALLOCATED'],
  transfer: ['ALLOCATED'],
  void: ['DRAFT', 'APPROVED', 'ALLOCATED', 'TRANSFERRED'],
  delete: ['DRAFT', 'VOID'],
};
export const auditKeys = ['createByName', 'createTime', 'updateByName', 'updateTime'] as const;
export const titles: Record<string, string> = {
  number: '通知单号',
  status: '状态',
  date: '开单日期',
  sourceType: '来源类型',
  sourceId: '来源单',
  mpsId: '生产制单',
  warehouseId: '发料仓',
  dueDate: '需料日期',
  remark: '备注',
  lines: '通知明细',
  demand: '来源明细',
  materialId: '物料',
  spec: '规格',
  color: '颜色',
  unit: '单位',
  remaining: '可通知数量',
  quantity: '通知数量',
  lineRemark: '明细备注',
  totalQuantity: '通知合计',
  lotId: '库存批次',
  allocations: '配库明细',
  allocatedQuantity: '配库数量',
  targetId: '领料单',
  createByName: '创建人',
  updateByName: '更新人',
  createTime: '创建时间',
  updateTime: '更新时间',
  extensions: '动态字段',
};
export const headers = ['sourceType', 'sourceId', 'mpsId', 'warehouseId', 'date', 'dueDate', 'remark'] as const;
export const lineKeys = ['demand', 'quantity', 'lineRemark'] as const;
export const lineColumns = ['demand', 'materialId', 'spec', 'color', 'unit', 'remaining', 'quantity', 'lineRemark'];
export const numeric = new Set(['quantity', 'remaining', 'totalQuantity', 'allocatedQuantity']);
export const labelKey = (key: string) => (key.endsWith('Id') || key === 'demand' ? key + 'Label' : key);
const required = ['date', 'sourceType', 'sourceId', 'warehouseId', 'lines', 'demand', 'quantity'];
export const mandatory = (key: string) => required.includes(key);
export const auditText = (value?: string | null) => value?.replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 ') || '—';

export function useAccess(kind: Kind) {
  const user = useUserStore();
  const fabric = kind === 'fabric';
  const meta = {
    resource: fabric ? 'noticeFabric' : 'noticeAccessory',
    permission: 'notice:' + kind + ':',
    title: fabric ? '面料领料通知单' : '辅料领料通知单',
    tableId: fabric ? TABLE_ID_CONST.BUSINESS.NOTICE_FABRIC : TABLE_ID_CONST.BUSINESS.NOTICE_ACCESSORY,
  } as const;
  const can = (op: string) => user.permissionsReady && user.hasPermission(meta.permission + 'query') && user.hasPermission(meta.permission + op);
  const reference = (permission: string, resource: string, ...keys: string[]) =>
    user.hasPermission(permission + ':query') && keys.every((key) => user.canViewField(resource, key));
  const source = (type?: Source) =>
    type === 'plan'
      ? reference('order:materialplan', 'materialPlan', 'orderNo') && reference('order:productionorder', 'productionOrder', 'orderNo', 'status')
      : type === 'process' || type === 'material'
      ? reference('cooperation:' + type, type === 'process' ? 'cooperationProcess' : 'cooperationMaterial', 'number', 'status')
      : false;
  const hasFields = (resource: string, ...fields: string[]) => fields.every((key) => user.canViewField(resource, key));
  const archive = fabric ? 'materialItem' : 'materialAccessory';
  const canChoose = (type?: Source) =>
    source(type) && (type !== 'plan' || (user.hasPermission('order:materialplan:transfer') && hasFields('productionOrder', 'adjustmentStatus')));
  const availableSources = () => (Object.keys(sources) as Source[]).filter(canChoose);
  const mayUseDemand = (type?: Source) =>
    canChoose(type) &&
    view('remaining') &&
    (type === 'plan'
      ? hasFields('materialPlan', 'lines') &&
        hasFields(
          'materialPlanLine',
          'sourceOrderNo',
          'itemId',
          'itemName',
          'accessoryFlag',
          'plannedQty',
          'issuedQty',
          'spec',
          'colorCode',
          'color',
          'unitName'
        ) &&
        hasFields('productionOrderBom', 'accessoryFlag', 'materialName', 'specName', 'colorNumber', 'unitName') &&
        hasFields(archive, 'specifications', 'colors', 'processUnitId')
      : hasFields(type === 'process' ? 'cooperationProcess' : 'cooperationMaterial', 'lines', 'lineType', 'quantity', 'materialId', 'spec'));
  const target = (type: Source) => (type === 'plan' ? 'supply:issue' : 'cooperation:' + kind + (type === 'process' ? 'pick' : 'issue'));
  function canViewTarget(type?: Source) {
    if (!type || !view('allocations') || !user.canViewField(meta.resource, 'targetId')) return false;
    const resource = type === 'plan' ? 'supplyIssue' : 'cooperation' + (fabric ? 'Fabric' : 'Accessory') + (type === 'process' ? 'pick' : 'issue');
    return reference(target(type), resource, 'number');
  }
  function view(key: string): boolean {
    if (!can('query') || !user.canViewField(meta.resource, key)) return false;
    if (lineColumns.includes(key) && !view('lines')) return false;
    if (['lotId', 'allocatedQuantity', 'targetId'].includes(key) && !view('allocations')) return false;
    switch (key) {
      case 'sourceId':
        return view('sourceType') && (Object.keys(sources) as Source[]).some(source);
      case 'warehouseId':
        return reference('basic:warehouse', 'basicWarehouse', 'code', 'name');
      case 'mpsId':
        return view('sourceId') && source('plan') && reference('mps:order', 'mpsOrder', 'number');
      case 'materialId':
        return fabric
          ? reference('material:item', 'materialItem', 'code', 'name')
          : reference('material:accessory', 'materialAccessory', 'code', 'name');
      case 'demand':
        return view('sourceId') && view('materialId');
      case 'spec':
      case 'color':
      case 'unit':
        return view('materialId');
      case 'remaining':
        return view('demand') && view('quantity');
      case 'allocatedQuantity':
      case 'totalQuantity':
        return view('quantity');
      case 'lotId':
        return (
          view('warehouseId') &&
          view('materialId') &&
          user.hasPermission('supply:inbound:inventory') &&
          hasFields('supplyInbound', 'warehouseId', 'materialId', 'batch')
        );
      case 'targetId':
        return (Object.keys(sources) as Source[]).some((type) => source(type) && canViewTarget(type));
      default:
        return true;
    }
  }
  function write(key: string, creating: boolean) {
    const row = lineKeys.some((k) => k === key);
    if (!view(key) || !can(creating ? 'add' : 'update') || !(row || key === 'lines' || headers.some((k) => k === key))) return false;
    const resource = meta.resource + (creating ? 'Create' : '');
    return user.canEditField(resource, key) && (!row || user.canEditField(resource, 'lines'));
  }
  const missing = () => [
    ...required.filter((key) => !write(key, true)),
    ...(!view('status') ? ['status'] : []),
    ...(!availableSources().some(mayUseDemand) ? ['remaining'] : []),
  ];
  const releasing = (op: Action) => ['release', 'void', 'delete', 'unapprove'].includes(op);
  function authorized(op: Action) {
    if (!can(op) || !['status', 'sourceId', 'warehouseId'].every(view)) return false;
    // 已失效的用量不能继续领用，但不能因此让仓库被永久预占。
    if (releasing(op)) return true;
    if (!view('demand') || !view('quantity')) return false;
    if (op === 'autoAllot') {
      // 无需授予配置页权限。公司开关、仓库和记录范围在服务端实时复核。
      const create = ['date', 'warehouseId', 'targetWarehouseId', 'lines', 'lotId', 'quantity'];
      if (
        !canChoose('plan') ||
        !['date', 'spec', 'color', 'unit'].every(view) ||
        !hasFields('basicWarehouse', 'isAutoAllot') ||
        !hasFields('supplyInbound', 'available') ||
        !user.hasPermission('stock:transfer:add') ||
        !reference('stock:transfer', 'stockTransfer', 'status', 'available', ...create) ||
        !create.every((key) => user.canEditField('stockTransferCreate', key))
      ) return false;
    }
    return (
      op === 'approve' ||
      (['lotId', 'allocatedQuantity'].every(view) &&
        hasFields('supplyInbound', 'quantity', 'spec', 'unit', 'color') &&
        hasFields(archive, 'purchaseUnitId', 'specifications', 'colors'))
    );
  }
  const hasSources = (row: Notice) =>
    !!row.sourceId && !!row.warehouseId && source(row.sourceType) && (!row.lines || (!!row.lines.length && row.lines.every((line) => !!line.demand)));
  function allowed(row: Notice | undefined, op: Action) {
    return (
      !!row?.id &&
      row.version != null &&
      !!row.status &&
      fromStatus[op].includes(row.status) &&
      (op !== 'autoAllot' || (row.sourceType === 'plan' && (!row.mpsId || view('mpsId')) && !row.allotNumbers?.length)) &&
      authorized(op) &&
      (releasing(op) ? !!row.warehouseId && !!row.sourceId && source(row.sourceType) : hasSources(row) && canChoose(row.sourceType)) &&
      (op !== 'transfer' || !row.mpsId ||
        (user.canViewField('supplyIssue', 'mpsId') && user.canEditField('supplyIssueCreate', 'mpsId'))) &&
      (op !== 'transfer' ||
        (!!row.sourceType && ['query', 'add', 'transfer'].every((action) => user.hasPermission(target(row.sourceType!) + ':' + action))))
    );
  }
  return { meta, can, view, write, missing, source, canChoose, mayUseDemand, availableSources, authorized, hasSources, allowed, canViewTarget };
}
