import { describe, expect, it } from 'vitest';
import { access, changes, display, parentOf } from '../rules';
import type { Technique } from '/@/api/business/material/technique/technique-model';
import { kindOptions } from '/@/constants/business/material/technique/technique-const';

const root = { id: '9007199254740993', version: 8, kind: 'TYPE' as const, name: '同名面料' };
const row: Technique = { id: '9007199254740997', version: 0, parentId: root.id, parentName: root.name, name: '汗布', code: 'J1' };
const user = {
  permissionsReady: true,
  hasPermission: (op: string) => op.startsWith('material:technique:'),
  canViewField: () => true,
  canEditField: (resource: string, field: string) => resource !== 'materialTechniqueCreate' || field !== 'commonName',
};

describe('工艺主级与明细', () => {
  it('保留五类和真实主键，拒绝同名异键、旧版本及孙级', () => {
    expect(kindOptions.map((item) => item.value)).toEqual(['TYPE', 'EFFECT', 'INGREDIENT', 'ELASTIC', 'CUSTOM']);
    expect(parentOf(root, root)).toEqual(root);
    expect(parentOf(root, { ...root, id: '9007199254740992' })).toBeUndefined();
    expect(parentOf(root, { ...root, version: 9 })).toBeUndefined();
    expect(parentOf(root, { ...root, parentId: '3' })).toBeUndefined();
    expect(display({ parentId: root.id }, 'parentId')).toBe('—');
  });
  it('新增带真实父版本，不夹带父级资料、越权字段或外部扩展', () => {
    const { write, add } = access(user);
    expect(add(root)).toBe(true);
    expect(changes({ code: ' J1 ', name: ' 汗布 ', commonName: '隐藏', kind: 'EFFECT', extensions: { ext_other: ['旧值'] } },
      undefined, (key) => write(key), root)).toEqual({ code: 'J1', name: '汗布', kind: 'TYPE', parentId: root.id, parentVersion: 8 });
  });
  it('只提交有权的实际变更，类别和上级不回传，显式清空保留', () => {
    const { write } = access(user);
    expect(changes({ code: 'J1', name: '汗布', nameEn: '', kind: 'ELASTIC', parentId: '2', commonName: '平织' },
      { ...row, nameEn: 'Jersey' }, (key) => write(key, row), root)).toEqual({ nameEn: '', commonName: '平织' });
  });
  it('撤去来源查看、创建或操作权限以后不能通过旧选择继续办理', () => {
    const hidden = access({ ...user, canViewField: (_: string, field: string) => field !== 'name' });
    expect(hidden.add(root)).toBe(false);
    expect(hidden.permitted('delete', row)).toBe(false);
    expect(hidden.relation()).toBe(false);
    const blocked = access({ ...user, canEditField: (_, field) => field !== 'parentId' });
    expect(blocked.add(root)).toBe(false);
    expect(blocked.add()).toBe(true);
    expect(access({ ...user, permissionsReady: false }).permitted('update', row)).toBe(false);
  });
});
