/**
 * 前端内部统一使用字符串主键，避免 JavaScript Number 对长整型主键造成精度丢失。
 * 后端响应中的 id、xxxId 已按字符串传输，响应模型应直接使用 Id；赋值、比较、Map/Set 和表格行键不得再次调用 toId。
 * IdInput 与 toId 仅用于路由参数、组件事件、第三方数据或历史数据等可能混入 number 的非后端响应边界。
 */
export type Id = string;
export type IdInput = Id | number;
export type IdListInput = readonly IdInput[];

export const ROOT_ID: Id = '0';

export function toId(value: IdInput): Id {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError('ID 必须是有限的 number 或 string');
  }
  return String(value);
}

export function toIdList(values: IdListInput): Id[] {
  return values.map(toId);
}

export function idRowKey(record: { id: IdInput }): Id {
  return toId(record.id);
}

export function isRootId(value: IdInput | null | undefined): boolean {
  return value !== null && value !== undefined && toId(value) === ROOT_ID;
}
