<!--
  * 部门新建/编辑表单弹窗
  *
  * @author lzl
  * @date 2026-12-18
-->
<template>
  <RecordPanel
    ref="panel"
    :draft="form"
    :save-changes="writable ? onSubmit : undefined"
    :title="form.id ? '部门详情' : '新建部门'"
    :navigation="form.id && navigation?.recordKey === form.id ? navigation : undefined"
    :open="visibleFlag"
    :busy="submitting"
    :dirty="dirty"
    @close="onClose"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="savedNotice || '保存未确认，请先核对列表，再关闭此窗口重新打开。'" />
    <a-form ref="formRef" :disabled="!writable || submitting" :model="form" :rules="rules" :label-col="{ span: 5 }">
      <a-form-item label="上级部门" name="parentId" data-change-field="parentId">
        <DepartmentTreeSelect
          :disabled="!writable || submitting"
          ref="departmentTreeSelectRef"
          v-model:value="form.parentId"
          :exclude-id="form.id"
          placeholder="留空则为顶级部门"
        />
      </a-form-item>
      <a-form-item label="部门名称" name="departmentName">
        <a-input :disabled="!writable || submitting" v-model:value.trim="form.departmentName" placeholder="请输入部门名称" :maxlength="50" />
      </a-form-item>
      <a-form-item label="负责人" name="managerId" data-change-field="managerId">
        <template v-if="canQueryUsers && writable">
          <CommonSelect
            :disabled="submitting"
            v-model:value="form.managerId"
            type="user"
            :placeholder="hasHiddenManager && !managerChanged ? '当前负责人不可见，重新选择后才会替换' : '请选择部门负责人'"
            @change="onManagerChange"
          />
          <p v-if="hasHiddenManager && !managerChanged" class="manager-hint">当前负责人姓名不可见或不在可查看范围内，未重新选择时将保留原负责人</p>
        </template>
        <a-input v-else :value="readonlyManagerText" disabled placeholder="无" />
      </a-form-item>
      <a-form-item label="排序" name="sort">
        <a-input-number
          :disabled="!writable || submitting"
          v-model:value="form.sort"
          :min="0"
          :step="1"
          :precision="0"
          style="width: 100%"
          placeholder="数字越小越靠前"
        />
      </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea :disabled="!writable || submitting" v-model:value="form.remark" :rows="3" :maxlength="200" placeholder="请输入备注" />
      </a-form-item>
      <a-form-item v-if="form.id" label="创建时间">{{ createTime || '—' }}</a-form-item>
    </a-form>

    <template #footer="{ close }">
      <a-space style="display: flex; justify-content: flex-start">
        <a-button @click="close">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" type="primary" :loading="submitting" :disabled="submitting" @click="onSubmit">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  defineProps<{ navigation?: RecordNavigation }>();
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { computed, nextTick, reactive, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { departmentApi, type DepartmentForm, type DepartmentVO } from '/@/api/system/department-api';
  import { Loading } from '/@/components/framework/loading';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const emits = defineEmits(['reloadList']);
  const userStore = useUserStore();

  const createTime = ref<string>();
  const visibleFlag = ref(false);
  const submitting = ref(false);
  const formRef = ref();
  const departmentTreeSelectRef = ref();
  const initialManagerId = ref<Id | null>(null);
  const initialManagerName = ref('');
  const managerChanged = ref(false);

  const canViewManagerName = computed(() => Boolean(userStore.permissionsReady) && userStore.canViewField('systemUser', 'realName'));
  const canQueryUsers = computed(() => userStore.hasPermission('system:user:query'));
  const hasHiddenManager = computed(() => Boolean(form.id && initialManagerId.value && (!canViewManagerName.value || !initialManagerName.value)));
  const readonlyManagerText = computed(() => {
    if (canViewManagerName.value && initialManagerName.value) return initialManagerName.value;
    if (initialManagerId.value) return '已设置（当前权限不可查看）';
    return '';
  });

  const formDefault: DepartmentForm = {
    id: undefined,
    parentId: undefined,
    departmentName: undefined,
    managerId: undefined,
    sort: 0,
    remark: undefined,
  };

  const form = reactive<DepartmentForm>({ ...formDefault });
  const { panel, dirty, markSaved, blocked, requestClose, beginSave, savedNotice } = usePanelDraft(form, visibleFlag, submitting);
  const writable = computed(() => !blocked.value && (form.id ? userStore.hasPermission('system:department:update') : userStore.hasPermission('system:department:add')));

  const rules = {
    departmentName: [{ required: true, message: '请输入部门名称' }],
  };

  function onManagerChange() {
    managerChanged.value = true;
  }

  async function show(rowData?: DepartmentVO, parentId?: Id) {
    if (visibleFlag.value && !(await requestClose())) return;
    fill(rowData, parentId);
    markSaved();
    visibleFlag.value = true;
    void nextTick(() => {
      formRef.value?.clearValidate();
      departmentTreeSelectRef.value?.queryDepartmentTree();
    });
  }
  function fill(rowData?: DepartmentVO, parentId?: Id) {
    Object.assign(form, formDefault);
    initialManagerId.value = null;
    initialManagerName.value = '';
    managerChanged.value = false;
    if (rowData) {
      form.id = rowData.id;
      form.parentId = rowData.parentId && rowData.parentId !== '0' ? rowData.parentId : undefined;
      form.departmentName = rowData.departmentName;
      initialManagerId.value = rowData.managerId ?? null;
      initialManagerName.value = canViewManagerName.value ? rowData.managerName || '' : '';
      // 负责人姓名不可见或负责人不在员工范围时，不把原 ID 回填给下拉避免从其他源补名或展示裸 ID
      form.managerId = initialManagerId.value && initialManagerName.value ? initialManagerId.value : undefined;
      form.sort = rowData.sort ?? 0;
      form.remark = rowData.remark ?? undefined;
    } else if (parentId && parentId !== '0') {
      form.parentId = parentId;
    }
    createTime.value = rowData?.createTime;
  }

  function onClose() {
    Object.assign(form, formDefault);
    initialManagerId.value = null;
    initialManagerName.value = '';
    managerChanged.value = false;
    visibleFlag.value = false;
  }

  async function onSubmit() {
    if (!writable.value || submitting.value) return;
    const permission = form.id ? 'system:department:update' : 'system:department:add';
    if (!userStore.hasPermission(permission)) return;

    const snapshot = captureSession(userStore.getToken);
    const state = beginSave();
    submitting.value = true;
    let loadingShown = false;
    try {
      try {
        await formRef.value?.validateFields();
      } catch {
        if (isCurrentSession(snapshot, userStore.getToken)) {
          message.error('参数验证错误，请仔细填写表单数据!');
        }
        return;
      }
      if (!isCurrentSession(snapshot, userStore.getToken) || !userStore.hasPermission(permission)) return;

      Loading.show();
      loadingShown = true;
      const resolvedManagerId = managerChanged.value ? form.managerId || null : initialManagerId.value ?? null;
      const payload: DepartmentForm = {
        departmentName: form.departmentName,
        parentId: form.parentId || '0',
        managerId: resolvedManagerId,
        sort: form.sort ?? 0,
        remark: form.remark,
      };
      if (!state.current()) return false;
      const id = form.id;
      const result = id ? await departmentApi.update(id, { ...payload, id }) : await departmentApi.add(payload);
      if (!state.current() || !isCurrentSession(snapshot, userStore.getToken)) return false;
      const savedId = id ?? result?.data;
      message.success('操作成功');
      emits('reloadList');
      return await state.accept(async () => {
        if (!savedId) return;
        const { data } = await departmentApi.getDetail(savedId);
        return data?.id === savedId ? data : undefined;
      }, (row) => {
        fill(row);
        departmentTreeSelectRef.value?.queryDepartmentTree();
      }, () => userStore.hasPermission('system:department:query'));
    } catch (err) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(err);
      if (failure.code === 30004 || failure.code === undefined) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        emits('reloadList');
        blocked.value = true;
      }
      errorReporter.captureError(err);
    } finally {
      submitting.value = false;
      if (loadingShown) {
        Loading.hide();
      }
    }
  }

  defineExpose({ visible: visibleFlag, requestClose, show, onClose });
</script>

<style scoped lang="less">
  .manager-hint {
    margin: 4px 0 0;
    color: var(--di-subtle);
    font-size: 12px;
    line-height: 1.4;
  }
</style>
