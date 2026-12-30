import type { MaterialItemVO } from '/@/api/business/material/item/item-model';

type MergeRow = Pick<MaterialItemVO, 'id' | 'version' | 'disabledFlag'>;

/** 来源和保留项都必须启用。旧响应未返回状态时交给服务端，不能从业务引用推断能否保留。 */
export function materialMergeIssue(rows: readonly MergeRow[], canReadStatus: boolean, opened?: readonly MergeRow[]) {
  if (rows.length < 2 || rows.length > 500) return '请勾选 2 到 500 份同类档案';
  if (canReadStatus && rows.some((row) => row.disabledFlag === true)) return '已选档案中有停用项，请取消勾选后再合并';
  if (opened && (rows.length !== opened.length ||
    rows.some((row, i) => row.id !== opened[i].id || row.version !== opened[i].version))) {
    return '所选档案或版本已变化，请关闭后重新选择';
  }
  return '';
}
