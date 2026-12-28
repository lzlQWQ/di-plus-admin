import Decimal from 'decimal.js';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';
import type { Action, FinanceDocument, Kind, Line } from '/@/api/business/finance/finance-api';

const tables = TABLE_ID_CONST.BUSINESS;
const definitions = {
  payableopening: ['应付款期初', 'financePayableopening', tables.FINANCE_PAYABLEOPENING],
  payableadjust: ['应付调账单', 'financePayableadjust', tables.FINANCE_PAYABLEADJUST],
  payableexpense: ['应付异常费用单', 'financePayableexpense', tables.FINANCE_PAYABLEEXPENSE],
  receivableopening: ['应收款期初', 'financeReceivableopening', tables.FINANCE_RECEIVABLEOPENING],
  advance: ['预收款单', 'financeAdvance', tables.FINANCE_ADVANCE],
  receivableadjust: ['应收调账单', 'financeReceivableadjust', tables.FINANCE_RECEIVABLEADJUST],
} as const;

export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', POSTED: '已过账', REVERSED: '已冲销', VOID: '已作废' };
export const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'processing', POSTED: 'success', REVERSED: 'orange', VOID: 'default' };
export const actions: Record<Action, string> = { approve: '审核', unapprove: '反审核', post: '过账', reverse: '冲销', void: '作废' };
export const fromStatus: Record<Action, string> = { approve: 'DRAFT', unapprove: 'APPROVED', post: 'APPROVED', reverse: 'POSTED', void: 'DRAFT' };
export const operations = Object.keys(actions) as Action[];
export const partnerNames: Record<string, string> = { SUPPLIER: '供应商', FACTORY: '加工厂', CUSTOMER: '客户' };
export const titles: Record<string, string> = {
  number: '单据编号',
  status: '状态',
  date: '开单日期',
  partnerType: '往来类型',
  partnerId: '往来对象',
  currencyId: '币种',
  exchangeRate: '汇率',
  accountId: '收款账户',
  receiptNo: '收款参考号',
  remark: '备注',
  totalAmount: '原币合计',
  baseAmount: '本币合计',
  balance: '往来余额（原币）',
  createTime: '创建时间',
  updateTime: '更新时间',
  approveTime: '审核时间',
  postTime: '过账时间',
  reverseTime: '冲销时间',
  lines: '单据明细',
  subjectId: '凭证科目',
  amount: '金额',
  reason: '原因',
  extensions: '动态字段',
};
export const auditKeys = ['createTime', 'updateTime', 'approveTime', 'postTime', 'reverseTime'] as const;

/** 往来单审计时间按业务时间原样展示，兼容接口的两种日期分隔符。 */
export function auditTime(value?: string | null) {
  return value?.replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 ') || '—';
}

export const lineKeys = ['subjectId', 'amount', 'reason'] as const;
export const numeric = new Set(['exchangeRate', 'amount', 'totalAmount', 'baseAmount', 'balance']);
export const labelKey = (key: string) => key.replace(/Id$/, 'Name');

export function config(kind: Kind) {
  const [title, resource, tableId] = definitions[kind];
  const payable = kind.startsWith('payable');
  const account = kind === 'advance';
  const opening = kind.endsWith('opening');
  const signed = opening || kind.endsWith('adjust') || kind === 'payableexpense';
  const required = ['date', 'partnerType', 'partnerId', 'currencyId', 'exchangeRate', 'lines', 'subjectId', 'amount'];
  if (account) required.push('accountId');
  if (!opening && !account) required.push('reason');
  const headers = ['date', 'partnerType', 'partnerId', 'currencyId', 'exchangeRate', ...(account ? ['accountId', 'receiptNo'] : []), 'remark'];
  const hint = opening
    ? '同一对象和币种只允许一笔已过账期初。可录入负数。'
    : account
    ? '填正数，过账后冲减应收余额。'
    : kind === 'payableexpense'
    ? '正数增加应付，负数减少应付。每行金额不能为零，请逐行填写费用原因。'
    : '正数调增，负数调减。请逐行填写原因。';
  return { kind, title, resource, tableId, payable, account, required, signed, headers, hint, permission: 'finance:' + kind + ':' };
}

export function useFinanceAccess(kind: Kind) {
  const user = useUserStore();
  const meta = config(kind);
  const can = (op: string) =>
    user.permissionsReady && user.hasPermission(meta.permission + 'query') && (op === 'query' || user.hasPermission(meta.permission + op));
  const source = (prefix: string, resource: string, ...fields: string[]) =>
    user.hasPermission(prefix + ':query') && fields.every((f) => user.canViewField(resource, f));
  function partners() {
    if (!can('query') || !user.canViewField(meta.resource, 'partnerId') || !user.canViewField(meta.resource, 'partnerType')) return [];
    if (!meta.payable) return source('customer:archive', 'customer', 'name') ? ['CUSTOMER'] : [];
    const options: string[] = [];
    if (source('partner:supplier', 'partnerSupplier', 'name')) options.push('SUPPLIER');
    if (source('partner:factory', 'partnerFactory', 'name', 'code')) options.push('FACTORY');
    return options;
  }
  function view(field: string, partnerType?: string): boolean {
    if (!can('query') || !user.canViewField(meta.resource, field)) return false;
    if (lineKeys.some((k) => k === field) && !view('lines')) return false;
    switch (field) {
      case 'partnerId':
        return partnerType ? partners().includes(partnerType) : partners().length > 0;
      case 'currencyId':
        return source('basic:currency', 'basicCurrency', 'code', 'name');
      case 'accountId':
        return meta.account && source('basic:bankaccount', 'basicBankAccount', 'name');
      case 'receiptNo':
        return meta.account;
      case 'subjectId':
        return source('supply:subject', 'supplySubject', 'number', 'name', 'status');
      case 'totalAmount':
        return view('amount');
      case 'baseAmount':
        return view('totalAmount') && view('exchangeRate');
      case 'balance':
        return ['totalAmount', 'status', 'currencyId', 'partnerId', 'partnerType'].every((key) => view(key, partnerType));
      default:
        return true;
    }
  }
  function write(field: string, creating: boolean, partnerType?: string) {
    const line = lineKeys.some((k) => k === field);
    if (!(field === 'lines' || meta.headers.includes(field) || line) || !can(creating ? 'add' : 'update') || !view(field, partnerType)) return false;
    // 原明细更换科目需能核实对应金额，原因等其他字段仍独立授权。
    if (!creating && field === 'subjectId' && !view('amount')) return false;
    const key = meta.resource + (creating ? 'Create' : '');
    return user.canEditField(key, field) && (!line || user.canEditField(key, 'lines'));
  }
  function sourcesVisible(partnerType?: string) {
    return view('partnerId', partnerType) && view('currencyId') && view('subjectId') && (!meta.account || view('accountId'));
  }
  function authorized(op: Action, partnerType?: string) {
    if (!can(op) || !view('status') || !sourcesVisible(partnerType)) return false;
    return op === 'void' || op === 'unapprove' || (view('date') && view('totalAmount') && view('baseAmount'));
  }
  function allowed(row: FinanceDocument | undefined, op: Action) {
    if (!row?.id || row.version == null || row.status !== fromStatus[op] || !authorized(op, row.partnerType)) return false;
    // 列表不包含明细。详情已返回明细时，还需核对科目未被来源范围裁剪。
    return (
      !!row.partnerType &&
      !!row.partnerId &&
      !!row.currencyId &&
      (!meta.account || !!row.accountId) &&
      (!row.lines || (row.lines.length > 0 && row.lines.every((line) => !!line.subjectId)))
    );
  }
  const missing = () => [...meta.required.filter((key) => !write(key, true)), ...(view('status') ? [] : ['status'])];
  return { meta, can, view, write, allowed, authorized, sourcesVisible, missing, partners };
}

// 用同一套规则处理编辑前后值，金额保持十进制字符串，显式清空时传 null。
export function valuesChanged(row: FinanceDocument | Line, old: FinanceDocument | Line | undefined, keys: readonly string[]) {
  const patch: Record<string, string | null> = {};
  for (const key of keys) {
    const normalized = (value?: string | null) => (value?.trim() ? (numeric.has(key) ? displayDecimal(value.trim()) : value.trim()) : null);
    const current = normalized(Reflect.get(row, key));
    const previous = normalized(old && Reflect.get(old, key));
    if (current !== previous) patch[key] = current;
  }
  return patch;
}

export function numberIssue(value: string, field: 'amount' | 'exchangeRate', signed: boolean) {
  if (!value) return '不能为空';
  if (field === 'exchangeRate') {
    if (!/^\d{1,6}(?:\.\d{1,6})?$/.test(value) || !/[1-9]/.test(value)) return '须为正数，整数和小数各最多 6 位';
  } else {
    if (!/^-?\d{1,12}(?:\.\d{1,2})?$/.test(value)) return '最多 12 位整数、2 位小数';
    if (!/[1-9]/.test(value)) return '不能为零';
    if (!signed && value.startsWith('-')) return '须大于零';
  }
}

// 500 行上限下，合计与汇率相乘仍可保留所有有效位，按整单四舍五入。
const Money = Decimal.clone({ precision: 40 });
export function amounts(lines: Line[], rate?: string) {
  if (!lines.length || lines.some((line) => !line.amount || numberIssue(line.amount, 'amount', true))) return {};
  const total = lines.reduce((sum, row) => sum.plus(row.amount!), new Money(0));
  const base = rate && !numberIssue(rate, 'exchangeRate', false) ? total.times(rate).toFixed(2, Money.ROUND_HALF_UP) : undefined;
  return { totalAmount: total.toFixed(2), baseAmount: base };
}
