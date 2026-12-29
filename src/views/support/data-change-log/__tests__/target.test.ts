import { describe, it, expect } from 'vitest';
import { changeLogTarget } from '../target';

describe('从业务页面查看变更记录', () => {
  const id = '9012345678912345678';
  it.each([720, 721, 722, 723, 724, 725, 728, 730, 731, 201, 101, 301, 302, 303, 314])('保留业务类型 %s 和字符串主键', (type) => {
    expect(changeLogTarget(String(type), id)).toEqual({ businessType: type, targetDataId: id });
  });
  it('拒绝未知业务、数组、空值和错误主键', () => {
    for (const type of ['732', '733', '734', '1046', '1074', '99999', ['723'], '0723', undefined]) expect(changeLogTarget(type, id)).toBeUndefined();
    for (const value of [0, '0', '1e12', [id], id + '8', undefined]) expect(changeLogTarget('723', value)).toBeUndefined();
  });
});
