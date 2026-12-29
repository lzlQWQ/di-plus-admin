export const stages: Record<string, string> = { DRAFT: '装箱中', HELD: '已挂起', POSTED: '已过账', CANCELLED: '已撤销' };
export const seals: Record<string, string> = { OPEN: '待装', SEALED: '已封箱', CHECKED: '已稽查' };
export const sources = { sale: '销售出库', selfin: '自制入库', otherin: '其他入库（成品）' };
export const operations = {
  suspend: '挂起装箱',
  resume: '恢复装箱',
  stop: '停用单件码',
  start: '启用单件码',
  scan: '扫码装箱',
  unpack: '拆件',
  regroup: '拆箱重组',
  seal: '称重封箱',
  open: '开箱',
  inspect: '稽查复核',
  post: '扫码入库或发货过账',
  reverse: '冲销过账',
  cancel: '撤销计划',
} as const;
export const titles: Record<string, string> = {
  number: '计划单号',
  documentNumber: '来源单号',
  bundleCode: '外箱码',
  kind: '来源类别',
  quantity: '件数',
  capacity: '每箱上限',
  mark: '唛头',
  status: '状态',
  createTime: '创建时间',
  boxCode: '箱贴',
  boxStatus: '封箱状态',
  openCount: '开箱次数',
  weight: '毛重 (kg)',
  pieceCode: '单件码',
  sku: '货品规格',
  packed: '已装箱',
  stopped: '停用',
};
