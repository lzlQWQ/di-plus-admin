<template>
  <div v-if="available" class="archive-finance">
    <span>财务资料在当前档案中单独维护，保存后不改变本次申请记录。</span>
    <template v-if="supplier">
      <a-button v-if="accounts" size="small" :loading="loading === 'accounts'" :disabled="!!loading" @click="show('accounts')">收款账户</a-button>
      <a-button v-if="payment" size="small" :loading="loading === 'payTypes'" :disabled="!!loading" @click="show('payTypes')">付款方式</a-button>
    </template>
    <a-button v-else size="small" :loading="loading === 'factory'" :disabled="!!loading" @click="show('factory')">加工厂财务资料</a-button>
    <component :is="editor.component" v-if="editor" ref="form" v-bind="editor.props" />
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Application } from '/@/api/business/srm/profile/profile-model';
  import { useArchiveEditor } from './archive-editor';

  const props = defineProps<{ application: Application }>();
  const user = useUserStore();
  const supplier = computed(() => props.application.archiveType === 1);
  const partner = (action: string) => user.hasPermission('partner:' + (supplier.value ? 'supplier' : 'factory') + ':' + action);
  const accounts = computed(() => partner('accountQuery'));
  const payment = computed(() => (supplier.value ? partner('payTypeQuery') : user.canViewField('partnerFactory', 'payTypeId')));
  const available = computed(() => {
    const row = props.application;
    return (
      !!row.archiveId &&
      (row.archiveType === 1 || row.archiveType === 2) &&
      user.hasPermission('srm:profile:query') &&
      user.canViewField('srmProfile', 'archiveType') &&
      user.canViewField('srmProfileChange', 'action') &&
      user.canViewField('srmProfileChange', 'status') &&
      (row.action === 'ADMIT' || row.action === 'CHANGE') &&
      row.status === 'APPROVED' &&
      partner('query') &&
      partner('detail') &&
      (accounts.value || payment.value)
    );
  });

  type Target = 'accounts' | 'payTypes' | 'factory';
  const loading = ref<Target>();
  const { editor, form, show: openArchive } = useArchiveEditor();
  let mounted = true;
  onBeforeUnmount(() => {
    mounted = false;
  });

  // 只传原档案主键。原档案表单按当前权限重读版本，并负责账户脱敏、修改限制和离开确认。
  async function show(target: Target) {
    const { archiveId, archiveType } = props.application;
    const session = captureSession();
    const current = () =>
      mounted &&
      isCurrentSession(session) &&
      available.value &&
      props.application.archiveId === archiveId &&
      props.application.archiveType === archiveType &&
      (target === 'factory' ? !supplier.value : supplier.value && (target === 'accounts' ? accounts.value : payment.value));
    if (!archiveId || !current() || loading.value || form.value?.open) return;
    loading.value = target;
    try {
      await openArchive(archiveType, archiveId, target === 'factory' ? 'basic' : target, current);
    } catch (error) {
      if (current() && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      loading.value = undefined;
    }
  }
</script>

<style scoped>
  .archive-finance {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    color: var(--ant-color-text-secondary);
  }
</style>
