// 详情使用业务资源自身的字段权。人员 ID 排在末尾，避免打断姓名和时间的阅读顺序。
const fields = [
  ['disabledFlag', '状态'],
  ['approvedFlag', '审核状态'],
  ['approvedByName', '审核人'],
  ['approvedTime', '审核时间'],
  ['createByName', '创建人'],
  ['createTime', '创建时间'],
  ['updateByName', '更新人'],
  ['updateTime', '更新时间'],
  ['approvedBy', '审核人 ID'],
  ['createBy', '创建人 ID'],
  ['updateBy', '更新人 ID'],
] as const;

type Key = (typeof fields)[number][0];
const namePermissions: Partial<Record<Key, Key>> = { createByName: 'createBy', updateByName: 'updateBy', approvedByName: 'approvedBy' };

export function archiveSummaryFields(record: Partial<Record<Key, string | boolean | null>>, view: (key: Key) => boolean, administrator: boolean) {
  return fields.flatMap(([key, title]) => {
    const permission = namePermissions[key] ?? key;
    if (!(key in record) || !view(permission)) return [];
    const value = record[key];
    if (key === 'createBy' || key === 'updateBy' || key === 'approvedBy') {
      if (administrator !== true || !value || value === '0') return [];
    }
    let text = typeof value === 'string' && value ? value : '—';
    if (key === 'disabledFlag' && typeof value === 'boolean') text = value ? '停用' : '启用';
    if (key === 'approvedFlag' && typeof value === 'boolean') text = value ? '已审核' : '未审核';
    return [{ key, title, text }];
  });
}
