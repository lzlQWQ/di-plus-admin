import { describe, it, expect } from 'vitest';
import { previewPlan, planKey } from '../plan-quantities';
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
describe('生产配比方案', () => {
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
