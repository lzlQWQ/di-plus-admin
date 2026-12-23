// 只规范化比较值，不改写提交数据。清空控件可能产生空串、null、undefined 或缺失键。
export function draftValue(value: unknown) {
  return JSON.stringify(value, (_, entry) => (entry == null || entry === '' ? undefined : entry));
}
