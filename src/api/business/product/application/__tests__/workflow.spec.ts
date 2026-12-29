import { describe, expect, it } from 'vitest';
import { applicationIdentity } from '/@/api/business/product/application/application-model';
import { flowInput, type Item } from '/@/api/business/product/item/item-model';

describe('款号申请和同类款批次', () => {
  const first = { id: '9007199254740993', version: 4, name: '来源' } as Item;
  const second = { id: '9007199254740994', version: 5, name: '目标' } as Item;
  it('保留字符串主键和所选版本，申请转款不带回其他业务字段', () => {
    expect(applicationIdentity(first)).toEqual({ id: '9007199254740993', version: 4 });
  });
  it('不允许把申请关联的只读报价号或原价格夹带进送审请求', () => {
    const row = { ...first, quoteNumber: 'BJ-001', price: '999' };
    expect(flowInput([row])).toEqual({ rows: [{ id: first.id, version: first.version }] });
  });
  it('仅给同类同步保留单独的来源身份，普通操作作用于全部所选行', () => {
    expect(flowInput([first, second], first.id)).toEqual({ source: applicationIdentity(first), rows: [applicationIdentity(second)] });
    expect(flowInput([first, second]).rows).toHaveLength(2);
  });
  it('拒绝外部来源、空目标和重复主键', () => {
    expect(() => flowInput([first], second.id)).toThrow();
    expect(() => flowInput([first], first.id)).toThrow();
    expect(() => flowInput([first, first])).toThrow();
  });
});
