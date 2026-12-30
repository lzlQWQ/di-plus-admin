<!--  * 目录表单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :dirty="saved ? false : undefined"
    :navigation="formState.id ? navigation : undefined"
    :draft="formState"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting"
    :open="visible"
    @close="closeModal"
    :title="saved ? '帮助目录已保存' : formState.id ? '帮助目录详情' : '新建帮助目录'"
  >
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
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
  type CatalogForm = Partial<HelpCatalog>;
  import { useRetainedSave } from '/@/views/support/retained-save';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import message from 'ant-design-vue/lib/message';
  import { computed, reactive, ref } from 'vue';
  import { helpDocCatalogApi, type HelpCatalog } from '/@/api/support/help-doc-catalog-api';
  import HelpDocCatalogTreeSelect from './help-doc-catalog-tree-select.vue';
  import { ROOT_ID } from '/@/types/id';
  defineProps<{ navigation?: RecordNavigation }>();
  const visible = ref(false);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  function requestClose() {
    return !visible.value || panel.value?.requestClose() || false;
  }
  defineExpose({ showModal, visible, requestClose, editing: computed(() => !!formState.id) }); // ----------------------- modal 的显示与隐藏 ---------------------
  const emits = defineEmits(['refresh']);
  async function showModal(data: CatalogForm) {
    if (submitting.value) return;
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

  const formState = reactive<CatalogForm>({ ...defaultHelpDocCatalogForm }); // 表单校验规则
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
  const canRead = () => user.hasPermission('support:helpDoc:query');
  const { submitting, notice, saved, writable, submitOnce } = useRetainedSave<HelpCatalog & { catalogs: HelpCatalog[] }>({
    visible,
    panel: () => panel.value,
    id: () => formState.id,
    setId: (id) => { formState.id = id; },
    permissions: () => ['query', 'add', 'update'].map((action) => user.hasPermission('support:helpDoc:' + action)).join(),
    canWrite: () => formState.id ? canRead() && user.hasPermission('support:helpDoc:update') : user.hasPermission('support:helpDoc:add'),
    canRead,
    clear: resetFormData,
    validate: () => formRef.value.validate(),
    write: async () => {
      if (!formState.id) return (await helpDocCatalogApi.create({ ...formState })).data;
      if (formState.parentId === formState.id) {
        message.warning('上级目录不能为自己');
        return false;
      }
      await helpDocCatalogApi.update({ ...formState });
      return formState.id;
    },
    read: async (id) => {
      const catalogs: HelpCatalog[] = (await helpDocCatalogApi.queryAll()).data;
      const row = catalogs.find((item) => item.id === id);
      return row && { ...row, catalogs };
    },
    apply: (row) => {
      updateFormData(row);
      formRef.value?.clearValidate();
    },
    refresh: (id, row) => emits('refresh', id, row?.catalogs),
  });
</script>
