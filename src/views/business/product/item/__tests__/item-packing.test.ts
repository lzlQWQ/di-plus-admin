import { describe, it, expect } from 'vitest';
import {
  boxRights,
  boxVolume,
  boxConflict,
  boxPatch,
  boxIssue,
  boxTemplates,
  boxMatrix,
  normalizeBox,
  copyTemplate,
  type BoxRow,
} from '/@/api/business/product/item/item-packing-model';
const allow = () => true;
const access = { permissionsReady: true, hasPermission: allow, canViewField: allow, canEditField: allow };
const row: BoxRow = {
  id: '90071992547409998',
  schemeName: '标准',
  name: '小箱',
  pieces: 30,
  styleSize: 'S',
  boxLength: '55.31',
  boxWidth: '40',
  boxHeight: '30',
  boxWeight: '0.25',
  remark: '易碎',
};
describe('款号包装模板和箱规', () => {
  it('新增、编辑、调用模板、审核和撤审分别授权，体积仅展示', () => {
    const mixed = boxRights({
      ...access,
      hasPermission: (key) => !['product:item:boxCopy', 'product:item:boxApprove'].includes(key),
      canEditField: (name, key) => name === 'productItemTechBoxCreate' || key === 'remark',
    });
    expect(mixed).toMatchObject({ add: true, save: true, copy: false, fromOther: false, approve: false, revoke: true, remove: false });
    expect(mixed.write('name', false)).toBe(false);
    expect(mixed.write('remark', false)).toBe(true);
    expect(mixed.write('volume', true)).toBe(false);
    expect(boxRights({ ...access, canViewField: (_, k) => k !== 'boxLength' }).view('volume')).toBe(false);
    expect(boxRights({ ...access, canViewField: (_, k) => k !== 'sizes' })).toMatchObject({
      copy: false,
      fromOther: false,
      approve: false,
      revoke: false,
    });
    expect(boxRights({ ...access, canViewField: (_, k) => k !== 'approvedFlag' })).toMatchObject({
      save: false,
      add: false,
      approve: false,
      revoke: false,
    });
    expect(boxRights({ ...access, hasPermission: (key) => key !== 'product:item:techQuery' }).visible).toBe(false);
  });
  it('使用十进制精确换算体积，不改变服务端原值', () => {
    expect(boxVolume(row)).toBe('0.066372');
    expect(boxVolume({ boxWidth: '0.001', boxLength: '0.001', boxHeight: '0.001' })).toBe('0.000000000000001');
    expect(boxVolume({ boxWidth: '999999.999', boxLength: '999999.999', boxHeight: '999999.999' })).toBe('999999997000.000002999999999');
    expect(normalizeBox({ ...row, boxWidth: '40.000', volume: '1E-15' })).toMatchObject({ boxWidth: '40', volume: '0.000000000000001' });
  });
  it('校验尺寸、重量和件数，允许部分字段只读', () => {
    expect(boxIssue({ ...row, boxLength: '999999.999', boxWeight: '0', netWeight: '99999999.9999', pieces: 999999 }, allow)).toBeUndefined();
    for (const invalid of [
      { boxWidth: '0' },
      { boxHeight: '1.2345' },
      { boxLength: '1000000' },
      { boxWeight: '-0.1' },
      { netWeight: '0.00001' },
      { pieces: '1.5' },
      { pieces: 0 },
      { pieces: '1e3' },
      { name: ' ' },
    ])
      expect(boxIssue({ ...row, ...invalid }, allow)).toBeTruthy();
    expect(boxIssue({ id: row.id, remark: '已核对' }, (key) => key === 'remark')).toBeUndefined();
  });
  it('仅提交授权变更，清空可选值显式提交', () => {
    expect(boxPatch({ ...row, styleSize: '', volume: '0.2', name: '无权修改', pieces: '12' }, row, (key) => key !== 'name')).toEqual({
      id: row.id,
      styleSize: null,
      pieces: 12,
      clearFields: ['styleSize'],
    });
    expect(boxPatch({ ...row, pieces: '30' }, row, allow)).toEqual({ id: row.id });
  });
  it('全码和特定款码互斥，矩阵按明细分组且重复冲突可见', () => {
    const m = { ...row, styleSize: 'M', pieces: 50 };
    expect(boxConflict([row, m])).toBeUndefined();
    expect(boxConflict([{ ...row, styleSize: '' }, m])?.index).toBe(1);
    expect(boxConflict([row, { ...m, styleSize: '' }])?.index).toBe(1);
    expect(boxConflict([row, { ...row, schemeName: ' 标准 ' }])?.index).toBe(1);
    expect(boxConflict([row, { ...row, styleSize: 's' }])).toBeUndefined();
    expect(boxMatrix([row, m]).rows[0]).toMatchObject({ size0: '30', size1: '50' });
    expect(boxMatrix([row, row]).rows[0].size0).toContain('重复');
  });
  it('按模板复制基础字段，主键、扩展值与未授权列不跟随，不匹配的源款码阻止追加', () => {
    const rows = [
      { ...row, rowExtensions: { x: ['不复制'] }, volume: '0.066372' },
      { ...row, schemeName: '其他' },
    ];
    expect(boxTemplates(rows)).toHaveLength(2);
    const { copies, invalid } = copyTemplate(rows, '标准', '新模板', (key) => key !== 'remark', new Set(['M']));
    expect(invalid).toEqual(['S']);
    expect(copies).toHaveLength(1);
    expect(copies[0]).toEqual({
      schemeName: '新模板',
      name: '小箱',
      pieces: 30,
      styleSize: 'S',
      boxLength: '55.31',
      boxWidth: '40',
      boxHeight: '30',
      boxWeight: '0.25',
    });
  });
});
