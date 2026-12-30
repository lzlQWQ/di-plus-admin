<template>
  <RecordPanel
    :dialog-width="fields.length < 5 ? 650 : 960"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="currencyBusy || uploading || readOnly || blocked || unavailable ? undefined : save"
    :title="panelTitle"
    :navigation="loading || original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="saving || uploading || currencyBusy"
    @close="close"
  >
    <template #sections>
      <ArchiveTabBar v-if="open && !loading && !unavailable && tabs.length > 1" v-model="tab" :tabs="tabs" />
    </template>
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <a-form v-if="open && !loading && !unavailable" class="basic-form" ref="formRef" :model="draft" layout="vertical"
        :disabled="saving || readOnly" :inert="saving || undefined">
        <div class="basic-grid delivery-grid">
          <a-form-item
            v-for="field in visibleFields"
            v-show="field.group === tab"
            :key="field.key"
            :label="field.title"
            :name="field.key"
            :data-change-field="field.key"
            :class="{ wide: (field.max ?? 0) >= 320 || field.kind === 'file' }"
            :help="(resource === 'basicFreight' || resource === 'basicTrade') && !readOnly && !writable(field.key) ? '【无修改权限】' : undefined"
            :rules="
              writable(field.key) && (field.required || (field.key === 'code' && original.id))
                ? [{ required: true, whitespace: !field.source, message: '请填写' + field.title }]
                : []
            "
          >
            <ProductPhoto
              v-if="field.kind === 'file'"
              :key="original.id || 'new'"
              :file="draft.seal"
              :editable="writable('sealFileId') && !saving"
              :width="104"
              @change="setSeal"
              @pending="uploading = $event"
            />
            <a-input v-else-if="field.key === 'supplierId' && supplierId" disabled :value="supplierLabel || original.supplierName || '当前供应商'" />
            <CategoryTreeSelect
              v-else-if="resource === 'basicTrade' && field.key === 'parentId' && writable('parentId')"
              trade
              :value="draft.parentId"
              :exclude-id="original.id"
              :historical-label="draft.parentId === original.parentId ? original.parentName ?? undefined : undefined"
              :disabled="saving"
              @update:value="set('parentId', $event)"
            />
            <template v-else-if="field.source">
              <CommonSelect
                v-if="writable(field.key)"
                :type="field.source"
                :value="text(field.key)"
                :historical-label="field.label && draft[field.key] === original[field.key] ? text(field.label) : undefined"
                :exclude-values="field.key === 'parentId' && original.id ? [original.id] : []"
                :disabled="saving"
                :placeholder="'选择' + field.title"
                @update:value="set(field.key, $event)"
              />
              <a-input v-else disabled :value="(field.label && text(field.label)) || '—'" />
            </template>
            <ArchiveText
              v-else-if="field.linkedId"
              :kind="field.linkedId === 'voucherSubjectId' ? 'subject' : 'covenant'"
              link-mode
              :reference-active="field.group === tab && view(field.key) && mayReadSources"
              :linked-id="draft[field.linkedId]"
              :context="draft"
              :value="text(field.key)"
              :disabled="!writable(field.key) || saving"
              :maxlength="field.max || 128"
              :placeholder="field.title"
              @link="(id, label) => linkArchive(field, id, label)"
              @unlink="linkArchive(field, null, text(field.key))"
              @update:value="linkArchive(field, null, $event)"
            />
            <a-auto-complete
              v-else-if="dictKeys[field.key]"
              :value="text(field.key)"
              :disabled="!writable(field.key)"
              :options="dictOptions(field.key)"
              @update:value="set(field.key, $event)"
            >
              <a-input allow-clear placeholder="选择常用项或填写历史名称" />
            </a-auto-complete>
            <a-switch
              v-else-if="field.kind === 'bool'"
              :checked="!!draft[field.key]"
              :disabled="!writable(field.key)"
              checked-children="是"
              un-checked-children="否"
              @update:checked="set(field.key, $event)"
            />
            <a-date-picker
              v-else-if="field.kind === 'date'"
              value-format="YYYY-MM-DD"
              :value="text(field.key)"
              :disabled="!writable(field.key)"
              @update:value="set(field.key, $event)"
            />
            <a-select
              v-else-if="field.kind === 'tradeKind'"
              :options="tradeKinds"
              :value="text(field.key)"
              :disabled="!writable(field.key)"
              @update:value="set(field.key, $event)"
            />
            <a-input-number
              v-else-if="field.kind === 'price'"
              string-mode
              :value="decimalControlValue(text(field.key))"
              :formatter="decimalInput"
              :min="0"
              :precision="4"
              :disabled="!writable(field.key)"
              @update:value="set(field.key, $event)"
            />
            <a-input-number
              v-else-if="field.kind === 'int'"
              :value="draft[field.key] as number"
              :min="field.key === 'minQty' || field.key === 'maxQty' ? 1 : 0"
              :max="2147483647"
              :precision="0"
              :disabled="!writable(field.key)"
              @update:value="set(field.key, $event)"
            />
            <a-input-number
              v-else-if="field.kind === 'tax' || field.kind === 'rate'"
              string-mode
              :value="decimalControlValue(text(field.key))"
              :formatter="decimalInput"
              :min="field.key === 'creditLimit' || field.kind === 'tax' ? 0 : '0.0000000001'"
              :max="field.kind === 'tax' ? 100 : undefined"
              :disabled="!writable(field.key)"
              @update:value="set(field.key, $event)"
            />
            <a-select
              v-else-if="field.key === 'covenantType'"
              :value="text(field.key) || undefined"
              placeholder="请选择适用单据"
              :options="covenantTypes"
              :disabled="!writable(field.key)"
              @update:value="set(field.key, $event)"
            />
            <a-textarea
              v-else-if="field.key === 'remark' || field.max === 8000"
              :value="text(field.key)"
              :show-count="field.max === 8000 && writable(field.key)"
              :auto-size="{ minRows: field.max === 8000 ? 7 : 2, maxRows: field.max === 8000 ? 15 : 4 }"
              :maxlength="field.max"
              :disabled="!writable(field.key)"
              @update:value="set(field.key, $event)"
            />
            <a-input
              v-else
              :value="text(field.key)"
              :disabled="!writable(field.key)"
              :maxlength="field.max"
              allow-clear
              :placeholder="field.key === 'code' && !original.id ? '留空自动生成，也可输入历史编码' : undefined"
              @update:value="set(field.key, $event)"
            />
            <ReferenceValues
              v-if="field.group === tab && field.source && (!writable(field.key) || (field.key === 'supplierId' && supplierId))
                && mayReadSources && canReadDeliverySource(user, field)"
              :source="deliverySource(field) ?? ''"
              :label="field.title"
              :id="field.key === 'supplierId' && supplierId ? supplierId : deliveryId(field, draft)"
              :enabled="view(field.key)"
              inline
            />
          </a-form-item>
        </div>
      </a-form>
      <InlineFields :unsaved="dirty" v-if="open && !loading && !unavailable" :disabled="saving || readOnly" />
      <template v-if="open && !loading && !unavailable">
        <ArchiveSummary v-if="(!tabs.length || tab === tabs[0]) && original.id && audit.length" :fields="audit" />
      </template>
    </a-spin>
    <a-modal
      v-if="replacement && open && !unavailable"
      open
      title="同步币种档案"
      ok-text="确认替换"
      cancel-text="保留原值"
      @ok="applyReplacement"
      @cancel="replacement = undefined"
    >
      {{ replacement.labels.join('、') }}已有值，是否按所选币种更新？
      <div v-if="replacement.rate && writable('exchangeRate') && user.canViewField('basicCurrency', 'exchangeRate')">
        汇率 {{ draft.exchangeRate }} → {{ replacement.rate }}
      </div>
      <div v-if="replacement.money && allowStandard">本位币 {{ draft.standardMoney }} → {{ replacement.money }}</div>
      <ReferenceValues
        source="basicCurrency" label="所选币种" :id="draft.currencyId"
        :enabled="mayReadSources && writable('currencyId')" inline
      />
      <ReferenceValues
        v-if="replacement.standardId" source="basicCurrency" label="所属本位币" :id="replacement.standardId"
        :enabled="mayReadSources && allowStandard" inline
      />
    </a-modal>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving || uploading || currencyBusy" @click="closePanel()">{{ readOnly || unavailable || (original.id && !dirty) ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!readOnly && !unavailable" type="primary" :loading="saving" :disabled="currencyBusy || uploading || loading || !!blocked || (!!original.id && !dirty)" data-design-button="保存" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { modules } from '/@/components/business/design/modules';
  import { canReadDeliverySource, deliveryId, deliverySource } from './reference';
  import ArchiveText from '/@/components/business/archive-text.vue';
  import { decimalControlValue, decimalInput } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { canReadStandardMoney, canSelectArchive, currencySnapshots } from './linked-archive';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { PARTNER_SUPPLIER_DICT_CODE as supplierDict } from '/@/constants/business/partner/supplier/supplier-const';
  import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import { computed, shallowRef, watch } from 'vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { ref } from 'vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  import { tradeKinds, covenantTypes, deliveryArchives, type DeliveryResource, type DeliveryField } from './fields';
  const props = defineProps<{ navigation?: RecordNavigation; resource: DeliveryResource; supplierId?: Id; supplierLabel?: string }>();
  const fields: DeliveryField[] = deliveryArchives[props.resource].fields;
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const {
    panel,
    requestClose,
    changeLabels,
    trackedDraft,
    blocked,
    unavailable,
    formRef,
    tab,
    tabs,
    open,
    saving,
    loading,
    panelTitle,
    dirty,
    readOnly,
    details,
    draft,
    original,
    writable,
    view,
    save,
    showModal,
    close,
  } = useCatalogEditor(props.resource, fields, (id) => emit('reloadList', id));

  const user = useUserStore();
  const mayReadSources = computed(() => user.permissionsReady && user.hasPermission(modules[props.resource].permission + ':query'));
  function linkArchive(field: DeliveryField, id: Id | null, label?: string | null) {
    if (!field.linkedId || !writable(field.key) || saving.value) return;
    if (id && !canSelectArchive(user, field.linkedId)) return;
    draft.value[field.linkedId] = id;
    Object.assign(draft.value, { [field.key]: label ?? null });
  }
  const visibleFields = computed(() => fields.filter((field) => view(field.key) &&
    (!field.linkedId || !draft.value[field.linkedId] || canSelectArchive(user, field.linkedId))));
  function text(key: DeliveryField['key']) {
    const value = draft.value[key];
    return value == null ? undefined : String(value);
  }
  const dictKeys: Partial<Record<DeliveryField['key'], string>> = {
    deliveryType: supplierDict.DELIVERY_TYPE,
    payType: supplierDict.PAY_TYPE,
    invoiceType: supplierDict.INVOICE_TYPE,
  };
  function dictOptions(key: DeliveryField['key']) {
    return useDictStore()
      .getDictData(dictKeys[key])
      .filter((item: { disabledFlag?: boolean; dictDisabledFlag?: boolean }) => !item.disabledFlag && !item.dictDisabledFlag)
      .map((item: { dataLabel: string }) => ({ value: item.dataLabel }));
  }
  let rateSequence = 0;
  const readingCurrency = ref(false);
  const replacement = shallowRef<{
    labels: string[];
    rate?: string | null;
    money?: string | null;
    standardId?: Id | null;
    apply: () => void;
  }>();
  const currencyBusy = computed(() => readingCurrency.value || !!replacement.value);
  const allowStandard = computed(() => writable('standardMoney') && canReadStandardMoney(user));
  watch([open, draft, () => writable('currencyId'), () => writable('exchangeRate'), allowStandard], () => {
    ++rateSequence;
    replacement.value = undefined;
    readingCurrency.value = false;
  }, { flush: 'sync' });
  function applyReplacement() {
    replacement.value?.apply();
    replacement.value = undefined;
  }
  // 只响应主动选择，空值直接填入。有值时确认替换，切换记录或手工改值后丢弃迟到响应。
  async function set(key: DeliveryField['key'], value: unknown) {
    if (!writable(key) || saving.value) return;
    const current = draft.value;
    Object.assign(current, { [key]: value });
    if (key !== 'currencyId' || props.resource !== 'partnerSupplierAddress') return;
    const seq = ++rateSequence;
    replacement.value = undefined;
    readingCurrency.value = false;
    if (!current.currencyId || !(writable('exchangeRate') || allowStandard.value)) return;
    const session = captureSession();
    const before = { exchangeRate: current.exchangeRate, standardMoney: current.standardMoney };
    readingCurrency.value = true;
    try {
      const { data } = await basicCurrencyApi.queryDetail(current.currencyId);
      const valid = () => seq === rateSequence && current === draft.value && current.currencyId === data.id &&
        isCurrentSession(session) && open.value && writable('currencyId') && !saving.value;
      if (!valid()) return;
      const { empty, occupied, labels } = currencySnapshots(data, before, {
        exchangeRate: writable('exchangeRate') && current.exchangeRate === before.exchangeRate,
        standardMoney: allowStandard.value && current.standardMoney === before.standardMoney,
      });
      Object.assign(current, empty);
      if (!labels.length) return;
      replacement.value = {
        labels,
        rate: occupied.exchangeRate,
        money: occupied.standardMoney,
        standardId: occupied.standardMoney && data.baseFlag === false ? data.standardId : undefined,
        apply: () => {
          if (valid()) Object.assign(current, occupied);
        },
      };
    } catch (error) {
      if (seq === rateSequence && isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (seq === rateSequence) readingCurrency.value = false;
    }
  }
  const audit = computed(() =>
    details.value.filter(({ key }) =>
      ['createByName', 'createBy', 'createTime', 'updateByName', 'updateBy', 'updateTime', 'disabledFlag'].includes(key)
    )
  );
  const uploading = ref(false);
  function setSeal(file?: UploadPreviewFile) {
    if (!writable('sealFileId')) return;
    draft.value.seal = file;
    draft.value.sealFileId = file?.id ?? null;
  }
  defineExpose({ showModal, open, dirty, saving, requestClose });
</script>

<style scoped>
  .delivery-grid {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  }
  .wide {
    grid-column: 1 / -1;
  }
</style>
