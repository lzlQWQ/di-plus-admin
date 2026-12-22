import { describe, expect, it } from 'vitest';
import { buildItemInput, draftOf, identity, replacePhoto, skuLabel, type Item } from '/@/api/business/product/item/item-model';

const allow = () => true;
const item: Item = {
  id: '2135266565061345281',
  version: 3,
  code: 'A001',
  name: '上衣',
  tagPrice: '12.3400',
  colors: [{ id: '1', version: 2, code: 'R', name: '红', sortOrder: 1, disabledFlag: false }],
  sizes: [{ id: '2', version: 4, code: 'M', name: '中', sortOrder: 1, outPrice: '1.2300' }],
  brands: [{ id: '3', version: 0, brandId: '10', brandName: '品牌甲', primaryFlag: true }],
  skus: [{ id: '4', version: 1, itemColorId: '1', itemSizeId: '2', itemBrandId: '3', barcode: 'B1', priceApprovedFlag: true }],
};

describe('款号编辑契约', () => {
  it('替换款图重新建立关联，保留其他图的版本和排序，无修改权时不提交图片', () => {
    const front = { id: '7', version: 2, imageType: 1, fileId: '88', sortOrder: 1 };
    const other = { id: '8', version: 4, imageType: 3, fileId: '99', sortOrder: 5 };
    const original = { ...item, images: [front, other] };
    const draft = draftOf(original);
    draft.images = replacePhoto(draft.images, 1, front, { id: '102', fileUrl: 'preview.png' });
    expect(buildItemInput(draft, original, allow, true).images).toEqual([{ imageType: 1, fileId: '102', sortOrder: 1 }, other]);
    expect(buildItemInput(draft, original, (key) => key !== 'images', true)).toEqual({});
    expect(original.images).toEqual([front, other]);
    const list = replacePhoto(draft.images, 3, undefined, { id: '103' });
    expect(list[2]).toMatchObject({ imageType: 3, fileId: '103', sortOrder: 6 });
    expect(replacePhoto(list, 3, other)).toEqual([list[0], list[2]]);
    expect(replacePhoto(list, 1, front, { id: '104' })).toBe(list);
  });

  it('新增保留零值和明确的否，去掉空白和无修改权的字段', () => {
    const draft = { ...draftOf(), code: ' A ', setFlag: false, tagPrice: '0', costPrice: '1', remark: '  ' };
    expect(buildItemInput(draft, undefined, (field) => field !== 'costPrice', false)).toEqual({ code: 'A', tagPrice: '0', setFlag: false });
  });

  it('无变更不发送请求，清空金额明确提交 null 并保留长整型标识', () => {
    const draft = draftOf(structuredClone(item));
    expect(buildItemInput(draft, item, allow, true)).toEqual({});
    draft.tagPrice = undefined;
    expect(buildItemInput(draft, item, allow, true)).toEqual({ id: item.id, version: 3, tagPrice: null });
  });

  it('内建子款保留归属且不提交套装类型', () => {
    const child = { ...item, ownerSetId: '42', setFlag: false };
    const input = buildItemInput({ ...draftOf(child), name: '子款', setFlag: true }, child, allow, true);
    expect(input).toEqual({ ...identity(child), ownerSetId: '42', name: '子款' });
  });

  it('无操作或明细字段修改权时不提交状态、款码价和未变更的明细', () => {
    const draft = draftOf(structuredClone(item));
    draft.colors[0].disabledFlag = true;
    draft.sizes[0].outPrice = '0';
    const edit = (field: string, resource?: string) => resource !== 'productItemSize' || field !== 'outPrice';
    expect(buildItemInput(draft, item, edit, false)).toEqual({});
    draft.colors[0].name = '大红';
    const input = buildItemInput(draft, item, edit, false);
    expect(input.colors).toMatchObject([{ id: '1', version: 2, name: '大红' }]);
    expect(JSON.stringify(input)).not.toMatch(/disabledFlag|outPrice|skus|priceApprovedFlag/);
  });

  it('文件、品牌名称与规格展示值只用于显示', () => {
    const draft = draftOf(structuredClone(item));
    draft.brands[0].brandName = '新名称';
    expect(buildItemInput(draft, item, allow, true)).toEqual({});
    expect(skuLabel(item, item.skus![0])).toBe('红 / 中 / 品牌甲 / B1');
    expect(skuLabel({ ...item, colors: [], sizes: [], brands: [] }, item.skus![0])).toBe('B1');
  });
});
