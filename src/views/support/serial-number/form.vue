<!--  * 生成  *   * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel ref="panel" :draft="form" :dirty="form.count !== confirmedCount" :busy="submitting" :open="visible" title="生成单号" @cancel="onClose">
    <a-form ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }">
      <a-form-item label="业务"> <a-input v-model:value="form.businessName" :disabled="true" /> </a-form-item>
      <a-form-item label="格式"> <a-input v-model:value="form.format" :disabled="true" /> </a-form-item>
      <a-form-item label="循环周期"> <a-input v-model:value="form.ruleType" :disabled="true" /> </a-form-item>
      <a-form-item label="上次产生单号"> <a-input v-model:value="form.lastNumber" :disabled="true" /> </a-form-item>
      <a-form-item label="生成数量" name="count"> <a-input-number v-model:value="form.count" /> </a-form-item>
      <a-form-item label="生成结果"> <a-textarea :value="generateResult" readonly :rows="2" /> </a-form-item>
    </a-form>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">关闭</a-button>
        <a-button v-if="$privilege('support:serialNumber:generate')" type="primary" :loading="submitting" @click="submitOnce">生成</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message } from 'ant-design-vue';
  import { reactive, ref } from 'vue';
  import { serialNumberApi } from '/@/api/support/serial-number-api';
  import { Loading } from '/@/components/framework/loading';
  import _ from 'lodash';
  import { errorReporter } from '/@/lib/error-reporter'; // emit
  const emit = defineEmits(['refresh']);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  defineExpose({ showModal, requestClose: () => panel.value?.requestClose() }); // ----------------------- 表单 隐藏 与 显示 ------------------------
  // 是否展示
  const visible = ref(false);
  async function showModal(data: Omit<typeof form, 'count'>) {
    if (visible.value && !(await panel.value?.requestClose())) return;
    form.id = data.id;
    form.businessName = data.businessName;
    form.format = data.format;
    form.ruleType = data.ruleType;
    form.lastNumber = data.lastNumber;
    form.count = 1;
    confirmedCount.value = 1;
    generateResult.value = '';
    visible.value = true;
  }
  function onClose() {
    visible.value = false;
    emit('refresh');
  } // ----------------------- 表单 ------------------------
  const rules = { count: [{ required: true, message: '请输入数量' }] }; //生成结果
  const generateResult = ref(''); //  组件
  const formRef = ref();
  const confirmedCount = ref(1);
  const form = reactive({ id: undefined as string | undefined, businessName: '', format: '', ruleType: '', lastNumber: -1, count: 1 });
  function onSubmit() {
    if (!useUserStore().hasPermission('support:serialNumber:generate')) return;
    return formRef.value
      .validate()
      .then(async () => {
        if (!useUserStore().hasPermission('support:serialNumber:generate')) return;
        Loading.show();
        try {
          let res = await serialNumberApi.generate(form);
          confirmedCount.value = form.count;
          message.success('生成成功');
          generateResult.value = _.join(res.data, ', ');
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          Loading.hide();
        }
      })
      .catch((error: unknown) => {
        console.log('error', error);
        message.error('参数验证错误，请仔细填写表单数据!');
      });
  }
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visible.value) return;
    submitting.value = true;
    try {
      await onSubmit();
    } finally {
      submitting.value = false;
    }
  }
</script>
