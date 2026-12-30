<template>
  <a-button v-if="allowed" :disabled="disabled || !record || pending" @click="start">{{ title }}</a-button>
  <a-modal :open="!!current" :title="title" :closable="!pending" :keyboard="!pending" :mask-closable="false" @cancel="cancel">
    <p>将校验当前档案的版本和权限。仅在本系统模拟，不会连接其他公司或外部服务。</p>
    <ReferenceValues v-if="current" :source="resource" label="当前档案" :id="current.id"
      :enabled="allowed && current.id === record?.id && current.version === record.version" />
    <a-form v-if="sending" layout="vertical">
      <a-form-item label="模拟接收公司" required>
        <a-input v-model:value.trim="target" :maxlength="100" :disabled="pending" placeholder="填写模拟接收公司名称" />
      </a-form-item>
    </a-form>
    <template #footer>
      <div style="text-align:left"><a-space>
        <a-button :disabled="pending" @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="!allowed || (sending && !target)" :loading="pending" @click="preview">校验</a-button>
      </a-space></div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { dispatchApi } from '/@/api/business/product/dispatch/dispatch-api';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  type Identity = { id: Id; version: number };
  const props = defineProps<{ action: keyof typeof dispatchApi; resource: string; record?: Identity | null; disabled?: boolean }>();
  const permissions = {
    itemSend: 'product:item:send',
    brandSync: 'product:brand:sync',
    categorySync: 'product:category:sync',
    categorySend: 'product:category:send',
    colorSync: 'product:color:sync',
    colorSend: 'product:color:send',
    colorcategorySend: 'product:color:sendCategory',
    sizegroupSend: 'product:sizeGroup:send',
    sizeSend: 'product:sizeGroup:sendSize',
  };
  const user = useUserStore();
  const current = ref<Identity>();
  const pending = ref(false);
  const target = ref('');
  const sending = computed(() => props.action.endsWith('Send'));
  const title = computed(() => sending.value ? '模拟发送' : '模拟同步');
  const allowed = computed(() => user.hasPermission(permissions[props.action]) && user.canViewField(props.resource, 'name'));
  let session = captureSession();
  function start() {
    if (!props.record || props.disabled || !allowed.value || pending.value) return;
    session = captureSession();
    current.value = { id: props.record.id, version: props.record.version };
    target.value = '';
  }
  function cancel() {
    if (!pending.value) current.value = undefined;
  }
  async function preview() {
    if (pending.value || !current.value || !isCurrentSession(session) || !allowed.value || props.disabled) return;
    pending.value = true;
    try {
      const { data } = await dispatchApi[props.action]({ ...current.value, target: sending.value ? target.value : undefined });
      if (isCurrentSession(session)) message.success(title.value + '校验通过，共 ' + data + ' 条，未实际发送');
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      current.value = undefined;
      pending.value = false;
    }
  }
</script>
