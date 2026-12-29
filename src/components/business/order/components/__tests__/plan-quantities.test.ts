import { describe, it, expect } from 'vitest';
import { previewPlan, planKey, generatePlan, appendPlanSizes } from '../plan-quantities';
const plan = ['S', 'M', 'L'].map((sizeName, i) => ({
  itemId: '1',
  sizeName,
  planName: '常规',
  color: '焦糖',
  po: '淘宝',
  ratio: i === 1 ? '2' : '1',
  plannedQty: 200,
  packCount: 50,
}));
const lines = [
  ...plan.map((r) => ({ ...r, plannedQty: undefined, quantity: '3' })),
  { ...plan[1], plannedQty: undefined, po: '海外', quantity: '8' },
];
const yes = () => true;
const key = planKey(plan[0]);
describe('整套方案生成生产明细', () => {
  it('按单内 PO 和颜色补齐尺码，跳过已保存方案，拒绝重名款码和不可用原尺码', () => {
    const current = [{ ...plan[0], id: '91', planName: '款号尺码组', ratio: '8' }];
    const more = appendPlanSizes('1', ['S', 'M', 'L'], lines, current);
    expect(more).toHaveLength(5);
    expect(more[0]).toMatchObject({ po: '淘宝', color: '焦糖', sizeName: 'M', ratio: '1' });
    expect(current[0].ratio).toEqual('8');
    expect(appendPlanSizes('1', ['S', 'M', 'L'], lines, [...current, ...more])).toHaveLength(0);
    expect(() => appendPlanSizes('1', ['S', 'S'], lines, current)).toThrow('重复');
    expect(() => appendPlanSizes('1', ['S'], lines, current)).toThrow('已启用尺码');
  });
  const original = [{ ...lines[0], id: '91', rowExtensions: { season: ['冬'] } }, lines[3]];
  const plans = [...plan, ...plan.map((r) => ({ ...r, po: '新单', color: '红' }))];
  const context = { lines: original, write: yes, canAdd: true, duplicate: (row: object) => ({ ...row }) };
  it('按每个 PO 的颜色和包数生成未分配的尺码，保留未参与组与原行标识', () => {
    const { output, added, assigned, freshGroups } = generatePlan(plans, key, context, ['season']);
    expect([added, assigned, freshGroups]).toEqual([5, 6, 1]);
    expect(output.map((r) => r.quantity)).toEqual(['50', '100', '50', '8', '50', '100', '50']);
    expect(output[0]).toMatchObject({ id: '91', rowExtensions: { season: ['冬'] } });
    expect(output[1].id).toBeUndefined();
    expect(output[3]).toBe(lines[3]);
    expect(output[5]).toMatchObject({ itemId: '1', po: '新单', color: '红', sizeName: 'M', ratioQty: 50 });
    expect(generatePlan(plans, key, { ...context, lines: output }, ['season']).added).toBe(0);
  });
  it('最后一组的权限或数量异常时不局部写入', () => {
    expect(() => generatePlan(plans, key, { ...context, write: (field) => field !== 'po' }, [])).toThrow('PO');
    expect(() => generatePlan([...plan, { ...plans[3], ratio: '0.001' }], key, context, [])).toThrow();
    expect(original[0].quantity).toBe('3');
  });
  it('动态 PO 字段不同不能合并配码', () => {
    const rows = [original[0], { ...lines[1], rowExtensions: { season: ['春'] } }];
    expect(() => generatePlan(plans, key, { ...context, lines: rows }, ['season'])).toThrow('多个配码组');
  });
});
describe('生产配比方案', () => {
  it('每箱包数乘箱数，散件仅加在对应尺码，逆算每箱包数同口径', () => {
    const rows = plan.map((r, i) => ({ ...r, plannedQty: 403, boxCount: 2, looseQty: i }));
    const expected = ['100', '201', '102'];
    expect(previewPlan(rows, lines, key, yes).map((e) => e.quantity)).toEqual(expected);
    expect(
      previewPlan(
        rows.map((r) => ({ ...r, packCount: undefined })),
        lines,
        key,
        yes
      ).map((e) => e.quantity)
    ).toEqual(expected);
    expect(() =>
      previewPlan(
        rows.map((r) => ({ ...r, plannedQty: 402 })),
        lines,
        key,
        yes
      )
    ).toThrow();
    expect(() =>
      previewPlan(
        rows.map((r) => ({ ...r, looseQty: -1 })),
        lines,
        key,
        yes
      )
    ).toThrow();
  });
  it('只预览匹配的款色 PO，保持原数量', () => {
    expect(previewPlan(plan, lines, key, yes).map((e) => e.quantity)).toEqual(['50', '100', '50']);
    expect(lines.map((l) => l.quantity)).toEqual(['3', '3', '3', '8']);
  });
  it('仅填预下总数时计算包数', () =>
    expect(
      previewPlan(
        plan.map((r) => ({ ...r, packCount: undefined })),
        lines,
        key,
        yes
      )[0].ratioQty
    ).toBe(50));
  it('拒绝订单重复行、混用总数和局部只读', () => {
    expect(() => previewPlan(plan, [...lines, lines[0]], key, yes)).toThrow();
    expect(() => previewPlan([{ ...plan[0], plannedQty: 7 }, ...plan.slice(1)], lines, key, yes)).toThrow();
    expect(() => previewPlan(plan, lines, key, (k) => k !== 'ratioQty')).toThrow();
  });
});

it('同色不同色号、交期不能跨配码组更新', () => {
  for (const extra of [{ colorCode: 'R2' }, { dueDate: '2027-03-01' }])
    expect(() => previewPlan(plan, [{ ...lines[0], ...extra }, ...lines.slice(1)], key, yes)).toThrow('多个配码组');
});
