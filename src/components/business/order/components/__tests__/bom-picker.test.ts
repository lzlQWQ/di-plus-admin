import { describe, it, expect, vi } from 'vitest';
import type { StyleMaterial } from '/@/api/business/product/item/item-model';
import { previousDemand, selectDemand, trialUsage, matchingPieces, bomLine, scheduledLines, availableScheduleUsage } from '../bom-picker.vue';

vi.mock('/@/store/modules/system/user', () => ({ useUserStore: vi.fn() }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: vi.fn() }));
vi.mock('/@/api/business/material/item/item-api', () => ({}));
vi.mock('/@/api/business/product/item/item-api', () => ({}));
vi.mock('/@/api/business/order/material-plan/material-plan-api', () => ({ queryPlan: vi.fn() }));
vi.mock('/@/api/business/cutting/plan/plan-api', () => ({ cuttingApi: { excesses: vi.fn() } }));
vi.mock('/@/api/business/order/order-api', () => ({ orderApi: vi.fn() }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: {} }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({}));
vi.mock('../../item-picker.vue', () => ({ default: {} }));
vi.mock('ant-design-vue', () => ({ message: {} }));
vi.mock('/@/constants/support/dict-const', () => ({ MATERIAL_UNIT: 'unit' }));
vi.mock('/@/constants/common-const', () => ({ PAGE_SIZE: 20 }));
const style = { id: '1', colors: [{ code: 'C01', name: '红色', sortOrder: 1 }], sizes: [{ code: '2', name: 'M', sortOrder: 1 }] };
it('申购按已排产色码过滤，扣除同来源已覆盖量，拒绝隐藏、越量和小数件数', () => {
  const source = [{ id: '1', quantity: '20', scheduledQty: '7' }, { id: '2', quantity: '9', scheduledQty: '0' }];
  expect(scheduledLines(source)).toEqual([source[0]]);
  expect(availableScheduleUsage('20', '17.00000001', '7')).toBe('4.00000001');
  expect(availableScheduleUsage('20', '10', '7')).toBe('0');
  expect(availableScheduleUsage('20', '20', '7')).toBe('7');
  expect(() => availableScheduleUsage(undefined, '20', '7')).toThrow();
  for (const scheduledQty of [undefined, '21', '1.5']) expect(() => scheduledLines([{ quantity: '20', scheduledQty }])).toThrow();
});
const lines = [
  { itemId: '1', color: '红色', sizeName: 'M', quantity: '30.00000000' },
  { itemId: '1', color: '蓝色', sizeName: 'M', quantity: '12' },
  { itemId: '1', colorCode: 'C01', sizeName: '3', quantity: '7' },
  { itemId: '2', color: '红色', sizeName: 'M', quantity: '100' },
];
const row: StyleMaterial = {
  materialId: '777',
  sourceVersion: 2,
  quantity: '0.3',
  lossRate: '5',
  usageName: '门襟',
  specName: '30mm',
  colorNumber: '藏蓝 (L02)',
  snapshot: { code: 'MK1', name: '门襟料', purchasePrice: '23', gramWeight: '120', purchaseUnit: '米', processUnit: '米' },
};
const all = () => true;
describe('采购导入款 BOM', () => {
  it('全角括号色号与计划取值一致', () => {
    const line = bomLine({ ...row, colorNumber: '藏蓝（L02）' }, '10', 'SB01', 'MO01', true, all, all, all);
    expect(line).toMatchObject({ color: '藏蓝', colorCode: 'L02' });
  });
  it('历史生产单改色后不会沿用旧色号试算', () => {
    const source = [{ itemId: '1', color: '红色', colorCode: 'C02', quantity: '25' }];
    expect(matchingPieces(style, { styleColor: 'C01' }, source)).toBe('25');
    expect(matchingPieces(style, { styleColor: 'C02' }, source)).toBe('0');
  });
  it('按单内款号、颜色、尺码各自匹配，兼容编码和名称', () => {
    expect(matchingPieces(style, { styleSize: 'M', styleColor: '红色' }, lines)).toBe('30');
    expect(matchingPieces(style, {}, lines)).toBe('49');
    expect(matchingPieces(style, { styleColor: 'C01' }, lines)).toBe('37');
    expect(matchingPieces(style, { styleSize: '2' }, lines)).toBe('42');
    expect(matchingPieces(style, { styleColor: 'C01', styleSize: '2' }, lines)).toBe('30');
    expect(matchingPieces(style, { styleColor: 'C99' }, lines)).toBe('0');
  });
  it('款色重名或缺生产件数时拒绝误算', () => {
    expect(() =>
      matchingPieces({ ...style, colors: [...style.colors, { code: 'C02', name: '红色', sortOrder: 2 }] }, { styleColor: 'C01' }, lines)
    ).toThrow();
    expect(() => matchingPieces(style, {}, [{ itemId: '1' }])).toThrow();
  });
  it('先乘整单件数再按八位小数舍入', () => {
    expect(trialUsage(row, '30', true)).toBe('9.45');
    expect(trialUsage(row, '30', false)).toBe('9');
    expect(trialUsage({ quantity: '0.00000001', lossRate: '5' }, '100', true)).toBe('0.00000105');
  });
  it.each(['0', '-1', '0.5'])('无效件数 %s 禁止带入', (qty) => expect(() => trialUsage(row, qty, true)).toThrow());
  it('保留来源和规格、分类附加字段，物料色号和色名分开，绝不复制主键', () => {
    const line = bomLine(row, '9.45', 'KH', 'SC', true, all, all, all);
    expect(line).toMatchObject({
      styleCode: 'KH',
      productionNo: 'SC',
      quantity: '9.45',
      itemId: '777',
      part: '门襟',
      price: '23',
      weight: '120',
      unitName: '米',
      colorCode: 'L02',
      color: '藏蓝',
      lossRate: '5',
    });
    expect(line).not.toHaveProperty('id');
  });
  it('来源查看、目标查看和新增权限缺一不可', () => {
    const l = bomLine(
      row,
      '9',
      'KH',
      'SC',
      false,
      (k) => !['purchasePrice', 'colors'].includes(k),
      (k) => k !== 'weight',
      (k) => !['productionNo', 'part', 'itemCode'].includes(k)
    );
    expect(l).toEqual({ styleCode: 'KH', quantity: '9', itemId: '777', itemCode: 'MK1', itemName: '门襟料', unitName: '米', spec: '30mm' });
    expect(() => bomLine(row, '1', 'KH', 'SC', true, all, all, (k) => k !== 'itemId')).toThrow();
    expect(() => bomLine(row, '1', 'KH', 'SC', true, all, (k) => k !== 'quantity', all)).toThrow();
  });
  it.each(['1234567890123', '0', '0.000000001'])('数量 %s 无法入库时及时阻止', (v) =>
    expect(() => bomLine(row, v, 'KH', 'SC', true, all, all, all)).toThrow()
  );
});

it('按来源行编号去重，多个 PO 同色同码分别计数，包含未填 PO', () => {
  const rows = [
    { id: '1', itemId: 'a', po: '淘宝', quantity: '200' },
    { id: '2', itemId: 'a', po: '海外', quantity: '70' },
    { id: '3', itemId: 'a', po: '海外加单', quantity: '35' },
    { id: '4', itemId: 'a', quantity: '10' },
    { id: '5', itemId: 'b', po: '海外', quantity: '12' },
  ];
  const lines = selectDemand([...rows, rows[1]], 'a', ['海外', '海外加单']);
  expect(matchingPieces({ id: 'a' }, {}, lines)).toBe('105');
  expect(trialUsage({ quantity: '6', lossRate: '1' }, '105', true)).toBe('636.3');
  expect(selectDemand(rows, 'a', [''])).toEqual([rows[3]]);
  expect(selectDemand(rows, 'a', [])).toHaveLength(0);
});

it('核对按生产行键恢复空 PO 和内含逗号的历史值，删除过的来源不能静默少算', () => {
  const rows = [
    { id: '1', itemId: '3', po: '' },
    { id: '2', itemId: '3', po: 'A,B' },
    { id: '3', itemId: '3', po: 'A' },
  ];
  const prior = { sourceLineIds: ['1', '2'], po: 'A,B' };
  expect(previousDemand(prior, rows)).toEqual({ itemId: '3', values: ['', 'A,B'] });
  expect(previousDemand(prior, rows.slice(1)).values).toEqual([]);
});
