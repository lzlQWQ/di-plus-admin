import { describe, expect, it } from 'vitest';
import { firstSpecProblem } from '../spec-validation';

describe('规格录入定位', () => {
  it('允许历史档案没有规格、多个空编码和大小写不同的名称', () => {
    expect(firstSpecProblem([])).toBeUndefined();
    expect(firstSpecProblem([{ name: 'A', code: null }, { name: 'a', code: ' ' }, { name: 'B' }])).toBeUndefined();
  });
  it('先提示空名称，改好再定位下一条错误', () => {
    const rows = [{ name: 'A' }, { name: '  ' }, { name: ' A ' }];
    expect(firstSpecProblem(rows)).toMatchObject({ index: 1, field: 'name', message: '请输入规格名称' });
    rows[1].name = 'B';
    expect(firstSpecProblem(rows)).toMatchObject({ index: 2, field: 'name', message: '规格名称与第 1 条重复' });
  });
  it('重复非空编码指向第一条来源，重排后按现有行号提示', () => {
    const rows = [{ name: '甲', code: 'X' }, { name: '乙' }, { name: '丙', code: ' X ' }];
    expect(firstSpecProblem(rows)).toMatchObject({ index: 2, field: 'code', message: '规格编码与第 1 条重复' });
    rows.splice(1, 1);
    expect(firstSpecProblem(rows)).toMatchObject({ index: 1, field: 'code' });
  });
});
