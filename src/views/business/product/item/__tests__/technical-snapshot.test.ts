import { describe, expect, it } from 'vitest';
import { draftOf } from '/@/api/business/product/item/item-model';
import type { ProductSizePartMatrixVO } from '/@/api/business/product/size-part/size-part-model';
import { missingCrafts, missingSizes, type SuggestionOrigins } from '../components/technical-snapshot';

function fixture() {
  const draft = draftOf();
  draft.sizeGroupId = '200';
  draft.sizes = [{ sizeId: '9007199254740993', code: '小码', name: 'S', sortOrder: 1 }];
  const matrix: ProductSizePartMatrixVO = {
    category: { id: '42', version: 1, sizeGroupId: '200' },
    sizes: [
      { sizeId: '9007199254740993', code: 'S' },
      { sizeId: '9007199254740992', code: '小码' },
    ],
    rows: [
      {
        id: '123',
        version: 1,
        status: 1,
        name: ' 袖长 ',
        unit: 'cm',
        measureMethod: '后中量',
        sizeValues: [
          { sizeId: '9007199254740992', sizeValue: '66' },
          { sizeId: '9007199254740993', sizeValue: '61.0000' },
        ],
      },
    ],
  };
  return { draft, matrix };
}

describe('款号技术资料带入', () => {
  it('只按同组来源 ID 关联，保留改过的款码和既有行', () => {
    const { draft, matrix } = fixture();
    const origins: SuggestionOrigins = new WeakMap();
    const rows = missingSizes(draft, matrix, true, origins);
    expect(origins.get(rows[0])).toEqual({ recordId: '123', sizeId: '9007199254740993' });
    expect(rows).toEqual([{ position: '袖长', sizeCode: '小码', length: '61', remark: '后中量' }]);
    expect(missingSizes(draft, matrix, false)[0].remark).toBeUndefined();
    draft.measurements.push({ ...rows[0], length: '88' });
    expect(missingSizes(draft, matrix, true)).toEqual([]);
    expect(draft.measurements[0].length).toBe('88');
  });
  it('筛除缺失来源、停用、非厘米以及超出精度的尺寸', () => {
    const { draft, matrix } = fixture();
    const row = matrix.rows[0];
    for (const patch of [
      { status: 0 },
      { unit: '英寸' },
      { sizeValues: [] },
      { sizeValues: [{ sizeId: matrix.sizes[0].sizeId, sizeValue: '0.00001' }] },
    ]) {
      expect(missingSizes(draft, { ...matrix, rows: [{ ...row, ...patch }] }, true)).toEqual([]);
    }
    draft.sizeGroupId = '201';
    expect(missingSizes(draft, matrix, true)).toEqual([]);
  });
  it('工艺只复制可见名称和说明，不复制来源主键、附件或重复行', () => {
    const { draft } = fixture();
    const source = { id: '11', version: 2, name: '领口', description: '压线', remark: '内部资料' };
    draft.crafts.push({ position: '领口', instruction: '包边' });
    const origins: SuggestionOrigins = new WeakMap();
    const rows = missingCrafts(draft, [source, source, { ...source, description: null }, { ...source, description: '包边' }], origins);
    expect(origins.get(rows[0])).toEqual({ recordId: '11' });
    expect(rows).toEqual([
      { position: '领口', instruction: '压线' },
    ]);
  });
});
