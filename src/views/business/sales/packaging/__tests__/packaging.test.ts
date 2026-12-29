import { describe, it, expect } from 'vitest';
import { changes, tolerance, display, schemeTree, lineChanges, historyFields } from '/@/constants/business/sales/packaging/packaging-const';
import type { Visible } from '/@/components/business/design/page-design';
import type { Packaging } from '/@/api/business/sales/packaging/packaging-model';

describe('包装方案', () => {
  const row: Packaging = {
    id: '991200000000000010',
    version: 2,
    minimumQty: '97',
    maximumQty: '102',
    formula: 'BasePrice',
    remark: 'A',
    upLimit: '3',
  };
  it('按版本展示获权的主表动态值，保留零值且不把包装物字段放入方案', () => {
    const column = (code: string, anchor = 'name', active = true): Visible => ({
      field: { code, name: '限额', anchor, active, kind: 'NUMBER', inList: false, searchable: false },
      create: false,
      edit: false,
      options: [],
    });
    const fields = [column('a'), column('b', 'rows.lines'), column('c', 'name', false), column('d')];
    const version = { ...row, extensions: { a: ['0'], b: ['2'], c: ['3'], revoked: ['4'] } };
    expect(historyFields(version, fields)).toEqual([fields[0]]);
    expect(historyFields(row, fields)).toEqual([]);
    expect(historyFields(version, [])).toEqual([]);
  });
  it('同名客户不能混成一个分组，通用方案独立展示', () => {
    const nodes = schemeTree([
      { ...row, name: '公版' },
      { ...row, id: '2', customerId: '12', customerName: '同名' },
      { ...row, id: '3', customerId: '13', customerName: '同名' },
    ]);
    expect(nodes.map((n) => n.value)).toEqual(['general', 'customer:12', 'customer:13']);
    expect(nodes[0].children[0].value).toBe('scheme:' + row.id);
  });
  it('原物料键不变，只提交授权变化，不传成本快照', () => {
    const before = { id: '99', materialId: '1', usageQty: '1', lineRemark: '旧备注', unitPrice: '200' };
    expect(lineChanges([{ ...before, lineRemark: '', usageQty: '0' }], [before], (k) => k !== 'usageQty')).toEqual([{ id: '99', lineRemark: '' }]);
    expect(lineChanges([{ ...before, id: undefined }], [], () => true)).toEqual([{ materialId: '1', usageQty: '1', lineRemark: '旧备注' }]);
  });
  it('按闭区间提示，缺权不推断', () => {
    expect(tolerance(row, '96.9999')).toBe('低于下限');
    expect(tolerance(row, '97')).toBe('在允许范围内');
    expect(tolerance(row, '102')).toBe('在允许范围内');
    expect(tolerance(row, '102.0001')).toBe('超过上限');
    expect(tolerance({ ...row, maximumQty: undefined }, '100')).toBe('');
    expect(tolerance(row, null)).toBe('');
  });
  it('编辑只提交变更，保留零、明确清空和字符串主键', () => {
    expect(changes({ ...row, upLimit: '0', remark: undefined, formula: '0', boxPrice: '10' }, row, (k) => k !== 'formula')).toEqual({
      id: row.id,
      version: 2,
      upLimit: '0',
      remark: null,
    });
  });
  it('新增不提交身份、状态、计算与审计字段', () => {
    expect(changes({ ...row, disabledFlag: false, createByName: '外部', boxPrice: '9' }, undefined, () => true)).toEqual({
      upLimit: '3',
      formula: 'BasePrice',
      remark: 'A',
    });
  });
  it('旧包装方式和包材类型按原编码展示', () => {
    expect(display('packMethod', 4)).toBe('单色单码');
    expect(display('boxType', 2)).toBe('天地板');
  });
});
