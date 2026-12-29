import type { Id } from '/@/types/id';
import type { PaymentRow, PaymentInput } from '/@/api/business/basic/pay-method/pay-method-model';
import { basicPurposeApi } from '/@/api/business/basic/purpose/purpose-api';
import { basicPayMethodApi } from '/@/api/business/basic/pay-method/pay-method-api';
import { partnerAccountChangeApi } from '/@/api/business/partner/account-change/account-change-api';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';

import { PARTNER_ACCOUNT_INVOICE_ENUM, PARTNER_ACCOUNT_STATUS_ENUM, PARTNER_ACCOUNT_TYPE_ENUM } from '/@/constants/business/partner/account/account-const';
import { displayDecimal } from '/@/lib/decimal';

export const accountFields = ['payee', 'bankAccount', 'receivingBank', 'bankName', 'bankCode', 'bankNumber', 'status', 'accountType', 'swiftCode', 'taxpayerNumber', 'address', 'phone', 'invoiceType', 'invoiceTaxRate', 'actualTaxRate'] as const;
export function accountSource(key: string) {
  return accountFields.find((field) => field === key || 'before' + field[0].toUpperCase() + field.slice(1) === key);
}
const tables = TABLE_ID_CONST.BUSINESS;
interface Node {
  value: Id;
  title: string;
  children: Node[];
}
export function categoryTree(categories: PaymentRow[], exclude?: Id) {
  const entries = new Map<Id, Node>();
  for (const row of categories) if (row.name && row.id !== exclude) entries.set(row.id, { value: row.id, title: row.name, children: [] });
  const roots: Node[] = [];
  for (const row of categories) {
    const node = entries.get(row.id);
    if (!node) continue;
    if (row.parentId) entries.get(row.parentId)?.children.push(node);
    else roots.push(node);
  }
  return roots;
}
export const paymentPages = {
  basicPurpose: {
    title: '结算用途',
    api: basicPurposeApi,
    permission: 'basic:purpose',
    table: tables.BASIC_PURPOSE,
    fields: ['code', 'name', 'purposeType', 'businessType', 'includeCurrent', 'enabled', 'systemPreset', 'remark'],
    required: ['name', 'purposeType'],
  },
  basicPayMethod: {
    title: '付款方式',
    api: basicPayMethodApi,
    permission: 'basic:payMethod',
    table: tables.BASIC_PAY_METHOD,
    fields: ['category', 'code', 'name', 'parentId', 'sortOrder', 'ncCode', 'ncName', 'remark'],
    required: ['category', 'name', 'sortOrder'],
  },
  partnerAccountChange: {
    title: '收款账户变更',
    api: partnerAccountChangeApi,
    permission: 'partner:accountChange',
    table: tables.PARTNER_ACCOUNT_CHANGE,
    fields: [
      'number',
      'supplier',
      'archiveId',
      'accountId',
      'sourceVersion',
      'beforePayee',
      'payee',
      'beforeBankAccount',
      'bankAccount',
      'beforeReceivingBank',
      'receivingBank',
      'beforeBankName',
      'bankName',
      'beforeBankCode',
      'bankCode',
      'beforeBankNumber',
      'bankNumber',
      'beforeStatus',
      'status',
      'beforeAccountType',
      'accountType',
      'beforeSwiftCode',
      'swiftCode',
      'beforeTaxpayerNumber',
      'taxpayerNumber',
      'beforeAddress',
      'address',
      'beforePhone',
      'phone',
      'beforeInvoiceType',
      'invoiceType',
      'beforeInvoiceTaxRate',
      'invoiceTaxRate',
      'beforeActualTaxRate',
      'actualTaxRate',
      'imageId',
      'remark',
      'approved',
      'approvedName',
      'approvedTime',
    ],
    required: ['supplier', 'archiveId', 'accountId', 'imageId', 'remark'],
  },
} as const;
export type PaymentModule = keyof typeof paymentPages;
export type PaymentField = (typeof paymentPages)[PaymentModule]['fields'][number];
export const labels = {
  code: '编码',
  name: '名称',
  purposeType: '用途类型',
  businessType: '业务类型',
  includeCurrent: '含本期',
  enabled: '启用',
  systemPreset: '系统预置',
  remark: '备注',
  category: '节点类型',
  parentId: '上级分类',
  sortOrder: '排序号',
  ncCode: 'NC 编码',
  ncName: 'NC 名称',
  number: '变更单号',
  supplier: '单位类型',
  archiveId: '往来单位',
  accountId: '原收款账户',
  sourceVersion: '申请时账户版本',
  beforeReceivingBank: '原收款银行',
  receivingBank: '拟变更收款银行',
  beforeBankName: '原开户行',
  bankName: '拟变更开户行',
  beforeBankCode: '原银行代码',
  bankCode: '拟变更银行代码',
  beforeBankNumber: '原开户行行号',
  bankNumber: '拟变更开户行行号',
  beforeStatus: '原账户状态',
  status: '拟变更账户状态',
  beforeAccountType: '原账户性质',
  accountType: '拟变更账户性质',
  beforeSwiftCode: '原国际交易代码',
  swiftCode: '拟变更国际交易代码',
  beforeTaxpayerNumber: '原纳税人识别号',
  taxpayerNumber: '拟变更纳税人识别号',
  beforeAddress: '原开票地址',
  address: '拟变更开票地址',
  beforePhone: '原开票电话',
  phone: '拟变更开票电话',
  beforeInvoiceType: '原票种',
  invoiceType: '拟变更票种',
  beforeInvoiceTaxRate: '原票面税率（%）',
  invoiceTaxRate: '拟变更票面税率（%）',
  beforeActualTaxRate: '原实收税点（%）',
  actualTaxRate: '拟变更实收税点（%）',
  beforePayee: '原户名',
  beforeBankAccount: '原账号',
  payee: '拟变更户名',
  bankAccount: '拟变更账号',
  imageId: '变更凭据',
  approved: '审核状态',
  approvedName: '审核人',
  approvedTime: '审核时间',
} satisfies Record<PaymentField, string>;
export const flags: Partial<Record<PaymentField, [string, string]>> = {
  category: ['付款方式', '分类'],
  supplier: ['加工厂', '供应商'],
  approved: ['待审核', '已审核'],
  systemPreset: ['否', '是'],
  includeCurrent: ['否', '是'],
  enabled: ['停用', '启用'],
};
export const readOnly = new Set<PaymentField>([
  'systemPreset',
  'sourceVersion',
  'beforeReceivingBank',
  'beforeBankName',
  'beforeBankCode',
  'beforeBankNumber',
  'beforeStatus',
  'beforeAccountType',
  'beforeSwiftCode',
  'beforeTaxpayerNumber',
  'beforeAddress',
  'beforePhone',
  'beforeInvoiceType',
  'beforeInvoiceTaxRate',
  'beforeActualTaxRate',
  'number',
  'beforePayee',
  'beforeBankAccount',
  'approved',
  'approvedName',
  'approvedTime',
]);
export function formatValue(key: PaymentField, row: Partial<PaymentRow>) {
  if (key === 'parentId') return row.parentName || '—';
  if (key === 'archiveId') return row.archiveName || '—';
  const value = row[key];
  if (value == null) return '—';
  const source = accountSource(key);
  if (source === 'invoiceType') return Object.values(PARTNER_ACCOUNT_INVOICE_ENUM).find((v) => v.value === value)?.desc ?? '—';
  if (source === 'accountType') return Object.values(PARTNER_ACCOUNT_TYPE_ENUM).find((v) => v.value === value)?.desc ?? '—';
  if (source === 'status') return Object.values(PARTNER_ACCOUNT_STATUS_ENUM).find((v) => v.value === value)?.desc ?? '—';
  if (source === 'invoiceTaxRate' || source === 'actualTaxRate') return displayDecimal(String(value));
  if (key === 'purposeType') return value === 1 ? '收款用途' : '付款用途';
  if (typeof value === 'boolean') return flags[key]?.[value ? 1 : 0];
  return value;
}
export function patch(resource: PaymentModule, original: Partial<PaymentRow>, draft: Partial<PaymentRow>, writable: (key: PaymentField) => boolean) {
  const body: PaymentInput = {};
  for (const key of paymentPages[resource].fields) {
    if (readOnly.has(key) || !writable(key)) continue;
    if (original.id && ['category', 'supplier', 'archiveId', 'accountId', 'parentId', 'sortOrder'].includes(key)) continue;
    if (draft.category && (key === 'ncCode' || key === 'ncName')) continue;
    const value = draft[key];
    const normalized = typeof value === 'string' ? value.trim() : value;
    if (resource === 'partnerAccountChange' && accountSource(key)) {
      // 密文占位仅展示，未修改项由服务端从锁定的原账户取得。
      if (key === 'bankAccount' && typeof normalized === 'string' && normalized.includes('*')) continue;
      const baseline = original.id ? original[key] : draft[('before' + key[0].toUpperCase() + key.slice(1)) as PaymentField];
      if ((normalized ?? '') === (baseline ?? '')) continue;
      if (normalized == null || normalized === '') {
        Object.assign(body, { [key]: null });
        continue;
      }
    }
    if (original.id && (normalized ?? null) === (original[key] ?? null)) continue;
    if (!original.id && (normalized == null || normalized === '')) continue;
    Object.assign(body, { [key]: normalized ?? null });
  }
  if (body.accountId) body.accountVersion = draft.accountVersion;
  return body;
}
