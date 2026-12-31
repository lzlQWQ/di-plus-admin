import Decimal from 'decimal.js';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';
import { canView as canViewCooperation } from '/@/api/business/cooperation/cooperation-api';
import {
  expenseImages,
  expenseLinks,
  type ExpenseLink,
  type ExpenseImage,
  type Action,
  type FinanceDocument,
  type InvoicePart,
  type ReceivableAction,
  type Kind,
  type Line,
} from '/@/api/business/finance/finance-api';

const tables = TABLE_ID_CONST.BUSINESS;
const definitions = {
  receivablestatement: ['应收对账单', 'financeReceivablestatement', tables.FINANCE_RECEIVABLESTATEMENT],
  payablestatement: ['应付对账单', 'financePayablestatement', tables.FINANCE_PAYABLESTATEMENT],
  receipt: ['收款单', 'financeReceipt', tables.FINANCE_RECEIPT],
  payout: ['付款单', 'financePayout', tables.FINANCE_PAYOUT],
  prepayment: ['预付款单', 'financePrepayment', tables.FINANCE_PREPAYMENT],
  payableopening: ['应付款期初', 'financePayableopening', tables.FINANCE_PAYABLEOPENING],
  payableadjust: ['应付调账单', 'financePayableadjust', tables.FINANCE_PAYABLEADJUST],
  payableexpense: ['应付异常费用单', 'financePayableexpense', tables.FINANCE_PAYABLEEXPENSE],
  receivableopening: ['应收款期初', 'financeReceivableopening', tables.FINANCE_RECEIVABLEOPENING],
  advance: ['预收款单', 'financeAdvance', tables.FINANCE_ADVANCE],
  receivableadjust: ['应收调账单', 'financeReceivableadjust', tables.FINANCE_RECEIVABLEADJUST],
  receivableexpense: ['应收异常费用单', 'financeReceivableexpense', tables.FINANCE_RECEIVABLEEXPENSE],
} as const;

export const financeKinds = Object.keys(definitions) as Kind[];
export const states: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', POSTED: '已过账', REVERSED: '已冲销', VOID: '已作废' };
export const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'processing', POSTED: 'success', REVERSED: 'orange', VOID: 'default' };
export const actions: Record<Action, string> = {
  approve: '审核',
  unapprove: '反审核',
  post: '过账',
  reverse: '冲销',
  void: '作废',
  settle: '结算',
  unsettle: '撤销结算',
};
export const receivableKinds: Kind[] = ['receivableexpense', 'receivablestatement', 'receipt', 'advance'];
export const receivableActions: Record<ReceivableAction, string> = {
  financeApprove: '财审',
  reject: '驳回',
  financeRevoke: '撤销财审',
  invoice: '登记发票',
  invoiceApprove: '发票审核',
  invoiceRevoke: '撤销发票审核',
  invoiceClear: '撤销开票',
};
// 所有计算使用原币十进制文本，前导零只属于票号，不参与金额格式化。
export function invoiceBreakdown(parts: InvoicePart[], total?: string) {
  const amount = new Decimal(total || '0').abs();
  const numbers = new Set<string>();
  let sum = new Decimal(0);
  let error = '';
  for (const part of parts) {
    const number = part.invoiceNo.trim();
    if (!number || number.length > 64 || number.includes('、')) error ||= '请填写每张发票号码，分票号码中不能含顿号';
    if (numbers.has(number)) error ||= '同一单据的发票号码不能重复';
    numbers.add(number);
    if (!part.invoiceAmount || !/^\d{1,15}(?:\.\d{1,2})?$/.test(part.invoiceAmount) || !new Decimal(part.invoiceAmount).isPositive()
      || new Decimal(part.invoiceAmount).isZero()) error ||= '发票金额须大于零，最多保留两位小数';
    else sum = sum.plus(part.invoiceAmount);
  }
  if (parts.length < 2 || parts.length > 20) error ||= '分票须填写 2 至 20 张';
  if (!sum.eq(amount)) error ||= '分票金额之和须等于原币合计绝对值';
  return { sum: sum.toFixed(2), remaining: amount.minus(sum).toFixed(2), error };
}

export function canReviewReceivable(row: FinanceDocument, key: ReceivableAction) {
  if (!row.id || row.version == null || !row.partnerId || !row.currencyId || !row.totalAmount || !row.baseAmount) return false;
  if (!key.startsWith('invoice')) {
    if (row.status !== 'APPROVED' || row.invoiceNo) return false;
    return key === 'financeRevoke' ? !!row.financeApproveTime : !row.financeApproveTime;
  }
  if (!row.financeApproveTime || (row.status !== 'APPROVED' && row.status !== 'POSTED')) return false;
  if (key === 'invoice') return !row.invoiceNo;
  if (!row.invoiceNo) return false;
  return key === 'invoiceRevoke' ? !!row.invoiceApproveTime : !row.invoiceApproveTime;
}

export const fromStatus: Record<Action, string> = {
  approve: 'DRAFT',
  unapprove: 'APPROVED',
  post: 'APPROVED',
  reverse: 'POSTED',
  void: 'DRAFT',
  settle: 'POSTED',
  unsettle: 'POSTED',
};
export const operations = Object.keys(actions) as Action[];
export const partnerNames: Record<string, string> = { SUPPLIER: '供应商', FACTORY: '加工厂', CUSTOMER: '客户' };
const sources = {
  receivablestatement: ['SALE', 'SALE_RETURN'],
  payablestatement: ['SUPPLY', 'COOP'],
  receipt: ['receivablestatement', 'receivableopening', 'receivableadjust', 'receivableexpense'],
  payout: ['payablestatement', 'payableopening', 'payableadjust', 'payableexpense'],
  prepayment: ['FABRIC_PURCHASE', 'ACCESSORY_PURCHASE', 'BUY', 'PROCESS', 'MATERIAL'],
} as const;
export const originNames: Record<string, string> = {
  SALE: '销售出库',
  SALE_RETURN: '客户退货',
  SUPPLY: '应付结算',
  COOP: '外协结算',
  FABRIC_PURCHASE: '面料采购单',
  ACCESSORY_PURCHASE: '辅料采购单',
  BUY: '成品外购单',
  PROCESS: '外协加工单',
  MATERIAL: '物料加工单',
  payableexpense: definitions.payableexpense[0],
  receivablestatement: definitions.receivablestatement[0],
  receivableopening: definitions.receivableopening[0],
  receivableadjust: definitions.receivableadjust[0],
  receivableexpense: definitions.receivableexpense[0],
  payablestatement: definitions.payablestatement[0],
  payableopening: definitions.payableopening[0],
  payableadjust: definitions.payableadjust[0],
};
export const settlementLabel = (value?: string) => (value === 'true' ? '已结算' : value === 'false' ? '未结算' : '—');
export const titles: Record<string, string> = {
  number: '单据编号',
  status: '状态',
  settled: '结算状态',
  sourceType: '来源类型',
  sourceId: '来源单号',
  sourceAmount: '原单金额',
  sourceRemaining: '可用金额',
  source: '选择来源',
  date: '开单日期',
  partnerType: '往来类型',
  partnerId: '往来对象',
  currencyId: '币种',
  exchangeRate: '汇率',
  accountId: '收款账户',
  receiptNo: '收款参考号',
  advanceSalesId: '来源销售单',
  contractNo: '客户合同号',
  remark: '备注',
  totalAmount: '原币合计',
  baseAmount: '本币合计',
  balance: '往来余额（原币）',
  createTime: '创建时间',
  updateTime: '更新时间',
  approveTime: '审核时间',
  submitTime: '提交时间',
  financeApproveTime: '财审时间',
  managerApproveTime: '主管审批时间',
  cashierApproveTime: '出纳复核时间',
  invoiceNo: '发票号码',
  invoiceAmount: '发票金额',
  invoiceApproveTime: '发票审核时间',
  dueDate: '付款到期日',
  originalAmount: '调价前金额',
  confirmTime: '明细确认时间',
  postTime: '过账时间',
  reverseTime: '冲销时间',
  lines: '单据明细',
  subjectId: '凭证科目',
  amount: '金额',
  reason: '原因',
  extensions: '动态字段',
  fabricPurchaseId: '面料采购单',
  accessoryPurchaseId: '辅料采购单',
  processId: '外协加工单',
  processInId: '外协入库单',
  imageFileId1: '异常凭据图片一',
  imageFileId2: '异常凭据图片二',
};
export const payableLabels = {"submit": "提交", "withdraw": "撤回提交", "financeCheck": "财审", "financeUndo": "撤销财审", "managerCheck": "主管审批", "managerUndo": "撤销主管审批", "cashierCheck": "出纳复核", "cashierUndo": "撤销出纳复核", "invoice": "登记发票", "invoiceCheck": "发票审核", "invoiceUndo": "撤销发票审核", "confirmLines": "确认明细", "resetLines": "撤销明细确认", "price": "批量调价", "group": "批量组单", "factoryBatch": "工厂批量预付", "close": "关单", "purchaseRequest": "采购付款申请"} as const;
export const payableOperations = {"payableadjust": ["submit", "withdraw"], "payableexpense": ["submit", "withdraw", "financeCheck", "financeUndo"], "payablestatement": ["submit", "withdraw", "financeCheck", "financeUndo", "managerCheck", "managerUndo", "invoice", "invoiceCheck", "invoiceUndo"], "prepayment": ["submit", "withdraw", "financeCheck", "financeUndo", "managerCheck", "managerUndo", "cashierCheck", "cashierUndo", "invoice", "invoiceCheck", "invoiceUndo", "close", "purchaseRequest"], "payout": ["submit", "withdraw", "financeCheck", "financeUndo", "cashierCheck", "cashierUndo", "invoice", "invoiceCheck", "invoiceUndo"]} as const;
export const auditKeys = ['createTime', 'updateTime', 'approveTime', 'postTime', 'reverseTime'] as const;

/** 往来单审计时间按业务时间原样展示，兼容接口的两种日期分隔符。 */
export function auditTime(value?: string | null) {
  return value?.replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 ') || '—';
}

export const lineKeys = ['subjectId', 'amount', 'reason'] as const;
const originKeys = ['sourceType', 'sourceId'] as const;
const originAmounts = ['sourceAmount', 'sourceRemaining'] as const;
export const numeric = new Set([...originAmounts, 'invoiceAmount', 'originalAmount', 'exchangeRate', 'amount', 'totalAmount', 'baseAmount', 'balance']);
export const labelKey = (key: string) => key.replace(/Id$/, 'Name').replace(/^imageFileId/, 'imageFileName');
export const expenseKeys = [...expenseLinks, ...expenseImages] as string[];
export function evidenceIssue(file: File) {
  if (!/\.(jpe?g|png|webp)$/i.test(file.name) || file.size <= 0 || file.size >= 10 * 1024 * 1024) {
    return '请选择小于 10 MB 的有效 JPG、PNG 或 WebP 图片';
  }
}
export function expensePhoto(row: FinanceDocument, field: ExpenseImage) {
  const file = field === 'imageFileId1' ? row.imageFile1 : row.imageFile2;
  return file?.id && file.id === row[field] ? file : undefined;
}
export const linkType = (field: ExpenseLink) => (field.startsWith('process') ? 'FACTORY' : 'SUPPLIER');

export function config(kind: Kind) {
  const [title, resource, tableId] = definitions[kind];
  const statement = kind === 'receivablestatement' || kind === 'payablestatement';
  const payment = kind === 'receipt' || kind === 'payout';
  const prepayment = kind === 'prepayment';
  const linked = statement || payment || prepayment;
  const originTypes: readonly string[] = linked ? sources[kind] : [];
  const payable = kind.startsWith('payable') || kind === 'payout' || prepayment;
  const account = kind === 'advance' || payment || prepayment;
  const matchSource = kind === 'advance' || kind === 'payableexpense' || prepayment;
  const matchTitle = prepayment ? '预付抵扣' : kind === 'payableexpense' ? '异常费转单' : payable ? '应付核销' : '预收抵扣';
  const fieldTitles: Record<string, string> = payable && account ? { ...titles, accountId: '付款账户', receiptNo: '付款参考号' } : { ...titles };
  if (kind === 'payablestatement' || kind === 'prepayment' || kind === 'receipt')
    Object.assign(fieldTitles, { imageFileId1: '凭据图片一', imageFileId2: '凭据图片二' });
  const editableLine = linked ? [...originKeys, ...lineKeys] : [...lineKeys];
  const detailKeys = linked ? [...originKeys, ...originAmounts, ...lineKeys, ...(kind === 'payablestatement' ? ['originalAmount', 'confirmTime'] : [])] : [...lineKeys];
  const opening = kind.endsWith('opening');
  const signed = statement || opening || kind.endsWith('adjust') || kind.endsWith('expense');
  const required = ['date', 'partnerType', 'partnerId', 'currencyId', 'exchangeRate', 'lines', 'subjectId', 'amount'];
  if (account) required.push('accountId');
  if (linked) required.push(...originKeys);
  if (!opening && !account && !linked) required.push('reason');
  const reviewKeys: string[] = ({"payableadjust": ["submitTime"], "payableexpense": ["submitTime", "financeApproveTime"], "payablestatement": ["submitTime", "financeApproveTime", "managerApproveTime", "invoiceNo", "invoiceAmount", "invoiceApproveTime"], "prepayment": ["submitTime", "financeApproveTime", "managerApproveTime", "cashierApproveTime", "dueDate", "invoiceNo", "invoiceAmount", "invoiceApproveTime"], "payout": ["submitTime", "financeApproveTime", "cashierApproveTime", "dueDate", "invoiceNo", "invoiceAmount", "invoiceApproveTime"], "receivablestatement": ["financeApproveTime", "invoiceNo", "invoiceAmount", "invoiceApproveTime"], "advance": ["financeApproveTime", "invoiceNo", "invoiceAmount", "invoiceApproveTime"], "receipt": ["financeApproveTime"], "receivableexpense": ["financeApproveTime"]} as Partial<Record<Kind,string[]>>)[kind] ?? [];
  const headers = [
    'date',
    'partnerType',
    'partnerId',
    'currencyId',
    'exchangeRate',
    ...(account ? ['accountId', 'receiptNo'] : []),
    ...(kind === 'payableexpense' ? expenseKeys : ['payablestatement', 'prepayment', 'receivableexpense', 'receipt'].includes(kind) ? expenseImages : []),
    'remark',
  ];
  const hint = statement
    ? '按来源逐行全额对账，草稿即占用。' + (payable ? '' : '客户退货按负数抵减。') + '过账后请结算，结算后可核销。'
    : prepayment
    ? '按采购或加工单选择来源，可分次预付。草稿预占来源额度，过账后可在「预付抵扣」中核销应付。'
    : payment
    ? '同一对象和币种可合并核销。金额默认带入可用余额，可分次填写。草稿预占，过账核销。'
    : opening
    ? '同一对象和币种只允许一笔已过账期初。可录入负数。'
    : account
    ? '填正数，过账后冲减应收余额。'
    : kind === 'payableexpense'
    ? '正数增加应付，负数减少应付。每行金额不能为零，请逐行填写费用原因。'
    : '正数调增，负数调减。请逐行填写原因。';
  return {
    kind,
    title,
    resource,
    tableId,
    fieldTitles,
    statement,
    payment,
    prepayment,
    matchSource,
    matchTitle,
    linked,
    originTypes,
    editableLine,
    detailKeys,
    payable,
    account,
    required,
    signed,
    headers,
    reviewKeys,
    hint,
    permission: 'finance:' + kind + ':',
  };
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
    if (meta.detailKeys.some((k) => k === field) && !view('lines')) return false;
    switch (field) {
      case 'contractNo':
      case 'poolClosed':
        return kind === 'advance' && view('advanceSalesId');
      case 'advanceSalesId':
        return kind === 'advance' && view('partnerId') && view('totalAmount') &&
          source('sales:order', 'salesOrder', 'number', 'customerId', 'status', 'totalAmount', 'lines', 'skuId', 'quantity', 'price');
      case 'settled':
        return meta.statement;
      case 'sourceAmount':
      case 'sourceRemaining':
        return meta.linked && view('sourceType') && view('sourceId') && view('amount');
      case 'sourceType':
      case 'sourceId':
        return meta.linked;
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
      case 'fabricPurchaseId':
      case 'accessoryPurchaseId': {
        const resource = field === 'fabricPurchaseId' ? 'fabricPurchase' : 'accessoryPurchase';
        return (
          kind === 'payableexpense' &&
          (!partnerType || partnerType === 'SUPPLIER') &&
          view('partnerId', 'SUPPLIER') &&
          source('order:' + resource.toLowerCase(), resource, 'orderNo', 'status', 'partyId')
        );
      }
      case 'processId':
      case 'processInId':
        return (
          kind === 'payableexpense' &&
          (!partnerType || partnerType === 'FACTORY') &&
          view('partnerId', 'FACTORY') &&
          source('cooperation:process', 'cooperationProcess', 'number', 'status', 'factoryId') &&
          (field === 'processId' ||
            (source('cooperation:processin', 'cooperationProcessin', 'number', 'status', 'sourceId', 'warehouseId') &&
              source('basic:warehouse', 'basicWarehouse', 'code', 'name')))
        );
      case 'imageFileId1':
      case 'imageFileId2':
        return meta.headers.includes(field);
      case 'originalAmount':
      case 'confirmTime':
        return kind === 'payablestatement' && view('sourceAmount');
      case 'invoiceAmount':
        return meta.reviewKeys.includes(field) && view('totalAmount');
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
    const line = meta.editableLine.some((k) => k === field);
    if (!(field === 'lines' || meta.headers.includes(field) || line) || !can(creating ? 'add' : 'update') || !view(field, partnerType)) return false;
    if (meta.linked && !can('source')) return false;
    // 原明细更换科目需能核实对应金额，原因等其他字段仍独立授权。
    if (!creating && field === 'subjectId' && !view('amount')) return false;
    const key = meta.resource + (creating ? 'Create' : '');
    return user.canEditField(key, field) && (!line || user.canEditField(key, 'lines'));
  }
  function canViewInstallments(type: string) {
    if (!meta.prepayment || !view('dueDate') || (type !== 'FABRIC_PURCHASE' && type !== 'ACCESSORY_PURCHASE')) return false;
    const resource = type === 'FABRIC_PURCHASE' ? 'fabricPurchase' : 'accessoryPurchase';
    return user.canViewField(resource, 'installments') && user.canViewField(resource + 'Installment', 'payDate');
  }
  function originReadable(type: string, partnerType?: string) {
    if (!meta.originTypes.includes(type)) return false;
    if (meta.prepayment) {
      if (type === 'FABRIC_PURCHASE' || type === 'ACCESSORY_PURCHASE') {
        const resource = type === 'FABRIC_PURCHASE' ? 'fabricPurchase' : 'accessoryPurchase';
        return (
          partnerType === 'SUPPLIER' &&
          source('order:' + resource.toLowerCase(), resource, 'orderNo', 'status', 'partyId', 'currencyId', 'totalAmount', 'lines') &&
          ['quantity', 'price', 'amount'].every((field) => user.canViewField(resource + 'Line', field))
        );
      }
      const contract = type === 'BUY' ? 'buy' : type === 'PROCESS' ? 'process' : 'material';
      const buy = contract === 'buy';
      return (
        partnerType === (buy ? 'SUPPLIER' : 'FACTORY') &&
        user.canViewField('basicCurrency', 'baseFlag') &&
        ['number', 'status', buy ? 'supplierId' : 'factoryId', 'totalAmount'].every((field) => canViewCooperation(contract, field))
      );
    }
    if (meta.payment) {
      const target = config(type as Kind);
      return source(
        'finance:' + type,
        target.resource,
        'number',
        'status',
        'partnerId',
        'partnerType',
        'currencyId',
        'lines',
        'amount',
        'totalAmount',
        ...(target.statement ? ['settled'] : [])
      );
    }
    // 只提前排除缺少基础权限的类型。每张来源的上游链、仓库和记录范围由候选接口再次核对。
    if (type === 'SUPPLY')
      return (
        (partnerType === 'SUPPLIER' || partnerType === 'FACTORY') &&
        source('supply:settlement', 'supplySettlement', 'number', 'status', 'party', 'currency', 'sourceId', 'price', 'quantity', 'amount')
      );
    if (!user.canViewField('basicCurrency', 'baseFlag')) return false;
    if (type === 'COOP')
      return (
        partnerType === 'FACTORY' &&
        source('cooperation:settle', 'cooperationSettle', 'number', 'status', 'sourceId', 'sourceLineId', 'amount') &&
        source('cooperation:processin', 'cooperationProcessin', 'warehouseId', 'sourceId') &&
        source('cooperation:process', 'cooperationProcess', 'factoryId')
      );
    const canReadSale =
      partnerType === 'CUSTOMER' &&
      source('stock:sale', 'stockSale', 'number', 'status', 'customerId', 'warehouseId', 'lines', 'lotId', 'quantity', 'price', 'amount');
    return (
      canReadSale &&
      (type === 'SALE' || (user.canViewField('stockSale', 'styleId') &&
        source(
          'stock:salereturn',
          'stockSalereturn',
          'sourceLineId',
          'styleId',
          'number',
          'status',
          'customerId',
          'warehouseId',
          'lines',
          'lotId',
          'quantity',
          'price',
          'amount'
        )))
    );
  }
  function canPick(type: string, partnerType: string, creating: boolean) {
    return (
      originReadable(type, partnerType) &&
      ['partnerId', 'partnerType', 'currencyId', ...originAmounts].every((key) => view(key, partnerType)) &&
      [...originKeys, 'amount'].every((key) => write(key, creating, partnerType))
    );
  }
  function sourcesVisible(partnerType?: string) {
    return (
      view('partnerId', partnerType) &&
      view('currencyId') &&
      view('subjectId') &&
      (!meta.account || view('accountId')) &&
      (!meta.linked || originAmounts.every((key) => view(key, partnerType)))
    );
  }
  function canBringSubject(partnerType?: string) {
    if (!partnerType || !view('partnerId', partnerType) || !view('subjectId')) return false;
    if (partnerType === 'CUSTOMER') return user.canViewField('customer', 'voucherSubjectId');
    return partnerType === 'SUPPLIER' && user.canViewField('partnerSupplier', 'voucherSubjectId');
  }
  function canMatch(doc?: FinanceDocument) {
    return (
      !meta.payment &&
      !!doc?.id &&
      doc.version != null &&
      !!doc.partnerId &&
      !!doc.partnerType &&
      !!doc.currencyId &&
      (!meta.statement || view('settled')) &&
      (!meta.linked ||
        (doc.totalAmount != null &&
          view('sourceType') &&
          view('sourceId') &&
          !!doc.lines?.length &&
          doc.lines.every((line) => !!line.sourceId && !!line.sourceType && originReadable(line.sourceType, doc.partnerType)))) &&
      (doc.status === 'POSTED' || doc.status === 'REVERSED') &&
      can('matchQuery') &&
      [
        'number',
        'status',
        'partnerId',
        'partnerType',
        'currencyId',
        'totalAmount',
        'matchTargetId',
        'matchAmount',
        'matchStatus',
        'matchRemaining',
      ].every((key) => view(key, doc.partnerType))
    );
  }
  function canReadMatchRemark(other: Kind) {
    const { permission, resource } = config(other);
    return (
      view('matchRemark') &&
      user.hasPermission(permission + 'query') &&
      user.hasPermission(permission + 'matchQuery') &&
      user.canViewField(resource, 'matchRemark')
    );
  }
  function writeMatch(doc: FinanceDocument, field: 'matchTargetId' | 'matchAmount' | 'matchRemark', adding: boolean) {
    return (
      meta.matchSource &&
      doc.status === 'POSTED' &&
      canMatch(doc) &&
      can(adding ? 'matchAdd' : 'matchUpdate') &&
      (adding || field !== 'matchTargetId') &&
      view(field) &&
      user.canEditField(meta.resource + (adding ? 'Create' : ''), field)
    );
  }
  function authorized(op: Action, partnerType?: string) {
    if (!can(op) || !view('status') || !sourcesVisible(partnerType)) return false;
    if ((op === 'settle' || op === 'unsettle' || (meta.statement && op === 'reverse')) && !view('settled')) return false;
    return op === 'void' || op === 'unapprove' || (view('date') && view('totalAmount') && view('baseAmount'));
  }
  function allowed(row: FinanceDocument | undefined, op: Action) {
    if (!row?.id || row.version == null || row.status !== fromStatus[op] || !authorized(op, row.partnerType)) return false;
    if (meta.payable && !kind.endsWith('opening')) {
      if (row.reviewRequired && (op === 'approve' || op === 'post') && !row.submitTime) return false;
      if (op === 'void' && row.submitTime) return false;
      if (op === 'unapprove' && (row.financeApproveTime || row.invoiceNo)) return false;
      if (op === 'post') {
        if (row.invoiceNo && !row.invoiceApproveTime) return false;
        if (row.submitTime || row.financeApproveTime) {
          if (meta.reviewKeys.includes('financeApproveTime') && !row.financeApproveTime) return false;
          if (meta.reviewKeys.includes('managerApproveTime') && !row.managerApproveTime) return false;
          if (meta.reviewKeys.includes('cashierApproveTime') && !row.cashierApproveTime) return false;
        }
      }
    }
    if (receivableKinds.includes(kind)) {
      if (op === 'post' && (!view('financeApproveTime') || !row.financeApproveTime || (row.invoiceNo && !row.invoiceApproveTime))) return false;
      if (op === 'unapprove' && (row.financeApproveTime || row.invoiceNo)) return false;
      if (op === 'reverse' && row.invoiceNo) return false;
    }
    if (meta.prepayment && row.totalAmount == null && (op === 'approve' || op === 'post' || op === 'reverse')) return false;
    if (meta.statement && row.status === 'POSTED' && row.settled !== (op === 'unsettle' ? 'true' : 'false')) return false;
    // 列表不包含明细。详情已返回明细时，还需核对科目未被来源范围裁剪。
    return (
      !!row.partnerType &&
      !!row.partnerId &&
      !!row.currencyId &&
      (!meta.account || !!row.accountId) &&
      (!row.lines ||
        (row.lines.length > 0 &&
          row.lines.every(
            (line) => !!line.subjectId && (!meta.linked || (!!line.sourceId && !!line.sourceType && originReadable(line.sourceType, row.partnerType)))
          )))
    );
  }
  const missing = () =>
    meta.linked && !can('source')
      ? ['source']
      : [
          ...meta.required.filter((key) => !write(key, true)),
          ...(view('status') ? [] : ['status']),
          ...(meta.linked && !partners().some((partner) => meta.originTypes.some((type) => canPick(type, partner, true))) ? ['source'] : []),
        ];
  return {
    meta,
    can,
    view,
    write,
    allowed,
    authorized,
    sourcesVisible,
    missing,
    partners,
    canBringSubject,
    canPick,
    originReadable,
    canViewInstallments,
    canMatch,
    writeMatch,
    canReadMatchRemark,
  };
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

export function originIssue(line: Line, statement: boolean) {
  if (!line.sourceId || !line.sourceType || !Number.isSafeInteger(line.sourceVersion)) return '请重新选择有效来源';
  if (!line.amount || !line.sourceAmount || !line.sourceRemaining) return '缺少来源金额，请刷新后重试';
  if (statement && !new Money(line.amount).eq(line.sourceAmount)) return '须等于来源原单金额';
  if (statement && (line.sourceType === 'SALE' || line.sourceType === 'SALE_RETURN')) {
    if (!/^[1-9]\d*$/.test(line.sourceId) || (line.sourceVersion ?? -1) < 0) return '请重新选择有效来源';
    const amount = new Money(line.amount);
    if (!amount.eq(line.sourceRemaining)) return '出库或退货行已被占用，请重新选择';
    if (line.sourceType === 'SALE_RETURN' ? amount.gte(0) : amount.lte(0)) return '销售出库应为正数，客户退货应为负数';
  }
  if (!statement && new Money(line.amount).gt(line.sourceRemaining)) return '超过可用金额 ' + displayDecimal(line.sourceRemaining);
}

// 调减费用或预收预付抵扣占用双方额度，正向加费只占来源。编辑时只加回本行原占用。
export function matchLimit(source?: string, target?: string, reserved = '0', surcharge = false) {
  if (!source || !target) return;
  const available = surcharge ? new Money(source) : Money.min(source, target);
  return available.plus(reserved).toFixed(2);
}

export function matchIssue(value: string, limit?: string) {
  if (!/^\d{1,15}(?:\.\d{1,2})?$/.test(value) || !/[1-9]/.test(value)) return '请填写正数，最多 15 位整数、2 位小数';
  if (!limit) return '请先选择有可用额度的目标单据';
  if (new Money(value).gt(limit)) return '超出本次可用额度 ' + displayDecimal(limit);
}
export function amounts(lines: Line[], rate?: string) {
  if (!lines.length || lines.some((line) => !line.amount || numberIssue(line.amount, 'amount', true))) return {};
  const total = lines.reduce((sum, row) => sum.plus(row.amount!), new Money(0));
  const base = rate && !numberIssue(rate, 'exchangeRate', false) ? total.times(rate).toFixed(2, Money.ROUND_HALF_UP) : undefined;
  return { totalAmount: total.toFixed(2), baseAmount: base };
}
