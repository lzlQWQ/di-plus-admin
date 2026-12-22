<!--  * 目录表单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :busy="submitting" :open="visible" @close="closeModal" :title="formState.id ? '编辑目录' : '添加目录'">
    <a-form ref="formRef" :model="formState" :rules="rules" layout="vertical">
      <a-form-item label="上级目录" name="parentId" v-if="formState.parentId !== ROOT_ID">
        <HelpDocCatalogTreeSelect ref="helpDocCatalogTreeSelect" v-model:value="formState.parentId" :defaultValueFlag="false" width="100%" />
      </a-form-item>
      <a-form-item label="目录名称" name="name"> <a-input v-model:value.trim="formState.name" placeholder="请输入目录名称" /> </a-form-item>
      <a-form-item label="目录排序 （值越小越靠前！）" name="sort">
        <a-input-number style="width: 100%" v-model:value="formState.sort" :min="0" placeholder="请输入目录名称" />
      </a-form-item>
    </a-form>

    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">取消</a-button>
        <a-button
          v-if="$privilege(formState.id ? 'support:helpDoc:update' : 'support:helpDoc:add')"
          type="primary"
          :loading="submitting"
          @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import message from 'ant-design-vue/lib/message';
  import { reactive, ref } from 'vue';
  import { helpDocCatalogApi } from '/@/api/support/help-doc-catalog-api';
  import HelpDocCatalogTreeSelect from './help-doc-catalog-tree-select.vue';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter'; // ----------------------- 对外暴漏 ---------------------
  import { ROOT_ID, toId } from '/@/types/id';
  defineExpose({ showModal }); // ----------------------- modal 的显示与隐藏 ---------------------
  const emits = defineEmits(['refresh']);
  const visible = ref(false);
  function showModal(data) {
    if (visible.value) {
      message.warning('请先完成或关闭当前表单');
      return;
    }
    visible.value = true;
    updateFormData(data);
  }
  function closeModal() {
    visible.value = false;
    resetFormData();
  } // ----------------------- form 表单操作 ---------------------
  const formRef = ref();
  const helpDocCatalogTreeSelect = ref();
  const defaultHelpDocCatalogForm = { id: undefined, name: undefined, parentId: undefined, sort: 0 };

  let formState = reactive({ ...defaultHelpDocCatalogForm }); // 表单校验规则
  const rules = {
    parentId: [{ required: true, message: '上级目录不能为空' }],
    name: [
      { required: true, message: '目录名称不能为空' },
      { max: 50, message: '目录名称不能大于20个字符', trigger: 'blur' },
    ],
  }; // 更新表单数据
  function updateFormData(data) {
    Object.assign(formState, defaultHelpDocCatalogForm);
    if (data) {
      Object.assign(formState, {
        ...data,
        id: data.id == null ? undefined : toId(data.id),
        parentId: data.parentId == null ? ROOT_ID : toId(data.parentId),
      });
    }
    visible.value = true;
  } // 重置表单数据
  function resetFormData() {
    Object.assign(formState, defaultHelpDocCatalogForm);
  }
  async function handleOk() {
    if (!useUserStore().hasPermission(formState.id ? 'support:helpDoc:update' : 'support:helpDoc:add')) return;
    try {
      await formRef.value.validate();
      if (!useUserStore().hasPermission(formState.id ? 'support:helpDoc:update' : 'support:helpDoc:add')) return;
      if (formState.id) {
        await updateHelpDocCatalog();
      } else {
        await addHelpDocCatalog();
      }
    } catch {
      message.error('参数验证错误，请仔细填写表单数据!');
    }
  } // ----------------------- form 表单  ajax 操作 ---------------------
  //添加目录ajax请求
  async function addHelpDocCatalog() {
    Loading.show();
    try {
      await helpDocCatalogApi.create(formState);
      emits('refresh');
      closeModal();
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      Loading.hide();
    }
  } //更新目录ajax请求
  async function updateHelpDocCatalog() {
    Loading.show();
    try {
      if (formState.parentId === formState.id) {
        message.warning('上级菜单不能为自己');
        return;
      }
      await helpDocCatalogApi.update(formState);
      emits('refresh');
      closeModal();
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      Loading.hide();
    }
  }
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visible.value) return;
    submitting.value = true;
    try {
      await handleOk();
    } finally {
      submitting.value = false;
    }
  }
</script>
