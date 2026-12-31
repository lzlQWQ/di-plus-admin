import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRequest, getDownload, postRequest, putRequest } from '/@/lib/axios';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { modules, designRights } from '/@/components/business/design/modules';
import { systemFields } from '/@/components/business/design/required-fields';
import { financeApi, type Kind } from '/@/api/business/finance/finance-api';
import {
  auditTime,
  invoiceBreakdown,
  config,
  amounts,
  numberIssue,
  valuesChanged,
  lineKeys,
  useFinanceAccess,
  operations,
  matchIssue,
  matchLimit,
  originIssue,
} from '/@/api/business/finance/finance-model';

const user = vi.hoisted(() => ({
  permissionsReady: true,
  denied: new Set<string>(),
  hasPermission(key: string) {
    return !this.denied.has(key);
  },
  canViewField(resource: string, key: string) {
    return !this.denied.has(resource + '.' + key);
  },
  canEditField(resource: string, key: string) {
    return !this.denied.has('write:' + resource + '.' + key);
  },
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/axios', () => ({
  getRequest: vi.fn(async () => ({ data: [] })),
  getDownload: vi.fn(),
  postRequest: vi.fn(async () => ({ data: { status: 'SUCCESS' } })),
  putRequest: vi.fn(),
}));
beforeEach(() => {
  user.permissionsReady = true;
  user.denied.clear();
  vi.clearAllMocks();
});

describe('财务复核与来源操作的固定路径', () => {
  it('分票只提交单据定位和分票数据，不推断或混用单票字段', async () => {
    const invoiceParts = [
      { invoiceNo: '001', invoiceAmount: '0.01' },
      { invoiceNo: '002', invoiceAmount: '999999999999999.98' },
    ];
    const row = { id: '9007199254740993', version: 5 };
    const total = '-999999999999999.99';
    expect(invoiceBreakdown(invoiceParts, total)).toEqual({ sum: '999999999999999.99', remaining: '0.00', error: '' });
    expect(invoiceBreakdown(invoiceParts, '1.00').error).toContain('合计');
    expect(invoiceBreakdown([invoiceParts[0], { ...invoiceParts[1], invoiceNo: ' 001 ' }], total).error).toContain('重复');
    expect(invoiceBreakdown([invoiceParts[0], { ...invoiceParts[1], invoiceNo: 'A、B' }], total).error).toContain('顿号');
    await financeApi('receivablestatement').reviewReceivable('invoice', [row], undefined, invoiceParts);
    expect(putRequest).toHaveBeenLastCalledWith('/admin/finance/receivablestatement/invoice', { documents: [row], invoiceParts });
    await financeApi('payablestatement').review('invoice', { ...row, invoiceParts });
    expect(putRequest).toHaveBeenLastCalledWith('/admin/finance/payablestatement/reviews/invoice', { ...row, invoiceParts });
  });
  it('应收独立授予票面金额，不能绕过明细金额查看权', () => {
    const { view } = useFinanceAccess('receivablestatement');
    expect(view('invoiceAmount')).toBe(true);
    user.denied.add('financeReceivablestatement.amount');
    expect(view('invoiceAmount')).toBe(false);
    expect(view('invoiceNo')).toBe(true);
  });
  it('预收审核只提交单据主键和版本，关闭与恢复分别授权', async () => {
    const service = financeApi('advance');
    const origin = {
      id: '9007199254740993',
      version: 5,
      number: 'XS-001',
      customerId: '42',
      customerName: '示例客户',
      totalAmount: '300',
      closed: false,
      poolVersion: 0,
      reservedAmount: '0',
      remainingAmount: '300.00',
      installmentCount: 0,
    };
    await service.reviewReceivable('financeApprove', [origin]);
    expect(putRequest).toHaveBeenCalledWith('/admin/finance/advance/financeApprove', {
      documents: [{ id: origin.id, version: 5 }],
      invoiceNo: undefined,
    });
    const body = { id: origin.id, version: 5, poolVersion: 0 };
    await service.changeAdvancePool(origin);
    expect(putRequest).toHaveBeenLastCalledWith('/admin/finance/advance/closePool', body);
    await service.changeAdvancePool({ ...origin, closed: true, poolVersion: 1 });
    expect(putRequest).toHaveBeenLastCalledWith('/admin/finance/advance/reopenPool', { ...body, poolVersion: 1 });
  });
  it('应付组单、发票审核和各单据图片槽独立匹配', async () => {
    await financeApi('receivablestatement').review('group', { lines: [] });
    expect(postRequest).toHaveBeenLastCalledWith('/admin/finance/receivablestatement/reviews/group', { lines: [] });
    await financeApi('payablestatement').review('group', { items: [] });
    expect(postRequest).toHaveBeenLastCalledWith('/admin/finance/payablestatement/reviews/group', { items: [] });
    await financeApi('prepayment').review('invoiceCheck', { id: '91' });
    expect(putRequest).toHaveBeenLastCalledWith('/admin/finance/prepayment/reviews/invoiceCheck', { id: '91' });
    for (const kind of ['receipt', 'receivableexpense', 'prepayment', 'payablestatement', 'payableexpense'] as const) {
      const api = financeApi(kind);
      await api.readEvidence('imageFileId1', '501', '51');
      expect(getRequest).toHaveBeenLastCalledWith('/admin/finance/' + kind + '/imageFileId1/files/501', { documentId: '51' }, { responseType: 'blob' });
      await api.downloadEvidence('imageFileId2', '502', '51');
      expect(getDownload).toHaveBeenLastCalledWith('/admin/finance/' + kind + '/imageFileId2/files/502', { documentId: '51', download: true });
    }
    expect(() => financeApi('receipt').review('group', {})).toThrow();
  });
});

const kinds: Kind[] = ['payableopening', 'payableadjust', 'payableexpense', 'receivableopening', 'advance', 'receivableadjust'];
const linked: Kind[] = ['receivablestatement', 'payablestatement', 'receipt', 'payout', 'prepayment'];
const id = '9007199254740993123';
describe('财务页面、授权与接口', () => {
  it('精确比较双方剩余额度，编辑只加回当前行原占用', () => {
    expect(matchLimit('3.03', '2.02', '1.10')).toBe('3.12');
    expect(matchLimit('1.23', '3.45')).toBe('1.23');
    expect(matchLimit('0', '0', '2.10')).toBe('2.10');
    expect(matchLimit('4', undefined, '2')).toBeUndefined();
    expect(matchLimit('31.97', '0', '3.56', true)).toBe('35.53');
    expect(matchLimit('31.97', '0', '3.56')).toBe('3.56');
    expect(matchIssue('999999999999999.99', '999999999999999.99')).toBeUndefined();
    expect(matchIssue('999999999999999.99', '999999999999999.98')).toContain('超出');
    for (const value of ['', '1E2', '0.001', '-0.01', '0', '1000000000000000']) expect(matchIssue(value, '5')).toBeTruthy();
  });
  it.each([...kinds, 'prepayment' as const])('%s 双向查询与发起、修改各自授权', (kind) => {
    const access = useFinanceAccess(kind);
    const doc = {
      id,
      version: 0,
      partnerId: '11',
      partnerType: access.meta.payable ? 'SUPPLIER' : 'CUSTOMER',
      currencyId: '22',
      status: 'POSTED',
      totalAmount: '23.00',
      lines: [{ sourceType: 'FABRIC_PURCHASE', sourceId: '82' }],
    };
    const source = kind === 'advance' || kind === 'payableexpense' || kind === 'prepayment';
    expect(access.canMatch(doc)).toBe(true);
    expect(access.canMatch({ ...doc, status: 'DRAFT' })).toBe(false);
    expect(access.canMatch({ ...doc, status: 'REVERSED' })).toBe(true);
    expect(access.writeMatch(doc, 'matchTargetId', true)).toBe(source);
    expect(access.writeMatch(doc, 'matchTargetId', false)).toBe(false);
    user.denied.add('write:' + access.meta.resource + 'Create.matchAmount');
    expect(access.writeMatch(doc, 'matchAmount', true)).toBe(false);
    expect(access.writeMatch(doc, 'matchAmount', false)).toBe(source);
    user.denied.add(access.meta.permission + 'matchUpdate');
    expect(access.writeMatch(doc, 'matchRemark', false)).toBe(false);
    user.denied.add(access.meta.permission + 'matchQuery');
    expect(access.canMatch(doc)).toBe(false);
    user.denied.clear();
    user.denied.add(access.meta.resource + '.amount');
    expect(access.canMatch(doc)).toBe(false);
    user.denied.clear();
    expect(access.canBringSubject(doc.partnerType)).toBe(true);
    expect(access.canBringSubject('FACTORY')).toBe(false);
    user.denied.add((access.meta.payable ? 'partnerSupplier' : 'customer') + '.voucherSubjectId');
    expect(access.canBringSubject(doc.partnerType)).toBe(false);
  });
  it('退货来源需能看到原出库金额和退货来源行，收回退货权限不影响直接出库', () => {
    const { canPick } = useFinanceAccess('receivablestatement');
    expect(canPick('SALE_RETURN', 'CUSTOMER', true)).toBe(true);
    for (const key of ['stockSalereturn.sourceLineId', 'stockSalereturn.styleId', 'stockSale.styleId']) {
      user.denied.add(key);
      expect(canPick('SALE_RETURN', 'CUSTOMER', true)).toBe(false);
      expect(canPick('SALE', 'CUSTOMER', true)).toBe(true);
      user.denied.clear();
    }
    user.denied.add('stockSale.amount');
    expect(canPick('SALE_RETURN', 'CUSTOMER', true)).toBe(false);
  });
  it.each(linked)('%s 来源查询权限、写权限及联动字段分离', async (kind) => {
    const access = useFinanceAccess(kind);
    const { meta, view, write, canPick, missing } = access;
    const partnerType = meta.payable ? 'SUPPLIER' : 'CUSTOMER';
    const sourceType = meta.originTypes[0];
    expect(missing()).toEqual([]);
    for (const key of ['sourceAmount', 'sourceRemaining', 'settled']) {
      expect(write(key, true)).toBe(false);
      expect(write(key, false)).toBe(false);
    }
    expect(view('settled')).toBe(meta.statement);
    expect(meta.required.includes('accountId')).toBe(meta.payment || kind === 'prepayment');
    expect(canPick('UNKNOWN', partnerType, true)).toBe(false);
    expect(canPick(sourceType, partnerType, true)).toBe(true);
    const query = { partnerId: id, partnerType, currencyId: '31', sourceType, keyword: '单据' };
    await financeApi(kind).origins(query);
    expect(getRequest).toHaveBeenCalledWith('/admin/finance/' + kind + '/origins', query);
    user.denied.add('write:' + meta.resource + 'Create.sourceId');
    expect(canPick(sourceType, partnerType, true)).toBe(false);
    expect(canPick(sourceType, partnerType, false)).toBe(true);
    user.denied.clear();
    for (const key of ['lines', 'sourceId', 'sourceType', 'sourceAmount', 'sourceRemaining', 'amount', 'partnerType', 'partnerId', 'currencyId']) {
      user.denied.add(meta.resource + '.' + key);
      expect(canPick(sourceType, partnerType, false)).toBe(false);
      expect(missing().length).toBeGreaterThan(0);
      user.denied.clear();
    }
    user.denied.add(meta.permission + 'source');
    expect(canPick(sourceType, partnerType, true)).toBe(false);
    expect(write('remark', false)).toBe(false);
    expect(view('sourceId')).toBe(true);
  });
  it.each(['receivablestatement', 'payablestatement'] as const)('%s 结算和撤销结算独立授权，已结算不能直接冲销', (kind) => {
    const { meta, allowed } = useFinanceAccess(kind);
    const row = {
      id,
      version: 0,
      partnerType: meta.payable ? 'SUPPLIER' : 'CUSTOMER',
      partnerId: '11',
      currencyId: '22',
      status: 'POSTED',
      settled: 'false',
    };
    const active = (settled?: string) => operations.filter((op) => allowed({ ...row, settled }, op));
    expect(active('false')).toEqual(['reverse', 'settle']);
    expect(active('true')).toEqual(['unsettle']);
    expect(active()).toEqual([]);
    user.denied.add(meta.permission + 'unsettle');
    expect(active('true')).toEqual([]);
    expect(allowed(row, 'settle')).toBe(true);
    user.denied.add(meta.resource + '.settled');
    expect(active('false')).toEqual([]);
  });
  it('收款复核目标结算状态和查询权，来源金额、版本逐行复核', () => {
    const access = useFinanceAccess('receipt');
    user.denied.add('financeReceivablestatement.settled');
    expect(access.canPick('receivablestatement', 'CUSTOMER', true)).toBe(false);
    expect(access.canPick('receivableopening', 'CUSTOMER', true)).toBe(true);
    user.denied.add('finance:receivableopening:query');
    expect(access.canPick('receivableopening', 'CUSTOMER', true)).toBe(false);
    const row = { sourceId: id, sourceType: 'receivableopening', sourceVersion: 0, amount: '7.50', sourceAmount: '18.02', sourceRemaining: '7.50' };
    expect(originIssue(row, false)).toBeUndefined();
    expect(originIssue({ ...row, amount: '7.51' }, false)).toContain('超过');
    expect(originIssue({ ...row, sourceVersion: undefined }, false)).toContain('重新选择');
    expect(originIssue(row, true)).toContain('原单金额');
    const returned = { ...row, sourceType: 'SALE_RETURN', amount: '-18.02', sourceAmount: '-18.02', sourceRemaining: '-18.02' };
    expect(originIssue(returned, true)).toBeUndefined();
    expect(originIssue({ ...returned, sourceRemaining: '0.00' }, true)).toContain('占用');
    expect(originIssue({ ...returned, sourceId: '00' + id }, true)).toContain('重新选择');
    expect(originIssue({ ...returned, sourceType: 'SALE' }, true)).toContain('正数');
    expect(originIssue({ ...returned, amount: '1', sourceAmount: '1', sourceRemaining: '1' }, true)).toContain('负数');
  });
  it('预付来源按对象、单据链字段与本位币授权分别过滤', () => {
    const { meta, canPick, missing } = useFinanceAccess('prepayment');
    const types = (partner: string) => meta.originTypes.filter((code) => canPick(code, partner, true));
    expect(types('SUPPLIER')).toEqual(['FABRIC_PURCHASE', 'ACCESSORY_PURCHASE', 'BUY']);
    expect(types('FACTORY')).toEqual(['PROCESS', 'MATERIAL']);
    expect(types('CUSTOMER')).toEqual([]);
    user.denied.add('fabricPurchaseLine.price');
    user.denied.add('cooperationBuy.extraFee');
    user.denied.add('cooperationProcess.amount');
    expect(types('SUPPLIER')).toEqual(['ACCESSORY_PURCHASE']);
    expect(types('FACTORY')).toEqual(['MATERIAL']);
    user.denied.add('basicCurrency.baseFlag');
    user.denied.add('order:accessorypurchase:query');
    expect(types('FACTORY')).toEqual([]);
    expect(missing()).toContain('source');
  });
  it('失去原采购范围时，即使有核销权也不能操作，不能借页签查询金额', () => {
    const { canMatch, allowed } = useFinanceAccess('prepayment');
    const doc = {
      id,
      version: 1,
      partnerId: '11',
      partnerType: 'SUPPLIER',
      currencyId: '22',
      status: 'POSTED',
      accountId: '25',
      totalAmount: '23.00',
      lines: [{ sourceType: 'FABRIC_PURCHASE', sourceId: '82', subjectId: '8' }],
    };
    expect(canMatch(doc)).toBe(true);
    expect(allowed(doc, 'reverse')).toBe(true);
    expect(canMatch({ ...doc, totalAmount: undefined })).toBe(false);
    expect(canMatch({ ...doc, lines: [{ sourceType: 'FABRIC_PURCHASE' }] })).toBe(false);
    expect(allowed({ ...doc, lines: undefined, totalAmount: undefined }, 'reverse')).toBe(false);
    user.denied.add('fabricPurchaseLine.price');
    expect(canMatch(doc)).toBe(false);
    expect(allowed(doc, 'reverse')).toBe(false);
  });
  it('付款允许选正向异常费，选用仍需费用单字段查看权', () => {
    const payout = useFinanceAccess('payout');
    expect(payout.canPick('payableexpense', 'FACTORY', true)).toBe(true);
    expect(useFinanceAccess('prepayment').canPick('payableexpense', 'FACTORY', true)).toBe(false);
    user.denied.add('financePayableexpense.amount');
    expect(payout.canPick('payableexpense', 'FACTORY', true)).toBe(false);
    expect(payout.canPick('payableopening', 'FACTORY', true)).toBe(true);
  });
  it('每个页面的个人表格、字段设计和必填登记均独立', () => {
    const ids = Object.values(TABLE_ID_CONST.BUSINESS);
    for (const kind of [...kinds, ...linked]) {
      const { tableId, resource, title, permission, headers, required } = config(kind);
      expect(ids.filter((value) => value === tableId)).toHaveLength(1);
      expect(modules[resource]).toEqual({ source: resource, title, path: '/business/finance/' + kind + '/list', permission: 'finance:' + kind });
      expect(permission).toBe('finance:' + kind + ':');
      expect(systemFields(resource)).toEqual(expect.arrayContaining(['number', 'lines', ...headers.filter((f) => required.includes(f))]));
      user.denied.add('design:' + resource + ':rows');
      expect(designRights(resource, user).rows).toBe(false);
      expect(designRights(resource, user).fields).toBe(true);
    }
  });
  it.each([...kinds, ...linked])('%s 选项、变更记录、模板、纠错和状态动作保留长主键', async (kind) => {
    const path = '/admin/finance/' + kind;
    const api = financeApi(kind);
    api.options('partnerId', 'CUSTOMER', '甲', id);
    expect(getRequest).toHaveBeenLastCalledWith(path + '/partnerId/options', { partnerType: 'CUSTOMER', keyword: '甲', selectedId: id });
    api.history(id);
    expect(getRequest).toHaveBeenLastCalledWith(path + '/' + id + '/history');
    api.importer.downloadTemplate();
    expect(getDownload).toHaveBeenLastCalledWith(path + '/import-template');
    await api.columns();
    expect(getRequest).toHaveBeenLastCalledWith(path + '/import-columns');
    const rows = [{ rowNumber: 5, data: { groupKey: '001', amount: '100.00', subjectId: '0001' } }];
    expect(await api.importer.importRows(rows)).toEqual({ status: 'SUCCESS' });
    expect(postRequest).toHaveBeenLastCalledWith(path + '/imports', { rows });
    const doc = { id, version: 0, remark: '不应回传' };
    for (const op of operations) {
      api.transition(op, doc);
      expect(postRequest).toHaveBeenLastCalledWith(path + '/transitions/' + op, { id, version: 0 });
    }
    const config = { params: { pageActions: '{"revision":3,"copy":true}' } };
    api.save({ id, version: 0, extensions: { sample: ['0'] } }, config);
    expect(putRequest).toHaveBeenLastCalledWith(path, { id, version: 0, extensions: { sample: ['0'] } }, config);
  });
  it('操作、状态和版本必须同时允许，冲销权限独立', () => {
    const { allowed } = useFinanceAccess('advance');
    const row = { id, version: 0, status: 'POSTED', partnerType: 'CUSTOMER', partnerId: '28', currencyId: '46', accountId: '31' };
    expect(operations.filter((op) => allowed(row, op))).toEqual(['reverse']);
    expect(operations.filter((op) => allowed({ ...row, status: 'DRAFT' }, op))).toEqual(['approve', 'void']);
    expect(operations.filter((op) => allowed({ ...row, status: 'APPROVED' }, op))).toEqual(['unapprove']);
    expect(operations.filter((op) => allowed({ ...row, status: 'APPROVED', financeApproveTime: '2026-12-29 10:00:00' }, op))).toEqual(['post']);
    expect(operations.filter((op) => allowed({ ...row, status: 'REVERSED' }, op))).toHaveLength(0);
    expect(allowed({ ...row, version: undefined }, 'reverse')).toBe(false);
    expect(allowed({ ...row, lines: [{ amount: '2' }] }, 'reverse')).toBe(false);
    expect(allowed({ ...row, partnerId: undefined }, 'reverse')).toBe(false);
    user.denied.add('financeAdvance.date');
    expect(allowed(row, 'reverse')).toBe(false);
    expect(allowed({ ...row, status: 'APPROVED' }, 'unapprove')).toBe(true);
    user.denied.clear();
    user.denied.add('finance:advance:reverse');
    expect(allowed(row, 'reverse')).toBe(false);
    expect(allowed({ ...row, status: 'APPROVED', financeApproveTime: '2026-12-29 10:00:00' }, 'post')).toBe(true);
    user.denied.add('financeAdvance.status');
    expect(allowed({ ...row, status: 'APPROVED', financeApproveTime: '2026-12-29 10:00:00' }, 'post')).toBe(false);
  });
  it('按操作、字段、来源与明细组授权，新增修改分离', () => {
    const { view, write, partners, missing } = useFinanceAccess('payableadjust');
    user.permissionsReady = false;
    expect(write('amount', true)).toBe(false);
    expect(view('amount')).toBe(false);
    user.permissionsReady = true;
    expect(missing()).toHaveLength(0);
    user.denied.add('write:financePayableadjustCreate.lines');
    for (const key of lineKeys) {
      expect(write(key, true)).toBe(false);
      expect(write(key, false)).toBe(true);
    }
    user.denied.add('partnerFactory.code');
    expect(partners()).toEqual(['SUPPLIER']);
    expect(view('partnerId', 'FACTORY')).toBe(false);
    expect(view('partnerId', 'SUPPLIER')).toBe(true);
    user.denied.add('supplySubject.status');
    expect(write('subjectId', false)).toBe(false);
    user.denied.add('basicCurrency.name');
    expect(view('currencyId')).toBe(false);
    expect(view('balance')).toBe(false);
    user.denied.add('financePayableadjust.lines');
    expect(view('amount')).toBe(false);
    for (const key of ['number', 'status', 'baseAmount', 'totalAmount', 'balance', 'createTime', 'approveTime', 'postTime', 'reverseTime']) {
      expect(write(key, false)).toBe(false);
      expect(write(key, true)).toBe(false);
    }
  });
  it('收款账户仅用于预收款，校验银行账号与客户档案', () => {
    const { view, missing } = useFinanceAccess('advance');
    expect(view('accountId')).toBe(true);
    expect(useFinanceAccess('receivableopening').view('accountId')).toBe(false);
    user.denied.add('customer:archive:query');
    user.denied.add('basicBankAccount.name');
    expect(missing()).toEqual(expect.arrayContaining(['accountId', 'partnerId']));
  });
  it('清空显式提交，未更改精度、未授权值不回传', () => {
    expect(valuesChanged({ id, amount: '1.00', reason: '   ', subjectId: '3' }, { amount: '1', reason: '旧值' }, ['amount', 'reason'])).toEqual({
      reason: null,
    });
    expect(valuesChanged({ id, subjectId: id, amount: '-1234.01' }, undefined, lineKeys)).toEqual({ subjectId: id, amount: '-1234.01' });
  });
  it('金额和汇率禁止超精度，按整单四舍五入，不经浮点转换', () => {
    expect(numberIssue('0.00', 'amount', true)).toBeTruthy();
    expect(numberIssue('-0.01', 'amount', false)).toBeTruthy();
    expect(numberIssue('-0.01', 'amount', true)).toBeUndefined();
    expect(numberIssue('999999999999.99', 'amount', true)).toBeUndefined();
    for (const value of ['1000000000000', '1.121', '1E8']) expect(numberIssue(value, 'amount', true)).toBeTruthy();
    for (const value of ['1000000', '-1', '0.0000001', '0']) expect(numberIssue(value, 'exchangeRate', false)).toBeTruthy();
    expect(amounts([{ amount: '0.01' }, { amount: '0.01' }], '0.5')).toEqual({ totalAmount: '0.02', baseAmount: '0.01' });
    expect(amounts([{ amount: '-0.01' }], '0.5').baseAmount).toBe('-0.01');
    expect(amounts([{ amount: '1' }, {}], '1')).toEqual({});
    expect(
      amounts(
        Array.from({ length: 500 }, () => ({ amount: '999999999999.99' })),
        '1'
      ).totalAmount
    ).toBe('499999999999995.00');
  });
});

it('财务单据的审计时间兼容两种格式且不改变业务时区', () => {
  expect(auditTime('2026-12-28T12:59:28')).toBe('2026-12-28 12:59:28');
  expect(auditTime('2026-12-28 12:59:28')).toBe('2026-12-28 12:59:28');
  expect(auditTime(null)).toBe('—');
});
