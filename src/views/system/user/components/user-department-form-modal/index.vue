<!--
  * 批量调整用户所属部门弹窗
  *
  * @author lzl
  * @date 2026-12-18
-->
<template>
  <RecordPanel title="调整部门" :open="visible" :busy="submitting" :dirty="dirty" @close="closeModal">
    <a-form ref="formRef" :model="form" :rules="rules" layout="vertical">
      <a-form-item label="目标部门" name="departmentId">
        <DepartmentTreeSelect v-model:value="form.departmentId" source="options" placeholder="请选择目标部门" />
      </a-form-item>
    </a-form>
    <template #footer="{ close }">
      <a-space style="display: flex; justify-content: flex-start">
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :loading="submitting" :disabled="submitting" @click="handleOk">确定</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import { nextTick, reactive, ref } from 'vue';
  import { userApi } from '/@/api/system/user-api';
  import { Loading } from '/@/components/framework/loading';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const emit = defineEmits<{ refresh: [] }>();

  const userStore = useUserStore();
  const visible = ref(false);
  const submitting = ref(false);
  const formRef = ref<FormInstance>();
  const userIdList = ref<Id[]>([]);

  const form = reactive<{ departmentId?: Id }>({
    departmentId: undefined,
  });
  const { dirty, markSaved, canReplace } = usePanelDraft(form);

  const rules = {
    departmentId: [{ required: true, message: '请选择目标部门' }],
  };

  function canUpdateDepartment(): boolean {
    return (
      userStore.hasPermission('system:user:updateDepartment') &&
      Boolean(userStore.permissionsReady) &&
      userStore.canEditField('systemUser', 'departmentId')
    );
  }

  function showModal(selectUserIds: Id[]) {
    if (!canReplace(visible.value, submitting.value)) return;
    if (!canUpdateDepartment()) return;
    userIdList.value = [...selectUserIds];
    form.departmentId = undefined;
    markSaved();
    visible.value = true;
    void nextTick(() => {
      formRef.value?.clearValidate();
    });
  }

  function closeModal() {
    visible.value = false;
    userIdList.value = [];
    form.departmentId = undefined;
  }

  async function handleOk() {
    if (submitting.value || !canUpdateDepartment()) return;
    if (!userIdList.value.length) {
      message.warning('请选择要调整部门的员工');
      return;
    }
    const snapshot = captureSession(userStore.getToken);
    submitting.value = true;
    let loadingShown = false;
    try {
      try {
        await formRef.value?.validate();
      } catch {
        return;
      }
      if (!isCurrentSession(snapshot, userStore.getToken) || !canUpdateDepartment()) return;
      if (!form.departmentId) {
        message.warning('请选择目标部门');
        return;
      }
      Loading.show();
      loadingShown = true;
      await userApi.batchUpdateUserDepartment({
        userIdList: [...userIdList.value],
        departmentId: form.departmentId,
      });
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      message.success('调整部门成功');
      emit('refresh');
      closeModal();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '部门调整已生效，但部分会话注销或缓存清理未完成',
          mode: 'saved',
        });
        emit('refresh');
        closeModal();
      } else if (failure.code === 30038 || failure.code === 30002 || failure.code === 30005) {
        errorReporter.captureError(error);
        emit('refresh');
        closeModal();
      } else if (failure.code === 30004 || failure.code === undefined) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        errorReporter.captureError(error);
        emit('refresh');
        closeModal();
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      submitting.value = false;
      if (loadingShown) {
        Loading.hide();
      }
    }
  }

  defineExpose({ showModal, closeModal });
</script>
