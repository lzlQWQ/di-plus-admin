<!--  * 角色 表单  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <RecordPanel :title="form.id ? '编辑角色' : '添加角色'" :open="modalVisible" :busy="submitting" :dirty="dirty" @close="onClose">
    <a-form ref="formRef" :model="form" :rules="rules" :labelCol="{ span: 4 }">
      <a-form-item label="角色名称" name="roleName">
        <a-input style="width: 100%" placeholder="请输入角色名称" v-model:value="form.roleName" />
      </a-form-item>
      <a-form-item label="角色编码" name="roleCode">
        <a-input style="width: 100%" placeholder="请输入角色编码" v-model:value="form.roleCode" />
      </a-form-item>
      <a-form-item label="角色备注"> <a-input style="width: 100%" placeholder="请输入角色备注" v-model:value="form.remark" /> </a-form-item>
    </a-form>
    <template #footer="{ close }">
      <a-button style="margin-right: 8px" @click="close">取消</a-button>
      <a-button
        v-if="useUserStore().hasPermission(form.id ? 'system:role:update' : 'system:role:add')"
        type="primary"
        :loading="submitting"
        @click="submitForm"
        >提交</a-button
      >
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message } from 'ant-design-vue';
  import { reactive, ref } from 'vue';
  import { roleApi } from '/@/api/system/role-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { Loading } from '/@/components/framework/loading'; // ----------------------- 以下是字段定义 emits props ---------------------
  let emits = defineEmits(['refresh']);
  defineExpose({ showModal }); // ----------------------- modal 显示与隐藏 ---------------------
  const modalVisible = ref(false);
  function showModal(role?: { id: string; roleName: string; roleCode?: string; remark?: string }) {
    if (!canReplace(modalVisible.value, submitting.value)) return;
    Object.assign(form, formDefault);
    if (role) {
      Object.assign(form, role);
    }
    markSaved();
    modalVisible.value = true;
  }
  function onClose() {
    Object.assign(form, formDefault);
    modalVisible.value = false;
  } // ----------------------- 表单 ---------------------
  const formRef = ref();
  const formDefault = { id: undefined, remark: undefined, roleCode: undefined, roleName: undefined };
  let form = reactive({ ...formDefault });
  const { dirty, markSaved, canReplace } = usePanelDraft(form); // 表单规则
  const rules = { roleName: [{ required: true, message: '请输入角色名称' }], roleCode: [{ required: true, message: '请输入角色编码' }] }; // 提交表单
  const submitting = ref(false);
  async function submitForm() {
    if (submitting.value) return;
    if (!useUserStore().hasPermission(form.id ? 'system:role:update' : 'system:role:add')) return;
    submitting.value = true;
    return formRef.value
      .validate()
      .then(async () => {
        if (!useUserStore().hasPermission(form.id ? 'system:role:update' : 'system:role:add')) return;
        Loading.show();
        try {
          if (form.id) {
            await roleApi.update(form);
          } else {
            await roleApi.create(form);
          }
          message.info(`${form.id ? '编辑' : '添加'}成功`);
          emits('refresh');
          onClose();
        } catch (e) {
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
</script>
