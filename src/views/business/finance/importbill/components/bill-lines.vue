<template>
  <RecordSection child title="报关明细" data-change-field="lines">
    <template #meta>
      <span role="status">共 {{ rows.length }} 个入库批次</span>
      <span v-if="shown.length !== rows.length">当前显示 {{ shown.length }} 个，保存包含全部批次</span>
    </template>
    <RecordTable
      ref="table"
      :table-id="TABLE_ID_CONST.BUSINESS.IMPORT_BILL_LINES"
      row-key="sourceId"
      :columns="columns"
      :data-source="rows"
      :pagination="false"
      :row-selection="readonly ? undefined : selection"
      :scroll="{ x: 'max-content', y: 'clamp(180px, 34dvh, 400px)' }"
      :pin-leading="['sourceNumber']"
      empty-hint="选择采购入库后，填写各批次的报关资料"
      size="small"
      bordered
      @column-visibility="anchors.changed"
      @local-rows="sync"
    >
      <template #action>
        <template v-if="!readonly">
          <a-button type="primary" :disabled="busy || rows.length >= 50" @click="emit('add')">选择入库批次</a-button>
          <a-popconfirm title="移除所选批次及其装箱信息？" :disabled="busy || !checked.length" @confirm="remove">
            <a-button danger :disabled="busy || !checked.length">移除所选{{ checked.length ? '（' + checked.length + '）' : '' }}</a-button>
          </a-popconfirm>
          <a-button v-if="saved && rows.length" :disabled="busy || renew" @click="emit('renew')">
            {{ renew ? '保存时将复核入库版本' : '复核入库版本' }}
          </a-button>
        </template>
        <a-button v-if="table?.hasQuery" @click="table?.reset()">清除表头筛选与排序</a-button>
      </template>
      <template #bodyCell="{ column, text, record }">
        <span v-if="column.dataIndex === 'sourceQty'">{{ displayDecimal(text) }}</span>
        <span v-else-if="column.dataIndex === 'declareAmount'">{{ amount(record) }}</span>
        <a-button v-else-if="column.dataIndex === 'packing'" type="link" @click="current = record.sourceId">
          {{ current === record.sourceId ? '当前批次' : '查看装箱' }}（{{ record.packing?.length || 0 }}）
        </a-button>
        <a-input-number
          v-else-if="!readonly && (column.dataIndex === 'declarePrice' || column.dataIndex === 'declareQty')"
          :value="text"
          :aria-label="record.sourceNumber + ' ' + lineLabels[column.dataIndex]"
          :min="0"
          :precision="6"
          :formatter="decimalInput"
          :string-mode="true"
          :disabled="busy"
          :controls="false"
          class="full"
          @update:value="setLine(record, column.dataIndex, $event)"
        />
        <a-input
          v-else-if="!readonly && isInput(column.dataIndex)"
          :value="text"
          :aria-label="record.sourceNumber + ' ' + lineLabels[column.dataIndex]"
          :maxlength="lengths[column.dataIndex]"
          :placeholder="column.dataIndex === 'declareCurrency' ? '三位字母' : undefined"
          :disabled="busy"
          @update:value="setLine(record, column.dataIndex, $event)"
        />
        <span v-else-if="['declarePrice', 'declareQty'].includes(column.dataIndex)">{{ displayDecimal(text) }}</span>
      </template>
    </RecordTable>
  </RecordSection>
  <RecordSection v-if="active && canPack" child title="装箱明细" data-change-field="lines">
    <template #meta>
      <span>{{ active.sourceNumber }} · {{ active.sourceBatch }}</span>
      <span v-if="volume" role="status">本批体积 {{ volume }} 立方米</span>
    </template>
    <RecordTable
      :key="active.sourceId"
      :table-id="TABLE_ID_CONST.BUSINESS.IMPORT_BILL_PACKING"
      :row-key="keyOf"
      :columns="boxColumns"
      :data-source="active.packing || []"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'clamp(162px, 28dvh, 310px)' }"
      :pin-leading="['containerNo']"
      empty-hint="本批尚无装箱明细。多批转费用时每个批次都需要体积"
      size="small"
      bordered
    >
      <template #action>
        <a-select v-if="rows.length > 1" v-model:value="current" aria-label="当前装箱批次" class="choose-batch">
          <a-select-option v-for="row in rows" :key="row.sourceId" :value="row.sourceId">
            {{ row.sourceNumber }} · {{ row.sourceBatch }}
          </a-select-option>
        </a-select>
        <a-button v-if="!readonly" type="primary" :disabled="busy || (active.packing?.length || 0) >= 50" @click="addBox">添加装箱行</a-button>
      </template>
      <template #bodyCell="{ column, record, text }">
        <a-popconfirm v-if="column.dataIndex === 'remove'" title="移除此装箱行？" :disabled="busy" @confirm="removeBox(record)">
          <a-button type="link" danger :disabled="busy">移除</a-button>
        </a-popconfirm>
        <a-input
          v-else-if="!readonly && ['blNo', 'containerNo'].includes(column.dataIndex)"
          :value="text"
          :maxlength="64"
          :aria-label="packLabels[column.dataIndex]"
          :disabled="busy"
          @update:value="setBox(record, column.dataIndex, $event)"
        />
        <a-input-number
          v-else-if="!readonly"
          :value="text"
          :min="column.dataIndex === 'boxQty' ? 1 : 0"
          :precision="column.dataIndex === 'boxQty' ? 0 : 6"
          :formatter="decimalInput"
          :string-mode="column.dataIndex !== 'boxQty'"
          :aria-label="packLabels[column.dataIndex]"
          :disabled="busy"
          :controls="false"
          class="full"
          @update:value="setBox(record, column.dataIndex, $event)"
        />
        <span v-else-if="['grossWeight', 'netWeight', 'volume'].includes(column.dataIndex)">{{ displayDecimal(text) }}</span>
      </template>
    </RecordTable>
    <ReferenceValues source="supplyInbound" label="采购入库" :id="active.sourceId" :enabled="rights.source && !busy" />
  </RecordSection>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useFinanceColumns } from '/@/components/business/finance/reference-columns';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import {
    access, lineInputs, lineLabels, lineResource, packInputs, packLabels, packResource, declareAmount, totalVolume,
    type Bill, type Line, type Packing,
  } from '/@/api/business/finance/importbill/importbill-model';

  const rows = defineModel<Line[]>({ required: true });
  const props = defineProps<{ saved?: Bill; busy: boolean; renew: boolean }>();
  const emit = defineEmits<{ add: []; renew: [] }>();
  const user = useUserStore();
  const rights = computed(() => access(user, props.saved));
  const readonly = computed(() => !rights.value.replace);
  const current = ref<Id>();
  const active = computed(() => rows.value.find((row) => row.sourceId === current.value));
  const shown = ref<Line[]>([]);
  const checked = ref<Id[]>([]);
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const anchors = useReferenceAnchors();
  const lengths: Record<string, number> = { customsCode: 48, customsName: 160, reportUnit: 30, declareCurrency: 3 };
  const isInput = (key: string) => lineInputs.some((item) => item === key);
  const canPack = computed(() => rights.value.see(lineResource, 'packing') && packInputs.some((key) => rights.value.see(packResource, key)));
  const volume = computed(() => active.value && rights.value.see(packResource, 'volume') ? totalVolume(active.value) : undefined);
  const canAmount = computed(() => rights.value.see(lineResource, 'declarePrice', 'declareQty', 'declareCurrency', 'declareAmount'));
  const amount = (row: Line) => canAmount.value ? declareAmount(row) || '—' : '—';
  const origin = useFinanceColumns<Line>({
    source: 'supplyInbound', slot: 'sourceId', label: '采购入库', rows: () => rows.value, id: (row) => row.sourceId,
    enabled: () => rights.value.source && anchors.visible('sourceNumber') && !props.busy,
  });
  const columns = computed(() => [
    { title: lineLabels.sourceNumber, dataIndex: 'sourceNumber', width: 188, configurable: false },
    { title: lineLabels.sourceBatch, dataIndex: 'sourceBatch', width: 150 },
    { title: lineLabels.sourceQty, dataIndex: 'sourceQty', width: 140, align: 'right', ...detailHeader<Line>(true, (row) => row.sourceQty) },
    ...lineInputs.filter((key) => rights.value.see(lineResource, key)).map((key) => {
      const numeric = ['declarePrice', 'declareQty'].includes(key);
      return {
        title: lineLabels[key] + (readonly.value ? '' : ' *'), dataIndex: key,
        width: key === 'customsName' ? 200 : key === 'reportUnit' || key === 'declareCurrency' ? 118 : 158,
        configurable: readonly.value, align: numeric ? 'right' : 'left',
        ...detailHeader<Line>(numeric, (row) => row[key]),
      };
    }),
    ...(canAmount.value ? [{
      title: lineLabels.declareAmount, dataIndex: 'declareAmount', width: 154, align: 'right', ...detailHeader<Line>(true, (row) => declareAmount(row)),
    }] : []),
    ...(canPack.value ? [{ title: '装箱', dataIndex: 'packing', width: 142, configurable: false, headerQuery: 'resize' as const }] : []),
    ...origin.value,
  ]);
  const boxColumns = computed(() => [
    ...packInputs.filter((key) => rights.value.see(packResource, key)).map((key) => {
      const required = ['containerNo', 'boxQty', 'volume'].includes(key);
      const numeric = !['containerNo', 'blNo'].includes(key);
      return {
        title: packLabels[key] + (required && !readonly.value ? ' *' : ''), dataIndex: key,
        width: numeric ? 162 : 196, configurable: !required || readonly.value, align: numeric ? 'right' : 'left',
        ...detailHeader<Packing>(numeric, (row) => row[key]),
      };
    }),
    ...(readonly.value ? [] : [{ title: '操作', dataIndex: 'remove', width: 84, configurable: false, headerQuery: false }]),
  ]);
  watch(() => rows.value.map((row) => row.sourceId), (ids) => {
    if (!current.value || !ids.includes(current.value)) current.value = ids[0];
    checked.value = checked.value.filter((id) => ids.includes(id));
  }, { immediate: true });

  function sync(visible: readonly Line[]) {
    shown.value = [...visible];
    checked.value = checked.value.filter((id) => visible.some((row) => row.sourceId === id));
  }
  const selection = computed(() => ({
    columnWidth: 48,
    selectedRowKeys: checked.value,
    getCheckboxProps: (row: Line) => ({ disabled: props.busy, 'aria-label': '选择 ' + row.sourceNumber }),
    onChange(keys: Id[]) {
      if (readonly.value || props.busy) return;
      checked.value = shown.value.filter((row) => keys.includes(row.sourceId)).map((row) => row.sourceId);
    },
  }));
  function remove() {
    if (readonly.value || props.busy) return;
    rows.value = rows.value.filter((row) => !checked.value.includes(row.sourceId));
    checked.value = [];
  }
  function setLine(row: Line, key: string, value: unknown) {
    if (props.busy || readonly.value || !rows.value.includes(row) || !isInput(key)) return;
    Reflect.set(row, key, value == null ? undefined : String(value));
  }
  const boxKeys = new WeakMap<Packing, string>();
  let counter = 0;
  function keyOf(row: Packing) {
    if (!boxKeys.has(row)) boxKeys.set(row, 'box-' + ++counter);
    return boxKeys.get(row)!;
  }
  function addBox() {
    const boxes = active.value?.packing;
    if (readonly.value || props.busy || !boxes || boxes.length >= 50) return;
    boxes.push({ boxQty: 1 });
  }
  function removeBox(row: Packing) {
    const boxes = active.value?.packing;
    if (readonly.value || props.busy || !boxes || !boxes.includes(row)) return;
    boxes.splice(boxes.indexOf(row), 1);
  }
  function setBox(row: Packing, key: string, value: unknown) {
    if (props.busy || readonly.value || !active.value?.packing?.includes(row) || !packInputs.some((item) => item === key)) return;
    Reflect.set(row, key, value == null ? undefined : key === 'boxQty' ? Number(value) : String(value));
  }
</script>

<style scoped>
  .full { width: 100%; }
  .choose-batch { width: min(380px, 70vw); }
</style>
