import { describe, expect, it } from 'vitest';
import { configs, labels, nextActions, materialOrderParams } from '../supply-meta';

describe('仓储、生产执行与内部结算', () => {
  it('制单按配码行可选，报工与验收仅继承，旧记录仍可不关联', () => {
    for (const [kind, definition] of Object.entries(configs)) {
      expect(definition.read.includes('mpsLineId')).toBe(['Schedule', 'Progress', 'Outsource', 'Accept'].includes(kind));
      expect(definition.write.includes('mpsLineId')).toBe(['Schedule', 'Outsource'].includes(kind));
      expect(definition.required).not.toContain('mpsLineId');
    }
    expect(configs.Progress.sources).toEqual(['schedule']);
    expect(configs.Accept.sources).toEqual(['outsource']);
    expect(configs.Schedule.write).not.toContain('scheduleLocked');
  });
  it('按订单用料和配码行联动制单，补料仅按生产行，退料只读', () => {
    const parent = '9007199254740993111';
    const bomId = '9007199254740993112';
    expect(materialOrderParams('Issue', { demand: '18/' + bomId + '/' + parent })).toEqual({ parent, bomId });
    expect(materialOrderParams('Issue', { demand: '18/' + bomId }).parent).toBeUndefined();
    expect(materialOrderParams('Extra', { productionId: parent })).toEqual({ parent });
    expect(materialOrderParams('Refund', { productionId: parent }).parent).toBeUndefined();
    expect(configs.Issue.write).toContain('mpsId');
    expect(configs.Extra.write).toContain('mpsId');
    expect(configs.Refund.read).toContain('mpsId');
    expect(configs.Refund.write).not.toContain('mpsId');
  });
  it('每种业务独立登记字段，编号、状态及审计仅展示', () => {
    expect(Object.keys(configs)).toHaveLength(24);
    for (const key of ['Warehouse', 'Bin', 'Grant']) expect(configs[key]).toBeUndefined();
    expect(configs.Receipt.required).toContain('warehouseId');
    expect(configs.Inbound.required).toContain('binId');
    for (const meta of Object.values(configs)) {
      for (const key of meta.required) expect(meta.write).toContain(key);
      for (const key of meta.write) expect(meta.read).toContain(key);
      for (const key of meta.read) expect(labels[key]).toBeTruthy();
      for (const key of ['number', 'status', 'balance', 'available', 'createTime', 'updateTime']) expect(meta.write).not.toContain(key);
      for (const source of meta.sources) expect(configs[source[0].toUpperCase() + source.slice(1)]).toBeDefined();
    }
  });
  it('不允许草稿直接过账，已冲销和已作废不再提供操作', () => {
    for (const meta of Object.values(configs)) {
      expect(nextActions(meta, 'DRAFT')).toEqual(['approve', 'void']);
      expect(nextActions(meta, 'APPROVED').includes('post')).toBe(meta.posting);
      expect(nextActions(meta, 'VOID')).toEqual([]);
      expect(nextActions(meta, 'REVERSED')).toEqual([]);
    }
  });
  it('只有付款可手填金额，单价只在工价审批可填', () => {
    for (const [kind, meta] of Object.entries(configs)) {
      expect(meta.write.includes('amount')).toBe(kind === 'Payment');
      expect(meta.write.includes('price')).toBe(kind === 'Rate');
    }
  });
});
