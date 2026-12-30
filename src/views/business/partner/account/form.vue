<!--
  * 往来单位收款账户详情与新建/编辑弹窗表单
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
    :title="savedLocked ? '收款账户已保存' : original ? '收款账户详情' : '新建收款账户'"
    :navigation="original ? navigation : undefined"
    :dirty="dirty"
    :busy="saving"
    @close="close"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="blocked" style="margin-bottom: 12px" />
    <a-alert v-else type="info" show-icon style="margin-bottom: 12px"
      :message="original ? '户名、银行资料、票税和启停变更需提交财务复核。' : '新账户默认停用。保存后，请从「变更与历史」提交启用申请。'">
      <template v-if="original && canReview" #action>
        <a-button type="link" :disabled="saving" @click="original && emit('review', original.id)">变更与历史</a-button>
      </template>
    </a-alert>
    <a-space v-if="original && mayReveal && !savedLocked" wrap>
      <a-button type="link" :loading="reading" :disabled="saving" @click="reveal">{{ plaintext ? '隐藏账号' : '查看账号原文' }}</a-button>
      <span>{{ plaintext }}</span>
    </a-space>
    <a-form v-if="open" ref="formRef" :model="draft" layout="vertical" :inert="saving || undefined" :disabled="saving || formReadonly">
      <a-row :gutter="16">
        <a-col v-if="canView('payee')" :xs="24" :md="12">
          <a-form-item
            label="收款方名称"
            name="payee"
            :rules="canEditField('payee') ? [{ required: true, whitespace: true, message: '请输入收款方名称' }] : []"
          >
            <a-input
              v-model:value="draft.payee"
              :disabled="isFieldReadonly('payee') || saving"
              :maxlength="160"
              allow-clear
              placeholder="请输入收款方名称（户名）"
            />
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('payee')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('accountType')" :xs="24" :md="12">
          <a-form-item
            label="账户性质"
            name="accountType"
            data-change-field="accountType"
            :rules="canEditField('accountType') ? [{ required: true, message: '请选择账户性质' }] : []"
          >
            <EnumSelect
              v-model:value="draft.accountType"
              enum-name="PARTNER_ACCOUNT_TYPE_ENUM"
              :options="PARTNER_ACCOUNT_TYPE_OPTIONS"
              :disabled="isFieldReadonly('accountType') || saving"
              placeholder="请选择账户性质"
            />
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('accountType')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('bankName')" :xs="24" :md="24">
          <a-form-item
            label="开户银行"
            name="bankName"
            :rules="canEditField('bankName') ? [{ required: true, whitespace: true, message: '请输入或选择开户银行' }] : []"
          >
            <a-input-group compact class="bank-select-group">
              <a-input
                v-model:value="draft.bankName"
                :disabled="isFieldReadonly('bankName') || saving"
                :maxlength="160"
                allow-clear
                placeholder="请输入开户银行或从银行目录选择"
                class="bank-select-input"
                @change="handleManualBankInput"
              />
              <a-button
                v-if="canPickBank"
                :disabled="saving || formReadonly"
                @click="openBankPicker"
              >
                <template #icon><BankOutlined /></template>
                选择银行
              </a-button>
            </a-input-group>
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('bankName')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('bankCode')" :xs="24" :md="12">
          <a-form-item label="银行代码" name="bankCode">
            <a-input
              v-model:value="draft.bankCode"
              :disabled="isFieldReadonly('bankCode') || saving"
              :maxlength="50"
              allow-clear
              placeholder="选填，保留前导零"
              @change="handleManualBankInput"
            />
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('bankCode')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('bankNumber')" :xs="24" :md="12">
          <a-form-item label="开户行行号" name="bankNumber">
            <a-input
              v-model:value="draft.bankNumber"
              :disabled="isFieldReadonly('bankNumber') || saving"
              :maxlength="50"
              allow-clear
              placeholder="选填，保留前导零"
              @change="handleManualBankInput"
            />
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('bankNumber')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('bankAccount')" :xs="24" :md="12">
          <a-form-item
            label="银行账号"
            name="bankAccount"
            :rules="canEditField('bankAccount') ? [{ required: true, validator: validateBankAccount }] : []"
          >
            <a-input
              v-model:value="draft.bankAccount"
              :disabled="isFieldReadonly('bankAccount') || saving"
              :maxlength="128"
              allow-clear
              placeholder="请输入银行账号（保存时自动去除空白与连字符）"
            />
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('bankAccount')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('status')" :xs="24" :md="12">
          <a-form-item
            label="账户状态"
            name="status"
            data-change-field="status"
          >
            <EnumSelect
              v-model:value="draft.status"
              enum-name="PARTNER_ACCOUNT_STATUS_ENUM"
              :options="PARTNER_ACCOUNT_STATUS_OPTIONS"
              disabled
              placeholder="请选择账户状态"
            />

          </a-form-item>
        </a-col>

        <a-col v-if="canView('receivingBank')" :xs="24" :md="12">
          <a-form-item label="收款银行" name="receivingBank">
            <a-input v-model:value="draft.receivingBank" :disabled="isFieldReadonly('receivingBank') || saving" :maxlength="160" allow-clear />
          </a-form-item>
        </a-col>
        <a-col v-if="canView('invoiceType')" :xs="24" :md="12">
          <a-form-item label="票种" name="invoiceType">
            <EnumSelect v-model:value="draft.invoiceType" enum-name="PARTNER_ACCOUNT_INVOICE_ENUM" :disabled="isFieldReadonly('invoiceType') || saving" />
          </a-form-item>
        </a-col>
        <template v-for="rate in taxRates" :key="rate">
          <a-col v-if="canView(rate)" :xs="24" :md="12">
            <a-form-item :label="CHANGE_LABELS[rate]" :name="rate">
              <a-input-number v-model:value="draft[rate]" :disabled="isFieldReadonly(rate) || saving" :string-mode="true"
                :min="0" :max="100" :precision="4" :formatter="decimalInput" style="width:100%" />
            </a-form-item>
          </a-col>
        </template>
        <a-col v-if="canView('taxpayerNumber')" :xs="24" :md="12">
          <a-form-item label="纳税人识别号" name="taxpayerNumber">
            <a-input
              v-model:value="draft.taxpayerNumber"
              :disabled="isFieldReadonly('taxpayerNumber') || saving"
              :maxlength="100"
              allow-clear
              placeholder="选填"
            />
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('taxpayerNumber')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('swiftCode')" :xs="24" :md="12">
          <a-form-item label="银行国际交易代码" name="swiftCode">
            <a-input
              v-model:value="draft.swiftCode"
              :disabled="isFieldReadonly('swiftCode') || saving"
              :maxlength="50"
              allow-clear
              placeholder="选填"
            />
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('swiftCode')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('phone')" :xs="24" :md="12">
          <a-form-item label="开票电话" name="phone">
            <a-input
              v-model:value="draft.phone"
              :disabled="isFieldReadonly('phone') || saving"
              :maxlength="64"
              allow-clear
              placeholder="选填"
            />
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('phone')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('address')" :xs="24" :md="12">
          <a-form-item label="开票地址" name="address">
            <a-input
              v-model:value="draft.address"
              :disabled="isFieldReadonly('address') || saving"
              :maxlength="255"
              allow-clear
              placeholder="选填"
            />
            <p v-if="!props.readonly && !savedLocked && !original && isFieldReadonly('address')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>

        <a-col v-if="canView('remark')" :xs="24" :md="24">
          <a-form-item label="备注" name="remark">
            <a-textarea
              v-model:value="draft.remark"
              :disabled="isFieldReadonly('remark') || saving"
              :maxlength="500"
              :rows="3"
              show-count
              placeholder="选填"
            />
            <p v-if="!props.readonly && !savedLocked && isFieldReadonly('remark')" class="field-readonly-tip">【无修改权限】</p>
          </a-form-item>
        </a-col>
      </a-row>
    </a-form>

    <a-descriptions v-if="open && original && readonlyMetaItems.length" :column="1" bordered size="small">
      <a-descriptions-item v-for="item in readonlyMetaItems" :key="item.key" :label="item.label">
        {{ item.text }}
      </a-descriptions-item>
    </a-descriptions>

    <template #footer="{ close: closePanel }">
      <a-space>
        <a-button :disabled="saving" @click="closePanel()">{{ formReadonly ? '关闭' : '取消' }}</a-button>
        <a-button v-if="canSubmit" type="primary" :loading="saving" :disabled="saving || Boolean(blocked)" @click="handleSave">保存</a-button>
      </a-space>
    </template>

    <BankList ref="bankPickerRef" mode="select" @select="handleBankPicked" />
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { savedKey, savedRecord, type ArchivePanel } from '../archive/saved-record';
  import { message, type FormInstance } from 'ant-design-vue';
  import { BankOutlined } from '@ant-design/icons-vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { accountApi } from '/@/api/business/partner/account/account-api';
  import type { PartnerAccountRowInput, PartnerAccountVO } from '/@/api/business/partner/account/account-model';
  import type { PartnerArchiveType } from '/@/api/business/partner/archive/archive-model';
  import type { PartnerBankPickResult } from '/@/api/business/partner/bank/bank-model';
  import {
    PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM,
    PARTNER_ACCOUNT_STATUS_ENUM,
    PARTNER_ACCOUNT_STATUS_OPTIONS,
    PARTNER_ACCOUNT_TYPE_OPTIONS,
  } from '/@/constants/business/partner/account/account-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure, type SessionSnapshot } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import BankList from '/@/views/business/partner/bank/list.vue';

  import { decimalInput } from '/@/lib/decimal';

  const taxRates = ['invoiceTaxRate', 'actualTaxRate'] as const;
  type AccountField =
    | 'payee'
    | 'bankName'
    | 'bankCode'
    | 'bankNumber'
    | 'bankAccount'
    | 'accountType'
    | 'status'
    | 'receivingBank'
    | 'invoiceType'
    | 'invoiceTaxRate'
    | 'actualTaxRate'
    | 'taxpayerNumber'
    | 'address'
    | 'phone'
    | 'swiftCode'
    | 'remark';

  interface AccountDraft {
    payee: string;
    bankId: Id | null;
    bankName: string;
    bankCode: string;
    bankNumber: string;
    bankAccount: string;
    accountType: number | undefined;
    status: number | undefined;
    receivingBank?: string;
    invoiceType?: string;
    invoiceTaxRate?: string;
    actualTaxRate?: string;
    taxpayerNumber: string;
    address: string;
    phone: string;
    swiftCode: string;
    remark: string;
  }

  const RESOURCE_CODE = 'partnerAccount';
  const REQUIRED_CREATE_FIELDS: { key: AccountField; label: string }[] = [
    { key: 'payee', label: '收款方名称' },
    { key: 'bankName', label: '开户银行' },
    { key: 'bankAccount', label: '银行账号' },
    { key: 'accountType', label: '账户性质' },
  ];
  const CHANGE_LABELS: Record<string, string> = {
    payee: '收款方名称',
    bankName: '开户银行',
    bankCode: '银行代码',
    bankNumber: '开户行行号',
    bankAccount: '银行账号',
    accountType: '账户性质',
    status: '账户状态',
    receivingBank: '收款银行',
    invoiceType: '票种',
    invoiceTaxRate: '票面税率（%）',
    actualTaxRate: '实收税点（%）',
    taxpayerNumber: '纳税人识别号',
    address: '开票地址',
    phone: '开票电话',
    swiftCode: '银行国际交易代码',
    remark: '备注',
  };

  const props = defineProps<{
    archiveType: PartnerArchiveType;
    archiveId?: Id | null;
    archiveVersion?: number;
    extensionVersion?: number;
    readonly?: boolean;
    canReview?: boolean;
    navigation?: RecordNavigation;
  }>();

  const emit = defineEmits<{
    reloadList: [id?: Id, rows?: PartnerAccountVO[]];
    review: [id: Id];
  }>();

  const userStore = useUserStore();
  const panelRef = shallowRef<ArchivePanel>();
  const bankPickerRef = shallowRef<{ showModal: () => Promise<void>; close: () => void }>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const savedLocked = ref(false);
  const original = shallowRef<PartnerAccountVO | null>(null);
  let session: SessionSnapshot = captureSession();
  let epoch = 0;

  function createEmptyDraft(): AccountDraft {
    return {
      payee: '',
      bankId: null,
      bankName: '',
      bankCode: '',
      bankNumber: '',
      bankAccount: '',
      accountType: undefined,
      status: PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value,
      receivingBank: undefined,
      invoiceType: undefined,
      invoiceTaxRate: undefined,
      actualTaxRate: undefined,
      taxpayerNumber: '',
      address: '',
      phone: '',
      swiftCode: '',
      remark: '',
    };
  }

  const draft = reactive<AccountDraft>(createEmptyDraft());
  const initialDraft = shallowRef<AccountDraft>(createEmptyDraft());

  const permPrefix = computed(() => `partner:${props.archiveType}:`);
  const canCreate = computed(() => !props.readonly && userStore.hasPermission(`${permPrefix.value}accountCreate`));
  const canUpdate = computed(() => !props.readonly && userStore.hasPermission(`${permPrefix.value}accountUpdate`));

  const hasActionWritePerm = computed(() => (original.value ? canUpdate.value : canCreate.value));

  const canView = (field: AccountField) => userStore.canViewField(RESOURCE_CODE, field.replace(/ByName$/, 'By'));
  const canEditField = (field: AccountField) => !savedLocked.value && hasActionWritePerm.value &&
    (!original.value || field === 'remark') && userStore.canEditField(RESOURCE_CODE, field);
  const mayReveal = computed(() => userStore.hasPermission('partner:accountChange:plaintext') &&
    userStore.hasPermission(permPrefix.value + 'accountQuery') && userStore.hasPermission(permPrefix.value + 'query') && canView('bankAccount'));
  const plaintext = ref<string>();
  const reading = ref(false);
  async function reveal() {
    if (!mayReveal.value || !original.value || !props.archiveId || reading.value || saving.value || savedLocked.value) return;
    if (plaintext.value) {
      plaintext.value = undefined;
      return;
    }
    const ticket = epoch;
    reading.value = true;
    try {
      const { data } = await accountApi.plaintext(props.archiveType, props.archiveId, original.value.id);
      if (!isCurrentSession(session) || ticket !== epoch || !mayReveal.value) return;
      if (original.value?.id !== data.id || original.value.version !== data.version || data.archiveId !== props.archiveId) {
        message.warning('账户已变更，请刷新后重试');
        return;
      }
      plaintext.value = data.bankAccount ?? undefined;
    } catch (error) {
      if (ticket === epoch && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (ticket === epoch) reading.value = false;
    }
  }
  const isFieldReadonly = (field: AccountField) => canView(field) && !canEditField(field);

  const editableFields: AccountField[] = [
    'payee',
    'bankName',
    'bankCode',
    'bankNumber',
    'bankAccount',
    'accountType',
    'receivingBank',
    'invoiceType',
    'invoiceTaxRate',
    'actualTaxRate',
    'taxpayerNumber',
    'address',
    'phone',
    'swiftCode',
    'remark',
  ];

  const formReadonly = computed(() => !editableFields.some(canEditField));

  const canSubmit = computed(() => !formReadonly.value && !blocked.value && Boolean(props.archiveId) && props.archiveVersion !== undefined);

  const canPickBank = computed(() => !formReadonly.value && canEditField('bankName') && userStore.hasPermission('partner:bank:query'));

  function normalizeText(value: string): string | null {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  function normalizeAccountNo(value: string): string {
    return value.replace(/[\s-]+/g, '');
  }

  async function validateBankAccount(_rule: unknown, value: string) {
    const normalized = normalizeAccountNo(value || '');
    if (!normalized || normalized.includes('*')) {
      return Promise.reject(new Error('请输入有效的银行账号'));
    }
    if (normalized.length > 100) {
      return Promise.reject(new Error('银行账号长度不能超过 100 个字符'));
    }
    return Promise.resolve();
  }

  function buildPayloadDiff(): PartnerAccountRowInput {
    const result: PartnerAccountRowInput = {};
    const base = initialDraft.value;
    const isCreate = !original.value;

    const assignText = (key: keyof PartnerAccountRowInput & keyof AccountDraft, field: AccountField) => {
      if (!canEditField(field)) return;
      const nextVal = normalizeText(String(draft[key] ?? ''));
      const prevVal = normalizeText(String(base[key] ?? ''));
      if (isCreate) {
        if (nextVal !== null) {
          (result as Record<string, unknown>)[key] = nextVal;
        }
      } else if (nextVal !== prevVal) {
        (result as Record<string, unknown>)[key] = nextVal;
      }
    };

    assignText('payee', 'payee');
    assignText('bankName', 'bankName');
    assignText('bankCode', 'bankCode');
    assignText('bankNumber', 'bankNumber');
    assignText('receivingBank', 'receivingBank');
    assignText('invoiceType', 'invoiceType');
    assignText('invoiceTaxRate', 'invoiceTaxRate');
    assignText('actualTaxRate', 'actualTaxRate');
    assignText('taxpayerNumber', 'taxpayerNumber');
    assignText('address', 'address');
    assignText('phone', 'phone');
    assignText('swiftCode', 'swiftCode');
    assignText('remark', 'remark');

    if (canEditField('bankName')) {
      if (isCreate) {
        if (draft.bankId !== null) result.bankId = draft.bankId;
      } else if (draft.bankId !== base.bankId) {
        result.bankId = draft.bankId;
      }
    }

    if (canEditField('bankAccount')) {
      const nextAcc = normalizeAccountNo(draft.bankAccount || '');
      const prevAcc = normalizeAccountNo(base.bankAccount || '');
      if (isCreate) {
        if (nextAcc) result.bankAccount = nextAcc;
      } else if (nextAcc !== prevAcc) {
        result.bankAccount = nextAcc;
      }
    }

    if (canEditField('accountType')) {
      if (isCreate) {
        if (draft.accountType !== undefined) result.accountType = draft.accountType;
      } else if (draft.accountType !== base.accountType) {
        result.accountType = draft.accountType ?? null;
      }
    }

    return result;
  }

  const trackedDraft = computed<Record<string, unknown>>(() => {
    if (!open.value || formReadonly.value) return {};
    return buildPayloadDiff() as Record<string, unknown>;
  });

  const dirty = computed(() => Object.keys(trackedDraft.value).length > 0);

  const readonlyMetaItems = computed(() => {
    const rec = original.value;
    if (!rec) return [];
    const items: { key: string; label: string; text: string }[] = [];
    const pushIfView = (field: keyof PartnerAccountVO, label: string, formatter?: (value: unknown) => string) => {
      if (!userStore.canViewField(RESOURCE_CODE, field.replace(/ByName$/, 'By')) || !(field in rec)) return;
      const val = rec[field];
      const text = formatter ? formatter(val) : val == null || val === '' ? '—' : String(val);
      items.push({ key: field, label, text });
    };
    pushIfView('externalSync', '外部同步', (val) =>
      Object.values(PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM).find((option) => option.value === val)?.desc ?? '—'
    );
    pushIfView('erpId', '外部系统 ID');
    pushIfView('sourceTenantId', '来源企业标识');
    pushIfView('sourceId', '来源记录标识');
    pushIfView('createByName', '创建人');
    pushIfView('createTime', '创建时间');
    pushIfView('updateByName', '更新人');
    pushIfView('updateTime', '更新时间');
    return items;
  });

  function handleManualBankInput() {
    if (draft.bankId !== null) {
      draft.bankId = null;
    }
  }

  function openBankPicker() {
    if (!canPickBank.value) return;
    void bankPickerRef.value?.showModal();
  }

  /** 按字段修改权回填银行目录弹窗返回的获准值，保留代码与行号前导零 */
  function handleBankPicked(picked: PartnerBankPickResult) {
    if (!canEditField('bankName')) return;
    draft.bankId = picked.id;
    if (picked.bankName !== undefined) {
      draft.bankName = picked.bankName ?? '';
    }
    if (picked.bankCode !== undefined && canEditField('bankCode')) {
      draft.bankCode = picked.bankCode ?? '';
    }
    if (picked.bankNumber !== undefined && canEditField('bankNumber')) {
      draft.bankNumber = picked.bankNumber ?? '';
    }
  }

  function close() {
    epoch += 1;
    plaintext.value = undefined;
    reading.value = false;
    open.value = false;
    saving.value = false;
    blocked.value = '';
    savedLocked.value = false;
    original.value = null;
    bankPickerRef.value?.close();
    const empty = createEmptyDraft();
    Object.assign(draft, empty);
    initialDraft.value = { ...empty };
  }

  onBeforeUnmount(close);

  watch(
    () => [props.archiveType, props.archiveId, userStore.loginStamp, userStore.permissionVersion],
    () => {
      if (open.value) close();
    }
  );

  function showModal(row?: PartnerAccountVO) {
    if (saving.value) return;
    if (!row) {
      if (!canCreate.value) {
        message.warning('缺少收款账户新建权限');
        return;
      }
      const missingFields = REQUIRED_CREATE_FIELDS.filter((f) => !userStore.canEditField(RESOURCE_CODE, f.key)).map((f) => f.label);
      if (missingFields.length) {
        message.warning(`缺少必填字段修改权限：${missingFields.join('、')}`);
        return;
      }
    }
    close();
    session = captureSession();
    applyRow(row);
    open.value = true;
  }

  function applyRow(row?: PartnerAccountVO) {
    original.value = row ?? null;
    const nextDraft = createEmptyDraft();
    if (row) {
      nextDraft.payee = row.payee ?? '';
      nextDraft.bankId = row.bankId ?? null;
      nextDraft.bankName = row.bankName ?? '';
      nextDraft.bankCode = row.bankCode ?? '';
      nextDraft.bankNumber = row.bankNumber ?? '';
      nextDraft.bankAccount = row.bankAccount ?? '';
      nextDraft.accountType = row.accountType ?? undefined;
      nextDraft.status = row.status ?? undefined;
      nextDraft.receivingBank = row.receivingBank ?? undefined;
      nextDraft.invoiceType = row.invoiceType ?? undefined;
      nextDraft.invoiceTaxRate = row.invoiceTaxRate ?? undefined;
      nextDraft.actualTaxRate = row.actualTaxRate ?? undefined;
      nextDraft.taxpayerNumber = row.taxpayerNumber ?? '';
      nextDraft.address = row.address ?? '';
      nextDraft.phone = row.phone ?? '';
      nextDraft.swiftCode = row.swiftCode ?? '';
      nextDraft.remark = row.remark ?? '';
    }
    Object.assign(draft, nextDraft);
    initialDraft.value = { ...nextDraft };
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
    if (saving.value || reading.value || !open.value || !canSubmit.value || !formRef.value) return false;
    if (!props.archiveId || props.archiveVersion == null) {
      message.warning('请先保存基本档案后再维护收款账户');
      return;
    }
    if (props.extensionVersion == null) {
      message.warning('档案扩展版本信息缺失，请刷新后重试');
      return;
    }
    const currentEpoch = epoch;
    const activeSession = session;
    const currentOriginal = original.value;
    const archiveId = props.archiveId;
    const archiveVersion = props.archiveVersion;
    const extensionVersion = props.extensionVersion;
    const archiveType = props.archiveType;
    const current = () => currentEpoch === epoch && isCurrentSession(activeSession) &&
      archiveId === props.archiveId && archiveType === props.archiveType && open.value;
    const restore = panelRef.value?.captureScroll?.();
    let savedId = currentOriginal?.id;
    let committed = false;
    saving.value = true;
    try {
      await formRef.value.validateFields();
      if (!current() || !canSubmit.value || props.archiveVersion !== archiveVersion || props.extensionVersion !== extensionVersion) {
        return;
      }
      const diff = buildPayloadDiff();
      if (currentOriginal) {
        if (!Object.keys(diff).length) {
          message.info('没有需要保存的修改');
          return;
        }
        await accountApi.update(props.archiveType, {
          archiveId,
          version: archiveVersion,
          extensionVersion,
          rows: [{ id: currentOriginal.id, version: currentOriginal.version, ...diff }],
        });
      } else {
        const result = await accountApi.create(props.archiveType, {
          archiveId,
          version: archiveVersion,
          extensionVersion,
          rows: [diff],
        });
        if (Array.isArray(result?.data) && result.data.length === 1 && savedKey(result.data[0])) savedId = result.data[0];
      }
      if (!current()) return false;
      committed = true;
      message.success('保存成功');
      // 保存后仅回读脱敏列表，绝不以提交的明文构造详情。
      plaintext.value = undefined;
      draft.bankAccount = currentOriginal?.bankAccount ?? '';
      if (!savedId || !userStore.hasPermission(permPrefix.value + 'accountQuery')) throw new Error('无可用的账户主键或查询权限');
      const { data } = await accountApi.queryList(archiveType, archiveId);
      if (!current()) return false;
      const latest = data?.find((row) => row.id === savedId && row.archiveId === archiveId);
      if (!userStore.hasPermission(permPrefix.value + 'accountQuery') || !savedRecord(latest, savedId, currentOriginal?.version)) {
        throw new Error('账户详情不可用');
      }
      applyRow(latest);
      emit('reloadList', savedId, data);
      await nextTick();
      if (!current()) return false;
      panelRef.value?.resetChanges?.();
      await restore?.();
      return true;
    } catch (error) {
      if (
        currentEpoch !== epoch ||
        !isCurrentSession(activeSession) ||
        isStaleSessionError(error) ||
        (error && typeof error === 'object' && 'errorFields' in error)
      ) {
        return;
      }
      if (committed) {
        savedLocked.value = true;
        blocked.value = '账户已保存，未能读取最新资料。请关闭窗口并刷新核对。';
        emit('reloadList', savedId);
        await nextTick();
        if (current()) panelRef.value?.resetChanges?.();
        return false;
      }
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = '账户或权限已发生变化，请关闭窗口后刷新核对';
      }
    } finally {
      if (currentEpoch === epoch) saving.value = false;
    }
  }

  defineExpose({ showModal, open, dirty, saving, requestClose, close });
</script>

<style scoped lang="less">
  .bank-select-group {
    display: flex;
    width: 100%;
  }

  .bank-select-input {
    flex: 1;
  }

  .field-readonly-tip {
    margin: 4px 0 0;
    color: var(--di-danger);
    font-size: 12px;
    line-height: 1.4;
  }
</style>
