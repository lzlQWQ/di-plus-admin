import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import type { ReportKind, ReportFilters, StockLinks, StockRow, StockEvent, StockVariant, Category } from '/@/api/business/stock/stock-report-api';

const tables = TABLE_ID_CONST.BUSINESS;
export const reportConfig = {
  tool: { title: '工具库存台账', resource: 'stockTool', tableId: tables.STOCK_TOOL, warehouse: 'stockToolWarehouse' },
  consume: { title: '易耗品库存台账', resource: 'stockConsume', tableId: tables.STOCK_CONSUME, warehouse: 'stockConsumeWarehouse' },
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
  brandName: '品牌',
  subItemCode: '子款号',
  subItemName: '子款名',
  unit: '单位',
  mpsNo: '制单号',
  po: 'PO',
  color: '颜色',
  size: '尺码',
  spec: '规格',
  materialBarcode: '物料规格条码',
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
} satisfies Record<Exclude<keyof StockRow | keyof StockEvent, 'id' | 'skuId' | 'movementSource' | keyof StockLinks>, string>;

export type ReportField = keyof typeof titles;
export type ReportLevel = 'main' | 'lots' | 'events';
export type Visible = (field: ReportField) => boolean;

const quantity = ['balance', 'reserved', 'available'] as const;
const movement = ['opening', 'inbound', 'outbound', 'closing'] as const;
const threshold = ['lowerQuantity', 'upperQuantity'] as const;
const variant = ['po', 'color', 'size', 'spec'] as const;
export const skuFields = ['brandName', 'subItemCode', 'subItemName'] as const satisfies readonly (keyof StockVariant)[];
export const isSkuField = (key: string): key is keyof StockVariant => skuFields.some((field) => field === key);
const identity = ['warehouseName', 'itemCode', 'itemName'] as const;
const age = ['ageDays', 'lastInboundTime', 'lastOutboundTime'] as const;
const numeric = new Set<string>([...quantity, ...movement, ...threshold, 'delta', 'runningBalance', 'ageDays']);
const widths: Partial<Record<ReportField, number>> = {
  itemName: 190,
  itemCode: 166,
  warehouseName: 158,
  batch: 196,
  mpsNo: 190,
  binName: 138,
  unit: 96,
  category: 98,
  color: 112,
  materialBarcode: 180,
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
  if (kind === 'tool' || kind === 'consume') {
    return level === 'lots' ? ['batch', 'binName', ...quantity, 'unit', ...age] : [...identity, 'color', 'spec', ...quantity, 'unit'];
  }
  if (kind === 'warning' && level === 'main') {
    return ['warningStatus', ...identity, 'materialBarcode', 'color', 'spec', 'available', ...threshold, 'unit', 'balance', 'reserved', 'category'];
  }
  // 成品台账先核对批号、仓库、商品和现存量。已保存的个人顺序、列宽仍由表格设置合并。
  if (kind === 'finished' && level === 'main') {
    return ['batch', ...identity, ...quantity, 'unit', 'binName', 'mpsNo', ...skuFields, ...variant, ...age];
  }
  const lots = level === 'lots' || kind === 'finished';
  const fields: ReportField[] = lots ? ['batch', 'binName'] : [];
  if (level === 'main') fields.push(...identity);
  if (kind === 'finished') fields.push('mpsNo');
  fields.push(...skuFields);
  if (level === 'main' || kind === 'warning') fields.push(...variant);
  fields.push(...(kind === 'report' ? movement : quantity), 'unit');
  if (level === 'main' && kind !== 'finished') fields.push('category');
  if (lots && (kind === 'summary' || kind === 'finished')) fields.push(...age);
  return fields;
}

/** 原单仅作专账动作的补充文字。授权和原行匹配由服务端完成，不接受其他台账或无批次权限的残留值。 */
export function movementLabel(kind: ReportKind, level: ReportLevel, view: Visible, row: StockEvent) {
  if (level !== 'events' || (kind !== 'tool' && kind !== 'consume') || !row.actionName || row.delta == null) return;
  if (typeof row.movementSource !== 'string' || !row.movementSource.trim()) return;
  const keys = ['warehouseName', 'itemCode', 'itemName', 'batch', 'actionName', 'delta'] as const;
  if (keys.every(view)) return row.movementSource.trim();
}

export function columnsFor(kind: ReportKind, level: ReportLevel, view: Visible) {
  return reportFields(kind, level)
    .filter(view)
    .map((field) => ({
      title: titles[field],
      dataIndex: field,
      width: widths[field] ?? (kind === 'finished' && level === 'main' && quantity.some(key => key === field) ? 116 : 136),
      align: numeric.has(field) ? 'right' : 'left',
      ellipsis: true,
      // 主表和批次按授权后的完整结果查排，原始流水保持过账顺序。
      headerQuery: level === 'events' ? ('resize' as const) : true,
    }));
}

export function variantFields(kind: ReportKind, view: Visible, category?: Category) {
  if (kind === 'warning') return variant.filter((key) => (key === 'color' || (key === 'spec' && category !== '成品')) && view(key));
  return [...variant, ...skuFields].filter((key) => (!isSkuField(key) || !category || category === '成品') && view(key));
}

export function keywordFields(kind: ReportKind, view: Visible, category?: Category) {
  const keys: ReportField[] = ['itemCode', 'itemName'];
  if (kind !== 'warning') keys.push('batch', 'po');
  if (kind === 'finished') keys.push('mpsNo');
  if (kind !== 'warning' && (!category || category === '成品')) keys.push(...skuFields);
  return keys.filter(view);
}

export function keywordPrompt(names: string[]) {
  const label = names.join(' / ');
  return { label, placeholder: names.length > 4 ? names.slice(0, 4).join(' / ') + ' 等' : label };
}

export function filterConditions(kind: ReportKind, input: ReportFilters, view: Visible): ReportFilters {
  const params: ReportFilters = {};
  if (input.warehouseId && view('warehouseName')) params.warehouseId = input.warehouseId;
  if (input.category && kind !== 'finished' && view('category')) params.category = input.category;
  if (input.keyword?.trim() && keywordFields(kind, view, params.category).length) params.keyword = input.keyword.trim();
  for (const key of variantFields(kind, view, params.category)) {
    if (input[key]?.trim()) params[key] = input[key].trim();
  }
  if (kind === 'warning') {
    // 无预警状态权时不能通过“仅预警”隐式推断状态。
    if (!view('warningStatus')) params.warningStatus = '全部';
    else if (input.warningStatus) params.warningStatus = input.warningStatus;
    return params;
  }
  if (input.hideZero && view(kind === 'report' ? 'closing' : 'balance')) params.hideZero = true;
  if (kind === 'report' && input.dateStart && input.dateEnd && view('eventTime')) {
    params.dateStart = input.dateStart;
    params.dateEnd = input.dateEnd;
    if (input.endTime) params.endTime = input.endTime;
  }
  return params;
}
