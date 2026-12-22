<!--  * 字典表单 弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :navigation="form.id ? navigation : undefined"
    :draft="form"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting"
    :open="visible"
    :title="form.id ? '字典详情' : '新建字典'"
    @cancel="onClose"
  >
    <br />
    <a-descriptions v-if="form.id" size="small" :column="2">
      <a-descriptions-item label="ID">{{ form.id }}</a-descriptions-item>
      <a-descriptions-item label="更新时间">{{ metadata?.updateTime }}</a-descriptions-item>
      <a-descriptions-item label="状态">{{ metadata?.disabledFlag == null ? '—' : metadata.disabledFlag ? '禁用' : '启用' }}</a-descriptions-item>
    </a-descriptions>
    <a-form :disabled="!writable || submitting" ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }" :wrapper-col="{ span: 19 }">
      <a-form-item label="字典编码" name="dictCode"> <a-input v-model:value="form.dictCode" placeholder="请输入编码" /> </a-form-item>
      <a-form-item label="字典名称" name="dictName"> <a-input v-model:value="form.dictName" placeholder="请输入名称" /> </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea v-model:value="form.remark" style="width: 100%; height: 100px; outline: none" />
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
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { computed, ref, reactive } from 'vue';
  import { message } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { dictApi } from '/@/api/support/dict-api';
  import { errorReporter } from '/@/lib/error-reporter'; // emit
  const emit = defineEmits(['reloadList']); //  组件
  const formRef = ref();
  const formDefault = { id: undefined, dictCode: '', dictName: '', remark: '' };
  let form = reactive({ ...formDefault });
  const rules = { dictCode: [{ required: true, message: '请输入编码' }], dictName: [{ required: true, message: '请输入名称' }] }; // 是否展示
  const visible = ref(false);
  const metadata = ref<{ updateTime?: string; createTime?: string; disabledFlag?: boolean }>();
  async function showModal(rowData) {
    if (visible.value && !(await requestClose())) return;
    if (!user.hasPermission(rowData?.id ? 'support:dict:query' : 'support:dict:add')) return;
    metadata.value = rowData;
    Object.assign(form, formDefault);
    if (rowData) {
      Object.assign(form, Object.fromEntries(Object.keys(formDefault).map((key) => [key, rowData[key]])));
    }
    visible.value = true;
  }
  function onClose() {
    Object.assign(form, formDefault);
    visible.value = false;
  }
  function onSubmit() {
    if (!useUserStore().hasPermission(form.id ? 'support:dict:update' : 'support:dict:add')) return;
    return formRef.value
      .validate()
      .then(async () => {
        if (!useUserStore().hasPermission(form.id ? 'support:dict:update' : 'support:dict:add')) return;
        Loading.show();
        try {
          if (form.id) {
            await dictApi.update(form);
          } else {
            await dictApi.create(form);
          }
          message.success(`${form.id ? '修改' : '添加'}成功`);
          emit('reloadList');
          onClose();
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          Loading.hide();
        }
      })
      .catch((error) => {
        message.error('参数验证错误，请仔细填写表单数据!');
      });
  } // ----------------------- 以下是暴露的方法内容 ------------------------
  defineProps<{ navigation?: RecordNavigation }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const writable = computed(() =>
    form.id ? user.hasPermission('support:dict:query') && user.hasPermission('support:dict:update') : user.hasPermission('support:dict:add')
  );
  function requestClose() {
    return !visible.value || panel.value?.requestClose() || false;
  }
  defineExpose({ showModal, visible, requestClose, editing: computed(() => !!form.id) });
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visible.value || !writable.value || (form.id && panel.value?.dirty === false)) return;
    submitting.value = true;
    try {
      await onSubmit();
    } finally {
      submitting.value = false;
    }
  }
</script>
