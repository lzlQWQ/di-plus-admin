export const resource = 'stockTransport';
export const kinds = { BOOKING: '预约申请', INBOUND: '预约入库', DISPATCH: '派工申请', CABINET: '预装柜', AIR: '空运', PLAN: '发货计划' };
export const states = {
  DRAFT: '草稿',
  SUBMITTED: '已提交',
  APPROVED: '已审核',
  ASSIGNED: '已派工',
  CONVERTED: '已转入库',
  FINISHED: '已完结',
  VOID: '已作废',
};
export const sources = {
  LOT: '库存批次',
  PROGRESS: '生产报工',
  SALE: '成品销售出库',
  PACKING: '装箱计划',
  FABRIC: '面料送货',
  ACCESSORY: '辅料送货',
  PURCHASE: '采购明细',
  ALLOCATE: '配货单',
};
export const allowedSources: Record<keyof typeof kinds, (keyof typeof sources)[]> = {
  BOOKING: ['LOT'],
  INBOUND: ['PROGRESS'],
  DISPATCH: [],
  CABINET: ['SALE', 'PACKING', 'FABRIC', 'ACCESSORY'],
  AIR: ['PURCHASE'],
  PLAN: ['ALLOCATE'],
};
export const actions = {
  submit: '提交',
  withdraw: '撤回',
  approve: '审核',
  unapprove: '撤审',
  dispatch: '派工',
  recall: '撤销派工',
  finish: '完结',
  reopen: '撤销完结',
  convert: '转成品入库单',
  cancelConversion: '撤销转入库',
  void: '作废',
};
export const names: Record<string, string> = {
  kind: '任务类型',
  number: '调运单号',
  status: '状态',
  date: '计划日期',
  warehouseId: '仓库',
  destination: '作业地点或目的地',
  reference: '预约号、柜号或航班',
  crew: '作业班次与设备',
  fileId: '空运附件',
  remark: '作业说明',
  stockDocumentId: '已转入库单',
  lines: '装运货品',
  sourceType: '来源类型',
  sourceId: '来源单据或批次',
  quantity: '本次数量',
  capacity: '整箱件数',
  boxes: '预计箱数',
  lineRemark: '明细备注',
  createTime: '创建时间',
  updateTime: '更新时间',
};
export function availableActions(kind?: keyof typeof kinds, status?: keyof typeof states): (keyof typeof actions)[] {
  if (!kind) return [];
  switch (status) {
    case 'DRAFT':
      return ['submit', 'void'];
    case 'SUBMITTED':
      return ['approve', 'withdraw'];
    case 'APPROVED':
      return [kind === 'INBOUND' ? 'convert' : kind === 'DISPATCH' ? 'dispatch' : 'finish', 'unapprove'];
    case 'ASSIGNED':
      return kind === 'DISPATCH' ? ['finish', 'recall'] : [];
    case 'CONVERTED':
      return kind === 'INBOUND' ? ['cancelConversion'] : [];
    case 'FINISHED':
      return kind === 'INBOUND' ? [] : ['reopen'];
    default:
      return [];
  }
}
