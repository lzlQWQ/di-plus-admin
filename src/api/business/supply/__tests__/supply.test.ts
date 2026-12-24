import { describe, expect, it } from 'vitest';
import { configs, labels, nextActions } from '../supply-meta';

describe('仓储、生产执行与内部结算', () => {
  it('每种业务独立登记字段，编号、状态及审计仅展示', () => {
    expect(Object.keys(configs)).toHaveLength(20);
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
