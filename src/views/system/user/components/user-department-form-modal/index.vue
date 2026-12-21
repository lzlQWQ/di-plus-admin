<!--
  * 批量调整用户所属部门弹窗
  *
  * @author lzl
  * @date 2026-12-18
-->
<template>
  <a-modal
    v-model:open="visible"
    title="调整部门"
    :width="520"
    :mask-closable="false"
    :destroy-on-close="true"
    @cancel="closeModal"
  >
    <a-form ref="formRef" :model="form" :rules="rules" layout="vertical">
      <a-form-item label="目标部门" name="departmentId">
        <DepartmentTreeSelect v-model:value="form.departmentId" placeholder="请选择目标部门" />
      </a-form-item>
    </a-form>
    <template #footer>
      <a-space style="display: flex; justify-content: flex-start">
        <a-button @click="closeModal">取消</a-button>
        <a-button type="primary" :loading="submitting" @click="handleOk">确定</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { message, type FormInstance } from 'ant-design-vue';
  import { nextTick, reactive, ref } from 'vue';
  import { userApi } from '/@/api/system/user-api';
  import { Loading } from '/@/components/framework/loading';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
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

  const rules = {
    departmentId: [{ required: true, message: '请选择目标部门' }],
  };

  function showModal(selectUserIds: Id[]) {
    userIdList.value = [...selectUserIds];
    form.departmentId = undefined;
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
    if (submitting.value || !userStore.hasPermission('system:user:updateDepartment')) return;
    if (!userIdList.value.length) {
      message.warning('请选择要调整部门的员工');
      return;
    }
    try {
      await formRef.value?.validate();
    } catch {
      return;
    }
    if (!form.departmentId) {
      message.warning('请选择目标部门');
      return;
    }
    submitting.value = true;
    Loading.show();
    try {
      await userApi.batchUpdateUserDepartment({
        userIdList: [...userIdList.value],
        departmentId: form.departmentId,
      });
      message.success('调整部门成功');
      emit('refresh');
      closeModal();
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      submitting.value = false;
      Loading.hide();
    }
  }

  defineExpose({ showModal });
</script>
