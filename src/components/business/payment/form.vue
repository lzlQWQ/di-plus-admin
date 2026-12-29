<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="(moving ? '移动' : original.id ? '详情 · ' : '新建') + page.title"
    :dialog-width="840"
    :navigation="original.id && !moving ? props.navigation : undefined"
    :busy="saving || uploading"
    :draft="tracked"
    :change-labels="labels"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="editable && !blocked && !uploading ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <a-form v-if="open && !loading" ref="form" layout="vertical" :model="draft" :disabled="saving">
        <a-row :gutter="16">
          <a-col v-for="key in shown" :key="key" :xs="24" :sm="key === 'remark' ? 24 : 12">
            <a-form-item
              :label="labels[key]"
              :name="key"
              :rules="required(key) && writable(key) ? [{ required: true, message: '请填写' + labels[key] }] : []"
            >
              <ProductPhoto
                v-if="key === 'imageId'"
                :key="original.id || 'new'"
                :file="draft.image"
                :editable="writable(key) && !saving"
                :width="116"
                @pending="uploading = $event"
                @change="setImage"
              />
              <a-input v-else-if="!writable(key)" disabled :value="formatValue(key, draft)" />
              <a-tree-select
                v-else-if="key === 'parentId'"
                v-model:value="draft.parentId"
                tree-default-expand-all
                allow-clear
                :tree-data="tree"
                placeholder="根分类"
              />
              <a-input-number v-else-if="key === 'sortOrder'" v-model:value="draft.sortOrder" :min="0" :precision="0" :max="2147483647" />
              <a-radio-group
                v-else-if="key === 'purposeType'"
                v-model:value="draft.purposeType"
                :options="[
                  { label: '收款用途', value: 1 },
                  { label: '付款用途', value: 2 },
                ]"
              />
              <a-radio-group v-else-if="key === 'supplier'" v-model:value="draft.supplier" :options="partners" @change="pickArchive()" />
              <ReferenceSelect
                v-else-if="key === 'archiveId' && draft.supplier != null"
                :key="kind"
                :kind="kind"
                :value="draft.archiveId"
                :label="draft.archiveName"
                placeholder="选择往来单位"
                @pick="pickArchive"
              />
              <a-select
                v-else-if="key === 'accountId'"
                :value="draft.accountId"
                :disabled="!draft.archiveId || saving"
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
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
      <InlineFields v-if="open && !loading && !moving" :disabled="saving || !editable" :unsaved="dirty" />
      <ArchiveSummary v-if="original.id && audit.length" :fields="audit" />
    </a-spin>
    <template #footer="{ close: leave }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving || uploading" @click="leave()">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="saving" :disabled="loading || uploading || reading || !!blocked" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef } from 'vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import ReferenceSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference, type PartnerKind } from '/@/components/business/partner/reference';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import { basicPayMethodApi } from '/@/api/business/basic/pay-method/pay-method-api';
  import { accountApi } from '/@/api/business/partner/account/account-api';
  import type { PartnerAccountVO } from '/@/api/business/partner/account/account-model';
  import type { PaymentRow } from '/@/api/business/basic/pay-method/pay-method-model';
  import {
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
  const emit = defineEmits<{ reloadList: [] }>();
  const resource = props.resource;
  const page = paymentPages[resource];
  const user = useUserStore();
  const view = (key: string) => user.canViewField(resource, key);
  const can = (op: string) => user.hasPermission(page.permission + ':' + op);
  const extra = useInlineFields(resource);
  const panel = shallowRef<{ requestClose: () => Promise<boolean> }>();
  const form = shallowRef<FormInstance>();
  const open = ref(false);
  const moving = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const uploading = ref(false);
  const reading = ref(false);
  const blocked = ref('');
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
  const creating = computed(() => !original.value.id);
  const action = computed(() => (creating.value ? 'add' : moving.value ? 'move' : 'update'));
  const permitted = computed(() => {
    if (!can('query') || !can(action.value)) return false;
    if (creating.value) return true;
    if (resource === 'basicPurpose') return original.value.systemPreset === false;
    if (resource === 'partnerAccountChange') return original.value.approved === false;
    return true;
  });
  const audit = computed(() => archiveSummaryFields(original.value, view, user.administratorFlag).filter((item) => item.key !== 'approvedTime'));
  const shown = computed(() =>
    page.fields.filter((key) => {
      if (moving.value && !['parentId', 'sortOrder', 'name', 'category'].includes(key)) return false;
      if (creating.value && readOnly.has(key)) return false;
      if (!creating.value && key === 'accountId') return false;
      if (draft.value.category && (key === 'ncCode' || key === 'ncName')) return false;
      if (
        ['beforePayee', 'payee', 'beforeBankAccount', 'bankAccount'].includes(key) &&
        !user.canViewField('partnerAccount', key === 'beforePayee' || key === 'payee' ? 'payee' : 'bankAccount')
      )
        return false;
      return creating.value ? user.canEditField(resource + 'Create', key) : view(key);
    })
  );
  function required(key: PaymentField) {
    return (
      page.required.some((field) => field === key) ||
      (resource === 'basicPayMethod' && !draft.value.category && ['parentId', 'ncCode', 'ncName'].includes(key))
    );
  }
  function writable(key: PaymentField) {
    if (!permitted.value || readOnly.has(key)) return false;
    if (creating.value) return user.canEditField(resource + 'Create', key);
    if (!view(key) || !user.canEditField(resource, key)) return false;
    if (moving.value) return key === 'parentId' || key === 'sortOrder';
    return !(key === 'code' && original.value.autoCode) && !['supplier', 'archiveId', 'accountId', 'category', 'parentId', 'sortOrder'].includes(key);
  }
  const editable = computed(() => permitted.value && (shown.value.some(writable) || (!moving.value && extra.writable.value)));
  const defaults = ref<Partial<PaymentRow>>({});
  const changes = computed(() => patch(resource, original.value, draft.value, writable));
  const tracked = computed(() => ({ ...draft.value, extensions: moving.value ? undefined : extra.patch.value }));
  const dirty = computed(
    () =>
      editable.value &&
      (moving.value
        ? original.value.parentId !== draft.value.parentId || original.value.sortOrder !== draft.value.sortOrder
        : extra.dirty.value ||
          (creating.value ? shown.value.some((key) => draft.value[key] !== defaults.value[key]) : Object.keys(changes.value).length > 0))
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
        accounts.value = data.filter((a) => a.archiveId === row.id && a.payee && a.bankAccount && a.externalSync !== 1);
    } catch (error) {
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (ticket === sourceSequence) reading.value = false;
    }
  }
  function pickAccount(id: unknown) {
    const row = accounts.value.find((a) => a.id === id);
    if (!row || !writable('accountId') || !available(kind.value)) return;
    Object.assign(draft.value, { accountId: row.id, accountVersion: row.version, payee: row.payee, bankAccount: row.bankAccount });
  }
  let epoch = 0;
  function close() {
    ++epoch;
    ++sourceSequence;
    open.value = false;
    loading.value = false;
    reading.value = false;
    accounts.value = [];
    categories.value = [];
    original.value = {};
    draft.value = {};
    blocked.value = '';
  }
  async function requestClose() {
    return !open.value || (await panel.value?.requestClose()) === true;
  }
  async function showModal(row?: PaymentRow, move = false) {
    if (!can('query') || saving.value || (!row && !can('add')) || (move && !can('move')) || !(await requestClose())) return;
    if (!row) {
      const missing = page.required.filter((key) => !user.canEditField(resource + 'Create', key));
      if (missing.length) {
        message.warning('缺少新增填写权：' + missing.map((key) => labels[key]).join('、'));
        return;
      }
      if (resource === 'partnerAccountChange' && (partners.value.every((p) => p.disabled) || !user.hasPermission('support:file:upload'))) {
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
      original.value = existing ?? {};
      draft.value = row
        ? { ...existing }
        : resource === 'basicPurpose'
        ? { enabled: true, includeCurrent: false }
        : resource === 'basicPayMethod'
        ? { category: true, sortOrder: 0 }
        : { supplier: available('supplier') };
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
    if (!editable.value || loading.value || saving.value || reading.value || blocked.value || uploading.value) return;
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
      if (!creating.value && !dirty.value) {
        message.info('没有需要保存的修改');
        return;
      }
      if (moving.value) {
        if (!id || version == null || !can('move')) return;
        await basicPayMethodApi.move({ id, version, parentId: draft.value.parentId ?? null, sortOrder: draft.value.sortOrder });
      } else {
        const body = extra.attach(changes.value);
        const config = extra.design.actionConfig();
        if (id && version != null) await page.api.update({ ...body, id, version }, config);
        else if (!id) await page.api.create(body, config);
        else throw new Error('缺少记录版本，请刷新');
      }
      if (ticket !== epoch || !isCurrentSession(session)) return;
      message.success('保存成功');
      close();
      emit('reloadList');
    } catch (error) {
      if (!isCurrentSession(session) || ticket !== epoch || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请关闭并刷新核对后再操作';
      else if ([30038, 30002, 30005].includes(code)) blocked.value = '数据或权限已变化，请重新打开';
    } finally {
      saving.value = false;
    }
  }
  defineExpose({ open, saving, showModal, requestClose });
</script>
