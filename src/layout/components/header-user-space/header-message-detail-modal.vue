<template>
  <a-modal
    v-model:open="showFlag"
    :cancelText="null"
    :width="800"
    title="消息内容"
    :closable="false"
    :maskClosable="false"
    :destroyOnClose="true"
    @ok="showFlag = false"
  >
    <a-descriptions bordered :column="2" size="small">
      <a-descriptions-item :labelStyle="{ width: '80px' }" :span="1" label="消息渠道"
        >{{ $enumPlugin.getDescByValue('BUSINESS_MESSAGE_CHANNEL_ENUM', messageDetail.messageChannel) }}
      </a-descriptions-item>
      <a-descriptions-item :labelStyle="{ width: '120px' }" :span="1" label="发送时间">{{ messageDetail.createTime }}</a-descriptions-item>
      <a-descriptions-item :span="2" label="业务类型">{{
        $enumPlugin.getDescByValue('BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM', messageDetail.businessType)
      }}</a-descriptions-item>
      <a-descriptions-item :labelStyle="{ width: '80px' }" :span="2" label="标题">{{ messageDetail.title }}</a-descriptions-item>
      <a-descriptions-item :labelStyle="{ width: '80px' }" :span="2" label="内容">
        <pre>{{ messageDetail.content }}</pre>
      </a-descriptions-item>
    </a-descriptions>
    <template #footer>
      <a-button type="primary" @click="showFlag = false">关闭</a-button>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { reactive, ref } from 'vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { messageApi } from '/@/api/support/message-api';

  const emit = defineEmits(['refresh']);
  const messageDetail = reactive({
    messageChannel: 1,
    businessType: 0,
    title: '',
    content: '',
    createTime: '',
  });
  const showFlag = ref(false);
  function show(data: any) {
    Object.assign(messageDetail, data);
    showFlag.value = true;
    read(data).catch(errorReporter.captureError);
  }
  async function read(message: any) {
    if (!message.readFlag) {
      await messageApi.markRead(message.id);
      emit('refresh');
    }
  }
  defineExpose({ show });
</script>
