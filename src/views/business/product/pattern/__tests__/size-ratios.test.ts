import { describe, expect, it } from 'vitest';
import type { SizeRatioDetail } from '/@/api/business/product/pattern/pattern-model';
import { importColumns, ratioAccess, ratioPlan, validateDetail, type RatioDraft, type RatioPatch } from '../size-ratio-model';

const source: SizeRatioDetail = {
  id: '9007199254740997', version: 3, itemId: '9007199254740998', itemVersion: 5,
  itemCode: '001', patternCode: '002', revision: '03', approved: false, ieApproved: false,
  rows: [
    { id: '915', itemSizeId: '9007199254740999', itemSizeVersion: 6, sizeCode: '01', sizeName: '中', disabled: false, coefficient: '0.1000' },
    { itemSizeId: '9007199254741000', itemSizeVersion: 4, sizeCode: '02', sizeName: '中', disabled: false },
    { id: '917', itemSizeId: '9007199254741001', itemSizeVersion: 9, sizeCode: '03', sizeName: '大', disabled: true, coefficient: '0.2000' },
  ],
};
const draft = (): RatioDraft[] => structuredClone(source.rows);
const plan = (rows: RatioDraft[], show = true, extra: RatioPatch = () => false) => ratioPlan(source, rows, extra, show);
const rights = (deny = '') => ratioAccess({
  permissionsReady: true,
  hasPermission: (key: string) => key !== deny,
  canViewField: (resource: string, key: string) => resource + '.' + key !== deny,
  canEditField: (resource: string, key: string) => resource + '.' + key + '.edit' !== deny,
});

describe('独立版单尺码比', () => {
  it('逐项重核原版、款号、尺码、编辑、导入和合计权', () => {
    expect(rights()).toEqual({ read: true, edit: true, upload: true, total: true });
    for (const key of ['product:pattern:query', 'product:item:query', 'productItem.code', 'productItem.sizes',
      'productItemSize.disabledFlag', 'productPattern.sizes', 'productPattern.sizeName', 'productPattern.ratio',
      'productPattern.ratioItemSizeId', 'productPattern.ratioCoefficient', 'productPattern.sizeRatios']) {
      expect(rights(key)).toEqual({ read: false, edit: false, upload: false, total: false });
    }
    for (const key of ['product:pattern:update', 'productPattern.sizeRatios.edit', 'productPattern.ratioCoefficient.edit']) {
      expect(rights(key)).toEqual({ read: true, edit: false, upload: false, total: true });
    }
    expect(rights('product:pattern:importSizeRatios').upload).toBe(false);
    expect(rights('productPattern.ratioTotal').total).toBe(false);
    expect(rights('product:pattern:import').upload).toBe(true);
  });

  it('回读拒绝换版、换款、键重复及版本倒退', () => {
    expect(validateDetail(source, source)).toBe(true);
    const newer = { ...source, version: 4 };
    expect(validateDetail(source, newer)).toBe(false);
    expect(validateDetail(source, newer, true)).toBe(true);
    expect(validateDetail(newer, source, true)).toBe(false);
    expect(validateDetail(source, { ...source, itemId: '9' }, true)).toBe(false);
    expect(validateDetail(source, { ...source, revision: '3' })).toBe(false);
    expect(validateDetail(source, { ...source, rows: [source.rows[0], source.rows[0]] })).toBe(false);
    expect(validateDetail(source, { ...source, rows: [{ ...source.rows[2], id: undefined }] })).toBe(false);
  });

  it('同名尺码以真实款码键区分，逆序和等值小数不触发保存，零可登记', () => {
    const rows = draft().reverse();
    rows[2].coefficient = '0.1';
    expect(plan(rows).dirty).toBe(false);
    expect(plan(rows).total).toBe('0.3');
    expect(plan(rows, false).total).toBeUndefined();
    rows[1].coefficient = '0';
    expect(plan(rows).input).toEqual({
      version: 3, itemVersion: 5, rows: [{ itemSizeId: '9007199254741000', itemSizeVersion: 4, coefficient: '0', remove: false }],
    });
    rows[1].coefficient = '999999999999.9999';
    expect(plan(rows).total).toBe('1000000000000.2999');
  });

  it('空白、负值、超精度、指数、外款键、停用改值与少行均不提交', () => {
    const rows = draft();
    for (const bad of ['', '-1', '+1', '1e3', '1.45678', '.5', '1000000000000', null]) {
      rows[0].coefficient = bad;
      expect(plan(rows).input).toBeUndefined();
    }
    expect(plan(draft().slice(1)).input).toBeUndefined();
    const changed = draft();
    changed[2].coefficient = '2';
    expect(plan(changed).input).toBeUndefined();
    changed[1].itemSizeId = '100';
    expect(plan(changed).input).toBeUndefined();
  });

  it('只能显式清除已存系数，不提交用户界面其他信息', () => {
    const rows = draft();
    rows[2].remove = true;
    expect(plan(rows).input?.rows).toEqual([{ itemSizeId: '9007199254741001', itemSizeVersion: 9, remove: true }]);
    expect(plan(rows).total).toBe('0.1');
    rows[2].remove = false;
    expect(plan(rows).dirty).toBe(false);
    rows[1].remove = true;
    expect(plan(rows).input).toBeUndefined();
  });

  it('动态列按新增和修改过滤，空白候选填写动态列须先补系数', () => {
    const patch: RatioPatch = (group, row, previous, change) => {
      expect(group).toBe('sizeRatios');
      if (!(row as RatioDraft).rowExtensions) return false;
      expect(!!previous).toBe(!!(row as RatioDraft).id);
      Object.assign(change, { rowExtensions: { ext_a: ['测试'] } });
      return true;
    };
    const rows = draft();
    rows[0].rowExtensions = { ext_a: ['测试'], other: ['未授权'] };
    expect(plan(rows, true, patch).input?.rows[0].rowExtensions).toEqual({ ext_a: ['测试'] });
    rows[1].rowExtensions = { ext_a: ['测试'] };
    expect(plan(rows, true, patch).input).toBeUndefined();
    expect(importColumns.map((c) => c.field)).toEqual(['itemCode', 'patternCode', 'revision', 'sizeCode', 'coefficient', 'total']);
  });
});
