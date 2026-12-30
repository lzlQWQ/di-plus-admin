import { nextTick, ref, watch, type Ref } from 'vue';
import { message, type FormInstance } from 'ant-design-vue';
import type { useInlineFields } from '/@/components/business/design/inline';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';

type RecordKey = { id: Id; version?: number };
type Panel = { resetChanges(): void; captureScroll?(): () => Promise<void> };
type StorageEditor<Row extends RecordKey, Changes extends object> = {
  open: Ref<boolean>;
  loading: Ref<boolean>;
  saving: Ref<boolean>;
  blocked: Ref<string>;
  readOnly: Readonly<Ref<boolean>>;
  original: Readonly<Ref<Row | undefined>>;
  panel: Readonly<Ref<Panel | undefined>>;
  form: Readonly<Ref<FormInstance | undefined>>;
  extra: ReturnType<typeof useInlineFields>;
  sequence: () => number;
  active: (sequence: number) => boolean;
  close: () => void;
  clearRecord: () => void;
  revealField?: (field: string) => void;
  check?: () => boolean;
  changes: () => Changes;
  create: (changes: Changes) => Promise<{ data: Id | null }>;
  update: (changes: Changes, id: Id, version: number) => Promise<unknown>;
  read: (id: Id) => Promise<{ data: Row }>;
  matches: (row: Row) => boolean;
  fill: (row: Row, current: number) => void;
  nextLocation?: () => void;
  reload: (id?: Id) => void;
};

// 仓库、库位由同一套弹窗维护。普通保存原位回读，只有明确点“保存并继续”才清空库位。
export function useStorageArchiveSave<Row extends RecordKey, Changes extends object>(editor: StorageEditor<Row, Changes>) {
  const { open, loading, saving, blocked, readOnly, original, panel, form, extra, active } = editor;
  const user = useUserStore();
  const savedNotice = ref('');
  let submitted = false;
  function clear() {
    editor.clearRecord();
    extra.discardLoad();
    extra.recordId.value = undefined;
    extra.ready.value = false;
    extra.design.reset({}, false);
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => user.permissionsReady], ([login], [prior]) => {
    if (!open.value) return;
    clear();
    if (login === prior && (submitted || savedNotice.value)) {
      savedNotice.value ||= '权限已变化，正在核对保存结果';
      return;
    }
    submitted = false;
    editor.close();
    loading.value = false;
    saving.value = false;
  }, { flush: 'sync' });
  function savedWithoutDetail(reason: string) {
    savedNotice.value = '保存成功，' + reason + '。请关闭后重新查询核对。';
    clear();
    message.warning(savedNotice.value);
    return false;
  }

  async function save(again = false) {
    const current = editor.sequence();
    const session = captureSession();
    const samePanel = () => current === editor.sequence() && open.value && isCurrentSession(session);
    const canRead = () => active(current) && !savedNotice.value;
    const writable = () => active(current) && !readOnly.value && !loading.value && !blocked.value && !savedNotice.value && extra.ready.value;
    if (!writable() || saving.value || !form.value) return false;
    const row = original.value;
    let id = row?.id;
    let committed = false;
    saving.value = true;
    try {
      try {
        if (!extra.validate()) return false;
        if (!row || !extra.dirty.value || Object.keys(editor.changes()).length) await form.value.validateFields();
      } catch (error) {
        const key = (error as { errorFields?: { name: string[] }[] }).errorFields?.[0]?.name[0];
        if (key) editor.revealField?.(key);
        return false;
      }
      if (!writable() || row !== original.value || (editor.check && !editor.check())) return false;
      const values = editor.changes();
      const hasChanges = Object.keys(values).length > 0;
      const restore = panel.value?.captureScroll?.();
      if (row) {
        if (!hasChanges && !extra.dirty.value) {
          message.info('当前没有未保存的修改');
          return true;
        }
        if (!row.id || row.version == null || !Number.isSafeInteger(row.version)) {
          blocked.value = '缺少档案版本，请关闭后重新查询';
          return false;
        }
        submitted = true;
        if (hasChanges) await editor.update(values, row.id, row.version);
        else await extra.saveOnly();
      } else {
        submitted = true;
        id = (await editor.create(values))?.data ?? undefined;
        if (typeof id !== 'string' || id.trim() !== id || id === '0') id = undefined;
      }
      committed = true;
      if (!samePanel()) return false;
      if (!canRead()) return savedWithoutDetail('查看权限已变化');
      if (again && !row && editor.nextLocation) {
        await extra.load();
        if (!samePanel()) return false;
        if (!canRead() || !extra.ready.value || extra.problem.value || readOnly.value) return savedWithoutDetail('无法继续新增库位');
        editor.nextLocation();
      } else {
        if (!id) return savedWithoutDetail('未取得新建档案标识或没有查看权限');
        const { data } = await editor.read(id);
        if (!samePanel()) return false;
        if (!canRead()) return savedWithoutDetail('查看权限已变化');
        if (data?.id !== id || data.version == null || !Number.isSafeInteger(data.version) ||
            data.version < (row?.version ?? 0) || !editor.matches(data)) return savedWithoutDetail('回读的档案或版本不符');
        await extra.load(id, data.version, false, undefined, undefined, true);
        if (!samePanel()) return false;
        if (!canRead()) return savedWithoutDetail('查看权限已变化');
        if (!extra.ready.value || extra.problem.value || extra.recordId.value !== id) return savedWithoutDetail('动态字段未能同步');
        editor.fill(data, current);
      }
      await nextTick();
      if (!samePanel()) return false;
      form.value?.clearValidate?.();
      panel.value?.resetChanges();
      await restore?.();
      if (!samePanel()) return false;
      if (!canRead()) return savedWithoutDetail('查看权限已变化');
      message.success('保存成功');
      return true;
    } catch (error) {
      if (!samePanel()) return false;
      errorReporter.captureError(error);
      if (committed) return savedWithoutDetail('回读详情失败');
      if (savedNotice.value) {
        savedNotice.value = '权限已变化，无法确认保存结果，请关闭后重新查询核对。';
        return false;
      }
      const { code } = readSaveFailure(error);
      if (!code || code === 30004 || code === 30038) blocked.value = '请求结果未确认，请关闭并刷新核对后再操作';
      return false;
    } finally {
      if (current === editor.sequence()) {
        submitted = false;
        saving.value = false;
      }
      if (committed && active(current)) editor.reload(id);
    }
  }
  return { save, savedNotice };
}
