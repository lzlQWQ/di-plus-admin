<!--
  * 往来单位银行目录新建弹窗表单
  *
  * @author lzl
  * @since 2026-12-23
-->
<template>
  <RecordPanel
    ref="panelRef"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open"
    :save-changes="canSubmit ? handleSave : undefined"
    title="新建银行目录"
    :dirty="dirty"
    :busy="saving"
    @close="close"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="blocked" style="margin-bottom: 12px" />
    <a-form v-if="open" ref="formRef" :model="draft" layout="vertical" :disabled="saving || Boolean(blocked)">
      <a-row :gutter="20">
        <a-col v-if="canView('bankName')" :xs="24" :md="24">
          <a-form-item
            label="开户银行"
            name="bankName"
            :rules="canEdit('bankName') ? [{ required: true, whitespace: true, message: '请输入开户银行名称' }] : []"
          >
            <a-input
              v-model:value="draft.bankName"
              :disabled="isReadonly('bankName') || saving"
              :maxlength="160"
              allow-clear
              placeholder="请输入开户银行名称"
            />
            <p v-if="isReadonly('bankName')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>
        <a-col v-if="canView('bankCode')" :xs="24" :md="12">
          <a-form-item label="银行代码" name="bankCode">
            <a-input
              v-model:value="draft.bankCode"
              :disabled="isReadonly('bankCode') || saving"
              :maxlength="50"
              allow-clear
              placeholder="选填，保留前导零"
            />
            <p v-if="isReadonly('bankCode')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>
        <a-col v-if="canView('bankNumber')" :xs="24" :md="12">
          <a-form-item label="开户行行号" name="bankNumber">
            <a-input
              v-model:value="draft.bankNumber"
              :disabled="isReadonly('bankNumber') || saving"
              :maxlength="50"
              allow-clear
              placeholder="选填，保留前导零"
            />
            <p v-if="isReadonly('bankNumber')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>
      </a-row>
    </a-form>

    <template #footer="{ close: closePanel }">
      <a-space>
        <a-button :disabled="saving" @click="closePanel()">取消</a-button>
        <a-button v-if="canSubmit" type="primary" :loading="saving" :disabled="saving || Boolean(blocked)" @click="handleSave">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { bankApi } from '/@/api/business/partner/bank/bank-api';
  import type { PartnerBankAddDTO } from '/@/api/business/partner/bank/bank-model';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure, type SessionSnapshot } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const RESOURCE_CODE = 'partnerBank';
  const CHANGE_LABELS: Record<string, string> = {
    bankName: '开户银行',
    bankCode: '银行代码',
    bankNumber: '开户行行号',
  };

  type BankField = 'bankName' | 'bankCode' | 'bankNumber';

  const emit = defineEmits<{
    reloadList: [id?: Id];
  }>();

  const userStore = useUserStore();
  const panelRef = shallowRef<{ requestClose: () => Promise<boolean>; resetChanges: () => void }>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  let session: SessionSnapshot = captureSession();
  let epoch = 0;

  const draft = reactive<{ bankName: string; bankCode: string; bankNumber: string }>({
    bankName: '',
    bankCode: '',
    bankNumber: '',
  });

  const canCreate = computed(() => userStore.hasPermission('partner:bank:create'));
  const canView = (field: BankField) => userStore.canViewField(RESOURCE_CODE, field);
  const canEdit = (field: BankField) => canCreate.value && userStore.canEditField(RESOURCE_CODE, field);
  const isReadonly = (field: BankField) => canView(field) && !canEdit(field);
  const canSubmit = computed(() => canCreate.value && canEdit('bankName') && !blocked.value);

  function normalizeText(value: string): string | null {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  const trackedDraft = computed<Record<string, string | null>>(() => {
    if (!open.value) return {};
    const result: Record<string, string | null> = {};
    if (canEdit('bankName') && normalizeText(draft.bankName)) result.bankName = normalizeText(draft.bankName);
    if (canEdit('bankCode') && normalizeText(draft.bankCode)) result.bankCode = normalizeText(draft.bankCode);
    if (canEdit('bankNumber') && normalizeText(draft.bankNumber)) result.bankNumber = normalizeText(draft.bankNumber);
    return result;
  });

  const dirty = computed(() => Object.keys(trackedDraft.value).length > 0);

  function close() {
    epoch += 1;
    open.value = false;
    saving.value = false;
    blocked.value = '';
    draft.bankName = '';
    draft.bankCode = '';
    draft.bankNumber = '';
  }

  onBeforeUnmount(close);

  watch(
    () => [canCreate.value, userStore.canEditField(RESOURCE_CODE, 'bankName'), userStore.permissionsReady],
    () => {
      if (open.value && (!canCreate.value || !userStore.canEditField(RESOURCE_CODE, 'bankName'))) {
        close();
      }
    }
  );

  function showModal() {
    if (saving.value) return;
    if (!canCreate.value) {
      message.warning('缺少银行目录新建权限');
      return;
    }
    if (!userStore.canEditField(RESOURCE_CODE, 'bankName')) {
      message.warning('缺少必填字段修改权限：开户银行');
      return;
    }
    close();
    session = captureSession();
    open.value = true;
  }

  async function requestClose(): Promise<boolean> {
    if (!open.value) return true;
    if (!panelRef.value) {
      close();
      return true;
    }
    return (await panelRef.value.requestClose()) === true;
  }

  async function handleSave() {
    if (saving.value || !open.value || !canSubmit.value || !formRef.value) return;
    const currentEpoch = epoch;
    const activeSession = session;
    saving.value = true;
    try {
      await formRef.value.validateFields();
      if (currentEpoch !== epoch || !isCurrentSession(activeSession) || !canSubmit.value) {
        return;
      }
      const payload: PartnerBankAddDTO = {};
      if (canEdit('bankName')) {
        payload.bankName = normalizeText(draft.bankName);
      }
      if (canEdit('bankCode')) {
        const bankCode = normalizeText(draft.bankCode);
        if (bankCode !== null) payload.bankCode = bankCode;
      }
      if (canEdit('bankNumber')) {
        const bankNumber = normalizeText(draft.bankNumber);
        if (bankNumber !== null) payload.bankNumber = bankNumber;
      }
      const res = await bankApi.create(payload);
      if (currentEpoch !== epoch || !isCurrentSession(activeSession)) {
        return;
      }
      message.success('新增银行目录成功');
      const createdId = res?.data;
      close();
      emit('reloadList', createdId);
    } catch (error) {
      if (
        currentEpoch !== epoch ||
        !isCurrentSession(activeSession) ||
        isStaleSessionError(error) ||
        (error && typeof error === 'object' && 'errorFields' in error)
      ) {
        return;
      }
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30005) {
        blocked.value = '权限或数据状态已发生变化，请关闭窗口后刷新核对';
      }
    } finally {
      saving.value = false;
    }
  }

  defineExpose({ showModal, open, dirty, saving, requestClose, close });
</script>

<style scoped lang="less">
  .field-readonly-tip {
    margin: 4px 0 0;
    color: #ff4d4f;
    font-size: 12px;
    line-height: 1.4;
  }
</style>
