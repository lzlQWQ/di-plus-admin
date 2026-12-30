<template>
  <a-button v-if="permitted" :disabled="disabled" :loading="loading && !open" @click="show">换算数量</a-button>
  <a-modal
    v-model:open="open"
    title="按物料档案换算"
    :confirm-loading="loading"
    :ok-button-props="{ disabled: !sourceUnit || !amount || !target || disabled || !permitted }"
    ok-text="换算并带入数量"
    destroy-on-close
    @ok="apply"
    @cancel="reset"
  >
    <a-space direction="vertical" size="middle">
      <span>按当前物料和单据单位换算，带入草稿后请核对数量再保存。</span>
      <ReferenceValues
        v-if="open && context && item && canReadMaterial && item.id === context.materialId"
        :source="resource"
        :label="context.materialType === 'accessory' ? '辅料档案现值' : '面料档案现值'"
        :id="context.materialId"
        :enabled="permitted && canReadMaterial"
      />
      <a-space wrap>
        <DecimalNumber v-model:value="amount" :disabled="loading" :min="0" :precision="8" placeholder="原数量" />
        <DictSelect use-id mode="default" v-model:value="sourceUnit" :options="choices" :disabled="loading" width="110px" placeholder="原单位" />
        <span>→ {{ context?.unit }}</span>
      </a-space>
      <a-select v-if="modes.length" v-model:value="mode" allow-clear style="width: 250px" placeholder="按档案比例" :options="modes" :disabled="loading" />
    </a-space>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { materialConversionApi, type MeasureSource } from '/@/api/business/material/conversion/conversion-api';
  import { materialItemApi, materialAccessoryApi, type AuxiliaryMode } from '/@/api/business/material/item/item-api';
  import { auxiliaryModes } from './auxiliary-modes';
  import type { MaterialItemVO } from '/@/api/business/material/item/item-model';

  const props = defineProps<{
    stock?: MeasureSource;
    supply?: 'Inbound' | 'Issue';
    sourceId?: string;
    inboundMode?: string;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ apply: [quantity: string] }>();
  const user = useUserStore();
  const dict = useDictStore();
  const permitted = computed(() => user.hasPermission('material:conversion:query'));
  const item = ref<MaterialItemVO>();
  const context = ref<MeasureSource>();
  const resource = computed(() => context.value?.materialType === 'accessory' ? 'materialAccessory' : 'materialItem');
  const api = computed(() => context.value?.materialType === 'accessory' ? materialAccessoryApi : materialItemApi);
  const view = (field: string) => user.canViewField(resource.value, field);
  const canReadMaterial = computed(() => {
    const type = context.value?.materialType;
    return (type === 'fabric' || type === 'accessory') && view('purchaseUnitId') &&
      user.hasPermission(type === 'accessory' ? 'material:accessory:query' : 'material:item:query');
  });
  const sourceUnit = ref<string>();
  const open = ref(false);
  const loading = ref(false);
  const amount = ref('');
  const mode = ref<AuxiliaryMode>();
  const options = computed(() => {
    const data = item.value;
    if (!data || !view('purchaseUnitId')) return [];
    const ids = new Set([data.purchaseUnitId]);
    if (view('processUnitId')) ids.add(data.processUnitId);
    if (view('units')) data.units?.forEach((unit) => ids.add(unit.unitId));
    return dict.getDictData(MATERIAL_UNIT).filter((unit) => !unit.disabledFlag && !unit.dictDisabledFlag && ids.has(unit.id));
  });
  const target = computed(() => {
    // 同名单位不能任选一个。历史单据单位已不在当前档案中时禁止带入。
    const matches = options.value.filter((unit) => unit.dataLabel === context.value?.unit);
    return matches.length === 1 ? matches[0].id : undefined;
  });
  const choices = computed(() => options.value.filter((unit) => unit.id !== target.value));
  const modes = computed(() => {
    if (!view('units')) return [];
    const primary = item.value?.purchaseUnitId;
    const extra = primary === target.value ? sourceUnit.value : primary === sourceUnit.value ? target.value : undefined;
    if (!primary || !extra || !item.value?.units?.some((unit) => unit.unitId === extra)) return [];
    const label = (id: string) => options.value.find((unit) => unit.id === id)?.dataLabel.trim().toLowerCase() ?? '';
    return auxiliaryModes(label(primary), label(extra), view);
  });
  let sequence = 0;
  function reset() {
    sequence++;
    open.value = loading.value = false;
    mode.value = undefined;
    amount.value = '';
    item.value = context.value = sourceUnit.value = undefined;
  }
  watch([sourceUnit, modes], () => { mode.value = undefined; });
  watch(canReadMaterial, (visible) => {
    if (!visible && context.value) reset();
  }, { flush: 'sync' });
  watch(() => [props.sourceId, props.supply, props.inboundMode, props.stock?.materialId, props.stock?.materialType, props.stock?.unit, props.disabled, permitted.value], reset,
    { flush: 'sync' });
  onBeforeUnmount(reset);

  async function show() {
    if (loading.value || props.disabled || !permitted.value) return;
    const session = captureSession();
    const request = ++sequence;
    loading.value = true;
    try {
      let source = props.stock;
      if (props.sourceId && props.supply) {
        source = props.supply === 'Inbound'
          ? (await materialConversionApi.inboundSource(props.sourceId, props.inboundMode)).data
          : (await materialConversionApi.issueSource(props.sourceId)).data;
      }
      if (!source || sequence !== request || !isCurrentSession(session)) return;
      context.value = source;
      if (!source.materialId || !canReadMaterial.value) return message.warning('请检查物料和采购单位的查看权限');
      const { data } = await api.value.queryDetail(source.materialId);
      if (sequence !== request || !isCurrentSession(session)) return;
      if (!canReadMaterial.value || data?.id !== source.materialId) return message.warning('物料或权限已变化，请重新核对');
      item.value = data;
      if (!target.value || !choices.value.length) return message.warning('请核对档案单位、单据单位及相关查看权限');
      sourceUnit.value = choices.value[0].id;
      open.value = true;
    } catch (error) {
      if (sequence === request && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (sequence === request) loading.value = false;
    }
  }
  async function apply() {
    const record = item.value;
    if (!open.value || !record || loading.value || props.disabled || !permitted.value || !canReadMaterial.value || !target.value || !amount.value ||
      !sourceUnit.value || !choices.value.some((unit) => unit.id === sourceUnit.value)) return;
    const session = captureSession();
    const request = ++sequence;
    loading.value = true;
    try {
      const { data } = await api.value.calculate({
        id: record.id, version: record.version, fromUnitId: sourceUnit.value, toUnitId: target.value, quantity: amount.value,
        ...(mode.value ? { rollMode: mode.value } : {}),
      });
      if (sequence !== request || !isCurrentSession(session) || !permitted.value || props.disabled) return;
      emit('apply', String(data));
      reset();
    } catch (error) {
      if (sequence === request && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (sequence === request) loading.value = false;
    }
  }
</script>
