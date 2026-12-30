<!--  * 角色 表单  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <RecordPanel
    ref="panel"
    :draft="form"
    :save-changes="writable ? submitForm : undefined"
    :title="form.id ? '角色详情' : '新建角色'"
    :navigation="form.id && navigation?.recordKey === form.id ? navigation : undefined"
    :open="modalVisible"
    :busy="submitting"
    :dirty="dirty"
    @close="onClose"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="savedNotice || '保存未确认，请先核对列表，再关闭此窗口重新打开。'" />
    <a-form ref="formRef" :disabled="!writable || submitting" :model="form" :rules="rules" :labelCol="{ span: 4 }">
      <a-form-item label="角色名称" name="roleName">
        <a-input :disabled="!writable || submitting" style="width: 100%" placeholder="请输入角色名称" v-model:value="form.roleName" />
      </a-form-item>
      <a-form-item label="角色编码" name="roleCode">
        <a-input :disabled="!writable || submitting" style="width: 100%" placeholder="请输入角色编码" v-model:value="form.roleCode" />
      </a-form-item>
      <a-form-item label="角色备注" name="remark">
        <a-input :disabled="!writable || submitting" style="width: 100%" placeholder="请输入角色备注" v-model:value="form.remark" />
      </a-form-item>
    </a-form>
    <template #footer="{ close }">
      <a-button style="margin-right: 8px" @click="close">{{ writable ? '取消' : '关闭' }}</a-button>
      <a-button v-if="writable" type="primary" :loading="submitting" @click="submitForm">保存</a-button>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  defineProps<{ navigation?: RecordNavigation }>();
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message } from 'ant-design-vue';
  import { computed, reactive, ref } from 'vue';
  import { roleApi } from '/@/api/system/role-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { Loading } from '/@/components/framework/loading'; // ----------------------- 以下是字段定义 emits props ---------------------
  let emits = defineEmits(['refresh']);
  const modalVisible = ref(false);
  async function showModal(role?: { id: string; roleName: string; roleCode?: string; remark?: string }) {
    if (modalVisible.value && !(await requestClose())) return;
    fill(role);
    markSaved();
    modalVisible.value = true;
  }
  function fill(role?: { id: string; roleName: string; roleCode?: string; remark?: string }) {
    Object.assign(form, formDefault);
    if (role) {
      const { id, roleName, roleCode, remark } = role;
      Object.assign(form, { id, roleName, roleCode, remark });
    }
  }
  function onClose() {
    Object.assign(form, formDefault);
    modalVisible.value = false;
  } // ----------------------- 表单 ---------------------
  const formRef = ref();
  const formDefault = { id: undefined, remark: undefined, roleCode: undefined, roleName: undefined };
  let form = reactive({ ...formDefault });
  const submitting = ref(false);
  const { panel, dirty, markSaved, blocked, requestClose, beginSave, guardFailure, savedNotice } = usePanelDraft(form, modalVisible, submitting);
  const writable = computed(() => !blocked.value && (form.id ? useUserStore().hasPermission('system:role:update') : useUserStore().hasPermission('system:role:add'))); // 表单规则
  const rules = { roleName: [{ required: true, message: '请输入角色名称' }], roleCode: [{ required: true, message: '请输入角色编码' }] }; // 提交表单

  async function submitForm() {
    if (!writable.value || submitting.value) return;
    if (!useUserStore().hasPermission(form.id ? 'system:role:update' : 'system:role:add')) return;
    const state = beginSave();
    submitting.value = true;
    return formRef.value
      .validate()
      .then(async () => {
        if (!useUserStore().hasPermission(form.id ? 'system:role:update' : 'system:role:add')) return;
        if (!state.current()) return false;
        Loading.show();
        try {
          const id = form.id;
          const result = id ? await roleApi.update(form) : await roleApi.create(form);
          if (!state.current()) return false;
          const savedId = id ?? result?.data;
          message.success(id ? '编辑成功' : '添加成功');
          emits('refresh');
          return await state.accept(async () => {
            if (!savedId) return;
            const { data } = await roleApi.queryAll();
            return (data as NonNullable<Parameters<typeof fill>[0]>[]).find((role) => role.id === savedId);
          }, fill, () => ['query', 'update', 'add'].some((action) => useUserStore().hasPermission('system:role:' + action)));
        } catch (e) {
          if (!state.current()) return false;
          guardFailure(e);
          errorReporter.captureError(e);
        } finally {
          Loading.hide();
        }
      })
      .catch(() => {
        message.error('参数验证错误，请仔细填写表单数据!');
      })
      .finally(() => {
        submitting.value = false;
      });
  }
  defineExpose({ visible: modalVisible, requestClose, showModal });
</script>
