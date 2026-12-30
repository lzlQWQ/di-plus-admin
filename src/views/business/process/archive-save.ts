import { nextTick, ref, watch, type Ref } from 'vue';
import { message } from 'ant-design-vue';
import type { FormInstance } from 'ant-design-vue/es/form';
import type { useInlineFields } from '/@/components/business/design/inline';
import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
import { errorReporter } from '/@/lib/error-reporter';
import { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';

type Stored = { id: Id; version: number };
type Panel = { resetChanges(): void; captureScroll?(): () => Promise<void> };
type ArchiveSave<Row extends Stored, Update> = {
  title: string;
  permission: string;
  panelRef: Readonly<Ref<Panel | undefined>>;
  formRef: Readonly<Ref<FormInstance | undefined>>;
  open: Ref<boolean>;
  loadingDetail: Ref<boolean>;
  loadFailed: Ref<boolean>;
  saving: Ref<boolean>;
  blocked: Ref<string>;
  formReadonly: Readonly<Ref<boolean>>;
  original: Readonly<Ref<Row | null>>;
  mainDirty: Readonly<Ref<boolean>>;
  extra: ReturnType<typeof useInlineFields>;
  generation: () => number;
  close: () => void;
  clearRecord: () => void;
  check?: () => boolean;
  create: () => Promise<{ data?: Id | null }>;
  buildUpdatePayload: () => { payload: Update; hasChange: boolean };
  update: (payload: Update) => Promise<unknown>;
  read: (id: Id) => Promise<{ data: Row }>;
  hydrate: (row: Row) => void;
  reload: (id?: Id) => void;
};

// 工序组、分类、工序、部位和外发工序共用保存边界，回读与写入分开处理，避免成功后重试新增。
export function useProcessArchiveSave<Row extends Stored, Update>(options: ArchiveSave<Row, Update>) {
  const { open, saving, blocked, extra, original, formRef, panelRef } = options;
  const user = useUserStore();
  const savedNotice = ref('');
  let submitted = false;
  const readable = () => user.permissionsReady && user.hasPermission(options.permission + ':query');
  const writable = () =>
    open.value && !options.loadingDetail.value && !options.loadFailed.value && !options.formReadonly.value &&
    !blocked.value && !savedNotice.value && user.permissionsReady &&
    user.hasPermission(options.permission + (original.value ? ':update' : ':create'));

  function clearRecord() {
    options.clearRecord();
    extra.discardLoad();
    extra.recordId.value = undefined;
    extra.ready.value = false;
    extra.design.reset({}, false);
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => user.permissionsReady], ([login], [prior]) => {
    if (!open.value) return;
    clearRecord();
    if (login === prior && (submitted || savedNotice.value)) {
      savedNotice.value ||= '权限已变化，正在核对保存结果';
      return;
    }
    submitted = false;
    options.close();
    saving.value = false;
    options.loadingDetail.value = false;
  }, { flush: 'sync' });

  function savedWithoutDetail(reason: string) {
    savedNotice.value = options.title + '已保存，' + reason + '。请关闭后重新查询核对。';
    clearRecord();
    message.warning(savedNotice.value);
    return false;
  }

  async function handleSave(): Promise<boolean> {
    if (saving.value || !writable() || !extra.ready.value) return false;
    const session = captureSession();
    const token = options.generation();
    const current = () => open.value && token === options.generation() && isCurrentSession(session);
    const before = original.value;
    saving.value = true;
    let committed = false;
    let id = before?.id;
    try {
      if (!extra.validate()) return false;
      const onlyExtra = !!before && extra.dirty.value && !options.mainDirty.value;
      if (!onlyExtra) await formRef.value?.validate();
      if (!current() || !writable() || !extra.ready.value || before !== original.value) return false;
      if (!onlyExtra && options.check && !options.check()) return false;
      const restore = panelRef.value?.captureScroll?.();
      if (before) {
        const { payload, hasChange } = options.buildUpdatePayload();
        if (!hasChange && !extra.dirty.value) {
          message.info('当前没有未保存的修改');
          return true;
        }
        submitted = true;
        if (hasChange) await options.update(extra.attach(payload));
        else await extra.saveOnly();
      } else {
        submitted = true;
        id = (await options.create())?.data ?? undefined;
        if (typeof id !== 'string' || id.trim() !== id || id === '0') id = undefined;
      }
      committed = true;
      if (!current()) return false;
      if (!id || !readable() || savedNotice.value) return savedWithoutDetail('无法读取保存后的档案');
      const { data } = await options.read(id);
      if (!current()) return false;
      if (savedNotice.value || !readable()) return savedWithoutDetail('查看权限已变化');
      if (data?.id !== id || !Number.isSafeInteger(data.version) || data.version < (before?.version ?? 0))
        return savedWithoutDetail('回读的档案或版本不符');
      await extra.load(id, data.version, false, undefined, undefined, true);
      if (!current()) return false;
      if (savedNotice.value || !readable()) return savedWithoutDetail('查看权限已变化');
      if (!extra.ready.value || extra.problem.value || extra.recordId.value !== id) return savedWithoutDetail('动态字段未能同步');
      options.hydrate(data);
      await nextTick();
      if (!current()) return false;
      formRef.value?.clearValidate?.();
      panelRef.value?.resetChanges();
      await restore?.();
      if (!current()) return false;
      if (savedNotice.value || !readable()) return savedWithoutDetail('查看权限已变化');
      message.success(options.title + (before ? '已保存' : '已创建'));
      return true;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (committed) {
        errorReporter.captureError(error);
        return savedWithoutDetail('回读详情失败');
      }
      if (savedNotice.value) {
        savedNotice.value = '权限已变化，无法确认保存结果，请关闭后重新查询核对。';
        return false;
      }
      if (error && typeof error === 'object' && 'errorFields' in error) return false;
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请刷新核对后再操作';
      else if (code === 30038 || code === 30002 || code === 30005) blocked.value = msg || '数据或权限已发生变化，请关闭窗口后刷新核对';
      return false;
    } finally {
      if (token === options.generation()) {
        submitted = false;
        saving.value = false;
      }
      if (committed && current() && readable()) options.reload(id);
    }
  }
  return { handleSave, savedNotice };
}
