import { describe, expect, it } from 'vitest';
import {
  materialDifferences, materialRequest, refreshedMaterials,
  type MaterialPreview, type ProductionMaterial,
} from './quote-production';

const old = {
  id: '9007199254740999', materialId: '22', materialName: 'A', spec: '120g', quantity: '1.25000', price: '10', lossRate: '1',
  lineRemark: '原备注', rowExtensions: { second: ['2'], first: ['1'] },
};
const manual = { id: '32', materialId: '23', materialName: 'B', quantity: '3', price: '0' };
const quote = { id: '1', version: 7, status: 'DRAFT', styleId: '4', customerId: '6', lines: [old, manual] };
const source: ProductionMaterial = {
  bomId: '9007199254740997', bomVersion: 8, action: 'UPDATE', materialId: '22', materialName: 'A', spec: '120g',
  lineId: old.id, lineVersion: 2, accessoryFlag: false, unitName: '米', quantity: '1.25', price: '11.01', lossRate: '1',
};
const extra: ProductionMaterial = {
  bomId: '79', bomVersion: 0, action: 'ADD', materialId: '22', materialName: 'A', spec: '130g',
  accessoryFlag: false, unitName: '米', quantity: '2', price: '0',
};
const preview: MaterialPreview = {
  version: 7, bound: true, productionOrderId: '14', productionOrderVersion: 8, orderNo: 'DEMO',
  rows: [source, extra],
};

describe('报价按已审核生产单刷新', () => {
  it('按稳定原键识别可更新行与新增规格，未匹配原行保留', () => {
    const result = materialDifferences(quote, preview)!;
    expect(result.unmatched).toEqual([manual]);
    expect(result.rows[0].plan).toBe('更新原行');
    expect(result.rows[1].plan).toBe('新增缺项');
    expect(result.rows[0].oldPrice).toBe('10');
    expect(materialRequest(quote, preview, [1], false)).toBeUndefined();
    expect(materialRequest(quote, preview, [2], false)?.rows).toEqual([{ bomId: '79', bomVersion: 0, replace: false }]);
    expect(materialRequest(quote, preview, [1, 2], true)).toEqual({
      id: '1', version: 7, productionOrderId: '14', productionOrderVersion: 8,
      rows: [
        { bomId: source.bomId, bomVersion: 8, lineId: old.id, lineVersion: 2, replace: true },
        { bomId: '79', bomVersion: 0, replace: false },
      ],
    });
  });

  it('报价、生产单、BOM 和原行缺版本或不一致时不可选', () => {
    expect(materialDifferences({ ...quote, status: 'APPROVED' }, preview)).toBeUndefined();
    expect(materialDifferences({ ...quote, version: 6 }, preview)).toBeUndefined();
    expect(materialDifferences(quote, preview, { productionOrderId: '12', productionOrderVersion: 8 })).toBeUndefined();
    expect(materialDifferences(quote, preview, { productionOrderId: '14', productionOrderVersion: 9 })).toBeUndefined();
    for (const change of [
      { bomVersion: -1 }, { lineId: '1' }, { lineVersion: undefined }, { lineVersion: -1 }, { materialName: '' },
      { price: '' }, { unitName: '' }, { quantity: '0.00' }, { bomId: '00042' }, { materialId: '9223372036854775808' },
    ]) {
      expect(materialDifferences(quote, { ...preview, rows: [{ ...source, ...change }] })).toBeUndefined();
    }
    expect(materialDifferences({ ...quote, lines: [{ ...old, materialName: undefined }] }, preview)).toBeUndefined();
    expect(materialDifferences(quote, { ...preview, rows: [extra, extra] })).toBeUndefined();
  });

  it('同价与歧义禁止提交，同料同规格的不同来源只允许选一项', () => {
    const second = { ...source, bomId: '88', usageName: '里布' };
    expect(materialRequest(quote, { ...preview, rows: [source, second] }, [1, 2], true)).toBeUndefined();
    expect(materialRequest(quote, preview, [1, 1], true)).toBeUndefined();
    expect(materialRequest(quote, preview, [3], true)).toBeUndefined();
    expect(materialRequest(quote, preview, [], true)).toBeUndefined();
    const same: MaterialPreview = { ...preview, rows: [{ ...source, price: '10.000', action: 'SAME' }] };
    expect(materialDifferences(quote, same)?.rows[0].issue).toBe('与原行一致');
    expect(materialRequest(quote, same, [1], true)).toBeUndefined();
    const ambiguous: MaterialPreview = { ...preview, rows: [{ ...source, lineId: undefined, lineVersion: undefined, action: 'CONFLICT' }] };
    const duplicate = { ...quote, lines: [old, { ...old, id: '98' }] };
    expect(materialDifferences(duplicate, ambiguous)?.unmatched.length).toBe(2);
    expect(materialRequest(duplicate, ambiguous, [1], true)).toBeUndefined();
    const full = { ...quote, lines: Array.from({ length: 500 }, (_, index) => ({ ...manual, id: String(100 + index) })) };
    expect(materialRequest(full, { ...preview, rows: [extra] }, [1], false)).toBeUndefined();
  });

  it('保存回读核对版本、全部旧主键、未选行、动态值和新增行', () => {
    const request = materialRequest(quote, preview, [1, 2], true)!;
    const updated = { ...old, price: '11.01000000', rowExtensions: { first: ['1'], second: ['2'] } };
    const added = { id: '33', materialId: '22', spec: '130g', quantity: '2.0', price: '0.00000000' };
    const after = { ...quote, version: 8, lines: [updated, manual, added] };
    expect(refreshedMaterials(quote, preview, request, after)).toBe(true);
    for (const wrong of [
      { version: 9 }, { id: '9' }, { status: 'APPROVED' }, { lines: [old, manual, added] },
      { lines: [updated, { ...manual, quantity: '2' }, added] }, { lines: [updated, manual] },
      { lines: [{ ...updated, rowExtensions: {} }, manual, added] }, { lines: [manual, updated, added] },
      { lines: [updated, manual, { ...added, id: manual.id }] }, { lines: [updated, manual, { ...added, price: '1' }] },
    ]) expect(refreshedMaterials(quote, preview, request, { ...after, ...wrong })).toBe(false);
  });
});
