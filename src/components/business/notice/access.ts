import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';
import type { Action, Kind, Notice, Source } from '/@/api/business/notice/notice-model';

export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', ALLOCATED: '已配库', TRANSFERRED: '已转领料', VOID: '已作废' };
export const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'processing', ALLOCATED: 'cyan', TRANSFERRED: 'success', VOID: 'default' };
export const sources: Record<Source, string> = {
  plan: '生产订单', process: '外协加工', material: '物料加工', stock: '库存物料', style: '款号 BOM',
};
export const independent = (type?: Source): type is 'stock' | 'style' => type === 'stock' || type === 'style';
export const actions: Record<Action, string> = {
  split: '拆批审核',
  undoSplit: '撤销拆批',
  autoIssue: '自动配库发料',
  forceOut: '申请强制出库',
  forceReview: '复核并转领料',
  undoForce: '撤回强制出库',
  countResidue: '余料转盘点',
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
  split: '扣减所选申请行数量，另开已审核通知作为出库计划。最后一批请直接审核原申请。',
  undoSplit: '作废当前批次，领料量并回原申请。原申请须为草稿且对应需求未改变。',
  autoIssue: '按本仓实时可用量配库并生成领料草稿。公司须启用此功能，领料审核和过账仍单独执行。',
  forceOut: '保留配库预占，交由另一人复核。待审期间禁止普通转单和释放。',
  forceReview: '复核强制出库原因并立即生成领料草稿，库存和审批要求保持不变。',
  undoForce: '撤回申请，原配库批次仍然保留。',
  countResidue: '已过账批次按填写的实盘余量生成盘点草稿，盘点过账前不调整库存。',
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
export const issueActions: Action[] = ['split', 'undoSplit', 'autoIssue', 'forceOut', 'forceReview', 'undoForce', 'countResidue'];
export const lotTags = ['dyeLot', 'caseCode', 'groupCode', 'rollCode', 'frameCode', 'scanCode'] as const;
export const fromStatus: Record<Action, string[]> = {
  split: ['DRAFT'],
  undoSplit: ['APPROVED'],
  autoIssue: ['APPROVED'],
  forceOut: ['ALLOCATED'],
  forceReview: ['ALLOCATED'],
  undoForce: ['ALLOCATED'],
  countResidue: ['TRANSFERRED'],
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
  issueImages: '出库图片',
  forceReason: '强制出库原因',
  dyeLot: '缸号',
  caseCode: '箱号',
  groupCode: '组号',
  rollCode: '卷匹号',
  frameCode: '分框号',
  scanCode: '批次条码',
  applicationId: '原申请单',
  countId: '余料盘点单',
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
    independent(type)
      ? reference('basic:warehouse', 'basicWarehouse', 'code', 'name') &&
        user.canViewField(meta.resource, 'warehouseId') &&
        reference('stock:otherout', 'stockOtherout', 'warehouseId', 'status') &&
        (type === 'stock' || reference('product:item', 'productItem', 'code', 'materials', 'designFlag', 'disabledFlag'))
      : type === 'plan'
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
    (independent(type)
      ? ['allocations', 'lotId', 'spec', 'color', 'unit'].every(view) &&
        hasFields('stockOtherout', 'lines', 'lotId', 'quantity', 'available', 'materialId', 'spec', 'color', 'unit') &&
        hasFields('supplyInbound', 'quantity', 'available', 'spec', 'unit', 'color') &&
        hasFields(archive, 'purchaseUnitId', 'specifications', 'colors')
      : type === 'plan'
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
  const target = (type: Source) => independent(type) ? 'stock:otherout'
    : type === 'plan' ? 'supply:issue' : 'cooperation:' + kind + (type === 'process' ? 'pick' : 'issue');
  const canCreateOutbound = () => {
    const fields = ['date', 'warehouseId', 'lines', 'lotId', 'quantity'];
    return user.hasPermission('stock:otherout:add') &&
      reference('stock:otherout', 'stockOtherout', 'status', ...fields) &&
      fields.every((key) => user.canEditField('stockOtheroutCreate', key));
  };
  // 通知可追溯两类下游，调拨号只由库存调拨及通知来源权限决定。
  const canViewAllot = () =>
    source('plan') &&
    view('sourceId') &&
    view('warehouseId') &&
    view('allocations') &&
    user.canViewField(meta.resource, 'targetId') &&
    reference('stock:transfer', 'stockTransfer', 'number', 'status', 'warehouseId', 'targetWarehouseId');
  function canViewTarget(type?: Source) {
    if (!type || !view('allocations') || !user.canViewField(meta.resource, 'targetId')) return false;
    if (independent(type)) return source(type) && reference('stock:otherout', 'stockOtherout', 'number');
    const resource = type === 'plan' ? 'supplyIssue' : 'cooperation' + (fabric ? 'Fabric' : 'Accessory') + (type === 'process' ? 'pick' : 'issue');
    return reference(target(type), resource, 'number');
  }
  function view(key: string): boolean {
    if (!can('query') || !user.canViewField(meta.resource, key)) return false;
    if (key === 'frameCode') return !fabric && view('lotId')
      && reference('stock:frame','stockFrame','frameCode','status','warehouseId','lines','lotId','materialId','barcode');
    if (lotTags.some((item) => item === key)) return view('lotId');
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
    if (lotTags.some((tag) => tag === key) || key === 'forceReason' || key === 'issueImages') {
      const permission = key === 'issueImages' ? (creating ? 'add' : 'update') : key === 'forceReason' ? (creating ? 'forceOut' : 'undoForce') : 'allocate';
      return view(key) && can(permission) && user.canEditField(meta.resource + (creating ? 'Create' : ''), key);
    }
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
    if (op === 'split') return can('approve') && view('applicationId') && ['quantity', 'lines'].every(key => write(key, false))
      && [...required, 'dueDate'].every(key => write(key, true));
    if (op === 'undoSplit') return can('unapprove') && can('void') && view('applicationId') && ['quantity','lines'].every(key => write(key, false));
    if (op === 'autoIssue' && (!can('allocate') || !can('transfer'))) return false;
    if (op === 'forceOut' && !write('forceReason', true)) return false;
    if (op === 'undoForce') return write('forceReason', false);
    if (op === 'forceReview' && (!view('forceReason') || !can('transfer'))) return false;
    if (op === 'countResidue' && (!view('countId') || !view('date') || !user.hasPermission('stock:count:add')
      || !reference('stock:count','stockCount','number','quantity','lotId','warehouseId','lines')
      || !['date','warehouseId','lines','lotId','quantity'].every(key => user.canEditField('stockCountCreate',key)))) return false;
    if (op === 'autoAllot') {
      // 无需授予配置页权限。公司开关、仓库和记录范围在服务端实时复核。
      const create = ['date', 'warehouseId', 'targetWarehouseId', 'lines', 'lotId', 'quantity'];
      if (
        !canChoose('plan') ||
        !['date', 'spec', 'color', 'unit'].every(view) ||
        !hasFields('basicWarehouse', 'isAutoAllot') ||
        !user.hasPermission('stock:transfer:add') ||
        !reference('stock:transfer', 'stockTransfer', 'status', 'available', ...create) ||
        !create.every((key) => user.canEditField('stockTransferCreate', key))
      ) return false;
    }
    return (
      op === 'approve' ||
      (['lotId', 'allocatedQuantity'].every(view) &&
        hasFields('supplyInbound', 'quantity', 'available', 'spec', 'unit', 'color') &&
        hasFields(archive, 'purchaseUnitId', 'specifications', 'colors'))
    );
  }
  const hasSources = (row: Notice) =>
    !!row.sourceId && !!row.warehouseId && source(row.sourceType) && (!row.lines || (!!row.lines.length && row.lines.every((line) => !!line.demand)));
  function allowed(row: Notice | undefined, op: Action) {
    if (row && independent(row.sourceType)) {
      if (!['approve', 'unapprove', 'allocate', 'release', 'transfer', 'void', 'delete'].includes(op)) return false;
      if (!releasing(op) && (!mayUseDemand(row.sourceType) || row.mpsId ||
        (row.sourceType === 'stock' && row.warehouseId !== row.sourceId))) return false;
    }
    if (row?.status === 'ALLOCATED' && row.forceReason && ['forceOut','release','transfer','void'].includes(op)) return false;
    if (['undoForce','forceReview'].includes(op) && !row?.forceReason) return false;
    if (op === 'undoSplit' && !row?.applicationId) return false;
    if (op === 'countResidue' && (row?.countId || !canViewTarget(row?.sourceType) || !row?.allocations?.length)) return false;
    if (op === 'split' && (row?.allotNumbers?.length || (row?.mpsId && !write('mpsId', true)))) return false;
    if (row?.applicationId && ['unapprove','delete'].includes(op)) return false;
    const transfer = ['transfer', 'forceReview', 'autoIssue'].includes(op);
    return (
      !!row?.id &&
      row.version != null &&
      !!row.status &&
      fromStatus[op].includes(row.status) &&
      (op !== 'autoAllot' || (row.sourceType === 'plan' && (!row.mpsId || view('mpsId')) && !row.allotNumbers?.length)) &&
      authorized(op) &&
      (releasing(op) ? !!row.warehouseId && !!row.sourceId && source(row.sourceType) : hasSources(row) && canChoose(row.sourceType)) &&
      (!transfer || !row.mpsId ||
        (user.canViewField('supplyIssue', 'mpsId') && user.canEditField('supplyIssueCreate', 'mpsId'))) &&
      (!transfer || (independent(row.sourceType)
        ? canCreateOutbound()
        : !!row.sourceType && ['query', 'add', 'transfer'].every((action) => user.hasPermission(target(row.sourceType!) + ':' + action))))
    );
  }
  return { meta, can, view, write, missing, source, canChoose, mayUseDemand, availableSources, authorized, hasSources, allowed, canViewTarget, canViewAllot };
}
