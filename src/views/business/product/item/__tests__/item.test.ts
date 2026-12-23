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

import { usageTotals, copyDraft } from '/@/api/business/product/item/item-model';
describe('款号编辑契约', () => {
  it('用料试算按物料版本和规格分别汇总，损耗按百分比计算', () => {
    const line = { materialId: '10', sourceVersion: 2, quantity: '1.2', lossRate: '3', specName: '150' };
    const values = usageTotals([line, line, { ...line, sourceVersion: 1 }, { ...line, specName: '160' }], 10);
    expect(values.map((v) => v.gross)).toEqual(['24.72', '12.36', '12.36']);
    expect(usageTotals([{ ...line, quantity: '0.00000001', lossRate: '50' }], 3)[0].gross).toBe('0.00000005');
  });
  it('复制保留选用规格和历史来源，重置档案与明细身份', () => {
    const source = {
      ...item,
      autoCode: true,
      materials: [
        {
          id: '20',
          fromLineId: '20',
          materialId: '2',
          sourceVersion: 4,
          specName: '50cm',
          styleSize: 'S',
          quantity: '2.5',
          snapshot: { name: '拉链', accessory: true },
        },
      ],
    };
    const copy = copyDraft(source, allow);
    expect(copy.id).toBeUndefined();
    expect(copy.code).toBeUndefined();
    expect(copy.materials[0].id).toBeUndefined();
    expect(source.materials[0].id).toBe('20');
    const input = buildItemInput(copy, undefined, allow, false);
    expect(input.materials).toEqual([expect.objectContaining({ fromLineId: '20', specName: '50cm', styleSize: 'S' })]);
    expect(JSON.stringify(input)).not.toContain('snapshot');
    expect(copyDraft(source, (key) => key !== 'materials').materials).toEqual([]);
  });
  it('只提交来源标识和款号自有值，快照由服务端复制', () => {
    const draft = draftOf();
    draft.materials.push({ materialId: '8', sourceVersion: 3, usageName: '领口', snapshot: { name: '不可回写', specs: [{ name: '001' }] } });
    const body = buildItemInput(draft, undefined, allow, false);
    expect(body.materials).toEqual([{ materialId: '8', sourceVersion: 3, usageName: '领口' }]);
    expect(buildItemInput(draft, undefined, (key) => key !== 'materials', false)).not.toHaveProperty('materials');
  });
  it('新建可留空或录入旧款号，自动款号只读', () => {
    const draft = draftOf();
    draft.name = '首件';
    expect(buildItemInput(draft, undefined, allow, false)).not.toHaveProperty('code');
    draft.code = '  000/旧-A  ';
    expect(buildItemInput(draft, undefined, allow, false).code).toBe('000/旧-A');
    expect(buildItemInput(draft, undefined, (field) => field !== 'code', false)).not.toHaveProperty('code');
    const generated = { ...item, autoCode: true };
    const edit = draftOf(generated);
    edit.code = '覆盖';
    expect(buildItemInput(edit, generated, allow, false)).not.toHaveProperty('code');
  });

  it('字典和明细空值复原不提交，清除原有主题提交 null，无修改权时跳过', () => {
    const original = structuredClone(item);
    const draft = draftOf(structuredClone(original));
    draft.theme = '';
    draft.colors[0].customerColorCode = '';
    expect(buildItemInput(draft, original, allow, false)).toEqual({});
    original.theme = 'spring';
    expect(buildItemInput(draft, original, allow, false)).toMatchObject({ theme: null });
    expect(buildItemInput(draft, original, (key) => key !== 'theme', false)).toEqual({});
  });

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

  it('款色款码新增列独立提交，保留前导零、零和六位小数', () => {
    const draft = draftOf(structuredClone(item));
    Object.assign(draft.colors[0], { embroideryColorCode: '0005', embroideryColorName: '禁止提交' });
    Object.assign(draft.sizes[0], { netWeight: '0.000011', pieceWidth: '0', customerCode: '禁止提交' });
    const edit = (key: string) => !['embroideryColorName', 'customerCode'].includes(key);
    const input = buildItemInput(draft, item, edit, false);
    expect(input.colors).toMatchObject([{ embroideryColorCode: '0005' }]);
    expect(input.sizes).toMatchObject([{ netWeight: '0.000011', pieceWidth: '0' }]);
    expect(JSON.stringify(input)).not.toMatch(/embroideryColorName|customerCode|禁止提交/);
    expect(buildItemInput(draft, item, (_, resource) => !resource, false)).toEqual({});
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

describe('指定加工厂', () => {
  const source = { ...item, factories: [{ factoryId: '4234567890123456789', factoryName: '云帆', factoryCode: 'F1', factoryItemCode: '001.0000' }] };
  it('复制新增仅传关联和厂方编号，保留文本中有效的零', () => {
    const copy = copyDraft(source, allow);
    expect(buildItemInput(copy, undefined, allow, false).factories).toEqual([{ factoryId: '4234567890123456789', factoryItemCode: '001.0000' }]);
    expect(copyDraft(source, (key) => key !== 'factories').factories).toEqual([]);
  });
  it('未改、无权与显式清空分别处理', () => {
    const draft = draftOf(source);
    expect(buildItemInput(draft, source, allow, false)).not.toHaveProperty('factories');
    draft.factories = [];
    expect(buildItemInput(draft, source, (k) => k !== 'factories', false)).not.toHaveProperty('factories');
    expect(buildItemInput(draft, source, allow, false)).toMatchObject({ id: item.id, version: item.version, factories: [] });
  });
});
