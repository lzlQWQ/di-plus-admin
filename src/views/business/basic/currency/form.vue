<template>
  <RecordPanel
    :dialog-width="820"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="readOnly || blocked ? undefined : save"
    :title="panelTitle"
    :navigation="loading || (original.id && original.id === navigation?.recordKey) ? navigation : undefined"
    :dirty="dirty"
    :busy="saving"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <a-form v-if="open && !loading && !unavailable" class="basic-form" ref="formRef" :model="draft" layout="vertical" :disabled="saving || readOnly">
        <a-card
          size="small"
          :bordered="false"
          title="币种信息"
          v-if="view('code') || view('name') || view('symbol') || view('baseFlag') || view('defaultFlag') || view('standardId')"
        >
          <div class="basic-grid">
            <a-form-item
              v-if="view('code')"
              label="币种编码"
              name="code"
              data-change-field="code"
              :rules="writable('code') ? [{ required: true, whitespace: true, message: '请填写币种编码' }] : []"
            >
              <a-input v-model:value="draft.code" :disabled="saving || !writable('code')" :maxlength="48" allow-clear />
            </a-form-item>
            <a-form-item
              v-if="view('name')"
              label="币种名称"
              name="name"
              data-change-field="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写币种名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="saving || !writable('name')" :maxlength="80" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('symbol')" label="符号" name="symbol" data-change-field="symbol">
              <a-input v-model:value="draft.symbol" :disabled="saving || !writable('symbol')" :maxlength="16" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('baseFlag')" label="本位币" name="baseFlag" data-change-field="baseFlag">
              <a-checkbox
                v-model:checked="draft.baseFlag"
                @change="draft.baseFlag && writable('standardId') && (draft.standardId = undefined)"
                :disabled="saving || !writable('baseFlag')"
                >设为本位币</a-checkbox
              >
            </a-form-item>
            <a-form-item v-if="view('defaultFlag')" label="默认币种" name="defaultFlag" data-change-field="defaultFlag">
              <a-checkbox v-model:checked="draft.defaultFlag" :disabled="saving || !writable('defaultFlag')">新建往来单位时优先使用</a-checkbox>
              <div v-if="draft.defaultFlag && !original.defaultFlag" class="ant-form-item-extra">保存将替换原默认币种，已有档案不变</div>
            </a-form-item>
            <a-form-item
              v-if="view('standardId') && view('baseFlag') && view('name') && view('code') && !draft.baseFlag"
              label="汇率所属本位币"
              name="standardId"
              data-change-field="standardId"
            >
              <a-select
                v-model:value="draft.standardId"
                show-search
                option-filter-prop="label"
                :options="standards"
                allow-clear
                placeholder="独立档案（兼容旧数据）"
                :disabled="saving || !writable('standardId')"
                @dropdown-visible-change="standardHint.dropdown"
              >
                <template #option="{ label, value }">{{ label }}<ReferenceLabel :detail="standardHint.text(value)" /></template>
              </a-select>
              <ReferenceLabel :detail="standardHint.selection()" />
            </a-form-item>
          </div>
        </a-card>
        <a-card
          size="small"
          :bordered="false"
          title="汇率与生效期间"
          v-if="
            view('exchangeRate') ||
            view('exchangeRateType') ||
            view('inExchangeRate') ||
            view('outExchangeRate') ||
            view('beginDate') ||
            view('endDate')
          "
        >
          <p class="period-hint">生效日和截止日均包含当天。日期留空表示该端不限，同一编码的生效期间不能重叠。</p>
          <div class="basic-grid">
            <a-form-item
              v-if="view('exchangeRate')"
              label="汇率"
              name="exchangeRate"
              data-change-field="exchangeRate"
              :rules="writable('exchangeRate') ? [{ required: true, whitespace: true, message: '请填写汇率' }, { validator: validateRate }] : []"
            >
              <DecimalNumber v-model:value="draft.exchangeRate" :disabled="saving || !writable('exchangeRate')" :controls="false" />
            </a-form-item>
            <a-form-item v-if="view('exchangeRateType')" label="汇率类型" name="exchangeRateType" data-change-field="exchangeRateType">
              <a-input v-model:value="draft.exchangeRateType" :disabled="saving || !writable('exchangeRateType')" :maxlength="60" allow-clear />
            </a-form-item>
            <a-form-item
              v-if="view('inExchangeRate')"
              label="买入汇率"
              name="inExchangeRate"
              data-change-field="inExchangeRate"
              :rules="writable('inExchangeRate') ? [{ validator: validateRate }] : []"
            >
              <DecimalNumber v-model:value="draft.inExchangeRate" :disabled="saving || !writable('inExchangeRate')" :controls="false" />
            </a-form-item>
            <a-form-item
              v-if="view('outExchangeRate')"
              label="卖出汇率"
              name="outExchangeRate"
              data-change-field="outExchangeRate"
              :rules="writable('outExchangeRate') ? [{ validator: validateRate }] : []"
            >
              <DecimalNumber v-model:value="draft.outExchangeRate" :disabled="saving || !writable('outExchangeRate')" :controls="false" />
            </a-form-item>
            <a-form-item v-if="view('beginDate')" label="生效日期" name="beginDate" data-change-field="beginDate">
              <a-date-picker
                v-model:value="draft.beginDate"
                :disabled="saving || !writable('beginDate')"
                value-format="YYYY-MM-DD"
                placeholder="不限"
              />
            </a-form-item>
            <a-form-item
              v-if="view('endDate')"
              label="截止日期"
              name="endDate"
              data-change-field="endDate"
              :rules="[{ validator: validatePeriod }]"
              :dependencies="['beginDate']"
            >
              <a-date-picker v-model:value="draft.endDate" :disabled="saving || !writable('endDate')" value-format="YYYY-MM-DD" placeholder="不限" />
            </a-form-item>
          </div>
        </a-card>
      </a-form>
      <InlineFields :unsaved="dirty" v-if="open && !loading && !unavailable" :disabled="saving || readOnly" />
      <template v-if="open && !loading && !unavailable">
        <ArchiveSummary v-if="original.id && audit.length" :fields="audit" />
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!readOnly && !unavailable"
          v-privilege="original.id ? 'basic:currency:update' : 'basic:currency:add'"
          type="primary"
          :loading="saving"
          :disabled="loading || !!blocked"
          data-design-button="保存" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useArchiveOptions } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import type { SelectOption } from '/@/types/select-option';
  import { computed } from 'vue';
  import { displayDecimal } from '/@/lib/decimal';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  const props = defineProps<{ navigation?: RecordNavigation; standards: SelectOption[] }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const {
    panel,
    requestClose,
    changeLabels,
    trackedDraft,
    blocked,
    unavailable,
    formRef,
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
  } = useCatalogEditor(
    'basicCurrency',
    [
      { key: 'code', title: '币种编码', required: true },
      { key: 'name', title: '币种名称', required: true },
      { key: 'symbol', title: '符号' },
      { key: 'defaultFlag', title: '默认币种' },
      { key: 'standardId', title: '汇率所属本位币' },
      { key: 'baseFlag', title: '本位币' },
      { key: 'exchangeRate', title: '汇率', required: true },
      { key: 'exchangeRateType', title: '汇率类型' },
      { key: 'inExchangeRate', title: '买入汇率' },
      { key: 'outExchangeRate', title: '卖出汇率' },
      { key: 'beginDate', title: '生效日期' },
      { key: 'endDate', title: '截止日期' },
    ],
    (id) => emit('reloadList', id)
  );

  const audit = computed(() =>
    details.value.filter(({ key }) =>
      ['createByName', 'createBy', 'createTime', 'updateByName', 'updateBy', 'updateTime', 'disabledFlag'].includes(key)
    )
  );
  async function validateRate(_rule: unknown, value: string | null | undefined) {
    if (value == null || value === '') return;
    // 输入过程中不截断有效数字，提交时才检查数据库允许的整数和小数位。
    const text = displayDecimal(value);
    if (!/^\d{1,14}(\.\d{1,10})?$/.test(text) || !/[1-9]/.test(text)) throw new Error('汇率须大于零，整数最多 14 位、小数最多 10 位');
  }
  async function validatePeriod() {
    if (draft.value.beginDate && draft.value.endDate && draft.value.beginDate > draft.value.endDate) throw new Error('截止日期不能早于生效日期');
  }
  defineExpose({ showModal, open, dirty, saving, requestClose });

  const standardHint = useArchiveOptions({
    source: 'basicCurrency', label: '本位币', slot: 'standard', view: 'detail',
    enabled: () => open.value && !loading.value && !unavailable.value && !draft.value.baseFlag &&
      view('standardId') && view('baseFlag') && view('code') && view('name'),
    selected: () => draft.value.standardId,
    options: () => props.standards.map(({ value }) => typeof value === 'string' ? value : undefined),
  });
</script>
