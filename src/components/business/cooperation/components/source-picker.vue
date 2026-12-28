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
      <span class="hint">勾选要带入的行，可改本次数量。保存草稿即占用，剩余数量可下次转入。重新查询会清空勾选。</span>
      <RecordTable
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
            v-if="column.dataIndex === 'take'"
            :value="record.take"
            :min="0"
            :controls="false"
            :status="selected.includes(record.value) && !validQuantity(record.take, record.available) ? 'error' : undefined"
            :aria-label="'本次数量 · ' + record.label"
            style="width: 100%"
            @update:value="change(record, $event)"
          />
          <template v-else-if="column.dataIndex === 'available'">{{ displayDecimal(record.available) }}</template>
          <template v-else>{{ record[column.dataIndex] || '—' }}</template>
        </template>
        <template #emptyText>没有可带入的明细，请核对可用量、物料类别和来源权限</template>
      </RecordTable>
      <a-alert v-if="invalid" type="warning" show-icon message="本次数量须大于零，且不能超过可用量" />
    </div>
    <template #footer>
      <div class="actions">
        <a-button @click="emit('close')">取消</a-button>
        <a-button type="primary" :disabled="loading || !chosen.length || invalid" @click="confirm">带入所选（{{ chosen.length }}）</a-button>
        <span v-if="chosen.length && !invalid">本次合计 {{ total(chosen, 'take') }}</span>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { ref, computed, onBeforeUnmount, watch } from 'vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { cooperationApi, captions, type Kind, type Option, type Line } from '/@/api/business/cooperation/cooperation-api';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { sourceChoices, total, validQuantity } from '/@/components/business/cooperation/components/detail-lines';

  const props = defineProps<{
    kind: Kind;
    title: string;
    field: string;
    source: string;
    sourceLabel?: string;
    process?: string;
    lines: Line[];
    previous: Line[];
    fields: string[];
  }>();
  const emit = defineEmits<{ append: [items: Option[]]; close: [] }>();
  const selected = ref<string[]>([]);
  const search = ref('');
  const loading = ref(false),
    failed = ref(false);
  const choices = ref<ReturnType<typeof sourceChoices>>([]);
  const chosen = computed(() => choices.value.filter((row) => selected.value.includes(row.value)));
  const invalid = computed(() => chosen.value.some((row) => !validQuantity(row.take, row.available)));
  const columns = computed(() => [
    { dataIndex: 'label', title: '来源明细', width: 205, headerQuery: false },
    ...['styleId', 'materialId', 'po', 'color', 'size', 'spec', 'available']
      .filter((key) => props.fields.includes(key))
      .map((key) => ({
        dataIndex: key.replace(/Id$/, 'Name'),
        title: captions[key],
        width: key.endsWith('Id') ? 215 : 115,
        headerQuery: false,
      })),
    { dataIndex: 'take', title: '本次数量', width: 145, fixed: 'right', headerQuery: false },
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
      const { data } = await cooperationApi(props.kind).options(props.field, search.value, props.source, undefined, undefined, props.process);
      if (token !== epoch || !isCurrentSession(session)) return;
      const options = props.fields.includes('available') ? data : data.map((item) => ({ ...item, available: undefined }));
      choices.value = sourceChoices(options, props.lines, props.field, props.previous);
    } catch {
      if (token === epoch) failed.value = true;
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function select(ids: string[]) {
    selected.value = ids;
  }
  function change(row: Option, value: string | null) {
    row.take = value ?? undefined;
    if (!selected.value.includes(row.value)) selected.value.push(row.value);
  }
  function confirm() {
    if (!loading.value && chosen.value.length && !invalid.value) emit('append', chosen.value);
  }
  watch(() => [props.kind, props.source, props.process], load, { immediate: true });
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
</style>
