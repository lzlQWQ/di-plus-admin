import { describe, expect, it, vi } from 'vitest';
import { tradeFeeApi } from '/@/api/business/finance/tradefee/tradefee-api';
import { patch, type FeeRow, type InvoiceItem } from '/@/api/business/finance/tradefee/tradefee-model';
import { itemWriteIssue, previewHeader, previewInvoice } from '/@/views/business/finance/tradefee/components/invoice-items';
import { batchIssue, invoiceQuantityIssue, sameSource, sourceIssue } from '/@/views/business/finance/tradefee/components/source-selection';

const get = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: get }));
const invoice = '出口发票';
const sample = (id: string, changes: Partial<InvoiceItem> = {}): InvoiceItem => ({
  sourceId: '900719925474099' + id,
  sourceLineId: '922337203685477579' + id,
  sourceVersion: 4,
  sourceNumber: '出库' + id,
  goods: '示例' + id,
  customerId: '9223372036854775780',
  customerName: '示例客户',
  currencyCode: 'CNY',
  unit: '件',
  quantity: '1',
  price: '0.005',
  declarePrice: '0.005',
  amount: '0.01',
  ...changes,
});
const a = sample('1'),
  b = sample('2', { price: '0.015', declarePrice: '0.015', amount: '0.02' });
const old: FeeRow = { id: '9223372036854775800', kind: invoice, version: 6, itemized: true, invoiceItems: [a, b] };

describe('分行计价来源', () => {
  it('跨单、异价只供分行模式；所有源单按各自版本核对', () => {
    expect(batchIssue([a, b], true)).toContain('非同一出库单');
    expect(batchIssue([a, b], true, true)).toBe('');
    const same = sample('3', { sourceId: b.sourceId, sourceVersion: b.sourceVersion + 1 });
    expect(batchIssue([a, b, same], true, true)).toContain('来源已变更');
    expect(batchIssue([a, b, a], true, true)).toContain('已在明细中');
    expect(batchIssue([a, { ...b, sourceId: a.sourceId }], true, true)).toBe('');
    expect(batchIssue([a, { ...b, sourceId: a.sourceId }], true)).toContain('出库价不同');
  });
  it('同名客户按 ID 区分；币种、单位、版本与数量缺失或越界不接受', () => {
    for (const change of [
      { customerId: '9223372036854775781' },
      { customerName: '' },
      { customerId: undefined },
      { currencyCode: 'USD' },
      { currencyCode: '' },
      { currencyCode: 'C'.repeat(49) },
      { unit: '套' },
      { unit: undefined },
      { sourceVersion: undefined },
      { sourceVersion: -1 },
      { sourceVersion: 2147483648 },
      { quantity: '0' },
      { price: '0' },
      { sourceLineId: undefined },
      { quantity: '99999999999999' },
    ])
      expect(batchIssue([a, sample('2', { ...b, ...change })], true, true)).toBeTruthy();
    expect(
      batchIssue(
        Array.from({ length: 51 }, (_, i) => sample(String(i))),
        true,
        true
      )
    ).toContain('50');
  });
  it('复核真实来源快照，保留本地手改；同值不同十进制格式不导致失效', () => {
    const edited: InvoiceItem = { ...a, declarePrice: '125', remark: '已沟通' };
    expect(sameSource(edited, { ...a, price: '5E-3', quantity: '1.0' }, true)).toBe(true);
    for (const change of [
      { sourceId: '99' },
      { sourceLineId: '99' },
      { sourceVersion: 6 },
      { quantity: '1.01' },
      { unit: '个' },
      { price: '0.006' },
      { customerId: '45' },
      { currencyCode: 'USD' },
      { goods: '变更' },
      { customerName: '变更' },
      { sourceNumber: '变更' },
    ])
      expect(sameSource(a, { ...a, ...change }, true)).toBe(false);
  });
  it('仅分行候选携带模式，锁前复核按原始长键一次发起', async () => {
    get.mockResolvedValue({ data: [] });
    const route = '/admin/finance/tradefee/sources';
    await tradeFeeApi.sources(invoice, '单号');
    expect(get).toHaveBeenLastCalledWith(route, { kind: invoice, keyword: '单号' });
    await tradeFeeApi.sources(invoice, '', true, [a.sourceLineId!, b.sourceLineId!]);
    expect(get).toHaveBeenLastCalledWith(route, {
      kind: invoice,
      keyword: '',
      itemized: true,
      sourceLineIds: '9223372036854775791,9223372036854775792',
    });
  });
});

describe('分行计价和字段补丁', () => {
  it('出库可有 10 位小数，分行原价直接使用，手工覆盖才按 12 位整数、6 位小数限制', () => {
    const row = { ...a, price: '1.1234567891', declarePrice: '1.1234567891' };
    expect(sourceIssue(row, true)).toContain('票头精度');
    expect(batchIssue([row, b], true, true)).toBe('');
    expect(previewInvoice([row, b], true).total).toBe('1.14');
    expect(previewInvoice([row, b], true, [row, b]).total).toBe('1.14');
    expect(previewInvoice([row, b], true, [a, b]).invalid?.message).toContain('申报价');
    expect(previewInvoice([{ ...row, declarePrice: '1.1234567892' }, b], true).invalid?.message).toContain('申报价');
    const raw = '12345678912345678912345678.1234567891';
    expect(previewInvoice([{ ...a, quantity: '0.0000000001', price: raw, declarePrice: raw }], true).total).toBe('1234567891234567.89');
  });
  it('开票数量只在完成整组时限制 6 位小数，允许不同来源的小数尾差相抵', () => {
    const first = { ...a, quantity: '1.1000000001' };
    const second = { ...b, quantity: '1.8999999999' };
    expect(sourceIssue(first, true)).toContain('数量');
    expect(batchIssue([first, b], true, true)).toBe('');
    expect(invoiceQuantityIssue([first, b])).toContain('6 位小数');
    expect(invoiceQuantityIssue([first, second])).toBe('');
    expect(invoiceQuantityIssue([{ ...first, quantity: '1.0000010000' }, b])).toBe('');
  });
  it('统一价旧票按合计数量算金额，自动沿用 14 位出库价不作为手改上送', () => {
    const price = '12345678912345.123456';
    const row = { ...a, kind: invoice, price, declarePrice: price };
    expect(previewHeader(row).amount).toBe('12345678912345.12');
    expect(patch(row, undefined, () => true)).not.toHaveProperty('declarePrice');
    expect(previewHeader({ ...row, declarePrice: '12345678912345.1' }).issue).toContain('12 位');
    expect(previewHeader({ ...a, quantity: '2' }).amount).toBe('0.01');
    expect(previewInvoice([a, { ...a, sourceLineId: b.sourceLineId }], true).total).toBe('0.02');
  });
  it('行金额四舍五入到分后求和，最小金额和总额上限都校验', () => {
    const result = previewInvoice([a, b], true);
    expect([...result.amounts.values()]).toEqual(['0.01', '0.02']);
    expect(result.total).toBe('0.03');
    expect(result.invalid).toBeUndefined();
    for (const price of ['0.004999', '0', '-1', '', '1000000000000', '2.1234567']) {
      const invalid = previewInvoice([a, { ...b, declarePrice: price }], true);
      expect(invalid.invalid?.message).toContain('第 2 行');
      expect(invalid.total).toBeUndefined();
    }
    const large = { ...a, quantity: '100000000', declarePrice: '999999999999' };
    expect(previewInvoice([large], true).total).toBe('99999999999900000000.00');
    expect(previewInvoice([large, { ...large, sourceLineId: b.sourceLineId }], true).invalid?.message).toContain('合计');
    expect(previewInvoice([{ ...large, quantity: '100000001' }], true).invalid?.message).toContain('第 1 行');
  });
  it('逐行检查差异说明，不能拿票头事由顶替，也不读取未授权说明', () => {
    const item = { ...b, declarePrice: '0.016' };
    expect(previewInvoice([a, item], true).missing?.message).toContain('第 2 行');
    expect(previewInvoice([a, { ...item, remark: '价格变化' }], true).missing).toBeUndefined();
    expect(previewInvoice([a, { ...item, remark: '价格变化' }], false).missing?.message).toContain('权限');
    expect(previewInvoice([a, { ...item, remark: '示'.repeat(501) }], true).invalid?.message).toContain('500');
  });
  it('创建只发送业务类型、来源键和版本、核对币种及手工覆盖值，不混入旧票头或价格快照', () => {
    const draft = {
      kind: invoice,
      itemized: true,
      sourceId: '1',
      sourceLineId: '22',
      sourceVersion: 6,
      declarePrice: '6',
      invoiceItems: [a, { ...b, declarePrice: '0.02000', remark: ' 特批 ' }],
    };
    const keys = [a, b].map(({ sourceId, sourceLineId, sourceVersion, currencyCode }) => ({ sourceId, sourceLineId, sourceVersion, currencyCode }));
    expect(patch(draft, undefined, () => true)).toEqual({
      kind: invoice,
      invoiceItems: [keys[0], { ...keys[1], declarePrice: '0.02', remark: '特批' }],
    });
    expect(patch(draft, undefined, (key) => key !== 'sourceLineId')).toEqual({ kind: invoice });
    expect(patch(draft, undefined, (key) => !['declarePrice', 'remark'].includes(key))).toEqual({ kind: invoice, invoiceItems: keys });
  });
  it('旧票据只报被修改的原行，恢复原单价也要显式提交；清空与未提交分开', () => {
    const before = { ...old, invoiceItems: [{ ...a, declarePrice: '0.015', remark: '特批' }, b] };
    const draft = {
      ...before,
      invoiceItems: [
        { ...b, declarePrice: '0.01500' },
        { ...a, remark: ' ' },
      ],
    };
    const header = { id: old.id, version: old.version };
    expect(patch(draft, before, () => true)).toEqual({
      ...header,
      invoiceItems: [{ sourceLineId: a.sourceLineId, declarePrice: a.price, remark: '' }],
    });
    expect(patch(draft, before, (key) => key === 'remark')).toEqual({ ...header, invoiceItems: [{ sourceLineId: a.sourceLineId, remark: '' }] });
    expect(patch(draft, before, () => false)).toEqual(header);
    expect(patch(before, before, () => true)).toEqual(header);
  });
  it('撤销写权限时阻止丢失手改，旧票不得替换来源', () => {
    expect(itemWriteIssue([{ ...a, declarePrice: '1' }, b], undefined, () => false)).toContain('申报价权限');
    expect(itemWriteIssue([a, { ...b, remark: '修改' }], [a, b], () => false)).toContain('差异说明权限');
    expect(itemWriteIssue([a], [a, b], () => true)).toContain('不可增删');
    expect(itemWriteIssue([a, sample('3')], [a, b], () => true)).toContain('来源已变化');
    expect(itemWriteIssue([b, a], [a, b], () => false)).toBe('');
  });
});
