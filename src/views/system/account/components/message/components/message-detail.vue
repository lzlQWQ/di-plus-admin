<template>
  <RecordPanel v-model:open="showFlag" title="消息内容" :navigation="navigation" :dirty="false" @close="emit('close')">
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
      <a-descriptions-item v-if="target" label="关联任务" :span="2">
        <RouterLink :to="target" @click="showFlag = false">查看订单任务</RouterLink>
      </a-descriptions-item>
    </a-descriptions>
  </RecordPanel>
</template>
<script setup lang="ts">
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { computed, reactive, ref } from 'vue';
  import { RouterLink } from 'vue-router';
  import { messageLink } from '/@/api/business/tasks/tasks-model';
  import type { Id } from '/@/types/id';
  import { errorReporter } from '/@/lib/error-reporter';
  import { messageApi } from '/@/api/support/message-api';
  import { useUserStore } from '/@/store/modules/system/user';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits(['refresh', 'close']);
  const messageDetail = reactive({
    messageChannel: 1,
    businessType: 0,
    dataId: undefined as Id | undefined,
    title: '',
    content: '',
    createTime: '',
  });
  const showFlag = ref(false);
  const target = computed(() =>
    useUserStore().hasPermission('order:task:query') ? messageLink(messageDetail.businessType, messageDetail.dataId) : undefined
  );
  function show(data: any) {
    Object.assign(messageDetail, { messageChannel: undefined, businessType: undefined, dataId: undefined, title: '', content: '', createTime: '' }, data);
    showFlag.value = true;
    read(data).catch(errorReporter.captureError);
  }
  async function read(message: any) {
    if (!message.readFlag && useUserStore().hasPermission('support:message:update')) {
      await messageApi.markRead(message.id);
      message.readFlag = true;
      await useUserStore().queryUnreadMessageCount();
      emit('refresh');
    }
  }
  function close() {
    showFlag.value = false;
  }
  defineExpose({ show, close, visible: showFlag });
</script>
