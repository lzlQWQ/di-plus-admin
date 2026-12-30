import { nextTick, ref, type Ref } from 'vue';
import type { Id } from '/@/types/id';

// 只回读本次写入的主键。主键为长整型字符串，不能转成 JS 数字再比较。
export async function readSaved<T extends { id: Id; version: number }>(
  id: Id | undefined,
  read: (id: Id) => Promise<{ data: T }>,
  previous?: number
) {
  if (!validKey(id)) return;
  const row = (await read(id))?.data;
  return validRecord(row, id, previous) ? row : undefined;
}

function validKey(id?: Id): id is Id {
  return typeof id === 'string' && /^[1-9]\d*$/.test(id);
}

export function validRecord(row: { id: Id; version: number } | undefined, id?: Id, previous?: number) {
  // 有些更新会规范化空格，无实际变化时服务端不会增加版本。
  return validKey(id) && row?.id === id && Number.isSafeInteger(row.version) && row.version >= 0 && (previous === undefined || row.version >= previous);
}

type Panel = { resetChanges?: () => void; captureScroll?: () => () => Promise<void> };

export function useSaveReceipt(panel: Readonly<Ref<Panel | undefined>>, warning = ref('')) {
  // 写入和回读是两个阶段。写入已成功时，即使无权回读也不能保留可再次提交的新增入口。
  function capture(current: () => boolean) {
    const restore = panel.value?.captureScroll?.();
    return async (reload: () => Promise<boolean>, result = '已保存') => {
      if (!current()) return false;
      let ready = false;
      try {
        ready = await reload();
      } catch {
        // 已提交，统一由原窗提示，不走写入失败或自动重试分支。
      }
      if (!current()) return false;
      if (!ready) warning.value = result + '，但无法读取最新资料。请关闭后从列表重新打开。';
      await nextTick();
      if (!current()) return false;
      panel.value?.resetChanges?.();
      if (ready) await restore?.();
      return ready && current();
    };
  }
  return { warning, capture };
}
