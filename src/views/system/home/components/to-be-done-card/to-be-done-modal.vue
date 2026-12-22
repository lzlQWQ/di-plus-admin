<template>
  <div>
    <RecordPanel
      ref="panel"
      :draft="form"
      :save-changes="onSubmit"
      :open="visible"
      title="新建待办"
      :busy="submitting"
      :dirty="dirty"
      @close="onClose"
    >
      <a-form ref="formRef" :disabled="submitting" :model="form" :rules="rules">
        <a-form-item label="标题" name="title">
          <a-input v-model:value="form.title" placeholder="请输入标题" />
        </a-form-item>
      </a-form>
      <template #footer="{ close }">
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :loading="submitting" @click="onSubmit">确定</a-button>
      </template>
    </RecordPanel>
  </div>
</template>
<script setup lang="ts">
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { reactive, ref } from 'vue';
  import { message } from 'ant-design-vue';

  const emit = defineEmits(['addToBeDone']);

  // 组件ref

  const formRef = ref();
  const formDefault = {
    title: undefined,
    doneFlag: false,
    starFlag: false,
    starTime: 0,
  };
  let form = reactive({ ...formDefault });
  const rules = {
    title: [{ required: true, message: '标题不能为空' }],
  };

  const visible = ref(false);
  const submitting = ref(false);
  const { panel, dirty, markSaved, requestClose } = usePanelDraft(form, visible, submitting);

  async function showModal() {
    if (visible.value && !(await requestClose())) return;
    markSaved();
    visible.value = true;
  }
  function onClose() {
    Object.assign(form, formDefault);
    visible.value = false;
  }
  function onSubmit() {
    if (submitting.value) return;
    submitting.value = true;
    return formRef.value
      .validate()
      .then(() => {
        emit('addToBeDone', { ...form });
        onClose();
      })
      .catch(() => {
        message.error('参数验证错误，请仔细填写表单数据!');
      })
      .finally(() => {
        submitting.value = false;
      });
  }
  defineExpose({ showModal, requestClose });
</script>
<style lang="less" scoped></style>
