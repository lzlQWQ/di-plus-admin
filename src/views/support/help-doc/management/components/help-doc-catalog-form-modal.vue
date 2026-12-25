<!--  * 目录表单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :navigation="formState.id ? navigation : undefined"
    :draft="formState"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting"
    :open="visible"
    @close="closeModal"
    :title="formState.id ? '帮助目录详情' : '新建帮助目录'"
  >
    <a-form :disabled="!writable || submitting" ref="formRef" :model="formState" :rules="rules" layout="vertical">
      <a-form-item label="上级目录" name="parentId" v-if="formState.parentId !== ROOT_ID">
        <HelpDocCatalogTreeSelect
          :disabled="!writable || submitting"
          ref="helpDocCatalogTreeSelect"
          v-model:value="formState.parentId"
          :defaultValueFlag="false"
          width="100%"
        />
      </a-form-item>
      <a-form-item label="目录名称" name="name"> <a-input v-model:value.trim="formState.name" placeholder="请输入目录名称" /> </a-form-item>
      <a-form-item label="目录排序 （值越小越靠前！）" name="sort">
        <a-input-number style="width: 100%" v-model:value="formState.sort" :min="0" placeholder="请输入目录名称" />
      </a-form-item>
    </a-form>

    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" :disabled="!!formState.id && panel?.dirty === false" type="primary" :loading="submitting" @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  type CatalogForm = Partial<import('/@/api/support/help-doc-catalog-api').HelpCatalog>;
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import message from 'ant-design-vue/lib/message';
  import { computed, reactive, ref } from 'vue';
  import { helpDocCatalogApi } from '/@/api/support/help-doc-catalog-api';
  import HelpDocCatalogTreeSelect from './help-doc-catalog-tree-select.vue';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter'; // ----------------------- 对外暴漏 ---------------------
  import { ROOT_ID } from '/@/types/id';
  defineProps<{ navigation?: RecordNavigation }>();
  const visible = ref(false);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const writable = computed(() =>
    formState.id
      ? user.hasPermission('support:helpDoc:query') && user.hasPermission('support:helpDoc:update')
      : user.hasPermission('support:helpDoc:add')
  );
  function requestClose() {
    return !visible.value || panel.value?.requestClose() || false;
  }
  defineExpose({ showModal, visible, requestClose, editing: computed(() => !!formState.id) }); // ----------------------- modal 的显示与隐藏 ---------------------
  const emits = defineEmits(['refresh']);
  async function showModal(data: CatalogForm) {
    if (visible.value && !(await requestClose())) return;
    if (!user.hasPermission(data?.id ? 'support:helpDoc:query' : 'support:helpDoc:add')) return;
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
  function updateFormData(data: CatalogForm) {
    Object.assign(formState, defaultHelpDocCatalogForm);
    if (data) {
      Object.assign(formState, {
        id: data.id,
        name: data.name,
        sort: data.sort ?? 0,
        parentId: data.parentId ?? ROOT_ID,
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
    if (submitting.value || !visible.value || !writable.value || (formState.id && panel.value?.dirty === false)) return;
    submitting.value = true;
    try {
      await handleOk();
    } finally {
      submitting.value = false;
    }
  }
</script>
