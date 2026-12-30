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
        <a-button v-if="review" @click="switchView(false)">继续选货</a-button>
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
        :loading="loading && !review"
        :empty-hint="review ? '可返回继续选货' : '请核对单号、批号和来源权限'"
        :scroll="{ x: 'max-content', y: 'min(42dvh, 420px)' }"
        size="small"
        bordered
        @local-rows="syncRows"
        @query-change="queryChanged"
      >
        <template #action>
          <a-button v-if="review" danger :disabled="!list.selected.length" @click="remove">移除本页所选（{{ list.selected.length }}）</a-button>
          <a-button v-if="detailTable?.hasQuery" @click="reveal(0)">清除查排</a-button>
          <a-button v-if="references.failed.value" type="link" @click="references.retry">重试读取来源字段</a-button>
          <a-spin v-else-if="references.loading.value" size="small" :delay="150" aria-label="正在读取来源字段" />
          <span aria-live="polite">本单已有 {{ lines.length }} 行，已选 {{ picked.size }} 行，还可选 {{ remaining - picked.size }} 行</span>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'available'">{{ displayDecimal(record.available) }}</template>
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
        来源量供参考，保存时重新核对额度。
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="loading || failed || !picked.size || picked.size > remaining" @click="confirm">
          {{ review ? '确认带入' : '核对已选' }}（{{ picked.size }}）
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
  import { available, lineLimit, sourceLine, type SourceContext } from './source-selection';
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
  const remaining = computed(() => lineLimit - props.lines.length);
  const rows = computed(() => (review.value ? [...picked.values()] : candidates.value));
  const { detailTable, page, size, offset, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } = useDetailPage(rows);
  const currentPage = computed(() => matched.value.slice(offset.value, offset.value + size.value));
  const list = useRecordList<Candidate>(() => currentPage.value, {
    key: (item) => item.value,
    disabled: () => loading.value,
    open(item) {
      if (review.value || blocked(item)) return;
      if (picked.has(item.value)) picked.delete(item.value);
      else picked.set(item.value, item);
    },
  });
  // 候选的跨页勾选由 picked 单独维护。核对时只在本页勾选待移除项。
  watch([page, size], () => {
    list.clear();
    list.locate(undefined);
  }, { flush: 'sync' });

  const included = (item: Candidate) => !!sourceLine(props.lines, scope.type, item.value);
  const prior = (item: Candidate) => sourceLine(props.original, scope.type, item.value);
  const quantity = (item: Candidate) => (included(item) || !available(item) ? undefined : prior(item)?.quantity ?? item.available);
  function status(item: Candidate) {
    if (included(item)) return '已在本单';
    if (!available(item)) return '不可用';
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
    { title: '带入数量', dataIndex: 'quantity', width: 170, ...detailHeader(true, quantity) },
    { title: '带入方式', dataIndex: 'status', width: 125, headerValue: status },
    ...references.columns.value,
  ]);
  function blocked(item: Candidate) {
    return loading.value || included(item) || !available(item) || (picked.size >= remaining.value && !picked.has(item.value));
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
        else if (!included(item) && available(item)) updated.set(item.value, item);
      }
      if (updated.size > remaining.value) return void message.warning('本单最多 50 行，请减少本次勾选数量');
      picked.clear();
      updated.forEach((item, id) => picked.set(id, item));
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
  async function search() {
    if (!current() || review.value) return;
    const ticket = ++sequence;
    loading.value = true;
    failed.value = false;
    candidates.value = [];
    reveal(0);
    try {
      const { data } = await transportApi.sources(scope.type, keyword.value.trim(), scope.warehouseId);
      if (ticket !== sequence || !current()) return;
      candidates.value = data;
      // 重新检索发现来源量或已授权归属变化时，撤下对应项请用户重新核对。
      let changed = 0;
      for (const item of data) {
        const old = picked.get(item.value);
        if (old && (old.label !== item.label || displayDecimal(old.available) !== displayDecimal(item.available) ||
          old.sourceParentKind !== item.sourceParentKind || old.sourceParentId !== item.sourceParentId ||
          old.itemId !== item.itemId || old.skuId !== item.skuId)) {
          picked.delete(item.value);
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
    if (!current() || !review.value) return;
    for (const item of list.selected) picked.delete(item.value);
    list.clear();
    if (!picked.size) switchView(false);
  }
  function confirm() {
    if (!current() || loading.value || failed.value || !picked.size || picked.size > remaining.value) return;
    if (!review.value) return switchView(true);
    if (detailTable.value?.hasQuery) {
      reveal(0);
      return void message.info('已恢复全部已选货品，请核对后确认带入');
    }
    emit('add', scope, [...picked.values()]);
  }
</script>

<style scoped>
  .source-browser { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .source-search { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .source-search .ant-input-search { width: min(340px, 100%); }
  .source-hint { color: var(--ant-color-text-secondary, inherit); }
</style>
