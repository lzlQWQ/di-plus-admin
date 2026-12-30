import { describe, it, expect } from 'vitest';
import type { Line } from '/@/api/business/order/order-api';
import { activeDict, productVariants, materialVariants, changeVariant, defaultVariants, variantChoices, type ArchiveVariant } from '../po-grid';
const all = () => true;
const colors = [
  { code: '001', name: '蓝色', customerColorName: '海蓝', customerColorCode: 'BC-01', sortOrder: 1 },
  { code: '002', name: '红色', sortOrder: 2 },
  { code: '003', name: '黑色', disabledFlag: true, sortOrder: 3 },
];
const size = { code: '02', name: 'M', sortOrder: 2 };
const product: ArchiveVariant = { ...productVariants({ colors, sizes: [size] }, all, all), unitName: [], specs: [], spec: [] };
const dictionary = [
  { dataValue: '01', dataLabel: '藏青' },
  { dataValue: '02', dataLabel: '停用色', disabledFlag: true },
];
const material = {
  colors: [{ code: '01', name: '藏青' }],
  specifications: ['145', '150'],
  specs: [
    { name: '145', code: 'A', defaultSpec: true, specPrice: '0.00000011', specWeight: '120' },
    { name: '150', code: 'B', specPrice: '21', specWeight: '155' },
  ],
  gramWeight: '125',
};
const purchase: ArchiveVariant = { ...materialVariants(material, all, all), unitName: [], sizes: [], sizeName: [], price: '22' };
describe('单据颜色、规格、尺码和常用 PO', () => {
  it('款码和款色候选仅保留真实档案键，不拿子行 id 代替，不写入订单', () => {
    const catalog = { ...product, ...productVariants({
      colors: [{ ...colors[0], id: '11', colorId: '9027199254740997' }],
      sizes: [{ ...size, id: '21', sizeId: '9027199254740998' }, { ...size, id: '22', code: '03', name: 'L' }],
    }, all, all) };
    const color = variantChoices(catalog, 'color')[0];
    const sizes = variantChoices(catalog, 'sizeName');
    expect(color.row.colorId).toBe('9027199254740997');
    expect(sizes.map(option => option.row.sizeId)).toEqual(['9027199254740998', undefined]);
    const line: Line = { id: '31', itemId: '5' };
    changeVariant(line, 'color', color.raw, catalog, all, color.row);
    changeVariant(line, 'sizeName', sizes[0].raw, catalog, all, sizes[0].row);
    expect(line).toMatchObject({ id: '31', itemId: '5', color: '蓝色', sizeName: 'M' });
    expect(line).not.toHaveProperty('sizeId');
    expect(line).not.toHaveProperty('colorId');
  });
  it('按色号带入色名及客户色，换色后清除已失效的来源信息', () => {
    const l: Line = { supplierColorCode: 'OLD', supplierColor: '旧色' };
    changeVariant(l, 'colorCode', '001', product, all);
    expect(l).toMatchObject({ colorCode: '001', color: '蓝色', customerColor: '海蓝', customerColorCode: 'BC-01' });
    changeVariant(l, 'color', '红色', product, all);
    expect(l.colorCode).toBe('002');
    expect([l.customerColor, l.customerColorCode, l.supplierColor, l.supplierColorCode]).toEqual([undefined, undefined, undefined, undefined]);
    changeVariant(l, 'color', '旧色', product, all);
    expect(l.colorCode).toBeUndefined();
  });
  it('采购用料同号异名时不自动推断，需明确选中颜色', () => {
    const catalog = { ...purchase, ...materialVariants({ colors: [{ code: '01', name: '蓝' }, { code: '01', name: '青' }] }, all, all) };
    const line: Line = {};
    changeVariant(line, 'colorCode', '01', catalog, all);
    expect(line.color).toBeUndefined();
    changeVariant(line, 'colorCode', '01', catalog, all, variantChoices(catalog, 'colorCode')[1].row);
    expect(line.color).toBe('青');
    const masked = { ...catalog, colors: [{ code: '01' }, { code: '01' }] };
    expect(variantChoices(masked, 'colorCode')).toEqual([expect.objectContaining({ label: expect.stringContaining('核对'), disabled: true })]);
  });
  it('停用款色不作为新增选项，保留历史文本', () => {
    expect(product.color).toEqual(['蓝色', '红色']);
    const l: Line = { color: '黑色', colorCode: '003' };
    defaultVariants(l, product, all);
    expect(l).toMatchObject({ color: '黑色', colorCode: '003', sizeName: 'M' });
  });
  it('无权色号、规格单价与克重均不能带入，也不覆盖原值', () => {
    const sec = materialVariants(
      material,
      (k) => !['specPrice', 'specWeight', 'gramWeight'].includes(k),
      (k) => k !== 'colorCode'
    );
    expect(sec.colors[0].code).toBeUndefined();
    expect(sec.specs[0].price).toBeUndefined();
    expect(sec.specs[0].weight).toBeUndefined();
    const line: Line = { price: '33', colorCode: 'old' };
    defaultVariants(line, purchase, (k) => k !== 'price' && k !== 'colorCode');
    expect(line).toMatchObject({ price: '33', colorCode: 'old', spec: '145' });
    expect(line.color).toBeUndefined();
    changeVariant(line, 'color', '藏青', purchase, (k) => k !== 'colorCode');
    expect(line).toMatchObject({ color: '藏青', colorCode: 'old' });
    expect(materialVariants(material, () => false, (k) => k !== 'colorCode').colors).toEqual([]);
    expect(productVariants({ colors }, () => false, all).colors).toEqual([]);
  });
  it('默认规格给出单价克重，切换规格不覆盖手工单价', () => {
    const l: Line = { price: '22.00000000', weight: '125' };
    defaultVariants(l, purchase, all);
    expect(l).toMatchObject({ color: '藏青', colorCode: '01', price: '0.00000011', weight: '120', spec: '145' });
    l.price = '15';
    changeVariant(l, 'spec', '150', purchase, all);
    expect(l).toMatchObject({ price: '15', weight: '155', spec: '150' });
  });
  it('重名时禁止按第一条误配，主动点选才带入对应色号', () => {
    const catalog = {
      ...product,
      colors: [
        { name: '红色', code: 'C1' },
        { name: '红色', code: 'C2' },
      ],
    };
    const l: Line = {};
    changeVariant(l, 'color', '红色', catalog, all);
    expect(l.colorCode).toBeUndefined();
    changeVariant(l, 'color', '红色', catalog, all, variantChoices(catalog, 'color')[1].row);
    expect(l.colorCode).toBe('C2');
  });
  it('常用 PO 排除停用项，采购组合 PO 保留原文且不受生产单长度限制', () => {
    const combo = 'PO-1 / 002,' + 'a'.repeat(150);
    const list = [...dictionary, { dataValue: combo, dataLabel: '组合' }, { dataValue: '3', dataLabel: '已禁用', dictDisabledFlag: true }];
    expect([...activeDict(list, 120).keys()]).toEqual(['01']);
    expect([...activeDict(list, 500).keys()]).toEqual(['01', combo]);
  });
});
