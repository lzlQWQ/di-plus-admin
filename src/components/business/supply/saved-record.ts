import type { SupplyRow } from '/@/api/business/supply/supply-api';
import type { useInlineFields } from '/@/components/business/design/inline';
import type { Id } from '/@/types/id';

export const readBackIssue = '已保存，但无法读取最新资料。请关闭后从列表重新打开，勿重复提交。';
export const unknownIssue = '保存结果未确认。请关闭后核对列表，勿重复提交。';

// 已明确被拒绝的业务请求允许修正后保存。网络中断及事务结果不确定时不能重发创建请求。
export function uncertain(error: unknown) {
  const failure = error as { data?: { code?: number }; response?: { status?: number; data?: { code?: number } } };
  const code = failure?.data?.code ?? failure?.response?.data?.code;
  return code === 30004 || code === 30038 || (code == null && failure?.response?.status !== 403);
}

function validId(id: unknown): id is Id {
  return typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id);
}

export interface SavedBatch {
  ids: Id[];
  issue?: string;
}

export function savedBatch(ids: Id[] | undefined, size: number): SavedBatch {
  if (!Array.isArray(ids) || ids.length !== size || !ids.every(validId) || new Set(ids).size !== size) {
    return { ids: [], issue: '已保存，但返回单据与提交数量不符。请关闭后核对列表，勿重复提交。' };
  }
  return { ids };
}

// 新增必须使用服务器返回的主键。原单更新及单独保存扩展均要求重读到同一张单据的新版本。
export async function readSaved(
  id: Id | undefined,
  before: Pick<SupplyRow, 'id' | 'version'> | undefined,
  detail: (id: Id) => Promise<{ data: SupplyRow }>,
  extra: Pick<ReturnType<typeof useInlineFields>, 'load' | 'ready' | 'problem'>,
  allowed: () => boolean
) {
  if (!validId(id) || (before && id !== before.id) || !allowed()) return;
  const row = (await detail(id)).data;
  if (!allowed() || row?.id !== id || !Number.isSafeInteger(row.version) || row.version < 0 || (before && row.version <= before.version)) return;
  await extra.load(id, row.version, false, undefined, undefined, true);
  if (allowed() && extra.ready.value && !extra.problem.value) return row;
}
