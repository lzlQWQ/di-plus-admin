<!--
  * 系统管理 - 用户分组新增/编辑表单抽屉
  *
  * @author lzl
  * @date 2026-12-09
-->
<template>
  <RecordPanel :title="isEdit ? '编辑用户分组' : '新建用户分组'" :open="visible" :busy="saving" :dirty="dirty" @close="onClose">
    <a-form ref="formRef" :model="form" :rules="rules" layout="vertical">
      <a-row :gutter="24">
        <a-col :xs="24" :md="12">
          <a-form-item label="分组名称" name="groupName">
            <a-input v-model:value="form.groupName" :maxlength="50" placeholder="请输入分组名称（全局唯一）" />
          </a-form-item>
        </a-col>
        <a-col :xs="24" :md="12">
          <a-form-item label="排序" name="sortOrder" extra="数值越小越靠前">
            <a-input-number v-model:value="form.sortOrder" :min="0" :max="999999" :precision="0" style="width: 100%" />
          </a-form-item>
        </a-col>
        <a-col :xs="24" :md="12">
          <a-form-item label="状态" name="status">
            <EnumRadio v-model:value="form.status" enum-name="USER_GROUP_STATUS_ENUM" />
          </a-form-item>
        </a-col>
        <a-col :xs="24">
          <a-form-item label="备注" name="remark">
            <a-textarea v-model:value="form.remark" :rows="3" :maxlength="200" show-count placeholder="请输入分组用途说明（选填）" />
          </a-form-item>
        </a-col>
      </a-row>
    </a-form>

    <template #footer="{ close }">
      <a-space>
        <a-button :disabled="saving" @click="close">取消</a-button>
        <a-button v-privilege="submitPermission" type="primary" :loading="saving" :disabled="saving" @click="onSubmit">确定</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { computed, nextTick, reactive, ref } from 'vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import type { Rule } from 'ant-design-vue/es/form';
  import { userGroupApi } from '/@/api/system/user-group/user-group-api';
  import type { UserGroupVO } from '/@/api/system/user-group/user-group-model';
  import EnumRadio from '/@/components/framework/enum-radio/index.vue';
  import { USER_GROUP_STATUS } from '/@/constants/system/user-group-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface UserGroupFormState {
    id?: Id;
    groupName: string;
    sortOrder: number | null;
    status: number;
    remark: string;
  }

  const userStore = useUserStore();
  const emit = defineEmits<{ reloadList: [] }>();

  const visible = ref(false);
  const saving = ref(false);
  const formRef = ref<FormInstance>();

  function createDefaultForm(): UserGroupFormState {
    return {
      id: undefined,
      groupName: '',
      sortOrder: 0,
      status: USER_GROUP_STATUS.ENABLED,
      remark: '',
    };
  }

  const form = reactive<UserGroupFormState>(createDefaultForm());
  const { dirty, markSaved, canReplace } = usePanelDraft(form);
  const isEdit = computed(() => Boolean(form.id));
  const submitPermission = computed(() => (isEdit.value ? 'system:userGroup:update' : 'system:userGroup:add'));

  const rules: Record<string, Rule[]> = {
    groupName: [
      { required: true, whitespace: true, message: '请输入分组名称' },
      { max: 50, message: '分组名称不能超过 50 个字符' },
    ],
    sortOrder: [{ required: true, type: 'integer', min: 0, max: 999999, message: '请输入 0—999999 的整数排序' }],
    status: [{ required: true, message: '请选择状态' }],
    remark: [{ max: 200, message: '备注不能超过 200 个字符' }],
  };

  function showModal(row?: UserGroupVO) {
    if (!canReplace(visible.value, saving.value)) return;
    Object.assign(form, createDefaultForm());
    if (row) {
      form.id = row.id;
      form.groupName = row.groupName;
      form.sortOrder = row.sortOrder ?? 0;
      form.status = row.status;
      form.remark = row.remark || '';
    }
    markSaved();
    visible.value = true;
    void nextTick(() => formRef.value?.clearValidate());
  }

  function onClose() {
    if (saving.value) return;
    visible.value = false;
  }

  /** 校验前置位 saving 消除异步连点窗口，finally 中无条件复位。 */
  async function onSubmit() {
    if (saving.value || !userStore.hasPermission(submitPermission.value)) return;
    saving.value = true;
    try {
      form.groupName = form.groupName.trim();
      try {
        await formRef.value?.validateFields();
      } catch {
        return;
      }
      const remark = form.remark.trim();
      if (form.id) {
        await userGroupApi.update({
          id: form.id,
          groupName: form.groupName,
          sortOrder: form.sortOrder ?? 0,
          status: form.status,
          remark: remark || undefined,
        });
        message.success('保存成功');
      } else {
        await userGroupApi.create({
          groupName: form.groupName,
          sortOrder: form.sortOrder ?? 0,
          status: form.status,
          remark: remark || undefined,
        });
        message.success('新建成功');
      }
      visible.value = false;
      emit('reloadList');
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }

  defineExpose({ showModal });
</script>
