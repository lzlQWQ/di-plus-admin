import { getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Values } from '/@/components/business/design/page-design';
import type { SampleTechnical } from '/@/api/business/order/sample-transfer';

export const configs = {
  quote: [
    '报价单',
    'date styleId customerId color size laborCost otherCost profitRate',
    'materialId spec quantity lossRate price',
    'date styleId materialId quantity price',
    '用料明细',
  ],
  order: [
    '样品订单',
    'date styleId customerId sampleType dueDate factoryId',
    'color size quantity',
    'date styleId customerId dueDate sampleType color size quantity',
    '款色与尺码',
  ],
  schedule: [
    '样板排期',
    'date sourceId repairReviewId',
    'orderLineId repairLineId teamName employeeId nodeId startDate endDate quantity',
    'date sourceId orderLineId employeeId nodeId startDate endDate quantity',
    '排期明细',
  ],
  review: [
    '样衣评审',
    'date sourceId employeeId result',
    'pieceCode part issue suggestion reviewImageId reviewImage2Id reviewImage3Id reviewImage4Id pointX pointY annotation',
    'date sourceId employeeId result part issue',
    '评审意见',
  ],
  loan: ['样衣借还', 'date sourceId employeeId dueDate', 'pieceCode color size quantity', 'date sourceId employeeId dueDate color size quantity', '借用明细'],
  progress: ['样板生产进度', 'date sourceId', 'orderLineId scheduleLineId nodeId employeeId quantity progress workCode', 'date sourceId nodeId employeeId quantity progress', '节点进度'],
  capacity: ['样衣产能登记', 'date sourceId', 'orderLineId scheduleLineId employeeId hours quantity workCode', 'date sourceId employeeId hours quantity', '工时与产量'],
  wage: ['样衣工工资', 'date employeeId', 'sourceId workLineId workName quantity price workCode', 'date employeeId workName quantity price', '计件明细'],
} as const;
export type Kind = keyof typeof configs;
export type Line = { id?: string; rowExtensions?: Values; [key: string]: unknown };
export type DocumentRow = Line & { version?: number; status?: string; lines?: Line[]; extensions?: Values; sampleTechnical?: SampleTechnical };
export type Option = { id: string; label: string };
export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', VOID: '已作废', RETURNED: '已归还' };
export const captions: Record<string, string> = {
  number: '单据编号',
  status: '状态',
  date: '业务日期',
  styleId: '款号',
  customerId: '客户',
  sampleType: '样品类型',
  dueDate: '交期',
  sourceId: '样品订单',
  employeeId: '员工',
  result: '评审结果',
  materialId: '面辅料',
  spec: '规格',
  quantity: '数量',
  price: '单价（元）',
  lineAmount: '金额（元）',
  color: '颜色',
  size: '尺码',
  nodeId: '节点',
  teamName: '派工组',
  taskCode: '任务条码',
  financeTime: '财审时间',
  factoryId: '样品加工厂',
  sentTime: '模拟送厂时间',
  revisionCount: '复议次数',
  closedTime: '关闭时间',
  startDate: '开始日期',
  endDate: '完成日期',
  progress: '进度（%）',
  part: '部位',
  issue: '评审问题',
  suggestion: '改进建议',
  reviewImageId: '评审图片',
  reviewImage2Id: '评审图片2',
  reviewImage3Id: '评审图片3',
  reviewImage4Id: '评审图片4',
  pointX: '横向位置（%）',
  pointY: '纵向位置（%）',
  annotation: '批注',
  orderLineId: '样单配码行',
  scheduleLineId: '排期任务行',
  repairReviewId: '返修评审',
  repairLineId: '返修明细',
  pieceCode: '逐件码',
  hours: '工时',
  workName: '工作内容',
  workLineId: '计件来源行',
  workCode: '计件工作号',
  laborCost: '工费（元）',
  otherCost: '其他费用（元）',
  profitRate: '利润率（%）',
  lossRate: '追加损耗率（%）',
  signedAt: '签名时间',
  signedName: '签名人',
  profitAmount: '利润额（元）',
  amount: '合计（元）',
  returnDate: '归还日期',
  remark: '备注',
  lineRemark: '明细备注',
  createTime: '创建时间',
  updateTime: '更新时间',
  lines: '明细',
};
export const numeric = new Set(['lossRate', 'profitAmount', 'exchangeRate', 'projectQty', 'quantity', 'price', 'laborCost', 'otherCost', 'profitRate', 'hours', 'progress', 'lineAmount', 'amount']);
export const isOption = (key: string) => (key.endsWith('Id') && !/^reviewImage[2-4]?Id$/.test(key)) || key === 'color' || key === 'size';
export const labelKey = (key: string) => key.replace(/Id$/, 'Name');
export function exportReview(id: string, version: number, allReviews = false) {
  const kind: Kind = 'review';
  return getDownload(`/admin/sample/${kind}/${id}/evidence-export`, allReviews ? { version, allReviews } : { version });
}
export function changes(row: Line, old: Line | undefined, keys: string[]) {
  const body: Line = {};
  for (const key of keys) {
    const value = String(row[key] ?? '').trim();
    if (value !== String(old?.[key] ?? '')) body[key] = value || null;
  }
  return body;
}
const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;
export function sampleApi(kind: Kind) {
  return {
    page: (params: object) => response<{ list: DocumentRow[]; total: number }>(getRequest(`/admin/sample/${kind}/page`, params)),
    history: (id: string) => response<{ occurTime: string; operation: string }[]>(getRequest(`/admin/sample/${kind}/${id}/history`)),
    detail: (id: string, forTransfer: boolean | 'price' = false) =>
      response<DocumentRow>(
        getRequest(`/admin/sample/${kind}/${id}`, forTransfer === 'price' ? { forPriceTransfer: true } : forTransfer ? { forTransfer } : undefined)
      ),
    options: (field: string, keyword?: string, parent?: string) =>
      response<Option[]>(getRequest(`/admin/sample/${kind}/options/${field}`, { keyword, parent })),
    save: (body: DocumentRow, config?: Parameters<typeof postRequest>[2]) =>
      response<string>(body.id ? putRequest(`/admin/sample/${kind}`, body, config) : postRequest(`/admin/sample/${kind}`, body, config)),
    transition: (op: string, { id, version }: DocumentRow) =>
      response<string>(postRequest(`/admin/sample/${kind}/transitions/${op}`, { id, version })),
  };
}
