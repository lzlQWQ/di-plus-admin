import { nextTick, ref, type Ref } from 'vue';
import { message } from 'ant-design-vue';
import type { Id } from '/@/types/id';

interface Snapshot {
  id?: Id;
  version?: number;
}

interface Readback<T extends Snapshot> {
  id?: Id;
  previous?: Snapshot;
  current: () => boolean;
  canRead: () => boolean;
  read: (id: Id) => Promise<{ data: T }>;
  apply: (row: T) => Promise<boolean>;
  restore?: () => Promise<void>;
  success?: string;
}

// 写请求已成功。单据、版本或扩展未核对通过前，不得让原草稿再次提交。
export function useSavedDetail(panel: Ref<{ resetChanges(): void } | undefined>) {
  const saveIssue = ref('');
  function blockSave(text = '草稿已保存，但未能读取最新详情。请关闭后从列表重新打开，勿重复保存。') {
    saveIssue.value = text;
    message.warning(text);
    return false;
  }
  async function readSaved<T extends Snapshot>({ id, previous, current, canRead, read, apply, restore, success }: Readback<T>) {
    if (!current()) return false;
    if (!canRead() || typeof id !== 'string' || !id.trim() || (previous?.id && previous.id !== id)) return blockSave();
    try {
      const { data } = await read(id);
      if (!current()) return false;
      if (
        !canRead() || !data || data.id !== id || data.version == null || !Number.isSafeInteger(data.version) || data.version < 0 ||
        (previous?.version != null && data.version <= previous.version)
      ) return blockSave();
      const ready = await apply(data);
      if (!current()) return false;
      if (!canRead() || !ready) return blockSave();
      await nextTick();
      if (!current()) return false;
      panel.value?.resetChanges?.();
      await restore?.();
      if (!current()) return false;
      message.success(success ?? '草稿已保存');
      return true;
    } catch {
      return current() && blockSave();
    }
  }
  return { saveIssue, blockSave, readSaved };
}
