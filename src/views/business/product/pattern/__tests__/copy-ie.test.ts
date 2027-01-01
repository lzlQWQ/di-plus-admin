import { describe, expect, it } from 'vitest';
import { blockReplace, canCopyIe, copiedBack, editableSheet, iePlan, isSheet, type IeRow, type Sheet } from '/@/constants/business/product/pattern/copy-ie';

const line = (id: string, sequence: string, node: string): IeRow => ({
  id, sequence, node, nodeApproved: false, operation: '合缝', motion: '平车', frequency: '1', seconds: '1.25',
  rate: '0.5', rateUnit: 'SECOND', standardSeconds: '1.25', price: '0.625',
});
const old = line('9007199254740993123', '1', '前身');
const a = line('9007199254740993124', '2', '袖');
const b = line('9007199254740993125', '3', '袖');
const target: Sheet = {
  id: '91', version: 3, itemId: '1', itemCode: 'A', patternCode: 'A1', revision: 'B', approved: false, ieApproved: false, actions: [old],
};
const source: Sheet = {
  ...target, id: '92', itemId: '2', itemCode: 'B', version: 0, approved: true, ieApproved: true,
  actions: [{ ...a, nodeApproved: true, rowExtensions: { ext_person: ['限制值'] } }, { ...b, nodeApproved: true }],
};
const pick = [b.id, a.id];

describe('复制版单工时', () => {
  it('逐项复核原单操作与八项动作的编辑权，不能仅凭复制授权', () => {
    const user = { permissionsReady: true, hasPermission: () => true, canViewField: () => true, canEditField: () => true };
    expect(canCopyIe(user)).toBe(true);
    for (const denied of ['product:pattern:query', 'product:pattern:update', 'product:pattern:copy', 'product:pattern:copyIe', 'product:item:query']) {
      expect(canCopyIe({ ...user, hasPermission: (key: string) => key !== denied })).toBe(false);
    }
    for (const denied of ['sequence', 'node', 'motion', 'operation', 'seconds', 'frequency', 'rate', 'rateUnit', 'actions']) {
      expect(canCopyIe({ ...user, canEditField: (_: string, key: string) => key !== denied })).toBe(false);
    }
    for (const denied of ['approved', 'ieApproved', 'nodeApproved', 'standardSeconds', 'price', 'itemId', 'code', 'revision', 'patternCode']) {
      expect(canCopyIe({ ...user, canViewField: (_: string, key: string) => key !== denied })).toBe(false);
    }
  });

  it('顺序与来源一致且只提交原键和版本，不传人员、审批或价格', () => {
    expect(iePlan(target, source, pick, false).input).toEqual({
      id: target.id, version: 3, sourceId: source.id, sourceVersion: 0, lineIds: [a.id, b.id], replace: false, targetLineIds: [old.id],
    });
    expect(iePlan(target, source, [a.id], true).input?.lineIds).toEqual([a.id]);
    expect(iePlan({ ...target, actions: [] }, source, [a.id], false).input?.targetLineIds).toEqual([]);
  });

  it('缺行、跨单、重复、失去单列、已审目标和库来源均禁止', () => {
    for (const keys of [[], [old.id], [a.id, a.id], [a.id, '999']]) expect(iePlan(target, source, keys, false).input).toBeUndefined();
    expect(iePlan(target, target, [old.id], false).input).toBeUndefined();
    for (const row of [{ ...target, approved: true }, { ...target, ieApproved: true }, { ...target, bankId: '5' }]) {
      expect(editableSheet(row)).toBe(false);
      expect(iePlan(row, source, pick, true).input).toBeUndefined();
    }
    expect(isSheet({ ...target, actions: [{ ...old, rate: undefined }] })).toBe(false);
    expect(isSheet({ ...target, actions: [{ ...old, nodeApproved: undefined }] })).toBe(false);
    expect(isSheet({ ...target, actions: [old, old] })).toBe(false);
  });

  it('保留已审批组和动态值，显式覆盖不接受空目标', () => {
    const frozen = { ...target, actions: [{ ...old, nodeApproved: true }] };
    const values = { ...target, actions: [{ ...old, rowExtensions: { ext_x: ['历史'] } }] };
    expect(blockReplace(values)).toContain('动态列');
    for (const row of [frozen, values, { ...target, actions: [] }]) {
      expect(iePlan(row, source, pick, true).input).toBeUndefined();
      expect(iePlan(row, source, pick, false).input?.replace).toBe(false);
    }
    const conflict = { ...target, actions: [{ ...old, node: a.node, nodeApproved: true }] };
    expect(iePlan(conflict, source, [a.id], false).input).toBeUndefined();
    expect(iePlan({ ...target, actions: [{ ...a, id: old.id }] }, source, [a.id], false).input).toBeUndefined();
  });

  it('追加后总数封顶 200，原行不会被自动省略', () => {
    const many = Array.from({ length: 199 }, (_, index) => line(String(index + 100), String(index), '领'));
    expect(iePlan({ ...target, actions: many }, source, pick, false).input).toBeUndefined();
    expect(iePlan({ ...target, actions: many }, source, [a.id], false).input?.targetLineIds.length).toBe(199);
  });

  it('重新查看须确认新版本和新行键，保护原价，禁止误认并发结果', () => {
    const input = iePlan(target, source, pick, false).input!;
    const first = { ...a, id: '601', price: '0.63000' };
    const next = { ...b, id: '602' };
    const result = { ...target, version: 4, actions: [old, first, next] };
    expect(copiedBack(target, source, input, result)).toBe(true);
    for (const changed of [
      { ...result, version: 5 }, { ...result, id: source.id }, { ...result, itemId: source.itemId },
      { ...result, actions: [old, a, next] }, { ...result, actions: [old, next, first] },
      { ...result, actions: [{ ...old, price: '2' }, first, next] }, { ...result, actions: [old, { ...first, nodeApproved: true }, next] },
    ]) expect(copiedBack(target, source, input, changed)).toBe(false);
    const overwrite = iePlan(target, source, [b.id], true).input!;
    expect(copiedBack(target, source, overwrite, { ...result, actions: [next] })).toBe(true);
    expect(copiedBack(target, source, overwrite, { ...result, actions: [old, next] })).toBe(false);
  });
});
