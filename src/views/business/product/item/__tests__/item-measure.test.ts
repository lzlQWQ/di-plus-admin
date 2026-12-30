import { describe, it, expect } from 'vitest';
import {
  convertLine,
  gradePlan,
  measurementSources,
  selectedMeasurements,
  duplicateSize,
  customerPositions,
  duplicateCustomer,
  importFields,
  lineIssue,
  linePatch,
  weight,
  measureAccess,
  compactLine,
  type Line,
} from '/@/api/business/product/item/item-measure-model';

const granted = () => true;
const base: Line = { id: '18', name: '胸围', measureUnit: 'cm', styleSize: 'M', measureValue: '51.5', stepBefore: '0.8', stepAfter: '1.2' };
const codes = ['S', 'M', 'L', 'XL'];
describe('款号独立尺寸资料', () => {
  it('客户尺寸按内部裁剪号、部位去重，保留原始文本，禁止串入推码字段', () => {
    const line = { personName: '示例', internalCutNo: '001', name: '腰围', sizeText: ' 35 1/2 英寸 ', measureValue: '12' };
    expect(customerPositions([{ position: '腰围 ', length: '34' }, { position: '腰围', length: '32' }])).toEqual([{ value: '腰围', label: '腰围' }]);
    expect(duplicateCustomer([line, { ...line, internalCutNo: '002' }])).toBe(-1);
    expect(duplicateCustomer([line, { ...line, name: '腰围 ' }])).toBe(1);
    expect(lineIssue('customer', { ...line, internalCutNo: '' }, granted)).toContain('内部裁剪号');
    expect(linePatch('customer', line, undefined, granted)).toEqual({ personName: '示例', internalCutNo: '001', name: '腰围', sizeText: '35 1/2 英寸' });
    expect(importFields('customer', (key) => key !== 'sex').map((c) => c.title)).toEqual([
      '技术分组', '分组版本', '姓名', '工号', '部门', '内部裁剪号', '配套号', '部门号', '裁剪号', '配置', '部位', '客户尺寸原文', '备注',
    ]);
  });
  it('客户尺寸审核与撤审独立，来源字段撤权隐藏整组，只读列不可跟随复制', () => {
    const access = {
      permissionsReady: true,
      hasPermission: (code: string) => code !== 'product:item:customerRevoke',
      canViewField: granted,
      canEditField: (_: string, key: string) => key !== 'sex',
    };
    const rights = measureAccess(access, 'customer');
    expect(rights.approve).toBe(true);
    expect(rights.revoke).toBe(false);
    expect(rights.remove).toBe(false);
    expect(rights.write('sex', true)).toBe(false);
    expect(measureAccess({ ...access, canViewField: (_, key) => key !== 'measurements' }, 'customer').visible).toBe(false);
    expect(measureAccess({ ...access, canViewField: (_, key) => key !== 'sizeText' }, 'customer').approve).toBe(false);
  });
  it('导入呈现遵循工作簿顺序、可见权与独立图片维护', () => {
    expect(importFields('grade', (key) => key !== 'customerValue').map((c) => c.title)).toEqual([
      '技术分组',
      '分组版本',
      '部位',
      '款码',
      '尺寸单位',
      '尺寸',
      '正公差',
      '负公差',
      '洗后尺寸',
      '原始尺寸',
      '前档差',
      '后档差',
      '逐码档差',
      '备注',
    ]);
    expect(importFields('fill', granted).map((c) => c.field)).not.toContain('picture');
  });
  it('来源单位明确才补入，过滤已存在、歧义、无效尺寸和未启用款码', () => {
    const source = ['M', 'L', 'L', 'S', 'XL', 'XXL'].map((sizeCode) => ({
      position: '胸围',
      sizeCode,
      length: sizeCode === 'XL' ? '0' : '20.50',
      tolerance: '1',
    }));
    const choices = measurementSources(source, [base], codes);
    const keys = choices.filter((row) => !row.blocked).map((row) => row.key);
    expect(selectedMeasurements(choices, '', keys)).toEqual([]);
    expect(selectedMeasurements(choices, 'in', [])).toEqual([]);
    expect(selectedMeasurements(choices, 'in', [...keys, choices[0].key])).toEqual([]);
    expect(selectedMeasurements(choices, 'in', keys)).toEqual([{ name: '胸围', styleSize: 'S', measureUnit: 'in', measureValue: '20.5' }]);
    expect(duplicateSize([base, { ...base, name: '胸围 ' }])).toBe(1);
    expect(duplicateSize([base, { ...base, styleSize: 'L' }])).toBe(-1);
  });
  it('按款码顺序逐档推算，不覆盖原值，本码档差优先', () => {
    const target: Line = { ...base, id: '19', styleSize: 'L', measureValue: '48', stepOverride: '2.2' };
    const plan = gradePlan([base, target], [base], codes);
    expect(plan.insert).toEqual([
      { name: '胸围', measureUnit: 'cm', styleSize: 'S', measureValue: '50.7' },
      { name: '胸围', measureUnit: 'cm', styleSize: 'XL', measureValue: '54.9' },
    ]);
    expect(plan.replace).toEqual([{ row: target, value: '53.7' }]);
    expect(target.measureValue).toBe('48');
  });
  it('支持负档差与明确的零档差，不将未填档差当作零', () => {
    const b = { ...base, stepBefore: '-0.3', stepAfter: '0' };
    expect(gradePlan([b], [b], codes).insert.map((r) => r.measureValue)).toEqual(['51.8', '51.5', '51.5']);
    expect(() => gradePlan([base], [{ ...base, stepAfter: '' }], codes)).toThrow('向后档差');
  });
  it('阻止重复基码、混合单位和负尺寸', () => {
    expect(() => gradePlan([base], [base, base], codes)).toThrow('基码');
    expect(() => gradePlan([base, { ...base, measureUnit: 'in', styleSize: 'S' }], [base], codes)).toThrow('单位');
    expect(() => gradePlan([base], [{ ...base, stepBefore: '60' }], codes)).toThrow('大于零');
    expect(() => gradePlan(new Array(198).fill({}), [base], codes)).toThrow('200');
    expect(gradePlan(new Array(198).fill({}), [base], codes, 'preview').insert).toHaveLength(3);
  });
  it('换算正负公差和档差，保留四位，不修改原数据', () => {
    const row = { ...base, measureValue: '25.4', positiveError: '2.54', negativeError: '0', stepAfter: '-1.27' };
    expect(convertLine('grade', row, 'in', granted)).toEqual({
      measureUnit: 'in',
      measureValue: '10',
      positiveError: '1',
      negativeError: '0',
      stepAfter: '-0.5',
      stepBefore: '0.315',
    });
    expect(row.measureUnit).toBe('cm');
    expect(convertLine('fitting', { ...base, measureUnit: 'in', measureValue: '5' }, 'cm', granted)).toEqual({
      measureUnit: 'cm',
      measureValue: '12.7',
    });
  });
  it('单位未知、权限不足或舍入成零时拒绝换算', () => {
    expect(() => convertLine('grade', base, 'in', (k) => k !== 'negativeError')).toThrow('修改权');
    expect(() => convertLine('fitting', { ...base, measureUnit: '' }, 'in', granted)).toThrow('原单位');
    expect(() => convertLine('grade', { ...base, measureValue: '0.0001' }, 'in', granted)).toThrow('精度');
  });
  it('充绒计算精确至八位小数，不提交计算字段', () => {
    const row = { name: '袖', styleSize: 'S', fillArea: '99999999.9999', fillRate: '99999999.9999', fillWeight: '1' };
    expect(weight(row)).toBe('9999999999980000.00000001');
    expect(weight({ ...row, fillArea: '' })).toBe('');
    expect(linePatch('fill', row, undefined, granted)).not.toHaveProperty('fillWeight');
  });
  it('行校验按实际授权，公差传绝对值，零值保留', () => {
    const row = { ...base, negativeError: '-1' };
    expect(lineIssue('grade', row, granted)).toContain('负公差');
    expect(lineIssue('grade', row, (key) => key !== 'negativeError')).toBeUndefined();
    expect(lineIssue('fitting', { ...base, personName: ' ' }, granted)).toContain('姓名');
    expect(lineIssue('grade', { ...base, measureValue: '0' }, granted)).toContain('大于零');
    expect(compactLine('grade', { positiveError: '0.0000' }).positiveError).toBe('0');
  });
  it('区分清空与未改，隐藏字段不回传', () => {
    expect(
      linePatch(
        'grade',
        { ...base, remark: '', measureValue: '51.5000', positiveError: '1' },
        { ...base, remark: '旧值' },
        (key) => key !== 'positiveError'
      )
    ).toEqual({ id: '18', remark: null, clearFields: ['remark'] });
  });
  it('新增、修改、款码来源、计算列和审核分别授权', () => {
    const access = {
      permissionsReady: true,
      hasPermission: granted,
      canViewField: (resource: string, key: string) => resource !== 'productItem' && key !== 'fillRate',
      canEditField: (resource: string) => resource.endsWith('Create'),
    };
    const fill = measureAccess(access, 'fill');
    expect(fill.view('fillWeight')).toBe(false);
    expect(fill.write('fillWeight', true)).toBe(false);
    expect(fill.write('fillArea', true)).toBe(true);
    expect(fill.write('fillArea', false)).toBe(false);
    expect(fill.view('styleSize')).toBe(false);
    expect(fill.approve).toBe(false);
    expect(measureAccess({ ...access, permissionsReady: false }, 'grade').visible).toBe(false);
    expect(measureAccess({ ...access, canViewField: granted }, 'grade').approve).toBe(true);
  });
});
