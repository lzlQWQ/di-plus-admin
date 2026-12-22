<template>
  <div>
    <RecordPanel :open="visible" title="新建待办" :busy="submitting" :dirty="dirty" @close="onClose">
      <a-form ref="formRef" :model="form" :rules="rules">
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
  import _ from 'lodash';

  defineExpose({
    showModal,
  });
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
  const { dirty, markSaved, canReplace } = usePanelDraft(form);
  const submitting = ref(false);
  function showModal() {
    if (!canReplace(visible.value, submitting.value)) return;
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
    formRef.value
      .validate()
      .then(() => {
        emit('addToBeDone', _.cloneDeep(form));
        onClose();
      })
      .catch((error) => {
        console.log('error', error);
        message.error('参数验证错误，请仔细填写表单数据!');
      })
      .finally(() => {
        submitting.value = false;
      });
  }
</script>
<style lang="less" scoped></style>
