import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export const resource = 'financeImportBill';
export const lineResource = 'financeImportBillLine';
export const packResource = 'financeImportBillPacking';
export const statuses = ['草稿', '已审核', '已作废'] as const;
export const titles = { approve: '审核', unapprove: '反审', void: '作废', charge: '转进口费用' } as const;
export type Action = Exclude<keyof typeof titles, 'charge'>;
export interface Review { id: Id; version: number }
export interface Charge extends Review { feeId: Id; feeAmount: string; extensions?: Values }
export interface BillQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  number?: string;
  voyage?: string;
  status?: string;
  extensionFilter?: string;
}
export interface Source {
  sourceId: Id;
  sourceVersion: number;
  sourceNumber: string;
  sourceBatch: string;
  sourceQty: string;
}
export interface Packing {
  containerNo?: string;
  blNo?: string;
  boxQty?: number;
  volume?: string;
  grossWeight?: string;
  netWeight?: string;
}
export interface Line extends Source {
  customsCode?: string;
  customsName?: string;
  reportUnit?: string;
  declareQty?: string;
  declareCurrency?: string;
  declarePrice?: string;
  declareAmount?: string;
  packing?: Packing[];
}
export interface Bill extends Review {
  number?: string;
  status?: string;
  billDate?: string;
  voyage?: string;
  departurePortId?: Id;
  departurePortName?: string;
  arrivalPortId?: Id;
  arrivalPortName?: string;
  etd?: string;
  eta?: string;
  customsNumber?: string;
  declarationDate?: string;
  remark?: string;
  lines?: Line[];
  fees?: { id: Id; number: string; status: string }[];
  approvedTime?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Values;
}
export const labels: Record<string, string> = {
  number: '进口单号',
  status: '状态',
  billDate: '填单日期',
  voyage: '船名航次或航班',
  departurePortId: '起运港',
  arrivalPortId: '到达港',
  etd: '预计离港',
  eta: '预计抵港',
  customsNumber: '报关单号',
  declarationDate: '报关日期',
  remark: '备注',
  lines: '进口明细',
  fees: '关联进口费用',
  approvedTime: '审核时间',
  createTime: '创建时间',
  updateTime: '更新时间',
};
export const lineLabels: Record<string, string> = {
  sourceId: '采购入库来源',
  sourceNumber: '入库单号',
  sourceBatch: '入库批次',
  sourceQty: '入库数量',
  customsCode: '海关编码',
  customsName: '报关品名',
  reportUnit: '申报单位',
  declareQty: '申报数量',
  declareCurrency: '申报币种',
  declarePrice: '申报价',
  declareAmount: '申报金额',
  packing: '装箱明细',
};
export const packLabels: Record<string, string> = {
  containerNo: '集装箱号',
  blNo: '提单号',
  boxQty: '箱数',
  volume: '体积（立方米）',
  grossWeight: '毛重（千克）',
  netWeight: '净重（千克）',
};
export const editableHead = ['billDate', 'voyage', 'departurePortId', 'arrivalPortId', 'etd', 'eta', 'customsNumber', 'declarationDate', 'remark'] as const;
export const lineInputs = ['customsCode', 'customsName', 'reportUnit', 'declareQty', 'declareCurrency', 'declarePrice'] as const;
export const packInputs = ['containerNo', 'blNo', 'boxQty', 'volume', 'grossWeight', 'netWeight'] as const;
type LinePatch = Pick<Line, 'sourceId' | 'sourceVersion' | 'packing' | typeof lineInputs[number]>;
export type BillPatch = Partial<Review> & Partial<Record<typeof editableHead[number], string | null>> & { lines?: LinePatch[]; extensions?: Values };
export type Access = {
  permissionsReady: boolean;
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
};

export function access(user: Access, saved?: Bill) {
  const permit = (key: string) => user.permissionsReady && user.hasPermission(key);
  const can = (action: string) => permit('finance:importbill:query') && permit('finance:importbill:' + action);
  const see = (catalog: string, ...keys: string[]) => user.permissionsReady && keys.every((key) => user.canViewField(catalog, key));
  const change = (catalog: string, key: string) => see(catalog, key) && user.canEditField(saved ? catalog : catalog + 'Create', key);
  const source = can('source') && see(resource, 'lines') && see(lineResource, 'sourceId', 'sourceNumber', 'sourceBatch', 'sourceQty')
    && ['supply:inbound:query', 'supply:inbound:inventory', 'basic:warehouse:query'].every(permit)
    && see('basicWarehouse', 'code', 'name') && see('supplyInbound', 'number', 'status', 'quantity', 'batch', 'warehouseId', 'materialId');
  const trade = permit('basic:trade:query') && see('basicTrade', 'tradeKind', 'name', 'price', 'unit');
  const process = source && trade && see(resource, 'status', 'departurePortId', 'arrivalPortId') && (!saved || !!saved.lines?.length);
  const edit = process && (saved ? saved.status === '草稿' && can('update') : can('add'));
  const write = (key: string) => edit && change(resource, key);
  const replace = write('lines') && ['sourceId', ...lineInputs, 'packing'].every((key) => change(lineResource, key))
    && packInputs.every((key) => change(packResource, key)) && (!saved || !!saved.lines?.every((row) => Array.isArray(row.packing)));
  const create = !saved && replace && ['billDate', 'voyage', 'departurePortId', 'arrivalPortId'].every(write);
  const showFees = can('query') && see(resource, 'fees') && permit('finance:tradefee:query') && see('financeTradeFee', 'kind', 'number', 'status');
  const target = (key: string) => see('financeTradeFee', key) && user.canEditField('financeTradeFeeCreate', key);
  const canCharge = showFees && see(resource, 'number') && permit('finance:tradefee:add') && permit('finance:tradefee:source')
    && ['kind', 'feeId', 'sourceId', 'feeAmount'].every(target) && see('financeTradeFee', 'sourceNumber', 'quantity', 'goods', 'feeName')
    && ((saved?.lines?.length ?? 0) <= 1 || (see(resource, 'voyage') && see(lineResource, 'packing') && see(packResource, 'volume')
      && ['voyage', 'departurePortId', 'arrivalPortId', 'volume'].every(target)
      && see('financeTradeFee', 'allocationNumber', 'totalVolume', 'allocationTotal')));
  const approve = see(resource, 'number', 'billDate', 'voyage') && see(lineResource, ...lineInputs, 'declareAmount', 'packing')
    && (!saved?.lines?.some((row) => row.packing?.length) || see(packResource, ...packInputs));
  const operations: (keyof typeof titles)[] = [];
  if (process && saved?.status === '草稿') {
    if (can('approve') && approve) operations.push('approve');
    if (can('void')) operations.push('void');
  }
  if (process && saved?.status === '已审核') {
    if (can('charge') && canCharge) operations.push('charge');
    if (can('unapprove')) operations.push('unapprove');
  }
  return { see, can, trade, source, create, edit, write, replace, showFees, operations };
}

const Exact = Decimal.clone({ precision: 44 });
const validId = (id: unknown): id is Id => typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n;
const decimal = (value?: string, positive = false, scale = 6) =>
  typeof value === 'string' && /^\d{1,12}(?:\.\d+)?$/.test(value) && (value.split('.')[1]?.length ?? 0) <= scale && (!positive || new Exact(value).gt(0));
export function declareAmount(row: Line) {
  return decimal(row.declareQty, true) && decimal(row.declarePrice)
    ? new Exact(row.declareQty!).times(row.declarePrice!).toFixed(2, Decimal.ROUND_HALF_UP) : undefined;
}
export function totalVolume(row: Line) {
  if (!row.packing?.length || !row.packing.every((item) => decimal(item.volume, true))) return;
  return row.packing.reduce((sum, item) => sum.plus(item.volume!), new Exact(0)).toFixed();
}
export function chargeIssue(bill: Bill, feeId?: string, feeAmount?: string) {
  if (!validId(feeId) || !decimal(feeAmount, true, 2)) return '请选择进口费用项目并填写正数金额，最多两位小数';
  if (!bill.lines?.length) return '请核对入库批次与查看权限';
  if (bill.lines.length > 1 && bill.lines.some((row) => !decimal(totalVolume(row), true))) {
    return '多批转费用时，每批均需填写装箱体积，体积合计整数最多十二位';
  }
  return '';
}

/** 原始版本和键按字符串、整数分别核对，不能把费用主键当作进口单的保存回执。 */
export function validReceipt(id: unknown, previous?: Bill): id is Id {
  return validId(id) && (!previous || previous.id === id);
}
export function refreshed(row: Bill | undefined, id: Id, previous?: number) {
  return !!row && validReceipt(row.id) && row.id === id && Number.isSafeInteger(row.version) && row.version >= 0
    && (previous == null || row.version > previous) && statuses.some((status) => status === row.status);
}
export function cloneBill(row: Bill): Partial<Bill> {
  return { ...row, lines: row.lines?.map((line) => ({ ...line, packing: line.packing?.map((box) => ({ ...box })) })) };
}

/** 提交前再按原单与当前权限裁剪，禁止把来源标签、原数量、申报金额、审核状态或关联费用回写。 */
export function linePatch(row: Line): LinePatch {
  return {
    sourceId: row.sourceId,
    sourceVersion: row.sourceVersion,
    customsCode: row.customsCode?.trim(),
    customsName: row.customsName?.trim(),
    reportUnit: row.reportUnit?.trim(),
    declareQty: row.declareQty,
    declareCurrency: row.declareCurrency?.trim().toUpperCase(),
    declarePrice: row.declarePrice,
    packing: row.packing?.map((box) => ({
      containerNo: box.containerNo?.trim(), blNo: box.blNo?.trim() || undefined,
      boxQty: box.boxQty, volume: box.volume, grossWeight: box.grossWeight || undefined, netWeight: box.netWeight || undefined,
    })),
  };
}

function linesIssue(lines: Line[]) {
  if (!lines.length || lines.length > 50) return '请选择一至五十个采购入库批次';
  if (new Set(lines.map((row) => row.sourceId)).size !== lines.length) return '同一采购入库批次不可重复选择';
  for (const [index, row] of lines.entries()) {
    const prefix = '第 ' + (index + 1) + ' 条报关明细';
    if (!validId(row.sourceId) || !Number.isSafeInteger(row.sourceVersion) || row.sourceVersion < 0) return prefix + '的入库来源无效，请重新选择';
    if (!row.customsCode?.trim() || !row.customsName?.trim() || !row.reportUnit?.trim()) return prefix + '缺少海关编码、品名或申报单位';
    if (!decimal(row.declareQty, true) || !decimal(row.declarePrice)) return prefix + '的申报数量须为正，单价不可为负，最多六位小数';
    if (!/^[A-Z]{3}$/.test(row.declareCurrency?.trim().toUpperCase() || '')) return prefix + '请填写三位字母币种代码';
    if (!row.packing || row.packing.length > 50) return prefix + '的装箱数据不完整或超过五十条';
    const codes = new Set<string>();
    for (const item of row.packing) {
      const code = item.containerNo?.trim().toUpperCase();
      if (!code || codes.has(code)) return prefix + '的箱号为空或重复';
      codes.add(code);
      if (!item.boxQty || !Number.isSafeInteger(item.boxQty) || item.boxQty < 1 || item.boxQty > 2147483647) return prefix + '的箱数须为正整数';
      if (!decimal(item.volume, true)) return prefix + '的体积须为正，最多六位小数';
      if ((item.grossWeight && !decimal(item.grossWeight)) || (item.netWeight && !decimal(item.netWeight))) return prefix + '的重量须为非负数';
      if (item.grossWeight && item.netWeight && new Exact(item.netWeight).gt(item.grossWeight)) return prefix + '的净重不可超过毛重';
    }
  }
  return '';
}
type BuildResult = { issue: string; body?: undefined } | { body: BillPatch; issue?: undefined };
export function prepare(draft: Partial<Bill>, saved: Bill | undefined, user: Access, renew = false): BuildResult {
  const rights = access(user, saved);
  if (saved ? !rights.edit : !rights.create) return { issue: '请核对草稿状态和来源填写权限' };
  const body: BillPatch = saved ? { id: saved.id, version: saved.version } : {};
  for (const key of editableHead) {
    const value = draft[key]?.trim() || null;
    if (value === (saved?.[key]?.trim() || null)) continue;
    if (!rights.write(key)) return { issue: labels[key] + '的编辑权限已变化，请刷新详情' };
    body[key] = value;
  }
  if (((!saved || rights.see(resource, 'billDate')) && !draft.billDate) || ((!saved || rights.see(resource, 'voyage')) && !draft.voyage?.trim())) return { issue: '请填写填单日期及船名航次或航班' };
  if (!validId(draft.departurePortId) || !validId(draft.arrivalPortId) || draft.departurePortId === draft.arrivalPortId) {
    return { issue: '请选择两个不同的起运港和到达港' };
  }
  if (draft.etd && draft.eta && draft.eta < draft.etd) return { issue: '预计抵港不可早于预计离港' };
  if (!saved || renew || JSON.stringify(draft.lines) !== JSON.stringify(saved.lines)) {
    if (!rights.replace) return { issue: '当前无法修改完整报关与装箱资料，请核对权限' };
    const issue = linesIssue(draft.lines || []);
    if (issue) return { issue };
    body.lines = draft.lines!.map(linePatch);
  }
  return { body };
}
