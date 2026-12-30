import { describe, expect, it, vi } from 'vitest';
import { allowed, inspectionMaterials, operations, summaryKeys, useWorkshop } from '/@/constants/business/quality/workshop/workshop-const';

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
  it('筛去未中标和不可见用料后仍展示原行号', () => {
    const line = { passed: true, materialId: '5', materialIdLabel: '全棉斜纹布', quantity: 2 };
    const rows = inspectionMaterials([
      { ...line, id: '10', passed: false },
      { ...line, id: '11', materialIdLabel: undefined },
      { ...line, id: '12' },
    ]);
    expect(rows).toEqual([{ ...line, id: '12', position: 3 }]);
  });
  it('项目不显示派工和返修，派工保留有值来源，确认时不重复显示录入项', () => {
    const project = summaryKeys({ projectNumber: 'BJ1', materialName: '全棉斜纹布', repairedQty: '0' }, false);
    expect(project).toContain('projectNumber');
    expect(project).toContain('materialName');
    expect(project).not.toContain('dispatchNo');
    expect(project).not.toContain('repairedQty');
    const dispatch = { dispatchNo: 'DP1', mpsNo: 'ZD1' };
    expect(summaryKeys(dispatch, false)).toEqual(expect.arrayContaining(['dispatchNo', 'mpsNo', 'repairedQty']));
    expect(summaryKeys(dispatch, false)).not.toContain('projectNumber');
    expect(summaryKeys(dispatch, true)).not.toContain('badQty');
  });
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
