import { describe, expect, it } from 'vitest';
import { bomChildren, frozenChildren, canViewBomChild, childLabel, cloneForDisplay, centimeterUnit, mergeSheet, sheetPayload, stagePlan, materialChoices, orderStyles } from '../production-sheets';
const grant = () => true;
it('款号候选按订单明细权限展示，隐藏的匹配条件不允许更新原有行', () => {
  const order = { lines: [{ itemId: '12', itemCode: 'K12', itemName: '隐藏' }] };
  expect(orderStyles(order, (k) => k !== 'itemName')).toEqual([{ value: '12', label: 'K12' }]);
  expect(orderStyles(order, (k) => k !== 'itemId')).toEqual([]);
  expect(() =>
    mergeSheet('measurements', [{ id: '1', itemId: '12', position: '袖口' }], [{ itemId: '12', position: '袖口' }], grant, (_, k) => k !== 'sizeCode')
  ).toThrow('查看权限');
});
describe('生产子表带入合并', () => {
  it('订单 BOM 领料子款只允许已授权的套装组成，缺少编码不泄露主键', () => {
    const part = { childItemId: '9007199254740999', childCode: 'JKT', quantity: 1, primaryFlag: true, sortOrder: 1 };
    expect(bomChildren([part, { ...part, childCode: undefined }, { ...part, childItemId: undefined }]))
      .toEqual([{ value: part.childItemId, label: 'JKT' }]);
    const order = { suitChoices: [
      { setItemId: '1', childItemId: part.childItemId, childItemCode: 'OLD' },
      { setItemId: '2', childItemId: '4', childItemCode: 'OTHER' },
    ] };
    expect(frozenChildren(order, '1')).toEqual([{ value: part.childItemId, label: 'OLD' }]);
    expect(frozenChildren(order, '3')).toEqual([]);
    expect(childLabel({})).toBe('主件');
    expect(childLabel({ childItemId: part.childItemId })).toBe('历史子款');
    const access = (deny = '') => canViewBomChild({
      hasPermission: (key) => key !== deny,
      canViewField: (r, k) => r + '.' + k !== deny,
    });
    expect(access()).toBe(true);
    for (const denied of ['product:item:query', 'productItem.parts', 'productItem.code', 'productionOrderBom.itemId', 'productionOrderBom.childItemId'])
      expect(access(denied)).toBe(false);
  });
  it('领料子款跟随原行，带入不改归属，明示清空回主件，提交权限区分新增与修改', () => {
    const line = { itemId: '1', materialId: '3', quantity: '1.2' };
    const old = { ...line, id: '5', childItemId: '9007199254740999', childItemCode: 'JKT' };
    const retained = mergeSheet('productionBom', [old], [{ ...line, quantity: '2' }], grant, grant);
    expect(retained.rows).toEqual([{ ...old, quantity: '2' }]);
    expect(() => mergeSheet('productionBom', [old, { ...line, id: '6' }], [line], grant, grant)).toThrow('子款归属');
    const copy = cloneForDisplay('productionBom', [old], grant, grant);
    expect(copy).toEqual([{ ...line, childItemId: old.childItemId, childItemCode: 'JKT' }]);
    expect(sheetPayload('productionBom', copy, [], grant)).toEqual([{ ...line, childItemId: old.childItemId }]);
    expect(sheetPayload('productionBom', copy, [], (r, k) => r !== 'productionOrderBomCreate' || k !== 'childItemId')).toEqual([line]);
    expect(sheetPayload('productionBom', [{ ...line, id: '5' }], [old], grant)).toEqual([{ id: '5', childItemId: null }]);
    expect(sheetPayload('productionBom', [{ ...line, id: '5' }], [old], (_, k) => k !== 'childItemId')).toEqual([{ id: '5' }]);
  });
  it('按套装子款带入时同料不跨子款覆盖，新增缺归属授权不能退成主件', () => {
    const row = { itemId: 'A', childItemId: 'X', materialId: 'M', quantity: '1' };
    const other = { ...row, childItemId: 'Y', id: '1' };
    const main = { ...row, childItemId: undefined, id: '2' };
    const current = { ...row, id: '3' };
    const next = { ...row, quantity: '1.25' };
    const result = mergeSheet('productionBom', [other, main, current], [next], grant, grant);
    expect(result.rows).toEqual([other, main, { ...next, id: '3' }]);
    expect(result.retained).toBe(2);
    expect(() => mergeSheet('productionBom', [other], [next], (_, field) => field !== 'childItemId', grant)).toThrow('标识字段权限');
  });
  it('匹配尺寸保留主键、备注、未授权和原资料未提供的字段，保留手工补充行', () => {
    const old = [
      { itemId: '1', id: '9007199254740994', position: '袖口', sizeCode: 'S', value: '33', tolerance: '2', remark: '手工', method: '内量' },
      { itemId: '1', id: '2', position: '胸围', value: '97' },
    ];
    const rows = [
      { itemId: '1', position: '袖口', sizeCode: 'S', value: '34', tolerance: '4', remark: '款号' },
      { itemId: '1', position: '腰围', value: '80' },
    ];
    const merged = mergeSheet('measurements', old, rows, grant, (_, k) => k !== 'tolerance');
    expect(merged).toMatchObject({ added: 1, updated: 1, retained: 1, unchanged: 0 });
    expect(merged.rows).toEqual([{ ...old[0], value: '34' }, old[1], rows[1]]);
    expect(sheetPayload('measurements', merged.rows, old, grant)).toEqual([{ id: old[0].id, value: '34' }, { id: '2' }, rows[1]]);
    expect(old[0].value).toBe('33');
  });
  it('BOM 区分 PO 和配色，原行仅按修改权限更新，新增按新增权限，重复带入不重复写入', () => {
    const line = { itemId: '2', materialId: '3', po: 'A', styleColor: '01', quantity: '1', price: '12' };
    const old = [{ ...line, id: '8', sourceVersion: 2 }];
    const source = [
      { ...line, price: '20', quantity: '3' },
      { ...line, styleColor: '02' },
      { ...line, po: 'B' },
    ];
    const allow = (res: string, k: string) => res.endsWith('Create') || k !== 'price';
    const result = mergeSheet('productionBom', old, source, allow, grant);
    expect(result.rows).toEqual([{ ...old[0], quantity: '3' }, source[1], source[2]]);
    expect(mergeSheet('productionBom', result.rows, source, allow, grant)).toMatchObject({ added: 0, updated: 0, unchanged: 3 });
    expect(() => mergeSheet('productionBom', [], source, (_, k) => k !== 'styleColor', grant)).toThrow('权限');
    expect(() => mergeSheet('productionBom', [...old, { ...old[0], id: '9' }], source, grant, grant)).toThrow('相同');
  });
  it('尺寸仅在明确为厘米时允许带入', () => {
    expect(['cm', 'CM', ' 厘米 ', '英寸', undefined, ''].map(centimeterUnit)).toEqual([true, true, true, false, false, false]);
  });
  it('规格及颜色采用授权档案选项并过滤停用色，兼容旧编码', () => {
    const data = { specifications: ['15mm', '20mm'], colors: ['01', '02', '旧色'] };
    const dict = [
      { dataValue: '01', dataLabel: '藏青' },
      { dataValue: '02', dataLabel: '旧黄', disabledFlag: true },
    ];
    expect(materialChoices(data, dict, grant)).toEqual({
      colorNumber: [{ value: '藏青 (01)' }, { value: '旧色' }],
      specName: [{ value: '15mm' }, { value: '20mm' }],
    });
    expect(materialChoices(data, dict, () => false)).toEqual({ colorNumber: [], specName: [] });
  });
});
describe('周期排期', () => {
  const stages = [
    { dataLabel: '交货', sortOrder: '11' },
    { dataLabel: '出厂', sortOrder: '10' },
    { dataLabel: '质检', sortOrder: 3 },
    { dataLabel: '开裁', sortOrder: '2' },
    { dataLabel: '作废', sortOrder: 4, disabledFlag: true },
  ];
  const plan = { deliveryDate: '2026-02-18', plannedOfflineDate: '2026-02-12', exFactoryDate: '2026-02-14', orderDate: '2026-02-02' };
  it('按数字顺序排期，出厂及交货单独计日', () => {
    expect(stagePlan(stages, plan)).toEqual([
      { nodeName: '开裁', plannedDate: '2026-02-07' },
      { nodeName: '质检', plannedDate: '2026-02-12' },
      { nodeName: '出厂', plannedDate: '2026-02-14' },
      { nodeName: '交货', plannedDate: '2026-02-18' },
    ]);
    expect(stagePlan(stages, { ...plan, cycleDays: 6 })[0].plannedDate).toBe('2026-02-09');
    expect(stagePlan(stages, { ...plan, plannedOfflineDate: undefined })[1].plannedDate).toBe('2026-02-14');
    expect(() => stagePlan(stages, { ...plan, exFactoryDate: '2026-02-11' })).toThrow('先后');
  });
  it('重排不丢失手工节点、节点主键、完成记录和备注', () => {
    const rows = [
      { id: '5', nodeName: '交货', plannedDate: plan.deliveryDate },
      { id: '1', nodeName: '开裁', plannedDate: '2026-02-05', actualDate: '2026-02-06', remark: '已完成' },
      { id: '2', nodeName: '首件', plannedDate: '2026-02-04' },
    ];
    const result = mergeSheet('milestones', rows, stagePlan(stages, plan), grant, grant);
    expect(result).toMatchObject({ reordered: true, retained: 1, updated: 1, unchanged: 1, added: 2 });
    expect(result.rows[0]).toEqual({ ...rows[1], plannedDate: '2026-02-07' });
    expect(result.rows.slice(-2)).toEqual([rows[0], rows[2]]);
    expect(mergeSheet('milestones', result.rows, stagePlan(stages, plan), grant, grant)).toMatchObject({ reordered: false, updated: 0, added: 0 });
  });
});

it('重带快照时忽略小数尾零，保留极小差值', () => {
  const row = { itemId: '1', materialId: '3', quantity: '1.20000000', price: '0.00000011' };
  const result = mergeSheet('productionBom', [row], [{ ...row, quantity: '1.2', price: '1.1E-7' }], grant, grant);
  expect(result.unchanged).toBe(1);
  expect(mergeSheet('productionBom', [row], [{ ...row, price: '0.00000012' }], grant, grant).updated).toBe(1);
});
