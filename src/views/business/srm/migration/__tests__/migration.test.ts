import { describe, expect, it, vi } from 'vitest';
import { checkBalance, inputColumns, parseSource, sourceText } from '/@/constants/business/srm/migration/migration-const';
import { migrationApi } from '/@/api/business/srm/migration/migration-api';
import { getRequest, postRequest } from '/@/lib/axios';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn() }));
const when = '2026-12-27 11:00:00';
const all = () => true;
const sourceKey = '000019';
const target = '9007199254740993001';
const common = '源业务键\t源更新时间';
const identity = sourceKey + '\t' + when;

describe('受控来源表', () => {
  it('按中文列名定位，保留原始长编码、字符串标识及开票零值', () => {
    const code = '0'.repeat(63) + 'A';
    const text = '\uFEFF目标ID\t' + common + '\t原开票值\t原编码\r\n' + target + '\t' + identity + '\t0\t' + code + '\r\n';
    expect(parseSource(text, inputColumns('SUPPLIER', all))).toEqual({
      lines: [{ targetId: target, sourceId: sourceKey, sourceTime: when, invoice: '0', code }],
    });
  });
  it('原始十项分别存储，未评留空，零分是有效值', () => {
    const cols = inputColumns('SCORE', all);
    expect(cols.filter((c) => c.score)).toHaveLength(10);
    const { lines } = parseSource(common + '\t样品交期\t设计价格\t质量\n' + identity + '\t0\t\t7.5', cols);
    expect(lines[0].scores).toEqual({ ypjq: '0', zl: '7.5' });
    expect(sourceText(lines[0], 'scores')).toBe('样品交期 0、质量 7.5');
  });
  it('未授权列、误贴的其他对象列、重复列、列数不齐均整批拦截', () => {
    const cols = inputColumns('SUPPLIER', (key) => key !== 'creditCode');
    for (const key of ['信用代码', '质量', '源业务键', '__proto__']) {
      expect(parseSource(common + '\t' + key + '\n' + identity + '\tx', cols).issue).toContain('表头');
    }
    expect(parseSource(common + '\n' + identity + '\n' + sourceKey, cols)).toMatchObject({ lines: [], issue: expect.stringContaining('第 2 条') });
  });
  it('不静默丢弃重复、缺失和不可读行', () => {
    const text = common + '\t不可读\n' + identity + '\t否\n' + identity + '\t0\n\t\t是';
    const { lines } = parseSource(text, inputColumns('PERSON', all));
    expect(lines).toHaveLength(3);
    expect(lines[0]).toEqual(lines[1]);
    expect(lines[2]).toEqual({ unreadable: true });
    expect(sourceText(lines[0], 'unreadable')).toBe('否');
  });
  it('仅整档状态保持布尔值，非法布尔值和失真主键拒绝发送', () => {
    const cols = inputColumns('RECONCILE', all);
    const data = common + '\t仅整档状态\t档案ID\n' + identity;
    expect(parseSource(data + '\t是\t2', cols).lines[0].wholeOnly).toBe(true);
    expect(parseSource(data + '\t可\t2', cols).issue).toContain('仅整档状态');
    expect(parseSource(data + '\t1\t2E+10', cols).issue).toContain('科学计数法');
  });
  it('保留满批 500 条并拒绝超量、非法时间', () => {
    const cols = inputColumns('CATEGORY', all);
    const text = common + ('\n' + identity).repeat(500);
    expect(parseSource(text, cols).lines).toHaveLength(500);
    expect(parseSource(text + '\n' + identity, cols).issue).toContain('500');
    expect(parseSource(common + '\n' + identity.replace('12-27', '02-31'), cols).issue).toContain('时间');
  });
  it('中文合作状态按现有枚举准确转换，未知的来源原文仍交给预检', () => {
    const rows = ['正式合作', 'PAUSED', '待核对'].map((state) => identity + '\t' + state);
    const { lines } = parseSource(common + '\t原合作状态\n' + rows.join('\n'), inputColumns('RELATION', all));
    expect(lines.map((line) => line.cooperationState)).toEqual(['FORMAL', 'PAUSED', '待核对']);
    expect(lines.map((line) => sourceText(line, 'cooperationState'))).toEqual(['正式合作', '暂停合作', '待核对']);
  });
});
describe('按批次确认及只读对账', () => {
  const batch = { id: target, version: 0, totalCount: 3, successCount: 1, skipCount: 2, failCount: 0, batchNo: 'S-1' };
  it('缺失统计不作为零，核对成功、跳过、失败合计', () => {
    expect(checkBalance(batch)).toBe(true);
    expect(checkBalance({ ...batch, failCount: 1 })).toBe(false);
    expect(checkBalance({ ...batch, failCount: undefined })).toBeUndefined();
  });
  it('受控操作只发送本地版本及指定异常行，不回传来源值', () => {
    migrationApi.detail(batch.id);
    migrationApi.retry(batch);
    migrationApi.resolve(batch, '12', '重复来源');
    migrationApi.importBatch(batch);
    expect(getRequest).toHaveBeenCalledWith('/admin/srm/migration/' + target);
    const ref = { id: target, version: 0 };
    expect(vi.mocked(postRequest).mock.calls).toEqual([
      ['/admin/srm/migration/rechecks', ref],
      ['/admin/srm/migration/exclusions', { ...ref, lineId: '12', reason: '重复来源' }],
      ['/admin/srm/migration/confirmations', ref],
    ]);
  });
});
