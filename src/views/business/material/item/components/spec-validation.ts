import type { MaterialSpec } from '/@/api/business/material/item/item-model';

// 与 MaterialItemDetails 一致，名称必填，名称和非空编码在同一档案内分别唯一。
export function firstSpecProblem(rows: readonly MaterialSpec[]) {
  const names = new Map<string, number>();
  const codes = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const name = row.name?.trim();
    const code = row.code?.trim();
    if (!name) return { index, field: 'name', message: '请输入规格名称' };
    if (names.has(name)) return { index, field: 'name', message: '规格名称与第 ' + names.get(name) + ' 条重复' };
    if (code && codes.has(code)) return { index, field: 'code', message: '规格编码与第 ' + codes.get(code) + ' 条重复' };
    names.set(name, index + 1);
    if (code) codes.set(code, index + 1);
  }
}
