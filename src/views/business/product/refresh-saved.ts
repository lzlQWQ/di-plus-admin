import { nextTick } from 'vue';
import { message } from 'ant-design-vue';
import type { useInlineFields } from '/@/components/business/design/inline';
import { errorReporter } from '/@/lib/error-reporter';
import type { Id } from '/@/types/id';

interface SavedRecord {
  id: Id;
  version: number;
}

interface RefreshOptions<T> {
  id?: Id;
  previousVersion?: number;
  current: () => boolean;
  canQuery: () => boolean;
  read: (id: Id) => Promise<T | undefined>;
  apply: (row: T) => Promise<void>;
  extra: Pick<ReturnType<typeof useInlineFields>, 'ready' | 'problem' | 'recordId' | 'discardLoad' | 'design'>;
  unavailable: (reason: string) => void;
  panel?: { resetChanges?: () => void };
  restore?: () => Promise<void>;
}

// 写入已确认。只允许用本次保存的主键、服务端版本和动态字段建立下一次编辑的基线。
export async function refreshSaved<T extends SavedRecord>(options: RefreshOptions<T>): Promise<boolean> {
  const { id, previousVersion, current, canQuery, extra } = options;
  if (!current()) return false;
  let refreshed = false;
  try {
    if (typeof id === 'string' && id.trim() && id.trim() === id && id !== '0' && canQuery()) {
      const row = await options.read(id);
      if (!current()) return false;
      if (canQuery() && row?.id === id && Number.isSafeInteger(row.version) && row.version >= 0 &&
        (previousVersion === undefined || row.version > previousVersion)) {
        await options.apply(row);
        if (!current()) return false;
        refreshed = canQuery() && extra.ready.value && !extra.problem.value && extra.recordId.value === id;
      }
    }
  } catch (error) {
    if (!current()) return false;
    errorReporter.captureError(error);
  }
  if (!refreshed) {
    extra.discardLoad();
    extra.ready.value = false;
    extra.recordId.value = undefined;
    extra.design.reset({}, false);
    const reason = '已保存，无法读取最新资料。请关闭后重新打开核对。';
    options.unavailable(reason);
    message.warning(reason);
  }
  await nextTick();
  if (!current()) return false;
  options.panel?.resetChanges?.();
  if (refreshed) await options.restore?.();
  return refreshed && current();
}

export function findSavedNode<T extends SavedRecord & { children?: T[] }>(nodes: T[], id: Id): T | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const match = node.children && findSavedNode(node.children, id);
    if (match) return match;
  }
}
