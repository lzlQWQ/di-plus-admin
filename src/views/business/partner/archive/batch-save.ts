import { computed, onScopeDispose, ref, shallowRef } from 'vue';
import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import { matchesArchive } from './child-refresh';

interface Target {
  id: Id;
  version: number;
  extensionVersion: number;
}

/** 仅允许继续修改打开时的整批记录。筛选、权限或状态变化后不能悄悄换成其他行或剩余行。 */
export function useArchiveBatch<T extends Target>(source: () => readonly T[], refresh: () => Promise<unknown>) {
  const batchTargets = shallowRef<Target[]>([]);
  const batchCommitted = ref(false);
  const batchBlocked = ref('');
  const batchValue = ref('');
  const batchReady = computed(() => {
    if (batchBlocked.value || !batchTargets.value.length) return false;
    const selected = new Map(source().map((row) => [row.id, row]));
    return selected.size === batchTargets.value.length && batchTargets.value.every((target) => {
      const row = selected.get(target.id);
      return row && row.version === target.version && row.extensionVersion === target.extensionVersion;
    });
  });

  function snapshot() {
    batchTargets.value = source().map(({ id, version, extensionVersion }) => ({ id, version, extensionVersion }));
  }

  function clearBatch() {
    batchTargets.value = [];
    batchValue.value = '';
    batchBlocked.value = '';
    batchCommitted.value = false;
  }

  function startBatch() {
    clearBatch();
    snapshot();
  }

  function blockUnknownResult(error: unknown) {
    const { code } = readSaveFailure(error);
    if (!code || code === 30004) batchBlocked.value = '请求结果未知，请关闭窗口并刷新核对。';
    else if ([30002, 30005, 30038].includes(code)) batchBlocked.value = '数据或权限已变更，请关闭窗口并重新选择。';
  }

  async function refreshBatch(value: string, matches: (row: T, previous: Target) => boolean) {
    const previous = batchTargets.value;
    const session = captureSession();
    batchCommitted.value = true;
    batchValue.value = value;
    const loaded = await refresh();
    if (batchTargets.value !== previous || !isCurrentSession(session)) return false;
    const selected = new Map(source().map((row) => [row.id, row]));
    if (!loaded || selected.size !== previous.length || previous.some((target) => {
      const row = selected.get(target.id);
      return !row || !matchesArchive(target, row) || !matches(row, target);
    })) {
      batchBlocked.value = '已保存，部分记录已不在当前列表或版本无法核对。请关闭窗口并重新选择。';
      return false;
    }
    snapshot();
    return true;
  }

  onScopeDispose(clearBatch);
  return { batchTargets, batchCommitted, batchBlocked, batchValue, batchReady, startBatch, clearBatch, refreshBatch, blockUnknownResult };
}
