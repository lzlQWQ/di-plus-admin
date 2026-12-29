import { describe, expect, it, vi } from 'vitest';
import { allowed, operations, useWorkshop } from '/@/constants/business/quality/workshop/workshop-const';

const { hidden } = vi.hoisted(() => ({ hidden: new Set<string>() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (key: string) => !hidden.has(key),
    canViewField: (resource: string, key: string) => !hidden.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !hidden.has(resource + '.' + key + '.edit'),
  }),
}));
vi.mock('/@/views/business/mps/order/access', () => ({ useMpsAccess: () => ({ view: (key: string) => !hidden.has('mps.' + key) }) }));
describe('车间质检操作', () => {
  it('只允许委派、确认、生成结果逐步流转', () => {
    expect(operations.filter((op) => allowed({ status: 'DRAFT' }, op))).toEqual(['assign', 'void']);
    expect(operations.filter((op) => allowed({ status: 'ASSIGNED' }, op))).toEqual(['confirm', 'reverse']);
    expect(operations.filter((op) => allowed({ status: 'CONFIRMED' }, op))).toEqual(['result', 'reverse']);
    expect(operations.filter((op) => allowed({ status: 'VOID' }, op))).toEqual([]);
    expect(allowed({ status: 'RESULT', repairedQty: '0.0000' }, 'reverse')).toBe(true);
    expect(allowed({ status: 'RESULT', repairedQty: '2' }, 'reverse')).toBe(false);
    expect(allowed({ status: 'RESULT' }, 'reverse')).toBe(false);
  });
  it('全部来源件数不可见或不良缺权时不展示合格数', () => {
    const { view, write } = useWorkshop();
    expect(view('acceptedQty')).toBe(true);
    hidden.add('dispatchJob.quantity');
    expect(view('acceptedQty')).toBe(true);
    hidden.add('bidProject.quantity');
    expect(view('acceptedQty')).toBe(false);
    hidden.clear();
    hidden.add('qualityWorkshop.badQty');
    expect(view('acceptedQty')).toBe(false);
    expect(write('badQty')).toBe(false);
    hidden.clear();
  });
  it('委派人姓名、制单、草稿新增修改分别受控', () => {
    const { view, write } = useWorkshop();
    hidden.add('systemUser.realName');
    hidden.add('mps.number');
    hidden.add('qualityWorkshopCreate.remark.edit');
    expect(view('inspectorName')).toBe(false);
    expect(view('mpsNo')).toBe(false);
    expect(write('remark', true)).toBe(false);
    expect(write('remark')).toBe(true);
    hidden.clear();
  });
});
