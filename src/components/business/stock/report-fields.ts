import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import type { ReportKind, ReportFilters, StockRow, StockEvent } from '/@/api/business/stock/stock-report-api';

const tables = TABLE_ID_CONST.BUSINESS;
export const reportConfig = {
  finished: { title: '成品库存台账', resource: 'stockFinished', tableId: tables.STOCK_FINISHED, warehouse: 'stockFinishedWarehouse' },
  summary: { title: '库存汇总', resource: 'stockSummary', tableId: tables.STOCK_SUMMARY, warehouse: 'stockSummaryWarehouse' },
  report: { title: '收发存报表', resource: 'stockReport', tableId: tables.STOCK_REPORT, warehouse: 'stockReportWarehouse' },
  warning: { title: '库存预警', resource: 'stockWarning', tableId: tables.STOCK_WARNING, warehouse: 'stockWarningWarehouse' },
} as const;

export const titles = {
  warehouseName: '仓库',
  category: '类别',
  itemCode: '商品编码',
  itemName: '商品名称',
  unit: '单位',
  po: 'PO',
  color: '颜色',
  size: '尺码',
  spec: '规格',
  binName: '货位',
  batch: '批号 / 条码',
  balance: '实存',
  reserved: '占用',
  available: '可用',
  opening: '期初',
  inbound: '入库',
  outbound: '出库',
  closing: '期末',
  lowerQuantity: '库存下限',
  upperQuantity: '库存上限',
  warningStatus: '预警状态',
  eventTime: '过账时间',
  actionName: '业务动作',
  delta: '变动数量',
  runningBalance: '变动后实存',
  lastInboundTime: '最后入库时间',
  lastOutboundTime: '最后出库时间',
  ageDays: '库龄（天）',
} satisfies Record<Exclude<keyof StockRow | keyof StockEvent, 'id'>, string>;

export type ReportField = keyof typeof titles;
export type ReportLevel = 'main' | 'lots' | 'events';
export type Visible = (field: ReportField) => boolean;

const quantity = ['balance', 'reserved', 'available'] as const;
const movement = ['opening', 'inbound', 'outbound', 'closing'] as const;
const threshold = ['lowerQuantity', 'upperQuantity'] as const;
const variant = ['po', 'color', 'size', 'spec'] as const;
const identity = ['warehouseName', 'itemCode', 'itemName'] as const;
const age = ['ageDays', 'lastInboundTime', 'lastOutboundTime'] as const;
const numeric = new Set<string>([...quantity, ...movement, ...threshold, 'delta', 'runningBalance', 'ageDays']);
const widths: Partial<Record<ReportField, number>> = {
  itemName: 190,
  itemCode: 166,
  warehouseName: 158,
  batch: 196,
  binName: 138,
  unit: 96,
  category: 98,
  color: 112,
  size: 98,
  ageDays: 118,
  eventTime: 196,
  actionName: 174,
  lastInboundTime: 188,
  lastOutboundTime: 188,
};

/** 汇总和批次的字段集不同。预警按商品对比上下限，不能给各批次分别套用整仓阈值。 */
export function reportFields(kind: ReportKind, level: ReportLevel): ReportField[] {
  if (level === 'events') return ['eventTime', 'actionName', 'delta', 'runningBalance'];
  if (kind === 'warning' && level === 'main') {
    return ['warningStatus', ...identity, 'available', ...threshold, 'unit', 'balance', 'reserved', 'category'];
  }
  const lots = level === 'lots' || kind === 'finished';
  const fields: ReportField[] = lots ? ['batch', 'binName'] : [];
  if (level === 'main') fields.push(...identity);
  if (level === 'main' || kind === 'warning') fields.push(...variant);
  fields.push(...(kind === 'report' ? movement : quantity), 'unit');
  if (level === 'main' && kind !== 'finished') fields.push('category');
  if (lots && (kind === 'summary' || kind === 'finished')) fields.push(...age);
  return fields;
}

export function columnsFor(kind: ReportKind, level: ReportLevel, view: Visible) {
  return reportFields(kind, level)
    .filter(view)
    .map((field) => ({
      title: titles[field],
      dataIndex: field,
      width: widths[field] ?? 136,
      align: numeric.has(field) ? 'right' : 'left',
      ellipsis: true,
      // 聚合后服务端分页，禁止表头只对当前页做过滤或排序。
      headerQuery: 'resize' as const,
    }));
}

export function keywordFields(kind: ReportKind, view: Visible) {
  const keys: ReportField[] = ['itemCode', 'itemName'];
  if (kind !== 'warning') keys.push('batch', 'po');
  return keys.filter(view);
}

export function filterConditions(kind: ReportKind, input: ReportFilters, view: Visible): ReportFilters {
  const params: ReportFilters = {};
  if (input.warehouseId && view('warehouseName')) params.warehouseId = input.warehouseId;
  if (input.keyword?.trim() && keywordFields(kind, view).length) params.keyword = input.keyword.trim();
  if (input.category && kind !== 'finished' && view('category')) params.category = input.category;
  if (kind === 'warning') {
    // 无预警状态权时不能通过“仅预警”隐式推断状态。
    if (!view('warningStatus')) params.warningStatus = '全部';
    else if (input.warningStatus) params.warningStatus = input.warningStatus;
    return params;
  }
  for (const key of variant) {
    if (input[key]?.trim() && view(key)) params[key] = input[key].trim();
  }
  if (input.hideZero && view(kind === 'report' ? 'closing' : 'balance')) params.hideZero = true;
  if (kind === 'report' && input.dateStart && input.dateEnd && view('eventTime')) {
    params.dateStart = input.dateStart;
    params.dateEnd = input.dateEnd;
  }
  return params;
}
