<template>
  <RecordPanel
    :dialog-width="860"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="busy || readOnly || blocked ? undefined : save"
    :title="panelTitle"
    :navigation="loading || original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="busy"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <a-form v-if="open && !loading && !unavailable" ref="formRef" :model="draft" layout="vertical" :disabled="busy" class="material-form">
        <a-alert
          type="info"
          show-icon
          message="固定换算填写等量关系，例如 1 打 = 12 件。按克重换算支持公斤或磅与米、码互转，公斤与平方米互转，斤与条、厘米互转。按克重时无需填固定数量。" />
        <a-space v-if="canUsePreset" wrap>
          <span>填入常用换算</span>
          <a-button v-for="preset in presets" :key="preset.label" :disabled="busy" @click="applyPreset(preset)">{{ preset.label }}</a-button>
        </a-space>
        <a-card
          v-if="
            view('name') ||
            view('purchaseUnitId') ||
            view('processUnitId') ||
            view('byWeight') ||
            view('purchaseQty') ||
            view('processQty') ||
            view('remark')
          "
          size="small"
          title="单位关系"
          ><a-row :gutter="20">
            <a-col v-if="view('name')" :xs="24" :md="12"
              ><a-form-item name="name" label="换算名称" :rules="writable('name') ? [{ required: true, message: '请填写换算名称' }] : []"
                ><a-input v-model:value="draft.name" :disabled="!writable('name') || busy" :maxlength="100" allow-clear />
                <div v-if="!readOnly && !writable('name') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('purchaseUnitId')" :xs="24" :md="12"
              ><a-form-item
                name="purchaseUnitId"
                label="采购单位"
                :rules="writable('purchaseUnitId') ? [{ required: true, message: '请填写采购单位' }] : []"
                ><DictSelect
                  :value="draft.purchaseUnitId ?? undefined"
                  @update:value="draft.purchaseUnitId = $event"
                  :disabled="!writable('purchaseUnitId') || busy"
                  use-id
                  mode="default"
                  width="100%"
                  :dict-code="MATERIAL_UNIT"
                />
                <div v-if="!readOnly && !writable('purchaseUnitId') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('processUnitId')" :xs="24" :md="12"
              ><a-form-item
                name="processUnitId"
                label="工艺单位"
                :rules="writable('processUnitId') ? [{ required: true, message: '请填写工艺单位' }] : []"
                ><DictSelect
                  :value="draft.processUnitId ?? undefined"
                  @update:value="draft.processUnitId = $event"
                  :disabled="!writable('processUnitId') || busy"
                  use-id
                  mode="default"
                  width="100%"
                  :dict-code="MATERIAL_UNIT"
                />
                <div v-if="!readOnly && !writable('processUnitId') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('byWeight')" :xs="24" :md="12"
              ><a-form-item name="byWeight" label="按克重幅宽换算"
                ><a-switch :checked="draft.byWeight ?? false" @update:checked="switchFormula(!!$event)" :disabled="!writable('byWeight') || busy" />
                <div v-if="!readOnly && !writable('byWeight') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('purchaseQty') && !draft.byWeight" :xs="24" :md="12"
              ><a-form-item name="purchaseQty" label="采购数量"
                ><DecimalNumber
                  v-model:value="draft.purchaseQty"
                  :disabled="!writable('purchaseQty') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('purchaseQty') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('processQty') && !draft.byWeight" :xs="24" :md="12"
              ><a-form-item name="processQty" label="工艺数量"
                ><DecimalNumber
                  v-model:value="draft.processQty"
                  :disabled="!writable('processQty') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('processQty') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('remark')" :xs="24" :md="24"
              ><a-form-item name="remark" label="备注"
                ><a-textarea v-model:value="draft.remark" :disabled="!writable('remark') || busy" :maxlength="1000" :rows="3" show-count />
                <div v-if="!readOnly && !writable('remark') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
          </a-row></a-card
        >
        <a-card
          v-if="
            original.id &&
            original.disabledFlag === false &&
            view('purchaseUnitId') &&
            view('processUnitId') &&
            view('byWeight') &&
            view('purchaseQty') &&
            view('processQty')
          "
          size="small"
          title="双向试算"
        >
          <a-alert v-if="dirty" message="请保存修改后再试算" type="warning" />
          <a-space wrap v-else>
            <a-button title="点击切换换算方向" @click="reverse = !reverse">
              <DictLabel use-id :dict-code="MATERIAL_UNIT" :data-value="(reverse ? draft.processUnitId : draft.purchaseUnitId) ?? undefined" /> →
              <DictLabel use-id :dict-code="MATERIAL_UNIT" :data-value="(reverse ? draft.purchaseUnitId : draft.processUnitId) ?? undefined" />
            </a-button>
            <a-input-number :formatter="decimalInput" v-model:value="quantity" :string-mode="true" :min="0" placeholder="数量" aria-label="数量" />
            <template v-if="draft.byWeight">
              <a-input-number :formatter="decimalInput" v-model:value="gramWeight" :string-mode="true" :min="0" placeholder="克重 g/㎡" />
              <a-input-number v-if="needsWidth" :formatter="decimalInput" v-model:value="fabricWidth" :string-mode="true" :min="0" placeholder="幅宽 cm" />
            </template>
            <a-button :loading="calculating" :disabled="!quantity" @click="calculate">试算</a-button>
            <strong v-if="result !== undefined"
              >{{ displayDecimal(result) }}
              <DictLabel use-id :dict-code="MATERIAL_UNIT" :data-value="(reverse ? draft.purchaseUnitId : draft.processUnitId) ?? undefined"
            /></strong>
          </a-space> </a-card
      ></a-form>
      <InlineFields :unsaved="dirty" v-if="open && !loading && !unavailable" :disabled="saving || readOnly" />
      <ArchiveSummary v-if="open && !loading && original.id" :key="original.id" :fields="auditSummary" />
      <a-card v-if="canHistory" size="small" title="换算变更历史">
        <template #extra>
          <a-button type="link" :loading="readingHistory" @click="readHistory">{{ history ? '刷新' : '查看最近记录' }}</a-button>
        </template>
        <a-empty v-if="history && !history.length" description="暂无变更记录" />
        <a-timeline v-else-if="history">
          <a-timeline-item v-for="(row, index) in history" :key="index">{{ row.occurTime }} · {{ row.operation }}</a-timeline-item>
        </a-timeline>
      </a-card>
    </a-spin>
    <ConversionChange
      v-if="open && !busy && !loading && writable('byWeight') && writable('purchaseQty') && writable('processQty')"
      :key="canUsePreset ? 'preset' : 'formula'"
      ref="replacement"
      :current="draft"
      @apply="applyChange"
    />
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="busy" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!readOnly"
          v-privilege="original.id ? 'material:conversion:update' : 'material:conversion:add'"
          type="primary"
          :loading="saving"
          :disabled="busy || loading || !!blocked"
          data-design-button="保存" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import { fields } from '/@/constants/business/material/conversion/conversion-const';
  import { computed, ref, watch } from 'vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message } from 'ant-design-vue';
  import { presets } from '/@/constants/business/material/conversion/conversion-const';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { materialConversionApi } from '/@/api/business/material/conversion/conversion-api';
  import type { MaterialConversionInput } from '/@/api/business/material/conversion/conversion-model';
  import ConversionChange from './components/conversion-change.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  defineProps<{ navigation?: RecordNavigation }>();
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
  } = useCatalogEditor('materialConversion', fields, (id) => emit('reloadList', id));
  const busy = saving;
  const user = useUserStore();
  const history = ref<{ occurTime: string; operation: string }[]>();
  const readingHistory = ref(false);
  const canHistory = computed(() => open.value && !loading.value && !!original.value.id && view('disabledFlag') &&
    user.hasPermission('material:conversion:query') && user.hasPermission('material:conversion:history'));
  let historyRequest = 0;
  watch([original, canHistory], ([row, allowed], [previous]) => {
    const refresh = allowed && row.id && row.id === previous.id && (history.value || readingHistory.value);
    historyRequest++;
    history.value = undefined;
    readingHistory.value = false;
    if (refresh) void readHistory();
  }, { flush: 'sync' });
  async function readHistory() {
    if (!canHistory.value || readingHistory.value || !original.value.id) return;
    const request = ++historyRequest;
    const session = captureSession();
    readingHistory.value = true;
    try {
      const { data } = await materialConversionApi.history(original.value.id);
      if (request === historyRequest && canHistory.value && isCurrentSession(session)) history.value = data;
    } catch (error) {
      if (request === historyRequest && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      if (request === historyRequest) readingHistory.value = false;
    }
  }
  const auditSummary = computed(() =>
    details.value.filter((field) => ['disabledFlag', 'createByName', 'createBy', 'createTime', 'updateByName', 'updateBy', 'updateTime'].includes(field.key))
  );

  function switchFormula(weight: boolean) {
    if (!writable('byWeight') || busy.value) return;
    const hasQuantity = draft.value.purchaseQty != null || draft.value.processQty != null;
    if (weight && (!writable('purchaseQty') || !writable('processQty')) && (original.value.id || hasQuantity)) {
      message.warning('切换公式需要两端数量的修改权限');
      return;
    }
    if (weight && hasQuantity) {
      replacement.value?.propose({ byWeight: true, purchaseQty: undefined, processQty: undefined });
      return;
    }
    draft.value.byWeight = weight;
  }
  const dict = useDictStore();
  const replacement = ref<InstanceType<typeof ConversionChange>>();
  function applyChange(change: MaterialConversionInput) {
    if (!open.value || loading.value || busy.value || !writable('byWeight')) return;
    if ((Object.keys(change) as (keyof MaterialConversionInput)[]).some((key) => !writable(key))) return;
    const active = dict.getDictData(MATERIAL_UNIT).filter((unit) => !unit.disabledFlag && !unit.dictDisabledFlag);
    if ([change.purchaseUnitId, change.processUnitId].some((id) => id && !active.some((unit) => unit.id === id))) {
      return message.warning('计量单位已失效或停用，请重新选择');
    }
    Object.assign(draft.value, change);
  }
  const needsWidth = computed(() => {
    const endpoints = [original.value.purchaseUnitId, original.value.processUnitId];
    return !dict.getDictData(MATERIAL_UNIT).some((unit) =>
      endpoints.includes(unit.id) && ['平方米', '㎡', 'm²', 'm2', '厘米', 'cm'].includes(unit.dataLabel.trim().toLowerCase())
    );
  });
  const canUsePreset = computed(
    () =>
      !original.value.id &&
      writable('name') &&
      writable('purchaseUnitId') &&
      writable('processUnitId') &&
      writable('byWeight') &&
      writable('purchaseQty') &&
      writable('processQty')
  );
  function applyPreset(preset: (typeof presets)[number]) {
    if (!canUsePreset.value || busy.value) return;
    const unit = (label: string) => {
      const found = dict
        .getDictData(MATERIAL_UNIT)
        .filter(
          (option: { dataLabel: string; disabledFlag: boolean; dictDisabledFlag: boolean }) =>
            option.dataLabel === label && !option.disabledFlag && !option.dictDisabledFlag
        );
      return found.length === 1 ? found[0].id : undefined;
    };
    const purchaseUnitId = unit(preset.purchase);
    const processUnitId = unit(preset.process);
    if (!purchaseUnitId || !processUnitId) return message.warning('请先在计量单位字典中核对同名或停用选项');
    replacement.value?.propose({
      name: preset.label,
      purchaseUnitId,
      processUnitId,
      byWeight: !preset.factor,
      purchaseQty: preset.factor ? '1' : undefined,
      processQty: preset.factor,
    });
  }

  const quantity = ref('1'),
    gramWeight = ref<string>(),
    fabricWidth = ref<string>(),
    reverse = ref(false);
  const calculating = ref(false),
    result = ref<string>();
  let revision = 0;
  // 换算方向和试算参数只属于当前规则，切换记录时不能带到另一组单位。
  watch([() => original.value.id, open], ([id, visible], [previous]) => {
    // 新增转为已保存记录、或原记录重新读取时保留试算输入，计算结果按下方监听重新失效。
    if (id && !previous && visible) return;
    quantity.value = '1';
    reverse.value = false;
    gramWeight.value = undefined;
    fabricWidth.value = undefined;
  });
  watch(
    [original, quantity, gramWeight, fabricWidth, reverse, dirty],
    () => {
      revision++;
      result.value = undefined;
    },
    { flush: 'sync' }
  );
  async function calculate() {
    if (!original.value.id || dirty.value || calculating.value || !quantity.value) return;
    const session = captureSession();
    const seq = revision;
    calculating.value = true;
    try {
      const { data } = await materialConversionApi.calculate({
        id: original.value.id,
        quantity: quantity.value,
        reverse: reverse.value,
        ...(original.value.byWeight ? { gramWeight: gramWeight.value, fabricWidth: needsWidth.value ? fabricWidth.value : undefined } : {}),
      });
      if (isCurrentSession(session) && revision === seq) result.value = data;
    } catch (error) {
      if (isCurrentSession(session) && revision === seq) errorReporter.captureError(error);
    } finally {
      calculating.value = false;
    }
  }

  defineExpose({ showModal, open, dirty, saving: busy, requestClose });
</script>
<style scoped lang="less">
  .material-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    background: var(--ant-color-bg-layout, var(--di-muted));
    padding: 12px;
  }
  .denied {
    color: var(--di-danger);
  }
</style>
