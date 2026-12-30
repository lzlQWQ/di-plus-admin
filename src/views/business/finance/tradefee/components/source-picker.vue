<template>
  <a-modal
    :open="true"
    :title="invoice ? '待开票出库货品' : workshop ? '已确认或已出结果的车间检验' : '已过账采购入库批次'"
    :width="itemized ? 1280 : batch ? 1000 : 880"
    centered
    :body-style="{ maxHeight: 'calc(100dvh - 168px)', overflow: 'auto' }"
    :mask-closable="!selected.length"
    @cancel="cancel"
  >
    <div ref="picker" class="trade-picker" tabindex="-1">
      <form v-if="!reviewing" class="source-query" @submit.prevent="lookup()">
        <a-radio-group v-if="workshop" v-model:value="status" button-style="solid" aria-label="检验状态" @change="lookup()">
          <a-radio-button value="CONFIRMED">已确认</a-radio-button>
          <a-radio-button value="RESULT">已出结果</a-radio-button>
        </a-radio-group>
        <a-input v-model:value="term" allow-clear :placeholder="workshop ? '检验单号' : '单号、货品或批次'" aria-label="查找来源" :maxlength="100" />
        <a-button type="primary" html-type="submit" :loading="loading">查询</a-button>
        <a-button @click="reset">重置</a-button>
      </form>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        ref="table"
        :table-id="TABLE_ID_CONST.BUSINESS.TRADE_FEE_SOURCE"
        :columns="columns"
        :data-source="displayRows"
        :row-key="keyOf"
        :row-selection="selection"
        :custom-row="list.customRow"
        :loading="loading"
        :query="workshop ? query : undefined"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'clamp(150px, 82dvh - 246px, 400px)' }"
        :empty-hint="failed ? '查询失败，请重新查询' : '可更换单号或调整查询条件'"
        size="small"
        bordered
        @rows-change="syncRows"
        @query-change="queryChanged"
      >
        <template #action>
          <template v-if="batch">
            <a-button :disabled="loading || failed || !selected.length" :type="reviewing ? 'primary' : 'default'" @click="review(!reviewing)">
              {{ reviewing ? '返回候选' : '查看已选（' + selected.length + '）' }}
            </a-button>
            <a-button v-if="selected.length" :disabled="loading" @click="clear">清空本次选择</a-button>
            <span v-if="existing?.length">草稿已有 {{ existing.length }} 行</span>
            <span v-if="itemized && combined.length" class="customer">{{ combined[0].customerName }} · {{ combined[0].currencyCode }}</span>
            <span v-if="invoice && selected.length">本次合计 {{ displayDecimal(combinedQuantity(selected)) }} {{ selected[0].unit }}</span>
          </template>
          <a-button v-if="table?.hasQuery" @click="clearQuery">清除表头筛选与排序</a-button>
          <a-button v-if="!reviewing" :disabled="loading" @click="load">刷新候选</a-button>
        </template>
        <template #bodyCell="{ column, record, text }">
          <a-button
            v-if="column.dataIndex === 'sourceNumber'"
            type="link"
            class="source-link"
            :disabled="loading || !!reason(record)"
            @click="toggle(record)"
            >{{ text }}</a-button
          >
          <span v-else-if="column.dataIndex === 'quantity' || column.dataIndex === 'price'">{{ displayDecimal(text) }}</span>
          <span v-else-if="column.dataIndex === 'choice'" :class="{ unavailable: !!reason(record) }">
            {{ reason(record) || (picked.has(keyOf(record)) ? '已选' : '可选') }}
          </span>
        </template>
      </RecordTable>
      <div v-if="workshop" class="query-table-page">
        <span>已选 {{ single ? 1 : 0 }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="loading"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="changePage"
        />
      </div>
      <div v-else class="source-hint" role="status">
        <span v-if="!reviewing">{{
          candidates.length === 100 ? '仅显示前 100 行，请按单号缩小范围。' : '当前候选 ' + visible.length + ' 行。'
        }}</span>
        <span v-if="hidden">有 {{ hidden }} 行已选来源不在当前结果中，带入前请核对全部已选。</span>
        <span v-else-if="itemized">可跨出库单勾选同客户、同币种、同单位的货品。最多再选 {{ remaining }} 行。</span>
        <span v-else-if="batch"
          >{{ invoice ? '可合票同一出库单、同单位且同价的货品行。' : '可一次选择多个入库批次。' }}最多再选 {{ remaining }} 行。</span
        >
        <span v-else>点击单号或双击可直接带入。</span>
      </div>
    </div>
    <template #footer>
      <div class="source-foot">
        <a-space wrap>
          <a-button @click="cancel">取消</a-button>
          <a-button type="primary" :disabled="loading || failed || (batch ? !selected.length : !single)" @click="apply">
            {{ batch ? (hidden ? '核对全部已选' : '带入已选') + '（' + selected.length + '）' : '带入' }}
          </a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import { tradeFeeApi } from '/@/api/business/finance/tradefee/tradefee-api';
  import { combinedQuantity, labels, type FeeSource } from '/@/api/business/finance/tradefee/tradefee-model';
  import { workshopApi } from '/@/api/business/quality/workshop/workshop-api';
  import type { Query } from '/@/api/business/quality/workshop/workshop-model';
  import { batchIssue, sameSource, sourceIssue, sourceKey, sourceLimit } from '/@/views/business/finance/tradefee/components/source-selection';
  import { useTradeSources } from '/@/views/business/finance/tradefee/components/source-fields';

  const props = defineProps<{ kind: string; existing?: FeeSource[]; showUnit: boolean; itemized?: boolean }>();
  const emit = defineEmits<{ cancel: []; choose: [rows: FeeSource[]] }>();
  const session = captureSession();
  const batch = computed(() => props.existing !== undefined);
  const invoice = computed(() => props.kind === '出口发票');
  const workshop = computed(() => props.kind === '费用申请');
  // 停靠面板内弹窗首次展开时焦点有时落在 body。让 Esc 先关闭本层，不唤起手机软键盘。
  const picker = ref<HTMLElement>();
  watch(picker, (el) => el?.focus?.({ preventScroll: true }), { flush: 'post' });
  const term = ref('');
  const status = ref('CONFIRMED');
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const table = ref<{ hasQuery: boolean; reset(): void }>();
  const candidates = shallowRef<FeeSource[]>([]);
  const visible = shallowRef<readonly FeeSource[]>([]);
  const selected = shallowRef<FeeSource[]>([]);
  const selectedFrom = new Map<Id, string>();
  const reviewing = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  let active = true;
  let generation = 0;
  const current = () => active && isCurrentSession(session);
  const keyOf = (row: FeeSource) => sourceKey(row, invoice.value);
  const displayRows = computed(() => (reviewing.value ? selected.value : candidates.value));
  const rowAnchors = useReferenceAnchors();
  const referenceColumns = useTradeSources(
    () => displayRows.value, () => props.kind, () => !!props.itemized, true,
    () => current() && !failed.value && !loading.value, rowAnchors.visible
  );
  const visibleKeys = computed(() => new Set(visible.value.map(keyOf)));
  const picked = computed(() => new Set(selected.value.map(keyOf)));
  const combined = computed(() => [...(props.existing ?? []), ...selected.value]);
  const remaining = computed(() => Math.max(0, sourceLimit - combined.value.length));
  const hidden = computed(() => selected.value.filter((row) => !visibleKeys.value.has(keyOf(row))).length);
  const list = useRecordList<FeeSource>(() => visible.value, { key: keyOf, open: toggle, disabled: () => loading.value || !current() });
  const single = computed(() => (list.current && !reason(list.current) ? list.current : undefined));
  const columns = computed(() => [
    { dataIndex: 'sourceNumber', title: workshop.value ? '检验单号' : labels.sourceNumber, width: 192, configurable: !workshop.value },
    ...(props.itemized
      ? [
          { dataIndex: 'customerName', title: '客户', width: 166, configurable: false },
          { dataIndex: 'currencyCode', title: '币种', width: 94, configurable: false },
        ]
      : []),
    ...(!workshop.value ? [{ dataIndex: 'goods', title: labels.goods, width: 208, configurable: false }] : []),
    { dataIndex: 'quantity', title: labels.quantity, width: 120, align: 'right', ...detailHeader<FeeSource>(true, (row) => row.quantity) },
    ...(invoice.value && props.showUnit ? [{ dataIndex: 'unit', title: '单位', width: 88 }] : []),
    ...(invoice.value
      ? [{ dataIndex: 'price', title: labels.price, width: 120, align: 'right', ...detailHeader<FeeSource>(true, (row) => row.price) }]
      : []),
    ...(batch.value || (invoice.value && candidates.value.some((row) => sourceIssue(row, true)))
      ? [{ dataIndex: 'choice', title: '可选状态', width: 136, headerQuery: false }]
      : []),
    ...referenceColumns.value,
  ]);

  function syncRows(rows: readonly FeeSource[]) {
    visible.value = rows;
  }
  function reason(row: FeeSource) {
    if (batch.value && picked.value.has(keyOf(row))) return '';
    return sourceIssue(row, invoice.value, batch.value ? combined.value : undefined, props.itemized);
  }
  function candidate(row: FeeSource) {
    return current() && !loading.value && visible.value.includes(row);
  }
  function toggle(row: FeeSource) {
    if (!candidate(row)) return;
    const issue = reason(row);
    if (issue) return message.warning(issue);
    if (!batch.value) return finish([row]);
    if (picked.value.has(keyOf(row))) replace(selected.value.filter((item) => keyOf(item) !== keyOf(row)));
    else replace([...selected.value, row]);
  }
  function replace(rows: FeeSource[]) {
    const issue = batchIssue([...(props.existing ?? []), ...rows], invoice.value, props.itemized);
    if (issue) return message.warning(issue);
    const retained = new Set(rows.map(keyOf));
    for (const key of selectedFrom.keys()) if (!retained.has(key)) selectedFrom.delete(key);
    for (const key of retained) if (!selectedFrom.has(key)) selectedFrom.set(key, query.keyword ?? '');
    selected.value = rows;
    if (!rows.length && reviewing.value) review(false);
  }
  const selection = computed(() => ({
    type: batch.value ? 'checkbox' : 'radio',
    selectedRowKeys: batch.value ? [...picked.value] : single.value ? [keyOf(single.value)] : [],
    columnWidth: 48,
    preserveSelectedRowKeys: batch.value,
    getCheckboxProps: (row: FeeSource) => ({
      disabled: loading.value || !!reason(row),
      'aria-label': '选择' + row.sourceNumber,
      title: reason(row),
    }),
    onChange(keys: Id[]) {
      if (loading.value || !current()) return;
      const wanted = new Set(keys);
      const choices = visible.value.filter((row) => wanted.has(keyOf(row)));
      if (!batch.value) {
        if (choices.length === 1 && !reason(choices[0])) list.locate(keyOf(choices[0]));
        return;
      }
      // 选择框只修改这一屏的候选。跨查询保留的来源可在已选清单取消，带入前必须逐一可见。
      const keep = selected.value.filter((row) => !visibleKeys.value.has(keyOf(row)) || wanted.has(keyOf(row)));
      const fresh = choices.filter((row) => !picked.value.has(keyOf(row)));
      if (invoice.value && fresh.length > 1 && fresh.length <= sourceLimit && !combined.value.length && batchIssue(fresh, true, props.itemized)) {
        message.warning(props.itemized ? '请先勾选一行，再全选同客户、同币种、同单位的货品行' : '请先勾选一行，再全选同单、同单位、同价的货品行');
        return;
      }
      replace([...keep, ...fresh]);
    },
  }));

  function review(on: boolean) {
    if (loading.value || !current()) return;
    table.value?.reset();
    list.locate(undefined);
    reviewing.value = on && !!selected.value.length;
  }
  function clear() {
    if (!loading.value && current()) replace([]);
  }
  function finish(rows: FeeSource[]) {
    if (!current() || loading.value || !rows.length) return;
    active = false;
    emit('choose', rows);
  }
  async function apply() {
    if (!current() || loading.value || failed.value) return;
    if (!batch.value) {
      if (single.value && candidate(single.value)) finish([single.value]);
      return;
    }
    if (hidden.value) return review(true);
    const issue = batchIssue(combined.value, invoice.value, props.itemized);
    if (issue) return message.warning(issue);
    if (props.itemized && !(await recheck())) return;
    finish(selected.value);
  }
  async function recheck() {
    // 跨关键词暂存的行可能在别处被开票。带入前一次复核整张草稿，不以候选覆盖用户已改的申报价和说明。
    const token = ++generation;
    const rows = combined.value;
    loading.value = true;
    try {
      const fresh = await tradeFeeApi.sources(props.kind, '', true, rows.map(keyOf));
      if (!current() || token !== generation) return false;
      const latest = new Map(fresh.map((row) => [keyOf(row), row]));
      const valid = (row: FeeSource) => {
        const now = latest.get(keyOf(row));
        return !!now && sameSource(row, now, true);
      };
      const index = rows.findIndex((row) => !valid(row));
      if (index < 0) return true;
      const stale = new Set(rows.filter((row) => !valid(row)).map(keyOf));
      candidates.value = candidates.value.filter((row) => !stale.has(keyOf(row)));
      replace(selected.value.filter(valid));
      if (!selected.value.length) {
        reviewing.value = false;
        table.value?.reset();
      }
      message.warning(
        index < (props.existing?.length ?? 0)
          ? '草稿第 ' + (index + 1) + ' 行已变化或不可用，请取消选择并核对原明细'
          : '部分来源已变化或不可用，已取消对应勾选，请重新核对'
      );
      return false;
    } catch (error) {
      if (current() && token === generation) {
        if ((error as { response?: { status?: number } }).response?.status === 403) {
          selected.value = candidates.value = [];
          selectedFrom.clear();
          reviewing.value = false;
          failed.value = true;
        }
        message.warning('来源复核失败，尚未带入，请重新查询');
        errorReporter.captureError(error);
      }
      return false;
    } finally {
      if (current() && token === generation) loading.value = false;
    }
  }
  function cancel() {
    active = false;
    ++generation;
    emit('cancel');
  }

  function reset() {
    status.value = 'CONFIRMED';
    term.value = '';
    clearQuery();
  }
  function clearQuery() {
    query.headerFilters = [];
    query.headerSort = undefined;
    table.value?.reset();
    if (!reviewing.value) lookup();
  }
  function lookup() {
    query.keyword = term.value.trim();
    query.pageNum = 1;
    query.status = status.value;
    void load();
  }
  function queryChanged() {
    if (!workshop.value) return;
    query.pageNum = 1;
    void load();
  }
  function changePage(page: number, size: number) {
    query.pageNum = query.pageSize === size ? page : 1;
    query.pageSize = size;
    void load();
  }
  const workshopField = (field: string) => (field === 'sourceNumber' ? 'number' : 'inspectionQty');
  async function load() {
    if (!current() || reviewing.value) return;
    const token = ++generation;
    loading.value = true;
    failed.value = false;
    list.locate(undefined);
    visible.value = candidates.value = [];
    try {
      if (workshop.value) {
        // 检验单为服务端分页，表头查询使用质检原字段，不在一页数据里做假筛选。
        const { data } = await workshopApi.page({
          ...query,
          headerSort: query.headerSort && { ...query.headerSort, field: workshopField(query.headerSort.field) },
          headerFilters: query.headerFilters?.map((filter) => ({ ...filter, field: workshopField(filter.field) })),
        });
        if (!current() || token !== generation) return;
        total.value = data.total;
        candidates.value = data.list
          .filter((task) => task.number && task.inspectionQty)
          .map((task) => ({
            sourceId: task.id,
            sourceVersion: task.version,
            sourceNumber: task.number!,
            goods: '车间检验',
            quantity: task.inspectionQty!,
          }));
        return;
      }
      const data = props.itemized
        ? await tradeFeeApi.sources(props.kind, query.keyword ?? '', true)
        : await tradeFeeApi.sources(props.kind, query.keyword ?? '');
      if (!current() || token !== generation) return;
      const latest = new Map(data.map((row) => [keyOf(row), row]));
      const keep = selected.value.filter((row) => {
        const next = latest.get(keyOf(row));
        // 其他关键词不一定命中这行。同一查询刷新后已不再返回的记录不能沿用旧快照。
        if (!next) return selectedFrom.get(keyOf(row)) !== (query.keyword ?? '');
        return sameSource(row, next, !!props.itemized);
      });
      if (keep.length !== selected.value.length) {
        replace(keep);
        message.warning('已取消来源发生变化的选择，请重新核对');
      }
      candidates.value = data;
    } catch (error) {
      if (!current() || token !== generation) return;
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        selected.value = [];
        selectedFrom.clear();
      }
      failed.value = true;
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (current() && token === generation) loading.value = false;
    }
  }
  onMounted(lookup);
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (workshop.value && !PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) changePage(1, PAGE_SIZE);
    }
  );
  onBeforeUnmount(() => {
    active = false;
    ++generation;
  });
</script>
<style scoped>
  .trade-picker,
  .source-query,
  .source-hint {
    min-width: 0;
  }
  .trade-picker:focus {
    outline: none;
  }
  .customer {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .source-query,
  .source-hint {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .source-query {
    padding-bottom: 12px;
  }
  .source-query :deep(.ant-input-affix-wrapper) {
    flex: 1 1 154px;
    min-width: 0;
    max-width: 328px;
  }
  .source-link {
    width: 100%;
    height: auto;
    padding: 0;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.5;
    text-align: left;
  }
  .source-foot {
    text-align: left;
  }
  .source-hint,
  .unavailable {
    color: var(--di-secondary);
  }
  .source-hint {
    margin-top: 8px;
    font-size: 13px;
  }
  .trade-picker :deep(.ant-table-cell) {
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
  }
  .trade-picker :deep(.table-operate-block) {
    align-items: center;
  }
</style>
