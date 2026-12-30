<template>
  <a-modal :open="true" :mask-closable="false" width="min(1080px, 96vw)" :title="isLine ? '带入生产行' : '添加工序'"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }" :style="{ top: '4dvh' }" @cancel="emit('cancel')">
    <div class="pick">
      <div v-if="!reviewing" class="search">
        <a-input-search v-model:value="keyword" allow-clear :placeholder="hint" :aria-label="hint" :loading="busy" @search="search" />
        <a-button :disabled="busy" @click="reset">重置</a-button>
      </div>
      <div class="tips">
        <span v-if="isLine">同一制单限一个款号，带入后可调整本次数量。</span>
        <span v-else>按勾选顺序添加，保存后保留工时和工价快照。</span>
        <span v-if="reviewing">取消勾选可移出清单。</span>
        <span v-else>换页或重新查询会保留已选。</span>
        <span v-if="!reviewing && !isLine && total >= 100">仅列出前 100 条工序，可按名称缩小范围。</span>
      </div>
      <a-alert v-if="failure" type="error" show-icon :message="failure" />
      <RecordTable
        @column-visibility="rowAnchors.changed"
        :key="reviewing ? 'review' : 'options'"
        :table-id="reviewing ? undefined : TABLE_ID_CONST.MPS_PICK[group]"
        :row-key="keyOf"
        :columns="sourceDisplayColumns"
        :data-source="rows"
        :loading="busy"
        :query="reviewing ? undefined : query"
        :scroll="{ x: 'max-content', y: 'min(42dvh,440px)' }"
        bordered
        size="small"
        :pagination="false"
        :row-selection="tableBinding.rowSelection"
        @query-change="page(1, query.pageSize)"
      >
        <template #bodyCell="{ column, text, index }">
          <template v-if="column.dataIndex === 'seq'">{{ (reviewing ? 0 : (query.pageNum - 1) * query.pageSize) + index + 1 }}</template>
          <template v-else>{{ numeric.has(column.dataIndex) ? displayDecimal(text) : text || '—' }}</template>
        </template>
        <template #emptyText>{{ failure || (isLine ? '没有匹配的可下达生产行' : '没有可选工序') }}</template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count" role="status">
          {{ reviewing ? '已选清单' : '已选' }} {{ count }} 行
          <strong v-if="needsReview">，其中 {{ count - tableBinding.rowSelection.selectedRowKeys.length }} 行不在当前页</strong>
        </span>
        <a-pagination v-if="!reviewing" :current="query.pageNum" :page-size="query.pageSize" :total="total" :disabled="busy"
          show-less-items show-size-changer show-quick-jumper :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal" @change="page" />
      </div>
    </div>
    <template #footer>
      <a-space wrap class="actions">
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :disabled="busy || !allowed() || !count" :loading="appending" @click="apply">
          {{ needsReview ? '核对全部已选（' + count + '）' : '带入所选' }}
        </a-button>
        <a-button v-if="count && !needsReview" :disabled="busy" @click="review">{{ reviewing ? '返回候选' : '查看已选' }}</a-button>
        <a-button v-if="count" :disabled="busy" @click="clear">清空已选</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, reactive, ref, watch } from 'vue';
  import Decimal from 'decimal.js';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { useSourceSelection } from '/@/components/business/source-selection';
  import { errorReporter } from '/@/lib/error-reporter';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { mpsApi } from '/@/api/business/mps/order/order-api';
  import type { Line, Operation } from '/@/api/business/mps/order/order-model';
  import type { Id } from '/@/types/id';
  import { titles, lineColumns, stepColumns, labelKey, numeric, checkSelection, useMpsAccess } from '../access';

  const props = defineProps<{ group: 'lines' | 'steps'; source: Line[]; lines: Line[] }>();
  const emit = defineEmits<{ cancel: []; lines: [Line[]]; steps: [Operation[]] }>();
  const isLine = props.group === 'lines';
  const { view } = useMpsAccess();
  type Choice = Line | Operation;
  type Query = HeaderQuery & { pageNum: number; pageSize: number; keyword: string; revision: number };
  const keyword = ref('');
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE, keyword: '', revision: 0 });
  const keyOf = (row: Choice): Id => isLine ? (row as Line).productionLineId! : row.id!;
  const allowed = () => isLine ? view('productionLineId') && view('available') : view('operationId');
  const fields = computed(() =>
    (isLine ? lineColumns.filter((key) => key !== 'quantity' && key !== 'lineRemark') : stepColumns.slice(0, -1)).filter(view)
  );
  const searchFields = computed(() => fields.value.filter((key) => !numeric.has(key)));
  const hint = computed(() => searchFields.value.map((key) => titles[key]).join(' / ') || '搜索生产行');
  const columns = computed(() => [
    { dataIndex: 'seq', title: '行', width: 48, headerQuery: false },
    ...fields.value.map((key) => ({
      title: titles[key],
      dataIndex: labelKey(key),
      width: ['itemCode', 'itemName', 'operationId'].includes(key) ? 176 : 114,
    })),
  ]);
  // 核对时按勾选顺序展示所有授权列，不能让候选页的排序、筛选或隐藏列挡住已选项。
  const reviewColumns = computed(() => columns.value.map((column) => ({
    ...column, headerQuery: column.dataIndex === 'seq' ? false : 'resize',
  })));
  const available = computed(() => {
    const used = new Set(props.lines.map((x) => x.productionLineId));
    return props.source.filter(
      (row) =>
        row.productionLineId && !used.has(row.productionLineId) && (!view('available') || row.available == null || new Decimal(row.available).gt(0))
    );
  });
  // 工序接口仅按关键词返回候选。同次查询内翻页和表头筛选共用候选，核对跨页清单时每个关键词只重读一次。
  let operations: Promise<Operation[]> | undefined;
  const checks = new Map<string, Promise<Operation[]>>();
  function readOperations(input: Query): Promise<Operation[]> {
    const read = () => mpsApi.operations(input.keyword || undefined).then(({ data }) => data);
    if (!appending.value || (!reviewing.value && input.revision === query.revision)) return operations ??= read();
    if (!checks.has(input.keyword)) checks.set(input.keyword, read());
    return checks.get(input.keyword)!;
  }
  async function fetchChoices(input: Query) {
    const term = input.keyword.toLowerCase();
    const candidates: Choice[] = isLine
      ? available.value.filter((row) => !term || searchFields.value.some((field) => Reflect.get(row, field)?.toLowerCase().includes(term)))
      : await readOperations(input);
    const filtered = queryLocal(candidates, input, (row, key) => {
      const value = Reflect.get(row, key);
      return numeric.has(key) ? displayDecimal(value) : value;
    }, (field, a, b) => numeric.has(field) ? compareNumber(a, b) : undefined);
    const start = (input.pageNum - 1) * input.pageSize;
    return { list: filtered.slice(start, start + input.pageSize), total: filtered.length };
  }
  const { rows, total, count, busy, appending, failure, tableBinding, reviewing, needsReview, load, confirm, clear, review } =
    useSourceSelection<Choice, Query>({
      title: isLine ? '生产行' : '工序',
      key: keyOf,
      version: (row) => fields.value.map((field) => Reflect.get(row, labelKey(field))),
      allowed,
      eligible: (row) => !!keyOf(row),
      fetch: fetchChoices,
      validate: (chosen) => isLine && chosen.length ? checkSelection(props.lines, chosen as Line[]) : undefined,
      report: (error) => errorReporter.captureError(error),
    });
  function page(at: number, size: number) {
    query.pageNum = size === query.pageSize ? at : 1;
    query.pageSize = size;
    void load(query, (last) => { query.pageNum = last; });
  }
  function search() {
    if (reviewing.value || appending.value) return;
    query.keyword = keyword.value.trim();
    query.revision++;
    operations = undefined;
    page(1, query.pageSize);
  }
  function reset() {
    keyword.value = '';
    query.headerFilters = [];
    query.headerSort = undefined;
    search();
  }
  async function apply() {
    if (busy.value || !count.value || !allowed()) return;
    try {
      await confirm((chosen) => {
        if (isLine) emit('lines', chosen as Line[]);
        else emit('steps', chosen as Operation[]);
      });
    } finally {
      if (checks.has(query.keyword)) operations = undefined;
      checks.clear();
    }
  }
  if (isLine) watch(keyword, () => { if (query.keyword !== keyword.value.trim()) search(); });
  search();

  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences(() => rows.value, [
    {
      source: 'productItem', label: '款号', slot: 'itemId',
      enabled: () => isLine && allowed() && view('itemId') && view('itemCode') && rowAnchors.visible('itemCode', 'itemName'),
      id: row => (row as Line).itemId,
    },
    {
      source: 'processOperation', label: '工序', slot: 'operationId',
      enabled: () => !isLine && allowed() && rowAnchors.visible('operationName', 'operationCode'), id: row => row.id,
    },
  ]);
  const sourceDisplayColumns = computed(() => [...(reviewing.value ? reviewColumns.value : columns.value), ...sourceReferences.value]);
</script>
<style scoped>
  .pick {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding-block: 8px;
  }
  .search, .actions, .tips {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    flex-wrap: wrap;
  }
  .search :deep(.ant-input-search) { flex: 0 1 360px; min-width: 0; }
  .tips { color: var(--di-secondary); }
  .record-count { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
</style>
