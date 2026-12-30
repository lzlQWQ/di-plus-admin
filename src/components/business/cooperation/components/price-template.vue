<template>
  <a-modal
    :open="true"
    :title="source ? '核对工价 · ' + source.number : '选择工价来源'"
    width="min(1020px, 96vw)"
    :mask-closable="false"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    @cancel="close"
  >
    <div class="price-content">
      <a-alert v-if="failure" :message="failure" type="error" show-icon />
      <template v-if="!source">
        <RecordTable
          @column-visibility="sourceAnchors.changed"
          key="sources"
          :table-id="TABLE_ID_CONST.BUSINESS.COOPERATION_PRICE_SOURCE"
          row-key="id"
          :columns="columns"
          :data-source="rows"
          :loading="loading"
          :query="headers"
          :custom-row="list.customRow"
          :row-selection="{ type: 'radio', selectedRowKeys: list.current ? [list.current.id] : [], onChange: pick }"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'min(42dvh, 420px)' }"
          size="small"
          bordered
          @query-change="search"
        >
          <template #action>
            <a-input-search
              v-model:value="keyword"
              :maxlength="100"
              :disabled="loading"
              allow-clear
              placeholder="输入部分或完整加工单号"
              aria-label="工价来源单号"
              enter-button="查询"
              style="width: min(300px, 100%)"
              @search="search"
            />
            <a-button :disabled="loading" @click="reset">重置</a-button>
            <span>仅显示同加工厂、同外发工序的已审核加工单</span>
          </template>
          <template #emptyText>未找到符合条件的已审核外协加工单，请核对加工厂、外发工序和筛选条件</template>
        </RecordTable>
        <div class="query-table-page">
          <span>双击来源单可核对已选的 {{ targets.length }} 行产出</span>
          <a-pagination
            :current="pageNum"
            :page-size="pageSize"
            :total="total"
            :disabled="loading"
            show-size-changer
            show-less-items
            show-quick-jumper
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            @change="page"
          />
        </div>
      </template>
      <template v-else>
        <small v-if="sourceSummary" class="source-summary">{{ sourceSummary }}</small>
        <RecordTable
          @column-visibility="previewAnchors.changed"
          key="preview"
          ref="detailTable"
          :table-id="TABLE_ID_CONST.BUSINESS.COOPERATION_PRICE_PREVIEW"
          row-key="key"
          :columns="previewColumns"
          :data-source="preview"
          :loading="loading"
          :row-selection="{ selectedRowKeys: selected, getCheckboxProps: checkbox, onChange: select }"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'min(44dvh, 440px)' }"
          size="small"
          bordered
          @local-rows="syncRows"
        >
          <template #action>
            <strong>已选产出 {{ targets.length }} 行，可改 {{ available.length }} 行</strong>
            <span>按款号、颜色、尺码匹配。确认后只修改本次勾选的草稿工价。</span>
          </template>
          <template #bodyCell="{ column, record }">
            <a-tag v-if="column.dataIndex === 'result'" :color="record.selectable ? 'blue' : 'default'">{{ record.result }}</a-tag>
            <template v-else>{{ record[column.dataIndex] || '—' }}</template>
          </template>
          <template #emptyText>没有符合筛选条件的产出行</template>
        </RecordTable>
      </template>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">取消</a-button>
        <template v-if="source">
          <a-button :disabled="loading" @click="back">重选来源</a-button>
          <a-button type="primary" :loading="loading" :disabled="loading || !chosen.length" @click="confirm">
            确认套用（{{ chosen.length }}）
          </a-button>
          <a-button v-if="detailTable?.hasQuery" :disabled="loading" type="link" @click="detailTable.reset()">清除筛选与排序</a-button>
        </template>
        <a-button v-else type="primary" :loading="loading && !!list.current" :disabled="loading || !list.current" @click="inspect(list.current)">
          核对工价
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { canView, cooperationApi, type DocumentRow } from '/@/api/business/cooperation/cooperation-api';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { priceMatches, type PriceChange, type PriceTarget } from '/@/components/business/cooperation/components/price-template';
  import { useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { referenceText, useCooperationFields, useProjection } from '../references';

  const props = defineProps<{ factoryId: string; processId: string; targets: PriceTarget[] }>();
  const emit = defineEmits<{ close: []; apply: [changes: PriceChange[]] }>();
  type Match = ReturnType<typeof priceMatches>[number];
  const api = cooperationApi('process');
  const session = captureSession();
  let epoch = 0;
  const current = (token: number) => token === epoch && isCurrentSession(session);
  const loading = ref(false);
  const failure = ref('');
  const keyword = ref('');
  const headers = reactive<HeaderQuery>({});
  const pageNum = ref(1);
  const pageSize = ref(PAGE_SIZE);
  const total = ref(0);
  const rows = shallowRef<DocumentRow[]>([]);
  const source = shallowRef<DocumentRow>();
  const list = useRecordList(() => rows.value, { disabled: () => loading.value, open: inspect });
  const readable = () => !loading.value && !failure.value && current(epoch) && canView('process', 'number') && canView('process', 'status');
  const sourceAnchors = useReferenceAnchors();
  const previewAnchors = useReferenceAnchors();
  const sourceFields = useProjection<DocumentRow>({
    source: 'cooperationProcess', label: '工价来源', slot: 'priceSource', view: 'list',
    rows: () => rows.value, id: row => row.id, enabled: () => !source.value && readable() && sourceAnchors.visible('number'),
  });
  const headerFields = useCooperationFields<DocumentRow>({
    kind: 'process', fields: ['factoryId', 'processId', 'productionId'], rows: () => rows.value, view: 'list',
    visible: field => !source.value && readable() && sourceAnchors.visible(field.replace(/Id$/, 'Name')),
  });
  const sourceDetails = useProjection<DocumentRow>({
    source: 'cooperationProcess', label: '工价来源', slot: 'priceSourceDetail',
    rows: () => source.value ? [source.value] : [], id: row => row.id, enabled: () => !!source.value && readable(),
  });
  const sourceSummary = computed(() => source.value && referenceText(sourceDetails.value, source.value));
  const columns = computed(() => [
    { dataIndex: 'number', title: '加工单号', width: 200, configurable: false },
    ...(canView('process', 'date') ? [{ dataIndex: 'date', title: '开单日期', width: 135 }] : []),
    { dataIndex: 'factoryName', title: '加工厂', width: 200 },
    { dataIndex: 'processName', title: '外发工序', width: 165 },
    ...(canView('process', 'productionId') ? [{ dataIndex: 'productionName', title: '生产订单', width: 175 }] : []),
    ...sourceFields.value,
    ...headerFields.value,
  ]);
  const preview = computed(() => priceMatches(props.targets, source.value?.lines || []));
  const styleFields = useCooperationFields<Match>({
    kind: 'process', fields: ['styleId'], rows: () => preview.value,
    visible: () => !!source.value && readable() && previewAnchors.visible('styleName'),
  });
  const previewColumns = computed(() => [
    { dataIndex: 'lineNo', title: '产出行', width: 86, ...detailHeader(true, (row: Match) => row.lineNo) },
    { dataIndex: 'styleName', title: '款号', width: 195 },
    { dataIndex: 'color', title: '颜色', width: 100 },
    { dataIndex: 'size', title: '尺码', width: 92 },
    { dataIndex: 'oldPrice', title: '原工价', width: 130, align: 'right', configurable: false, ...detailHeader(true, (row: Match) => row.oldPrice) },
    { dataIndex: 'newPrice', title: '来源工价', width: 130, align: 'right', configurable: false, ...detailHeader(true, (row: Match) => row.newPrice) },
    { dataIndex: 'result', title: '匹配结果', width: 150, configurable: false },
    ...styleFields.value,
  ]);
  const selected = ref<string[]>([]);
  const available = computed(() => preview.value.filter((row) => row.selectable));
  const { detailTable, matched, syncRows } = useDetailPage(preview, selected, (row) => row.key);
  const chosen = computed(() => {
    const keys = new Set(selected.value);
    return matched.value.filter((row) => row.selectable && keys.has(row.key));
  });

  function checkbox(row: Match) {
    return { disabled: loading.value || !row.selectable };
  }
  function select(keys: string[]) {
    if (loading.value) return;
    const allowed = new Set(matched.value.filter((row) => row.selectable).map((row) => row.key));
    selected.value = keys.filter((key) => allowed.has(key));
  }
  function pick(keys: string[]) {
    if (!loading.value) list.locate(keys[0]);
  }
  function eligible(row: DocumentRow) {
    return row.id && row.number && row.status === 'APPROVED' && row.factoryId === props.factoryId && row.processId === props.processId;
  }
  function reset() {
    keyword.value = '';
    headers.headerFilters = undefined;
    headers.headerSort = undefined;
    search();
  }
  function search() {
    page(1, pageSize.value);
  }
  async function page(num: number, size: number) {
    if (source.value || !current(epoch)) return;
    pageNum.value = pageSize.value === size ? num : 1;
    pageSize.value = size;
    const token = ++epoch;
    list.locate(undefined);
    loading.value = true;
    rows.value = [];
    total.value = 0;
    failure.value = '';
    try {
      const { data } = await api.page({
        ...headers,
        pageNum: pageNum.value,
        pageSize: size,
        keyword: keyword.value.trim() || undefined,
        factoryId: props.factoryId,
        processId: props.processId,
        status: 'APPROVED',
      });
      if (!current(token)) return;
      if (!data.list.every(eligible)) {
        failure.value = '来源单与当前加工厂、工序或审核状态不符，请重新查询';
        return;
      }
      rows.value = data.list;
      total.value = data.total;
    } catch {
      if (current(token)) failure.value = '工价来源读取失败，请重新查询';
    } finally {
      if (current(token)) loading.value = false;
    }
  }

  // 首次打开和确认时分别核对来源。取消或切换会话后，迟到的详情不能覆盖草稿。
  async function inspect(row?: DocumentRow) {
    if (!row?.id || loading.value || source.value || !rows.value.includes(row) || !current(epoch)) return;
    const data = await read(row);
    if (!data) return;
    source.value = data;
    selected.value = available.value.map((item) => item.key);
  }
  async function read(row: DocumentRow) {
    if (!row.id || !eligible(row)) return;
    const token = ++epoch;
    loading.value = true;
    failure.value = '';
    try {
      const { data } = await api.detail(row.id);
      if (!current(token)) return;
      if (!eligible(data) || row.id !== data.id || row.number !== data.number || row.version !== data.version) {
        failure.value = '来源单已变化，请重新查询后核对工价';
        return;
      }
      return data;
    } catch {
      if (current(token)) failure.value = '来源单读取失败，请检查权限或重试';
    } finally {
      if (current(token)) loading.value = false;
    }
  }
  async function confirm() {
    if (!source.value || !chosen.value.length || loading.value || !current(epoch)) return;
    const items = chosen.value;
    const latest = await read(source.value);
    if (!latest) return;
    const prices = new Map(priceMatches(props.targets, latest.lines || []).map((row) => [row.key, row]));
    if (items !== chosen.value || items.some((row) => !prices.get(row.key)?.selectable || prices.get(row.key)?.newPrice !== row.newPrice)) {
      failure.value = '所选行或来源工价已变化，请重新核对';
      return;
    }
    emit('apply', items.map((row) => ({ key: row.key, price: row.newPrice! })));
  }
  function back() {
    source.value = undefined;
    selected.value = [];
    if (!PAGE_SIZE_OPTIONS.includes(String(pageSize.value))) page(1, PAGE_SIZE);
    else if (failure.value) search();
  }
  function close() {
    ++epoch;
    emit('close');
  }
  watch(() => PAGE_SIZE_OPTIONS.join(','), () => {
    if (!PAGE_SIZE_OPTIONS.includes(String(pageSize.value))) page(1, PAGE_SIZE);
  });
  onMounted(search);
  onBeforeUnmount(() => ++epoch);
</script>

<style scoped>
  .source-summary {
    color: var(--di-secondary);
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .price-content {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .price-content :deep(.table-btn-block) { margin-bottom: 0; }
</style>
