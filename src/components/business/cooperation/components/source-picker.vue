<template>
  <a-modal
    :open="true"
    :title="'选择' + title + '明细'"
    width="min(1180px,96vw)"
    :mask-closable="false"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    @cancel="emit('close')"
  >
    <div class="pick">
      <a-space wrap>
        <a-input-search v-model:value="search" placeholder="查找来源明细" aria-label="查找来源明细" allow-clear @search="load" />
        <span>{{ sourceLabel }}</span>
      </a-space>
      <a-alert v-if="failed" message="来源明细读取失败，请重新查询" type="error" show-icon />
      <span class="hint">
        {{ withLoss ? '按领料行填写本次实耗和损耗。仅登记损耗时，实耗填 0。' : '勾选要带入的行，可改本次数量。' }}
        保存草稿即占用，剩余数量可下次转入。重新查询会清空勾选。
      </span>
      <RecordTable
        :table-id="TABLE_ID_CONST.EMBEDDED.COOPERATION_SOURCE"
        :loading="loading"
        row-key="value"
        :columns="columns"
        :data-source="choices"
        :row-selection="{ selectedRowKeys: selected, onChange: select }"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'min(48dvh,480px)' }"
        size="small"
        bordered
      >
        <template #bodyCell="{ column, record }">
          <DecimalNumber
            v-if="column.dataIndex === 'take' || column.dataIndex === 'lossQuantity'"
            :value="record[column.dataIndex]"
            :min="0"
            :controls="false"
            :status="selected.includes(record.value) && !valid(record) ? 'error' : undefined"
            :aria-label="column.title + ' · ' + record.label"
            style="width: 100%"
            @update:value="change(record, column.dataIndex, $event)"
          />
          <template v-else-if="column.dataIndex === 'available'">{{ displayDecimal(record.available) }}</template>
          <template v-else>{{ record[column.dataIndex] || '—' }}</template>
        </template>
        <template #emptyText>没有可带入的明细，请核对可用量、物料类别和来源权限</template>
      </RecordTable>
      <a-alert
        v-if="invalid"
        type="warning"
        show-icon
        :message="withLoss ? '实耗与损耗合计须大于零且不超过可用量' : '本次数量须大于零，且不能超过可用量'"
      />
    </div>
    <template #footer>
      <div class="actions">
        <a-button @click="emit('close')">取消</a-button>
        <a-button type="primary" :disabled="loading || !chosen.length || invalid" @click="confirm">带入所选（{{ chosen.length }}）</a-button>
        <span v-if="chosen.length && !invalid">{{ withLoss ? '实耗合计' : '本次合计' }} {{ total(chosen, 'take') }}</span>
        <span v-if="withLoss && chosen.length && !invalid">损耗合计 {{ total(chosen, 'lossQuantity') }}</span>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { ref, computed, onBeforeUnmount, watch } from 'vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { cooperationApi, captions, type Kind, type Option, type Line } from '/@/api/business/cooperation/cooperation-api';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { sourceChoices, total, validConsumption, validQuantity } from '/@/components/business/cooperation/components/detail-lines';

  const props = defineProps<{
    kind: Kind;
    title: string;
    field: string;
    source: string;
    sourceLabel?: string;
    process?: string;
    editingId?: string;
    mpsId?: string;
    lines: Line[];
    previous: Line[];
    fields: string[];
    withLoss?: boolean;
  }>();
  const emit = defineEmits<{ append: [items: Option[]]; close: [] }>();
  const selected = ref<string[]>([]);
  const search = ref('');
  const loading = ref(false),
    failed = ref(false);
  const choices = ref<ReturnType<typeof sourceChoices>>([]);
  const chosen = computed(() => choices.value.filter((row) => selected.value.includes(row.value)));
  const valid = (row: Option) =>
    props.withLoss ? validConsumption(row.take, row.lossQuantity, row.available) : validQuantity(row.take, row.available);
  const invalid = computed(() => chosen.value.some((row) => !valid(row)));
  const columns = computed(() => [
    { dataIndex: 'label', title: '来源明细', width: 205 },
    ...['styleId', 'skuId', 'materialId', 'po', 'color', 'size', 'spec', 'stockId', 'available']
      .filter((key) => props.fields.includes(key) && (key !== 'skuId' || choices.value.some((row: Option) => row.skuName)))
      .map((key) => ({
        dataIndex: key.replace(/Id$/, 'Name'),
        title: captions[key],
        width: key.endsWith('Id') ? 215 : 115,
        ...detailHeader(key === 'available', (row: Option) => Reflect.get(row, key.replace(/Id$/, 'Name'))),
      })),
    { dataIndex: 'take', title: props.kind === 'consume' ? '本次实耗' : '本次数量', width: 134, fixed: 'right',
      ...detailHeader(true, (row: Option) => row.take) },
    ...(props.withLoss ? [{ dataIndex: 'lossQuantity', title: '本次损耗', width: 134, fixed: 'right',
      ...detailHeader(true, (row: Option) => row.lossQuantity) }] : []),
  ]);
  let epoch = 0;
  async function load() {
    const token = ++epoch,
      session = captureSession();
    loading.value = true;
    failed.value = false;
    choices.value = [];
    selected.value = [];
    try {
      const { data } = await cooperationApi(props.kind).options(
        props.field,
        search.value,
        props.source,
        undefined,
        undefined,
        props.process,
        props.editingId,
        props.mpsId
      );
      if (token !== epoch || !isCurrentSession(session)) return;
      const options = props.fields.includes('available') ? data : data.map((item) => ({ ...item, available: undefined }));
      // 外协加工及入库服务端已排除本草稿，再次加回旧明细会高估可用量。
      choices.value = sourceChoices(options, props.lines, props.field, props.editingId ? [] : props.previous);
    } catch {
      if (token === epoch) failed.value = true;
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function select(ids: string[]) {
    selected.value = ids;
  }
  function change(row: Option, key: 'take' | 'lossQuantity', value: string | null) {
    if (key === 'lossQuantity' && !props.withLoss) return;
    row[key] = value ?? undefined;
    if (!selected.value.includes(row.value)) selected.value.push(row.value);
  }
  function confirm() {
    if (!loading.value && chosen.value.length && !invalid.value) emit('append', chosen.value);
  }
  watch(() => [props.kind, props.source, props.process, props.editingId, props.mpsId], load, { immediate: true });
  onBeforeUnmount(() => ++epoch);
</script>
<style scoped>
  .pick {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .hint {
    color: var(--di-secondary);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  @media (max-width: 580px) {
    .pick :deep(.ant-table-cell-fix-right) {
      position: static !important;
    }
  }
</style>
