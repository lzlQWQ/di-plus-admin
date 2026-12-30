<!--
  * 发送消息表单弹窗
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <RecordPanel
    ref="panel"
    save-label="发送消息"
    :draft="form"
    :save-changes="!result && userStore.hasPermission('system:message:send') ? onSubmit : undefined"
    title="发送消息"
    :open="visibleFlag"
    @cancel="onClose"
    :busy="submitting || !!receiverModalRef?.visible"
  >
    <a-alert v-if="result === 'sent'" type="success" show-icon message="站内信已发送。可在此核对内容，关闭后可发送新消息。" />
    <a-alert v-else-if="result === 'unknown'" type="warning" show-icon message="发送结果未确认，请先核对消息列表，避免重复发送。" />
    <a-form ref="formRef" :disabled="submitting || !!result" :model="form" :rules="rules" :label-col="{ span: 5 }" :wrapper-col="{ span: 16 }">
      <a-form-item label="标题" name="title">
        <a-input style="width: 100%" v-model:value="form.title" placeholder="标题" />
      </a-form-item>
      <a-form-item label="接收人" name="receiverUserIdList">
        <a-button v-if="!result && userStore.hasPermission('system:user:query')" v-privilege="'system:user:query'" @click="selectReceiver" type="primary">
          选择接收人
        </a-button>
        <div>{{ nameListString }}</div>
      </a-form-item>
      <a-form-item label="消息渠道">站内信</a-form-item>
      <a-form-item label="业务类型">通用消息</a-form-item>
      <a-form-item label="推送内容" name="content">
        <a-textarea style="width: 100%" v-model:value="form.content" placeholder="推送内容" />
      </a-form-item>
    </a-form>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button :disabled="submitting" @click="requestClose">{{ result ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!result && userStore.hasPermission('system:message:send')"
          v-privilege="'system:message:send'"
          type="primary"
          :loading="submitting"
          :disabled="submitting"
          @click="onSubmit"
        >
          发送消息
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
  <MessageReceiverModal ref="receiverModalRef" @reload-list="addReceiverIdList" />
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { message } from 'ant-design-vue';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { messageApi } from '/@/api/support/message-api';
  import { Loading } from '/@/components/framework/loading';
  import { USER_TYPE_ENUM } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import MessageReceiverModal from './message-receiver-modal.vue';

  interface SelectedReceiver {
    id: Id;
    label: string;
  }

  const SYSTEM_USER_RESOURCE = 'systemUser';
  const userStore = useUserStore();
  const emits = defineEmits(['reloadList']);

  const visibleFlag = ref(false);
  const submitting = ref(false);
  const result = ref<'sent' | 'unknown'>();
  let sequence = 0;
  const formRef = ref();
  const receiverModalRef = ref<InstanceType<typeof MessageReceiverModal>>();
  const selectedReceivers = ref<SelectedReceiver[]>([]);

  function createFormDefault() {
    return {
      title: undefined as string | undefined,
      receiverUserIdList: [] as Id[],
      content: undefined as string | undefined,
      messageChannel: 1,
      businessType: 0,
      receiverUserType: USER_TYPE_ENUM.ADMIN_USER.value,
    };
  }

  const form = reactive(createFormDefault());
  const rules = {
    title: [{ required: true, message: '标题 必填' }],
    content: [{ required: true, message: '推送内容 必填' }],
    receiverUserIdList: [{ required: true, message: '推送人 必填' }],
    messageChannel: [{ required: true, message: '消息渠道 必填' }],
  };

  function canViewReceiverLabel(): boolean {
    return (
      Boolean(userStore.permissionsReady) &&
      (userStore.canViewField(SYSTEM_USER_RESOURCE, 'realName') || userStore.canViewField(SYSTEM_USER_RESOURCE, 'phone'))
    );
  }

  const nameListString = computed(() =>
    selectedReceivers.value.map((item) => (canViewReceiverLabel() && item.label ? item.label : '—')).join(',')
  );

  async function show() {
    if (submitting.value || !userStore.hasPermission('system:message:send')) return;
    if (visibleFlag.value && !(await panel.value?.requestClose())) return;
    Object.assign(form, createFormDefault());
    selectedReceivers.value = [];
    result.value = undefined;
    sequence++;
    visibleFlag.value = true;
    void nextTick(() => {
      formRef.value?.clearValidate();
    });
  }

  function onClose() {
    Object.assign(form, createFormDefault());
    selectedReceivers.value = [];
    sequence++;
    result.value = undefined;
    visibleFlag.value = false;
  }

  onBeforeUnmount(() => { sequence++; });
  watch([() => userStore.getToken, () => userStore.hasPermission('system:message:send')], () => {
    if (visibleFlag.value) onClose();
  });
  function addReceiverIdList(idList: Id[], nameList: string[]) {
    if (!visibleFlag.value || submitting.value || result.value || !userStore.hasPermission('system:user:query')) return;
    const ids = [...(idList || [])];
    const allowLabel = canViewReceiverLabel();
    form.receiverUserIdList = ids;
    selectedReceivers.value = ids.map((id, index) => ({
      id,
      label: allowLabel && nameList?.[index] ? nameList[index] : '—',
    }));
  }

  function selectReceiver() {
    if (submitting.value || result.value || !userStore.hasPermission('system:user:query')) return;
    const labels = selectedReceivers.value.map((item) => (canViewReceiverLabel() && item.label ? item.label : '—'));
    receiverModalRef.value?.showModal([...form.receiverUserIdList], labels);
  }

  async function onSubmit() {
    if (result.value || !visibleFlag.value || receiverModalRef.value?.visible || submitting.value || !userStore.hasPermission('system:message:send')) return;
    const snapshot = captureSession(userStore.getToken);
    const ticket = sequence;
    const current = () => ticket === sequence && visibleFlag.value && isCurrentSession(snapshot, userStore.getToken)
      && userStore.hasPermission('system:message:send');
    submitting.value = true;
    let loadingShown = false;
    try {
      try {
        await formRef.value?.validateFields();
      } catch {
        if (current()) {
          message.error('参数验证错误，请仔细填写表单数据!');
        }
        return;
      }
      if (!current()) return;
      Loading.show();
      loadingShown = true;
      const messageList = form.receiverUserIdList.map((userId) => ({
        title: form.title,
        receiverUserId: userId,
        content: form.content,
        messageChannel: 1,
        businessType: 0,
        receiverUserType: USER_TYPE_ENUM.ADMIN_USER.value,
      }));
      await messageApi.send(messageList);
      if (!current()) return false;
      result.value = 'sent';
      message.success('站内信已发送');
      emits('reloadList');
      await nextTick();
      if (current()) panel.value?.resetChanges?.();
    } catch (err) {
      if (!current()) return false;
      const failure = readSaveFailure(err);
      if (failure.code === 30004 || failure.code === undefined) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        result.value = 'unknown';
        emits('reloadList');
      }
      errorReporter.captureError(err);
      return false;
    } finally {
      submitting.value = false;
      if (loadingShown) {
        Loading.hide();
      }
    }
  }

  const panel = ref<InstanceType<typeof RecordPanel>>();
  defineExpose({
    visible: visibleFlag,
    requestClose: () => panel.value?.requestClose(),
    show,
    onClose,
  });
</script>
