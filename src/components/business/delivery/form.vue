<template>
  <RecordPanel
    :dialog-width="fields.length < 5 ? 650 : 960"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="readingCovenant || uploading || readOnly || blocked ? undefined : save"
    :title="panelTitle"
    :navigation="loading || original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="saving || uploading || readingCovenant"
    @close="close"
  >
    <template #sections>
      <ArchiveTabBar v-if="open && !loading && tabs.length > 1" v-model="tab" :tabs="tabs" />
    </template>
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <a-form v-if="open && !loading" class="basic-form" ref="formRef" :model="draft" layout="vertical" :disabled="saving || readOnly">
        <div class="basic-grid delivery-grid">
          <a-form-item
            v-for="field in visibleFields"
            v-show="field.group === tab"
            :key="field.key"
            :label="field.title"
            :name="field.key"
            :data-change-field="field.key"
            :class="{ wide: (field.key === 'covenantName' && canApplyCovenant) || (field.max ?? 0) >= 320 || field.kind === 'file' }"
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
            <div v-else-if="field.key === 'covenantName' && canApplyCovenant" class="covenant-choice">
              <a-input
                :value="text(field.key)"
                :maxlength="field.max"
                :disabled="readingCovenant"
                placeholder="填写历史名称或从档案带入"
                allow-clear
                @update:value="set(field.key, $event)"
              />
              <CommonSelect
                type="basicCovenant"
                v-model:value="covenantId"
                placeholder="从条款档案带入"
                :disabled="readingCovenant"
                @change="applyCovenant"
              />
            </div>
            <a-auto-complete
              v-else-if="dictKeys[field.key]"
              :value="text(field.key)"
              :disabled="!writable(field.key)"
              allow-clear
              :options="dictOptions(field.key)"
              placeholder="选择常用项或填写历史名称"
              @update:value="set(field.key, $event)"
            />
            <a-switch
              v-else-if="field.kind === 'bool'"
              :checked="!!draft[field.key]"
              :disabled="!writable(field.key)"
              checked-children="是"
              un-checked-children="否"
              @update:checked="set(field.key, $event)"
            />
            <a-input-number
              v-else-if="field.kind === 'int'"
              :value="draft[field.key] as number"
              :min="0"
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
            <ArchiveText v-else-if="field.key === 'voucherSubjectName'" kind="subject" :context="draft" :value="text(field.key)" :disabled="!writable(field.key)" :maxlength="field.max || 128" placeholder="凭证科目" @update:value="set(field.key,$event)" />
            <a-input
              v-else
              :value="text(field.key)"
              :disabled="!writable(field.key)"
              :maxlength="field.max"
              allow-clear
              :placeholder="field.key === 'code' && !original.id ? '留空自动生成，也可输入历史编码' : undefined"
              @update:value="set(field.key, $event)"
            />
          </a-form-item>
        </div>
      </a-form>
      <InlineFields :unsaved="dirty" v-if="open && !loading" :disabled="saving || readOnly" />
      <template v-if="open && !loading">
        <ArchiveSummary v-if="(!tabs.length || tab === tabs[0]) && original.id && audit.length" :fields="audit" />
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving || uploading || readingCovenant" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!readOnly" type="primary" :loading="saving" :disabled="readingCovenant || uploading || loading || !!blocked" data-design-button="保存" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveText from '/@/components/business/archive-text.vue';
  import { decimalControlValue, decimalInput } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { basicCovenantApi } from '/@/api/business/basic/covenant/covenant-api';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { PARTNER_SUPPLIER_DICT_CODE as supplierDict } from '/@/constants/business/partner/supplier/supplier-const';
  import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import { computed } from 'vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { ref } from 'vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  import { covenantTypes, deliveryArchives, type DeliveryResource, type DeliveryField } from './fields';
  const props = defineProps<{ navigation?: RecordNavigation; resource: DeliveryResource; supplierId?: Id; supplierLabel?: string }>();
  const fields: DeliveryField[] = deliveryArchives[props.resource].fields;
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const {
    panel,
    requestClose,
    changeLabels,
    trackedDraft,
    blocked,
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
  const covenantId = ref<Id>();
  const readingCovenant = ref(false);
  const canApplyCovenant = computed(
    () =>
      props.resource === 'partnerSupplierAddress' &&
      writable('covenantName') &&
      user.hasPermission('basic:covenant:query') &&
      user.canViewField('basicCovenant', 'name')
  );
  // 供应商地址仍保存约定名称，后续档案变更不覆盖历史文字。
  async function applyCovenant(value: Id | Id[] | undefined) {
    if (!value || Array.isArray(value) || readingCovenant.value || !canApplyCovenant.value) return;
    const current = draft.value;
    const session = captureSession();
    readingCovenant.value = true;
    try {
      const { data } = await basicCovenantApi.queryReference(value);
      if (current === draft.value && isCurrentSession(session) && canApplyCovenant.value && data.value === value) {
        current.covenantName = data.label;
      }
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      readingCovenant.value = false;
      covenantId.value = undefined;
    }
  }
  const visibleFields = computed(() => fields.filter((field) => view(field.key)));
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
  // 只在主动更换币种时带入汇率，切换记录或手工改值后忽略迟到的响应。
  let rateSequence = 0;
  async function set(key: DeliveryField['key'], value: unknown) {
    if (!writable(key)) return;
    const current = draft.value;
    Object.assign(current, { [key]: value });
    if (key === 'exchangeRate') rateSequence++;
    if (key !== 'currencyId' || !writable('exchangeRate')) return;
    const seq = ++rateSequence;
    current.exchangeRate = null;
    if (!current.currencyId) return;
    try {
      const { data } = await basicCurrencyApi.queryDetail(current.currencyId);
      if (seq === rateSequence && current === draft.value && current.currencyId === data.id && writable('exchangeRate'))
        current.exchangeRate = data.exchangeRate ?? null;
    } catch (error) {
      errorReporter.captureError(error);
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
  .covenant-choice {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
    gap: 8px;
  }
  .wide {
    grid-column: 1 / -1;
  }
</style>
