<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="(unavailable ? '' : moving ? '移动' : original.id ? (editable ? '编辑' : '详情 · ') : '新建') + page.title"
    :dialog-width="840"
    :navigation="original.id && !moving ? props.navigation : undefined"
    :busy="saving || uploading"
    :draft="tracked"
    :change-labels="labels"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="canSave ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <template v-if="resource === 'partnerAccountChange' && !loading && !unavailable">
        <a-alert type="info" show-icon message="请确认账户归属后填写变更原因并上传凭据。只提交实际变化的字段，财务复核后生效。"/>
        <a-space v-if="canViewPlaintext" wrap>
          <a-button type="link" :loading="revealing" :disabled="saving" @click="viewPlaintext">{{ plaintext ? '隐藏账号' : '查看变更前后账号原文' }}</a-button>
          <span v-if="plaintext">原账号 {{ plaintext.beforeBankAccount }} · 申请账号 {{ plaintext.bankAccount }}</span>
        </a-space>
      </template>
      <a-form v-if="open && !loading && !unavailable" ref="form" layout="vertical" :model="draft" :disabled="saving">
        <a-row :gutter="16" :inert="saving || undefined">
          <a-col v-for="key in shown" :key="key" :xs="24" :sm="key === 'remark' ? 24 : 12">
            <a-form-item
              :label="resource === 'partnerAccountChange' && key === 'remark' ? '变更原因' : labels[key]"
              :name="key"
              :rules="required(key) && writable(key) ? [{ required: true, whitespace: key === 'code', message: '请填写' + labels[key] }] : []"
            >
              <FileUpload
                v-if="key === 'imageId'"
                :key="original.id || draft.accountId || 'new'"
                :folder="FILE_FOLDER_TYPE_ENUM.PARTNER_ARCHIVE.value"
                :default-file-list="draft.image ? [draft.image] : []"
                :disabled="!writable(key) || saving"
                :max-upload-size="1"
                accept=".jpg,.jpeg,.png,.webp"
                @pending="uploading = $event"
                @change="(files: UploadPreviewFile[]) => setImage(files[0])"
              />
              <a-input v-else-if="!writable(key)" disabled :value="formatValue(key, draft)" />
              <EnumSelect v-else-if="key === 'status'" v-model:value="draft.status" enum-name="PARTNER_ACCOUNT_STATUS_ENUM" />
              <EnumSelect v-else-if="key === 'accountType'" v-model:value="draft.accountType" enum-name="PARTNER_ACCOUNT_TYPE_ENUM" />
              <EnumSelect v-else-if="key === 'invoiceType'" v-model:value="draft.invoiceType" enum-name="PARTNER_ACCOUNT_INVOICE_ENUM" />
              <a-input-number v-else-if="key === 'invoiceTaxRate' || key === 'actualTaxRate'" v-model:value="draft[key]"
                :min="0" :max="100" :precision="4" :formatter="decimalInput" :string-mode="true" style="width: 100%" />
              <a-tree-select
                v-else-if="key === 'parentId'"
                v-model:value="draft.parentId"
                tree-default-expand-all
                allow-clear
                :tree-data="tree"
                v-bind="treeScrollProps(tree)"
                placeholder="根分类"
                tree-node-label-prop="title"
              >
                <template #title="{ title, value }">
                  {{ title }} <ReferenceLabel :detail="categoryInfo(value)" />
                </template>
              </a-tree-select>
              <a-input-number v-else-if="key === 'sortOrder'" v-model:value="draft.sortOrder" :min="0" :precision="0" :max="2147483647" />
              <a-radio-group
                v-else-if="key === 'purposeType'"
                v-model:value="draft.purposeType"
                :options="[
                  { label: '收款用途', value: 1 },
                  { label: '付款用途', value: 2 },
                ]"
              />
              <a-radio-group v-else-if="key === 'supplier'" :disabled="fixedAccount || saving || uploading" v-model:value="draft.supplier" :options="partners" @change="pickArchive()" />
              <ReferenceSelect
                v-else-if="key === 'archiveId' && draft.supplier != null"
                :key="kind"
                :disabled="fixedAccount || saving || uploading"
                :kind="kind"
                :value="draft.archiveId"
                :label="draft.archiveName"
                placeholder="选择往来单位"
                @pick="pickArchive"
              />
              <a-select
                v-else-if="key === 'accountId'"
                :value="draft.accountId"
                :disabled="fixedAccount || !draft.archiveId || saving || uploading"
                :loading="reading"
                :options="accountOptions"
                placeholder="选择原账户"
                @change="pickAccount"
              />
              <a-switch
                v-else-if="flags[key]"
                :checked="!!draft[key]"
                :checked-children="flags[key]?.[1]"
                :un-checked-children="flags[key]?.[0]"
                @update:checked="setFlag(key, $event)"
              />
              <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" :maxlength="500" :rows="2" />
              <a-input
                v-else
                :value="text(key)"
                :placeholder="key === 'code' && !original.id ? '留空自动生成，也可录入历史编码' : undefined"
                allow-clear
                @update:value="setText(key, $event)"
              />
              <ReferenceValues
                v-if="key === 'parentId'"
                source="basicPayMethod" label="上级分类" :id="draft.parentId" :enabled="categoryVisible()"
              />
              <ReferenceValues
                v-if="key === 'archiveId' && !writable(key) && draft.supplier != null"
                :source="draft.supplier ? 'partnerSupplier' : 'partnerFactory'"
                :label="draft.supplier ? '供应商' : '加工厂'"
                :id="draft.archiveId"
                :enabled="can('query') && view('archiveId') && view('supplier') && canReference(kind)"
              />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
      <InlineFields v-if="open && !loading && !moving && !unavailable" :disabled="saving || !editable" :unsaved="dirty" />
      <ArchiveSummary v-if="original.id && audit.length" :fields="audit" />
    </a-spin>
    <template #footer="{ close: leave }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving || uploading" @click="leave()">{{ dirty ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="saving" :disabled="!canSave" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, nextTick, onScopeDispose, ref, shallowRef } from 'vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import ReferenceSelect from '/@/components/business/partner/reference-select.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { canReference, type PartnerKind } from '/@/components/business/partner/reference';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { decimalInput } from '/@/lib/decimal';
  import { partnerAccountChangeApi } from '/@/api/business/partner/account-change/account-change-api';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import { basicPayMethodApi } from '/@/api/business/basic/pay-method/pay-method-api';
  import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
  import { factoryApi } from '/@/api/business/partner/factory/factory-api';
  import { accountApi } from '/@/api/business/partner/account/account-api';
  import type { PartnerAccountVO } from '/@/api/business/partner/account/account-model';
  import type { PaymentRow } from '/@/api/business/basic/pay-method/pay-method-model';
  import {
    accountSource,
    accountFields,
    categoryTree,
    flags,
    formatValue,
    labels,
    patch,
    paymentPages,
    readOnly,
    type PaymentModule,
    type PaymentField,
  } from '/@/constants/business/basic/pay-method/pay-method-const';

  const props = defineProps<{ resource: PaymentModule; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const resource = props.resource;
  const page = paymentPages[resource];
  const user = useUserStore();
  const view = (key: string) => user.canViewField(resource, key);
  const can = (op: string) => user.hasPermission(page.permission + ':' + op);
  const extra = useInlineFields(resource);
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const form = shallowRef<FormInstance>();
  const open = ref(false);
  const moving = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const uploading = ref(false);
  const reading = ref(false);
  const fixedAccount = ref(false);
  const blocked = ref('');
  const unavailable = ref(false);
  const draft = ref<Partial<PaymentRow>>({});
  const original = ref<Partial<PaymentRow>>({});
  const categories = ref<PaymentRow[]>([]);
  const accounts = ref<PartnerAccountVO[]>([]);
  const accountOptions = computed(() =>
    accounts.value.map((row) => ({ value: row.id, label: [row.payee, row.bankAccount].filter(Boolean).join(' · ') }))
  );
  const kind = computed<PartnerKind>(() => (draft.value.supplier ? 'supplier' : 'factory'));
  function available(type: PartnerKind) {
    return (
      canReference(type) &&
      user.hasPermission('partner:' + type + ':accountQuery') &&
      ['payee', 'bankAccount'].every((key) => user.canViewField('partnerAccount', key))
    );
  }
  const partners = computed(() => [
    { label: '加工厂', value: false, disabled: !available('factory') },
    { label: '供应商', value: true, disabled: !available('supplier') },
  ]);
  const tree = computed(() => categoryTree(categories.value, original.value.id));
  const categoryVisible = () => open.value && !loading.value && !unavailable.value && resource === 'basicPayMethod'
    && can('query') && ['name', 'category', 'parentId'].every(view);
  const categoryInfo = useReferenceOptions({
    source: 'basicPayMethod', label: '上级分类', rows: () => tree.value,
    enabled: () => categoryVisible() && shown.value.some((key) => key === 'parentId' && writable(key)),
  });
  const creating = computed(() => !original.value.id);
  const action = computed(() => (creating.value ? 'add' : moving.value ? 'move' : 'update'));
  const permitted = computed(() => {
    if (unavailable.value || !can('query') || !can(action.value)) return false;
    if (creating.value) return true;
    if (resource === 'basicPurpose') return original.value.systemPreset === false;
    if (resource === 'partnerAccountChange') return original.value.approved === false;
    return true;
  });
  const audit = computed(() => archiveSummaryFields(original.value, view, user.administratorFlag).filter((item) => item.key !== 'approvedTime'));
  const shown = computed(() =>
    page.fields.filter((key) => {
      if (moving.value && !['parentId', 'sortOrder', 'name', 'category'].includes(key)) return false;
      const source = accountSource(key);
      if (source && !user.canViewField('partnerAccount', source)) return false;
      if (creating.value && readOnly.has(key)) return !!source && !!draft.value.accountId && view(key);
      if (!creating.value && key === 'accountId') return false;
      if (draft.value.category && (key === 'ncCode' || key === 'ncName')) return false;
      return creating.value ? user.canEditField(resource + 'Create', key) : view(key);
    })
  );
  function required(key: PaymentField) {
    return (
      (key === 'code' && !creating.value) ||
      page.required.some((field) => field === key) ||
      (resource === 'basicPayMethod' && !draft.value.category && ['parentId', 'ncCode', 'ncName'].includes(key))
    );
  }
  function writable(key: PaymentField) {
    if (!permitted.value || readOnly.has(key)) return false;
    const source = accountSource(key);
    if (source && !user.canViewField('partnerAccount', source)) return false;
    if (source && !creating.value && view('sourceVersion') && original.value.sourceVersion == null && !['payee', 'bankAccount'].includes(key)) return false;
    if (creating.value) return user.canEditField(resource + 'Create', key);
    if (!view(key) || !user.canEditField(resource, key)) return false;
    if (moving.value) return key === 'parentId' || key === 'sortOrder';
    return !['supplier', 'archiveId', 'accountId', 'category', 'parentId', 'sortOrder'].includes(key);
  }
  const editable = computed(() => permitted.value && (shown.value.some(writable) || (!moving.value && extra.writable.value)));
  const defaults = ref<Partial<PaymentRow>>({});
  const changes = computed(() => patch(resource, original.value, draft.value, writable));
  const tracked = computed(() => ({ ...draft.value, extensions: moving.value ? undefined : extra.patch.value }));
  const dirty = computed(
    () =>
      editable.value &&
      (moving.value
        ? (original.value.parentId ?? null) !== (draft.value.parentId ?? null) || original.value.sortOrder !== draft.value.sortOrder
        : extra.dirty.value ||
          (creating.value ? shown.value.some((key) => draft.value[key] !== defaults.value[key]) : Object.keys(changes.value).length > 0))
  );
  const canSave = computed(
    () => editable.value && !loading.value && !saving.value && !uploading.value && !reading.value && !blocked.value && (creating.value || dirty.value)
  );
  function text(key: PaymentField) {
    const value = draft.value[key];
    return typeof value === 'string' ? value : undefined;
  }
  function setText(key: PaymentField, value: string) {
    if (writable(key)) Object.assign(draft.value, { [key]: value });
  }
  function setFlag(key: PaymentField, value: unknown) {
    if (writable(key)) Object.assign(draft.value, { [key]: value === true });
  }
  function setImage(image?: UploadPreviewFile) {
    if (writable('imageId')) Object.assign(draft.value, { image, imageId: image?.id });
  }
  let sourceSequence = 0;
  async function pickArchive(row?: { id: Id; name: string }) {
    const ticket = ++sourceSequence;
    const session = captureSession();
    accounts.value = [];
    reading.value = false;
    resetAccount();
    Object.assign(draft.value, {
      archiveId: row?.id,
      archiveName: row?.name,
      accountId: undefined,
      accountVersion: undefined,
      payee: undefined,
      bankAccount: undefined,
    });
    if (!row || !available(kind.value) || !writable('accountId')) return;
    reading.value = true;
    try {
      const { data } = await accountApi.queryList(kind.value, row.id);
      if (ticket === sourceSequence && isCurrentSession(session) && available(kind.value))
        accounts.value = data.filter((a) => a.archiveId === row.id && a.payee && a.bankAccount);
    } catch (error) {
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (ticket === sourceSequence) reading.value = false;
    }
  }
  function pickAccount(id: unknown) {
    const row = accounts.value.find((a) => a.id === id);
    if (!row || !writable('accountId') || !available(kind.value)) return;
    if (draft.value.accountId === row.id) return;
    resetAccount();
    Object.assign(draft.value, { accountId: row.id, accountVersion: row.version });
    for (const key of accountFields) {
      if (!user.canViewField('partnerAccount', key)) continue;
      const before = 'before' + key[0].toUpperCase() + key.slice(1);
      // 原值仅用于本地差异判断与授权展示，不回传。
      Object.assign(draft.value, { [before]: row[key] ?? undefined });
      if (writable(key)) Object.assign(draft.value, { [key]: row[key] ?? undefined });
    }
  }
  function resetAccount() {
    // 凭据和原因仅适用于原先选定的账户，切换时不可沿用。
    if (draft.value.accountId) Object.assign(draft.value, { imageId: undefined, image: undefined, remark: undefined });
    for (const key of accountFields) {
      const before = 'before' + key[0].toUpperCase() + key.slice(1);
      Object.assign(draft.value, { [key]: undefined, [before]: undefined });
    }
  }
  const plaintext = ref<PaymentRow>();
  const revealing = ref(false);
  const canViewPlaintext = computed(() => !!original.value.id && can('query') && can('plaintext') &&
    user.canViewField('partnerAccount', 'bankAccount') && view('beforeBankAccount') && view('bankAccount'));
  async function viewPlaintext() {
    if (!canViewPlaintext.value || !original.value.id || revealing.value || saving.value) return;
    if (plaintext.value) {
      plaintext.value = undefined;
      return;
    }
    const ticket = epoch;
    const session = captureSession();
    revealing.value = true;
    try {
      const { data } = await partnerAccountChangeApi.plaintext(original.value.id);
      if (ticket !== epoch || !isCurrentSession(session) || !canViewPlaintext.value || saving.value) return;
      if (data.id !== original.value.id || data.version !== original.value.version) return message.warning('申请已变更，请刷新');
      plaintext.value = data;
    } catch (error) {
      if (ticket === epoch && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (ticket === epoch) revealing.value = false;
    }
  }
  let epoch = 0;
  function close() {
    ++epoch;
    fixedAccount.value = false;
    plaintext.value = undefined;
    revealing.value = false;
    ++sourceSequence;
    open.value = false;
    loading.value = false;
    reading.value = false;
    accounts.value = [];
    categories.value = [];
    original.value = {};
    draft.value = {};
    defaults.value = {};
    blocked.value = '';
    unavailable.value = false;
  }
  onScopeDispose(close);
  async function requestClose() {
    return !open.value || (await panel.value?.requestClose()) === true;
  }
  async function showModal(row?: PaymentRow, move = false, source?: PartnerAccountVO, supplier?: boolean) {
    if (!can('query') || saving.value || (!row && !can('add')) || (move && !can('move')) || !(await requestClose())) return;
    if (!row) {
      const missing = page.required.filter((key) => !user.canEditField(resource + 'Create', key));
      if (missing.length) {
        message.warning('缺少新增填写权：' + missing.map((key) => labels[key]).join('、'));
        return;
      }
      if (resource === 'partnerAccountChange' && (
        !user.hasPermission('support:file:upload') ||
        (source ? supplier == null || !available(supplier ? 'supplier' : 'factory') : partners.value.every((p) => p.disabled))
      )) {
        message.warning('请检查原账户查询、户名账号及凭据上传权');
        return;
      }
    }
    close();
    const session = captureSession();
    const ticket = ++epoch;
    moving.value = move;
    open.value = true;
    loading.value = true;
    try {
      const existing = row ? (await page.api.queryDetail(row.id)).data : undefined;
      if (!isCurrentSession(session) || ticket !== epoch) return;
      if (!can('query') || (row && (existing?.id !== row.id || existing.version == null))) {
        close();
        message.warning('档案或权限已变化，请刷新列表');
        return;
      }
      original.value = existing ?? {};
      draft.value = row
        ? { ...existing }
        : resource === 'basicPurpose'
        ? { enabled: true, includeCurrent: false }
        : resource === 'basicPayMethod'
        ? { category: true, sortOrder: 0 }
        : { supplier: available('supplier') };
      if (source && resource === 'partnerAccountChange' && !row) {
        draft.value.supplier = supplier;
        fixedAccount.value = true;
        const archive = await (supplier ? supplierApi : factoryApi).queryDetail(source.archiveId);
        if (ticket !== epoch || !isCurrentSession(session)) return;
        if (!archive.data.name || archive.data.id !== source.archiveId) throw new Error('往来单位不可用，请刷新档案');
        await pickArchive({ id: source.archiveId, name: archive.data.name });
        if (ticket !== epoch || !isCurrentSession(session)) return;
        pickAccount(source.id);
        if (!draft.value.accountId) {
          message.warning('原账户不可用，请检查来源及权限');
          close();
          return;
        }
      }
      defaults.value = { ...draft.value };
      if (resource === 'basicPayMethod' && (move || !row) && ['name', 'category', 'parentId'].every(view)) {
        const { data } = await basicPayMethodApi.categories();
        if (ticket !== epoch || !isCurrentSession(session)) return;
        categories.value = data;
      }
      if (!move) await extra.load(row?.id, original.value.version, false, existing, permitted.value);
    } catch (error) {
      if (ticket === epoch) {
        close();
        if (!isStaleSessionError(error)) errorReporter.captureError(error);
      }
    } finally {
      if (ticket === epoch) loading.value = false;
    }
  }
  async function save() {
    if (!canSave.value) return;
    saving.value = true;
    const session = captureSession();
    const ticket = epoch;
    try {
      if (!moving.value && !extra.validate()) return;
      if (creating.value && resource === 'basicPayMethod' && !draft.value.category) {
        const missing = (['parentId', 'ncCode', 'ncName'] as const).filter((key) => !writable(key));
        if (missing.length) {
          message.warning('缺少付款方式新增填写权：' + missing.map((key) => labels[key]).join('、'));
          return;
        }
      }
      try {
        await form.value?.validateFields();
      } catch {
        return;
      }
      if (!isCurrentSession(session) || ticket !== epoch || !editable.value) return;
      const { id, version } = original.value;
      if (resource === 'partnerAccountChange' && creating.value && !accountFields.some((key) => Object.hasOwn(changes.value, key))) {
        message.warning('请选择要变更的账户资料或启停状态');
        return;
      }
      if (!creating.value && !dirty.value) {
        message.info('没有需要保存的修改');
        return;
      }
      const restore = panel.value?.captureScroll?.();
      let savedId = id;
      if (moving.value) {
        if (!id || version == null || !can('move')) return;
        await basicPayMethodApi.move({ id, version, parentId: draft.value.parentId ?? null, sortOrder: draft.value.sortOrder });
      } else {
        const body = extra.attach(changes.value);
        const config = extra.design.actionConfig();
        if (id && version != null) await page.api.update({ ...body, id, version }, config);
        else if (!id) savedId = (await page.api.create(body, config))?.data;
        else throw new Error('缺少记录版本，请刷新');
      }
      const current = () => ticket === epoch && open.value && isCurrentSession(session);
      if (!current()) return false;
      plaintext.value = undefined;
      accounts.value = [];
      emit('reloadList', savedId);
      try {
        if (!savedId || !can('query')) throw new Error('无法读取已保存的档案');
        const [detail, groups] = await Promise.all([
          page.api.queryDetail(savedId),
          moving.value && ['name', 'category', 'parentId'].every(view) ? basicPayMethodApi.categories() : undefined,
        ]);
        if (!current()) return false;
        const latest = detail.data;
        if (!can('query') || latest?.id !== savedId || latest.version == null || (version != null && latest.version <= version)) {
          throw new Error('无法确认档案版本');
        }
        original.value = latest;
        draft.value = { ...latest };
        defaults.value = { ...latest };
        categories.value = groups?.data ?? [];
        if (!moving.value) {
          await extra.load(latest.id, latest.version, false, latest, permitted.value);
          if (!current()) return false;
          if (!can('query') || !extra.ready.value) throw new Error('无法读取最新扩展资料');
        }
        await nextTick();
        if (!current()) return false;
        form.value?.clearValidate?.();
        panel.value?.resetChanges?.();
        await restore?.();
        if (current()) message.success('保存成功');
      } catch (error) {
        if (current()) {
          unavailable.value = true;
          blocked.value = '已保存，但无法读取最新档案。请关闭后从列表重新打开。';
          original.value = {};
          draft.value = {};
          defaults.value = {};
          categories.value = [];
          if (!isStaleSessionError(error)) errorReporter.captureError(error);
        }
        return false;
      }
    } catch (error) {
      if (!isCurrentSession(session) || ticket !== epoch || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请关闭并刷新核对后再操作';
      else if ([30038, 30002, 30005].includes(code)) blocked.value = '数据或权限已变化，请重新打开';
      return false;
    } finally {
      if (ticket === epoch) saving.value = false;
    }
  }
  defineExpose({ open, saving, showModal, requestClose });
</script>
