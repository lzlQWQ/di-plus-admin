import { describe, expect, it } from 'vitest';
import { access, changes, validateNumbers } from '../rules';
import { employeeGradeRights, gradeDocument, gradeIssue } from '/@/constants/business/personnel/employee-grade-const';

function user(block = '') {
  return {
    permissionsReady: true,
    hasPermission: (key: string) => key !== block,
    canViewField: (name: string, key: string) => name + '.' + key !== block,
    canEditField: (name: string, key: string) => name + '#' + key !== block,
  };
}
const row = {
  id: '9007199254740993', gradeId: '9007199254740999', gradeVersion: 0, gradeDate: '2026-12-31',
  gradeCode: 'DEMO', gradeName: '演示职级', gradeSalary: '0.00', assigned: true,
};
const doc = { id: '9007199254740997', version: 2, employeeName: '演示员工', gradeAssignments: [row] };
const body = { employeeId: doc.id, version: 2, gradeId: row.gradeId, gradeVersion: 0, gradeDate: row.gradeDate };

describe('职务等级授权与历史', () => {
  it.each(['personnel:grade:salary', 'personnelGrade.salary', 'personnelEmployee.gradeSalary'])('撤销 %s 后不再显示历史薪资', (key) => {
    const rights = employeeGradeRights(user(key));
    expect(rights).toEqual({ read: true, assign: true, release: true, export: true, salary: false });
    expect(gradeDocument(doc, doc.id, rights.salary)).toBe(false);
  });
  it.each(['personnel:grade:query', 'personnel:employee:query', 'personnel:employee:gradeQuery', 'personnelGrade.name',
    'personnelGrade.code', 'personnelGrade.enabled', 'personnelEmployee.name', 'personnelEmployee.gradeDate',
    'personnelEmployee.gradeId', 'personnelEmployee.gradeAssignments'])('撤销 %s 后不再展示历史入口', (key) => {
    expect(Object.values(employeeGradeRights(user(key))).some(Boolean)).toBe(false);
  });
  it('新增、修改和薪资授权独立', () => {
    expect(access(user('personnel:grade:salary')).view('salary')).toBe(false);
    expect(access(user('personnelGradeCreate#salary')).write('salary')).toBe(false);
    expect(access(user('personnelGradeCreate#salary')).write('salary', { id: row.id, version: 0 })).toBe(true);
    expect(access(user('personnelGrade.salary')).write('salary', { id: row.id, version: 0 })).toBe(false);
    expect(employeeGradeRights(user('personnel:employee:gradeRelease')).assign).toBe(true);
    expect(employeeGradeRights(user('personnel:employee:gradeAssign')).release).toBe(true);
    expect(employeeGradeRights(user('personnelEmployee#gradeId')).assign).toBe(false);
  });
  it('重复关联、错误行和时间倒序均拒绝，同一等级新版本可关联', () => {
    expect(gradeDocument(doc, doc.id, true)).toBe(true);
    expect(gradeDocument(doc, row.id, true)).toBe(false);
    expect(gradeIssue(doc, body, true, row.gradeDate)).toBeTruthy();
    expect(gradeIssue(doc, { ...body, gradeDate: '2026-12-30' }, false, row.gradeDate)).toBeTruthy();
    expect(gradeIssue(doc, { ...body, gradeVersion: 1 }, true, row.gradeDate)).toBe('');
    expect(gradeIssue(doc, { ...body, gradeVersion: 1 }, false, row.gradeDate)).toBeTruthy();
  });
  it('金额不走浮点，零值、清空、未改、无权字段分别处理', () => {
    const previous = { id: row.id, version: 1, salary: '123.40', complement: 0 };
    expect(changes({ salary: '0', complement: 0 }, undefined, () => true)).toEqual({ salary: '0', complement: 0 });
    expect(changes({ ...previous, salary: null }, previous, () => true)).toEqual({ salary: null });
    expect(changes({ ...previous, salary: null }, previous, key => key !== 'salary')).toEqual({});
    expect(changes({ ...previous, salary: '123.4' }, previous, () => true)).toEqual({});
    expect(validateNumbers({ salary: '99999999999999.99', complement: 0, sortOrder: 0 })).toBe('');
    for (const value of ['1e5', '-1', '1.005', '100000000000000']) expect(validateNumbers({ salary: value })).toBeTruthy();
    expect(validateNumbers({ sortOrder: -1 })).toBeTruthy();
    expect(validateNumbers({ complement: 1.5 })).toBeTruthy();
  });
});
