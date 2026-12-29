<template>
  <a-modal :open="true" :mask-closable="false" :width="1080" :title="isLine ? '带入生产行' : '添加工序'" @cancel="emit('cancel')">
    <div class="pick">
      <a-space wrap>
        <a-input-search v-model:value="keyword" allow-clear :placeholder="hint" :aria-label="hint" :loading="loading" @search="search" />
        <span v-if="isLine">同一制单限一个款号，带入后可调整本次数量。</span>
        <span v-else>按勾选顺序添加，保存后保留工时和工价快照。</span>
      </a-space>
      <RecordTable
        :table-id="TABLE_ID_CONST.MPS_PICK[group]"
        row-key="key"
        :columns="columns"
        :data-source="options"
        :loading="loading"
        :scroll="{ x: 'max-content', y: '46dvh' }"
        bordered
        size="small"
        :pagination="false"
        :row-selection="{ selectedRowKeys: selected, onChange: select, preserveSelectedRowKeys: true }"
      >
        <template #bodyCell="{ column, text, index }">
          <template v-if="column.dataIndex === 'seq'">{{ index + 1 }}</template>
          <template v-else>{{ numeric.has(column.dataIndex) ? displayDecimal(text) : text || '—' }}</template>
        </template>
        <template #emptyText>{{ failed ? '工序加载失败，请重新查询' : isLine ? '没有匹配的可下达生产行' : '没有可选工序' }}</template>
      </RecordTable>
    </div>
    <template #footer>
      <a-space wrap>
        <span>已选 {{ selected.length }} 行</span>
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :disabled="loading || !selected.length" @click="apply">带入所选</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import Decimal from 'decimal.js';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { mpsApi } from '/@/api/business/mps/order/order-api';
  import type { Line, Operation } from '/@/api/business/mps/order/order-model';
  import type { Id } from '/@/types/id';
  import { titles, lineColumns, stepColumns, labelKey, numeric, checkSelection, useMpsAccess } from '../access';

  const props = defineProps<{ group: 'lines' | 'steps'; source: Line[]; lines: Line[] }>();
  const emit = defineEmits<{ cancel: []; lines: [Line[]]; steps: [Operation[]] }>();
  const isLine = props.group === 'lines';
  const { view } = useMpsAccess();
  const keyword = ref(''),
    loading = ref(false),
    failed = ref(false);
  const selected = ref<Id[]>([]);
  const session = captureSession();
  let generation = 0;
  const operations = ref<Operation[]>([]);
  const hint = isLine ? '款号 / PO / 颜色 / 尺码' : '工序编码 / 名称';
  const fields = computed(() =>
    (isLine ? lineColumns.filter((key) => key !== 'quantity' && key !== 'lineRemark') : stepColumns.slice(0, -1)).filter(view)
  );
  const columns = computed(() => [
    { dataIndex: 'seq', title: '行', width: 48, headerQuery: false },
    ...fields.value.map((key) => ({
      title: titles[key],
      dataIndex: labelKey(key),
      width: ['itemCode', 'itemName', 'operationId'].includes(key) ? 176 : 114,
      ...detailHeader(numeric.has(key), (row: object) => Reflect.get(row, labelKey(key))),
    })),
  ]);
  const available = computed(() => {
    const used = new Set(props.lines.map((x) => x.productionLineId));
    return props.source.filter(
      (row) =>
        row.productionLineId && !used.has(row.productionLineId) && (!view('available') || row.available == null || new Decimal(row.available).gt(0))
    );
  });
  const options = computed(() => {
    if (!isLine) return operations.value.map((op) => ({ ...op, key: op.id }));
    const term = keyword.value.trim().toLowerCase();
    return available.value
      .filter((row) => !term || fields.value.some((k) => !numeric.has(k) && Reflect.get(row, k)?.toLowerCase().includes(term)))
      .map((row) => ({ ...row, key: row.productionLineId! }));
  });
  function select(keys: Id[]) {
    selected.value = keys;
  }
  async function search() {
    if (isLine || !view('operationId')) return;
    const seq = ++generation;
    loading.value = true;
    operations.value = [];
    failed.value = false;
    selected.value = [];
    try {
      const { data } = await mpsApi.operations(keyword.value.trim() || undefined);
      if (seq === generation && isCurrentSession(session) && view('operationId')) operations.value = data;
    } catch {
      if (seq === generation) failed.value = true;
    } finally {
      if (seq === generation) loading.value = false;
    }
  }
  function apply() {
    if (!selected.value.length || !isCurrentSession(session) || loading.value) return;
    if (isLine) {
      const chosen = available.value.filter((row) => selected.value.includes(row.productionLineId!));
      const issue = checkSelection(props.lines, chosen);
      if (issue) return message.warning(issue);
      if (chosen.length !== selected.value.length) return message.warning('可选生产行已变化，请重新勾选');
      emit('lines', chosen);
    } else {
      const index = new Map(operations.value.map((row) => [row.id, row]));
      const chosen = selected.value.map((key) => index.get(key)!).filter(Boolean);
      if (chosen.length !== selected.value.length || !view('operationId')) return message.warning('工序可见范围已变化，请重新勾选');
      emit('steps', chosen);
    }
  }
  void search();
  onBeforeUnmount(() => generation++);
</script>
<style scoped>
  .pick {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding-block: 8px;
    color: var(--di-secondary);
  }
</style>
