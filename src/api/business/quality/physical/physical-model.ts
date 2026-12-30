import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import { displayDecimal } from '/@/lib/decimal';

export const resource = 'qualityPhysical';

// 来源的查看权与新增填写权分别核对。状态只要求可见，编辑既有报告不依赖新增权限。
export function canCreatePhysical(user: {
  permissionsReady: boolean;
  hasPermission(key: string): boolean;
  canViewField(resourceCode: string, fieldCode: string): boolean;
  canEditField(resourceCode: string, fieldCode: string): boolean;
}) {
  return (
    user.permissionsReady &&
    user.hasPermission('quality:physical:query') &&
    user.hasPermission('quality:physical:add') &&
    user.canViewField(resource, 'status') &&
    ['sourceType', 'sourceId'].every((key) => user.canViewField(resource, key) && user.canEditField(resource + 'Create', key))
  );
}

export const sources = {
  FabricPurchase: '面料采购明细',
  AccessoryPurchase: '辅料采购明细',
  FabricDelivery: '面料送货',
  AccessoryDelivery: '辅料送货',
  FabricQuality: '面料检验',
  AccessoryQuality: '辅料检验',
  Inbound: '采购入库',
  MpsLine: '成品制单配码',
  OrderColor: '生产订单色行',
};
export const states = {
  WAIT: '待转',
  RETURNED: '已退回',
  CLOSED: '已关闭',
  DRAFT: '待检测',
  SUBMITTED: '已提交',
  APPROVED: '已审核',
  VOID: '已作废',
};
export const actions = {
  generate: '转物测',
  close: '关闭待转',
  reopen: '反关闭',
  reject: '退回待转',
  restore: '撤销退回',
  submit: '提交',
  withdraw: '撤交',
  approve: '审核',
  unapprove: '反审',
  count: '预缩盘点',
  cancelCount: '解除盘点',
  void: '作废',
};
export type Source = keyof typeof sources;
export type State = keyof typeof states;
export type Operation = keyof typeof actions;
export const moves: Record<State, Operation[]> = {
  WAIT: ['generate', 'reject', 'close', 'void'],
  CLOSED: ['reopen', 'void'],
  RETURNED: ['restore', 'void'],
  DRAFT: ['submit', 'approve', 'void'],
  SUBMITTED: ['withdraw', 'approve'],
  APPROVED: ['unapprove', 'count', 'cancelCount'],
  VOID: [],
};
export interface Query extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  sourceType?: Source;
  sourceId?: Id;
  keyword?: string;
  status?: State;
  extensionFilter?: string;
}
export interface Candidate {
  readonly sourceDocumentId?: Id;
  sourceId: Id;
  sourceVersion: number;
  sourceNumber: string;
}
export interface TestLine {
  rowKey?: Id;
  id?: Id;
  localKey?: string;
  testName?: string;
  lowerLimit?: string | null;
  upperLimit?: string | null;
  measured?: string | null;
  reportImages?: UploadPreviewFile[];
  passed?: boolean;
  rowExtensions?: Values;
}
export interface Physical {
  readonly sourceDocumentId?: Id;
  id: Id;
  version: number;
  number?: string;
  sourceType: Source;
  sourceId: Id;
  sourceNumber: string;
  status?: State;
  remark?: string;
  tests?: TestLine[];
  passed?: boolean;
  countId?: Id;
  countNumber?: string;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Values;
}
export interface Action {
  id: Id;
  version: number;
  barcode?: string;
  actualQty?: string;
}
/** 同单归属由服务端从配码行查证，不拆分来源摘要推测单号。 */
export function orderColorPrintIssue(rows: readonly Physical[], view: (key: string) => boolean) {
  if (rows.length < 2) return '';
  if (rows.length > 50) return '每次最多合并打印 50 份报告，请分批选择。';
  if (!['sourceType', 'sourceId', 'status', 'tests', 'testName'].every(view)) return '合并打印需要查看送检来源、状态、检测明细和项目名称。';
  if (rows.some((row) => row.sourceType !== 'OrderColor')) return '合并打印仅支持同一张生产订单的色行报告，请取消其他来源。';
  if (rows.some((row) => !row.status || !['DRAFT', 'SUBMITTED', 'APPROVED'].includes(row.status))) {
    return '请选择已有检测项目的待检测、已提交或已审核报告。';
  }
  if (new Set(rows.map((row) => row.sourceId)).size !== rows.length) return '同一生产订单色行只能选择一份报告。';
  return '';
}

/** 必须逐份匹配勾选顺序、报告版本和色行。结果不完整时不允许打印其他报告。 */
export function sameColorReports(selected: readonly Physical[], reports: readonly Physical[]) {
  return selected.length === reports.length && selected.every((row, index) => {
    const other = reports[index];
    return row.id === other?.id && row.version === other.version && row.sourceId === other.sourceId &&
      other.sourceType === 'OrderColor' && row.status === other.status;
  });
}

/** 仅排版已经复核的静态文本列。每份保留来源、状态和独立判定，附件及内部主键不进入打印文档。 */
export function orderColorPaper(reports: readonly Physical[], view: (key: string) => boolean) {
  if (reports.length < 2 || orderColorPrintIssue(reports, view)) return;
  if (reports.some((row) => !row.sourceNumber || !row.tests?.length || row.tests.some((test) => !test.testName))) return;
  const visibleResult = ['lowerLimit', 'upperLimit', 'measured', 'passed'].every(view);
  const result = (passed?: boolean) => passed == null ? '—' : passed ? '合格' : '不合格';
  return {
    title: '生产订单多色理化报告',
    header: [{ name: '报告份数', value: String(reports.length) }],
    groups: reports.map((row, index) => ({
      title: `${index + 1}. ${row.sourceNumber}`,
      rows: [
        [
          ...(view('number') && row.number ? [{ name: '理化单号', value: row.number }] : []),
          { name: '版本', value: String(row.version) },
          { name: '状态', value: states[row.status!] },
          ...(visibleResult ? [{ name: '报告判定', value: result(row.passed) }] : []),
          ...(view('remark') && row.remark ? [{ name: '送检说明', value: row.remark }] : []),
        ],
        ...row.tests!.map((test) => [
          { name: '检测项目', value: test.testName! },
          ...(view('lowerLimit') ? [{ name: '下限', value: displayDecimal(test.lowerLimit) }] : []),
          ...(view('upperLimit') ? [{ name: '上限', value: displayDecimal(test.upperLimit) }] : []),
          ...(view('measured') ? [{ name: '实测', value: displayDecimal(test.measured) }] : []),
          ...(visibleResult ? [{ name: '判定', value: result(test.passed) }] : []),
        ]),
      ],
    })),
  };
}

export function allowedMoves(row?: Physical) {
  if (!row?.status) return [];
  return moves[row.status].filter((key) => {
    if (key === 'count') return row.sourceType === 'Inbound' && !row.countId;
    if (key === 'cancelCount') return !!row.countId;
    return key !== 'unapprove' || !row.countId;
  });
}
export const values = ['testName', 'lowerLimit', 'upperLimit', 'measured'] as const;
export function patchLine(row: TestLine, old: TestLine | undefined, write: (key: string, isNew: boolean) => boolean) {
  const patch: Record<string, unknown> = row.rowKey ? { rowKey: row.rowKey } : {};
  for (const key of values) {
    const next = row[key]?.trim() ?? '';
    if (write(key, !row.rowKey) && next !== (old?.[key]?.trim() ?? '')) patch[key] = next;
  }
  if (write('reportImages', !row.rowKey)) {
    const ids = (row.reportImages ?? []).map((file) => file.id);
    if (ids.join(',') !== (old?.reportImages ?? []).map((file) => file.id).join(',')) patch.reportImages = ids;
  }
  return patch;
}
