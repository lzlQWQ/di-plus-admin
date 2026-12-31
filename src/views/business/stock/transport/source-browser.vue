<template>
  <a-modal
    :open="open"
    :title="'选择装运货品 · ' + sources[context.type]"
    :width="900"
    :mask-closable="false"
    @cancel="cancel"
  >
    <div class="source-browser" @input.stop @change.stop>
      <div class="source-search">
        <a-input-search
          v-if="!review"
          v-model:value="keyword"
          placeholder="按单号或批号搜索"
          aria-label="按单号或批号搜索装运货品"
          :maxlength="120"
          allow-clear
          enter-button="查询"
          :loading="loading"
          @search="search"
        />
        <a-button v-if="!review" @click="reset">重置</a-button>
        <a-button v-if="review" :disabled="loading" @click="switchView(false)">继续选货</a-button>
        <span v-if="review">确认时带入全部已选货品。勾选仅用于移除本页货品，翻页后清空待移除项。</span>
      </div>
      <a-alert v-if="failed && !review" type="error" show-icon message="来源查询失败，请重试">
        <template #action><a-button @click="search">重试</a-button></template>
      </a-alert>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        :key="review ? 'review' : 'source'"
        ref="detailTable"
        v-bind="review ? list.table : { ...list.table, rowSelection: selection }"
        :table-id="review ? TABLE_ID_CONST.BUSINESS.STOCK_TRANSPORT_SELECTED : TABLE_ID_CONST.BUSINESS.STOCK_TRANSPORT_SOURCE"
        row-key="value"
        :columns="columns"
        :data-source="rows"
        :pagination="false"
        :local-page="localPage"
        :loading="loading"
        :empty-hint="review ? '可返回继续选货' : '请核对单号、批号和来源权限'"
        :scroll="{ x: 'max-content', y: 'min(42dvh, 420px)' }"
        size="small"
        bordered
        @local-rows="syncRows"
        @query-change="queryChanged"
      >
        <template #action>
          <a-button v-if="review" danger :disabled="loading || !list.selected.length" @click="remove">移除本页所选（{{ list.selected.length }}）</a-button>
          <a-button v-if="detailTable?.hasQuery" @click="reveal(0)">清除查排</a-button>
          <a-button v-if="references.failed.value" type="link" @click="references.retry">重试读取来源字段</a-button>
          <a-spin v-else-if="references.loading.value" size="small" :delay="150" aria-label="正在读取来源字段" />
          <span aria-live="polite">本单已有 {{ lines.length }} 行，已选 {{ picked.size }} 行，还可选 {{ remaining - picked.size }} 行</span>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'available'">{{ displayDecimal(record.available) }}</template>
          <template v-else-if="column.dataIndex === 'visibleRemaining'">{{ displayDecimal(record.visibleRemaining) }}</template>
          <template v-else-if="column.dataIndex === 'quantity'">{{ displayDecimal(quantity(record)) }}</template>
          <template v-else-if="column.dataIndex === 'status'">{{ status(record) }}</template>
        </template>
      </RecordTable>
      <div v-if="hasPages" class="query-table-page">
        <a-pagination
          :total="matched.length"
          :current="page"
          :page-size="size"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-less-items
          show-quick-jumper
          @change="switchPage"
        />
      </div>
      <div class="source-hint">
        <span v-if="!review">勾选或双击选择货品，翻页和搜索会保留已选项。</span>
        <span v-if="context.kind === 'CABINET'">销售出库与其装箱计划请勿重复装柜，合并外箱请选齐计划。</span>
        <span v-if="hasSuggestions">本范围余量仅扣减可见的同类任务，含本单。完结仍占量，作废后释放。恢复原行保留原数量。</span>
        保存时重新核对全部占用。
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="loading || failed || !picked.size || picked.size > remaining" @click="confirm">
          {{ review && loading ? '正在复核' : review ? '确认带入' : '核对已选' }}（{{ picked.size }}）
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { transportApi } from '/@/api/business/stock/transport/transport-api';
  import type { Candidate, Line } from '/@/api/business/stock/transport/transport-model';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { sources } from '/@/constants/business/stock/transport/transport-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';
  import { available, lineLimit, sameSource, sourceLine, suggestedQuantity, type SourceContext } from './source-selection';
  import { useTransportSources } from './transport-references';

  const props = defineProps<{ context: SourceContext; lines: Line[]; original: Line[] }>();
  const emit = defineEmits<{ add: [scope: SourceContext, items: Candidate[]]; cancel: [] }>();
  const scope = props.context;
  const session = captureSession();
  const open = ref(true);
  const review = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  const keyword = ref('');
  const candidates = shallowRef<Candidate[]>([]);
  const picked = reactive(new Map<Id, Candidate>());
  const shipment = ['SALE', 'ALLOCATE', 'PACKING'].includes(scope.type);
  // 只按已完成查询的原条件复核，不能用输入框里尚未检索的新字样。
  let searched = '';
  const terms = new Map<Id, string>();
  function drop(id: Id) {
    picked.delete(id);
    terms.delete(id);
  }
  const remaining = computed(() => lineLimit - props.lines.length);
  const rows = computed(() => (review.value ? [...picked.values()] : candidates.value));
  const hasSuggestions = computed(() => shipment && rows.value.some(row => row.visibleRemaining != null));
  const { detailTable, page, size, offset, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } = useDetailPage(rows);
  const currentPage = computed(() => matched.value.slice(offset.value, offset.value + size.value));
  const list = useRecordList<Candidate>(() => currentPage.value, {
    key: (item) => item.value,
    disabled: () => loading.value,
    open(item) {
      if (review.value || blocked(item)) return;
      if (picked.has(item.value)) return drop(item.value);
      picked.set(item.value, item);
      terms.set(item.value, searched);
    },
  });
  // 候选的跨页勾选由 picked 单独维护。核对时只在本页勾选待移除项。
  watch([page, size], () => {
    list.clear();
    list.locate(undefined);
  }, { flush: 'sync' });

  const included = (item: Candidate) => !!sourceLine(props.lines, scope.type, item.value);
  const prior = (item: Candidate) => sourceLine(props.original, scope.type, item.value);
  const usable = (item: Candidate) => available(item, prior(item));
  const quantity = (item: Candidate) => (included(item) || !usable(item) ? undefined : suggestedQuantity(item, prior(item)));
  function status(item: Candidate) {
    if (included(item)) return '已在本单';
    if (!usable(item)) return !prior(item) && displayDecimal(item.visibleRemaining) === '0' ? '可见余量用尽' : '不可用';
    if (prior(item)) return '恢复原行';
    return '新增';
  }
  // 当前检索集与核对页分别取数，翻页仅改变本地渲染，列查排仍针对完整匹配集。
  const rowAnchors = useReferenceAnchors();
  const references = useTransportSources<Candidate>({
    rows: () => rows.value, selectedType: () => scope.type, kind: () => scope.kind, view: 'list',
    enabled: () => open.value && !loading.value && !failed.value && isCurrentSession(session) && rowAnchors.visible('label'),
  });
  const columns = computed(() => [
    { title: '来源单据或批次', dataIndex: 'label', width: 298, configurable: false },
    { title: '来源量', dataIndex: 'available', width: 170, ...detailHeader<Candidate>(true, (row) => row.available) },
    ...(hasSuggestions.value ? [{
      title: '本范围余量', dataIndex: 'visibleRemaining', width: 150, ...detailHeader<Candidate>(true, (row) => row.visibleRemaining),
    }] : []),
    { title: '带入数量', dataIndex: 'quantity', width: 170, ...detailHeader(true, quantity) },
    { title: '带入方式', dataIndex: 'status', width: 125, headerValue: status },
    ...references.saleColumns.value,
    ...references.columns.value,
  ]);
  function blocked(item: Candidate) {
    return loading.value || included(item) || !usable(item) || (picked.size >= remaining.value && !picked.has(item.value));
  }
  const selection = computed(() => ({
    selectedRowKeys: [...picked.keys()],
    getCheckboxProps: (item: Candidate) => ({ disabled: blocked(item) }),
    onChange(keys: Id[]) {
      if (loading.value || review.value || !current()) return;
      // Ant 只回传本页的勾选。只用当前查排页更新集合，其他关键词、其他页的选择留待统一核对。
      const next = new Set(keys);
      const updated = new Map(picked);
      for (const item of currentPage.value) {
        if (!next.has(item.value)) updated.delete(item.value);
        else if (!included(item) && usable(item)) updated.set(item.value, item);
      }
      if (updated.size > remaining.value) return void message.warning('本单最多 50 行，请减少本次勾选数量');
      for (const id of picked.keys()) if (!updated.has(id)) drop(id);
      updated.forEach((item, id) => {
        if (!picked.has(id)) terms.set(id, searched);
        picked.set(id, item);
      });
    },
  }));

  let sequence = 0;
  function cancel() {
    if (!open.value) return;
    open.value = false;
    emit('cancel');
  }
  function current() {
    if (open.value && !isCurrentSession(session)) cancel();
    return open.value;
  }
  watch(() => props.context, cancel, { flush: 'sync' });
  onBeforeUnmount(() => { open.value = false; });
  onMounted(search);
  function uniqueRows(items: Candidate[]) {
    if (!shipment) return items;
    const ids = new Set<Id>();
    const repeated = new Set<Id>();
    for (const row of items) {
      if (ids.has(row.value)) repeated.add(row.value);
      ids.add(row.value);
    }
    return items.filter(row => !repeated.has(row.value));
  }
  async function search() {
    if (!current() || review.value) return;
    const ticket = ++sequence;
    loading.value = true;
    failed.value = false;
    candidates.value = [];
    reveal(0);
    try {
      const term = keyword.value.trim();
      const { data } = await transportApi.sources(scope.type, term, scope.warehouseId);
      if (ticket !== sequence || !current()) return;
      searched = term;
      candidates.value = uniqueRows(data);
      // 不同检索条件可以交叉选货。用同一条件回查时，消失或重复的来源也要撤下。
      let changed = 0;
      for (const [id, old] of picked) {
        const matches = data.filter(row => row.value === id);
        if (!matches.length && (!shipment || terms.get(id) !== term)) continue;
        if (matches.length !== 1 || !sameSource(old, matches[0])) {
          drop(id);
          changed++;
        }
      }
      if (changed) message.warning(changed + ' 项货品的来源信息已变化，请重新勾选');
    } catch (error) {
      if (ticket !== sequence || !current() || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  function reset() {
    keyword.value = '';
    void search();
  }
  function switchView(selected: boolean) {
    list.clear();
    list.locate(undefined);
    review.value = selected;
    reveal(0);
  }
  function remove() {
    if (!current() || !review.value || loading.value) return;
    for (const item of list.selected) drop(item.value);
    list.clear();
    if (!picked.size) switchView(false);
  }
  async function confirm() {
    if (!current() || loading.value || failed.value || !picked.size || picked.size > remaining.value) return;
    if (!review.value) return switchView(true);
    if (detailTable.value?.hasQuery) {
      reveal(0);
      return void message.info('已恢复全部已选货品，请核对后确认带入');
    }
    const selected = [...picked.values()];
    if (!shipment) return emit('add', scope, selected);
    const ticket = ++sequence;
    loading.value = true;
    try {
      // 同一关键词只复核一次。任一批次变化即停止，不把其余行部分写进草稿。
      for (const term of new Set(terms.values())) {
        const { data } = await transportApi.sources(scope.type, term, scope.warehouseId);
        if (ticket !== sequence || !current() || !review.value) return;
        const stale = selected.filter(item => {
          if (terms.get(item.value) !== term) return false;
          const matches = data.filter(candidate => candidate.value === item.value);
          return matches.length !== 1 || !sameSource(item, matches[0]) || !usable(item) || included(item);
        });
        if (stale.length) {
          for (const item of stale) drop(item.value);
          candidates.value = uniqueRows(data);
          searched = term;
          keyword.value = term;
          switchView(false);
          return void message.warning(stale.length + ' 项货品的来源、权限或余量已变化，请重新勾选');
        }
      }
      if (current() && selected.length <= remaining.value && selected.every(item => terms.has(item.value))) {
        emit('add', scope, selected);
      }
    } catch (error) {
      if (ticket !== sequence || !current() || isStaleSessionError(error)) return;
      // 失去来源权限时不能在核对页继续显示上次结果。
      picked.clear();
      terms.clear();
      candidates.value = [];
      failed.value = true;
      switchView(false);
      errorReporter.captureError(error);
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
</script>

<style scoped>
  .source-browser { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .source-search { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .source-search .ant-input-search { width: min(340px, 100%); }
  .source-hint { color: var(--ant-color-text-secondary, inherit); }
</style>
