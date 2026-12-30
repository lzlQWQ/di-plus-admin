import { effectScope } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '/@/api/business/product/item/item-model';
import { useItemColors, useItemSizes, useSkuReferences } from '../components/variant-reference';
import { childChoices, useChildChoices } from '../components/child-sku-options';

vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true, canViewField: () => true }),
}));

const item: Item = {
  id: 'it1',
  code: 'KH-T1',
  name: '停用色码测试款',
  colors: [
    { id: 'ic-off', colorId: 'c1', code: 'C1', name: '停用蓝', disabledFlag: true },
    { id: 'ic-on', colorId: 'c2', code: 'C2', name: '启用红', disabledFlag: false },
  ],
  sizes: [
    { id: 'is-off', sizeId: 'z0', code: 'S', name: '停用S', disabledFlag: true },
    { id: 'is-on', sizeId: 'z1', code: 'M', name: '启用M', disabledFlag: false },
  ],
  skus: [
    { id: 'sku1', itemId: 'it1', itemColorId: 'ic-off', itemSizeId: 'is-on', disabledFlag: false, barcode: 'BC1' },
    { id: 'sku2', itemId: 'it1', itemColorId: 'ic-on', itemSizeId: 'is-off', disabledFlag: false, barcode: 'BC2' },
  ],
} as unknown as Item;

const scopes: ReturnType<typeof effectScope>[] = [];
function scopeRun<T>(fn: () => T): T {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(fn)!;
}

afterEach(() => {
  while (scopes.length) scopes.pop()!.stop();
});

describe('停用款内色码行不投影标准档案动态值', () => {
  it('useItemColors/useItemSizes 对停用行和无 FK 手填行返回占位但保留列，启用行正常显示', () => {
    const rows = [
      { colorId: 'c1', disabledFlag: true },
      { colorId: 'c2', disabledFlag: false },
      { colorId: undefined, disabledFlag: false },
    ];
    const colors = scopeRun(() => useItemColors<typeof rows[number]>({ rows: () => rows, id: r => r.colorId }));
    expect(colors.columns.value.length).toBe(1);
    expect(colors.columns.value[0].companyDisplay(rows[0])).toBe('—');
    expect(colors.columns.value[0].companyDisplay(rows[1])).toBe('颜色 #c2');
    expect(colors.columns.value[0].companyDisplay(rows[2])).toBe('—');

    const sizeRows = [
      { sizeId: 'z0', disabledFlag: true },
      { sizeId: 'z1', disabledFlag: false },
    ];
    const sizes = scopeRun(() => useItemSizes<typeof sizeRows[number]>({ rows: () => sizeRows, id: r => r.sizeId }));
    expect(sizes.columns.value[0].companyDisplay(sizeRows[0])).toBe('—');
    expect(sizes.columns.value[0].companyDisplay(sizeRows[1])).toBe('尺码 #z1');
  });

  it('SKU 规格引用在规格未停用时仍按所属款内行启停决定色码来源显示', () => {
    type SkuRow = { itemColorId: string; itemSizeId: string };
    const skuRows: SkuRow[] = [
      { itemColorId: 'ic-off', itemSizeId: 'is-on' },
      { itemColorId: 'ic-on', itemSizeId: 'is-off' },
    ];
    const refs = scopeRun(() => useSkuReferences<SkuRow>({
      rows: () => skuRows, item: () => item, axis: row => row, sku: () => undefined,
      barcode: () => false, price: () => false, dimensions: true,
    }));
    const colorCol = refs.columns.value.find(c => String(c.dataIndex).startsWith('ref.color'))!;
    const sizeCol = refs.columns.value.find(c => String(c.dataIndex).startsWith('ref.size'))!;
    expect(colorCol).toBeTruthy();
    expect(sizeCol).toBeTruthy();
    expect(colorCol.companyDisplay(skuRows[0])).toBe('—');
    expect(sizeCol.companyDisplay(skuRows[0])).toBe('尺码 #z1');
    expect(colorCol.companyDisplay(skuRows[1])).toBe('颜色 #c2');
    expect(sizeCol.companyDisplay(skuRows[1])).toBe('—');
    expect(refs.colorText(item.colors![0])).toBe('');
    expect(refs.colorText(item.colors![1])).toContain('颜色 #c2');
  });

  it('子款下拉 Choice 分别记录色与码停用标记并在引用辅助文本中隐藏停用侧', () => {
    const choices = childChoices(item);
    expect(choices.length).toBe(2);
    expect(choices[0]).toMatchObject({ colorId: 'c1', colorDisabled: true, sizeId: 'z1', sizeDisabled: false });
    expect(choices[1]).toMatchObject({ colorId: 'c2', colorDisabled: false, sizeId: 'z0', sizeDisabled: true });

    const hooks = scopeRun(() => {
      const cc = useChildChoices(() => true, () => false);
      cc.candidates.value = { part1: choices };
      return cc;
    });
    const opts = hooks.options.value.part1;
    expect(opts[0].reference).not.toContain('颜色');
    expect(opts[0].reference).toContain('尺码 #z1');
    expect(opts[1].reference).toContain('颜色 #c2');
    expect(opts[1].reference).not.toContain('尺码');
  });
});
