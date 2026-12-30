<!--  * 系统更新日志  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :dirty="saved ? false : undefined"
    :navigation="form.id && navigation?.recordKey === form.id ? navigation : undefined"
    :draft="form"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting"
    :title="saved ? '更新日志已保存' : form.id ? '更新日志详情' : '新建更新日志'"
    :open="visibleFlag"
    @close="onClose"
  >
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
    <a-form :disabled="!writable || submitting" ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }">
      <a-form-item label="版本" name="updateVersion">
        <a-input style="width: 100%" v-model:value="form.updateVersion" placeholder="版本" />
      </a-form-item>
      <a-form-item label="更新类型" name="type">
        <EnumSelect
          :disabled="!writable || submitting"
          width="100%"
          v-model:value="form.type"
          enumName="CHANGE_LOG_TYPE_ENUM"
          placeholder="更新类型"
        />
      </a-form-item>
      <a-form-item label="发布人" name="publishAuthor">
        <a-input style="width: 100%" v-model:value="form.publishAuthor" placeholder="发布人" />
      </a-form-item>
      <a-form-item label="发布日期" name="publicDate">
        <a-date-picker valueFormat="YYYY-MM-DD" v-model:value="form.publicDate" style="width: 100%" placeholder="发布日期" />
      </a-form-item>
      <a-form-item label="跳转链接" name="link">
        <a-input style="width: 100%" v-model:value="form.link" placeholder="跳转链接" /><a
          v-if="form.link && /^https?:\/\//i.test(form.link)"
          :href="form.link"
          target="_blank"
          rel="noopener noreferrer"
          >打开链接</a
        >
      </a-form-item>
      <a-form-item label="更新内容" name="content">
        <a-textarea style="width: 100%" :rows="15" v-model:value="form.content" placeholder="更新内容" />
      </a-form-item>
    </a-form>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writable" :disabled="!!form.id && panel?.dirty === false" type="primary" :loading="submitting" @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useRetainedSave } from '/@/views/support/retained-save';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { computed, reactive, ref, nextTick } from 'vue';
  import _ from 'lodash';
  import { changeLogApi } from '/@/api/support/change-log-api';
  import EnumSelect from '/@/components/framework/enum-select/index.vue'; // ------------------------ 事件 ------------------------
  const emits = defineEmits(['reloadList']); // ------------------------ 显示与隐藏 ------------------------
  // 是否显示
  const visibleFlag = ref(false);
  async function show(rowData: Record<string, unknown> | undefined = undefined) {
    if (submitting.value) return;
    if (visibleFlag.value && !(await requestClose())) return;
    if (!user.hasPermission(rowData?.id ? 'support:changeLog:query' : 'support:changeLog:add')) return;
    Object.assign(form, formDefault);
    if (rowData && !_.isEmpty(rowData)) {
      Object.assign(form, Object.fromEntries(Object.keys(formDefault).map((key) => [key, rowData[key]])));
    }
    visibleFlag.value = true;
    nextTick(() => {
      formRef.value?.clearValidate();
    });
  }
  function onClose() {
    Object.assign(form, formDefault);
    visibleFlag.value = false;
  } // ------------------------ 表单 ------------------------
  // 组件ref
  const formRef = ref();
  const formDefault = {
    id: undefined as string | undefined,
    updateVersion: undefined, //版本
    type: undefined, //更新类型:[1:特大版本功能更新;2:功能更新;3:bug修复]
    publishAuthor: undefined, //发布人
    publicDate: undefined, //发布日期
    content: undefined, //更新内容
    link: undefined, //跳转链接
  };
  let form = reactive({ ...formDefault });
  const rules = {
    updateVersion: [{ required: true, message: '版本 必填' }],
    type: [{ required: true, message: '更新类型:[1:特大版本功能更新;2:功能更新;3:bug修复] 必填' }],
    publishAuthor: [{ required: true, message: '发布人 必填' }],
    publicDate: [{ required: true, message: '发布日期 必填' }],
    content: [{ required: true, message: '更新内容 必填' }],
  }; // 点击确定，验证表单
  async function save() {
    if (!useUserStore().hasPermission(form.id ? 'support:changeLog:update' : 'support:changeLog:add')) return false;
    if (form.id) {
      await changeLogApi.update({ ...form });
      return form.id;
    }
    return (await changeLogApi.add({ ...form }))?.data;
  }

  defineProps<{ navigation?: RecordNavigation }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const canRead = () => user.hasPermission('support:changeLog:query');
  const { submitting, notice, saved, writable, submitOnce } = useRetainedSave({
    visible: visibleFlag,
    panel: () => panel.value,
    id: () => form.id,
    setId: (id) => { form.id = id; },
    permissions: () => ['query', 'add', 'update'].map((action) => user.hasPermission('support:changeLog:' + action)).join(),
    canWrite: () => form.id ? canRead() && user.hasPermission('support:changeLog:update') : user.hasPermission('support:changeLog:add'),
    canRead,
    clear: () => Object.assign(form, formDefault),
    validate: () => formRef.value.validateFields(),
    write: save,
    read: async (id) => (await changeLogApi.queryDetail(id)).data,
    apply: (row: Record<string, unknown> & { id: string }) => {
      Object.assign(form, Object.fromEntries(Object.keys(formDefault).map((key) => [key, row[key]])));
      formRef.value?.clearValidate();
    },
    refresh: (id) => emits('reloadList', id),
  });
  function requestClose() {
    return !visibleFlag.value || panel.value?.requestClose() || false;
  }
  defineExpose({ show, visible: visibleFlag, requestClose, editing: computed(() => !!form.id), recordId: computed(() => form.id) });
</script>
