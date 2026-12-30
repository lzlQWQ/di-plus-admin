<template>
  <div class="source-browser">
    <div class="source-documents">
      <div class="source-search">
        <a-input-search
          v-model:value="keyword"
          allow-clear
          enter-button="查询"
          :disabled="disabled"
          :maxlength="100"
          :placeholder="'搜索已审' + configs[kind][0] + '编号'"
          @search="search"
        />
        <a-button :disabled="disabled" @click="reset">重置</a-button>
      </div>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        :table-id="tableIds[kind]"
        :columns="[...columns, ...sourceFields]"
        :query="query"
        :loading="loading || disabled"
        :data-source="rows"
        row-key="id"
        :custom-row="list.customRow"
        :row-selection="selection"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'clamp(160px, 39dvh, 410px)' }"
        size="small"
        bordered
        @query-change="search"
      >
        <template #bodyCell="{ column, record, text }">
          <template v-if="column.dataIndex === 'number'">
            <strong>{{ record.number }}</strong>
            <div class="secondary">{{ subtitle(record) }}</div>
          </template>
          <template v-else>{{ text || '—' }}</template>
        </template>
        <template #emptyText><a-empty description="没有符合条件的已审单据" /></template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.current ? 1 : 0 }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="disabled || loading"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          size="small"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="paginate"
        />
      </div>
    </div>
    <div class="source-details">
      <div v-if="reading" role="status" class="reading"><a-spin /> 正在读取来源明细…</div>
      <template v-else-if="picked">
        <ReferenceValues :source="sampleModule(kind)" :label="configs[kind][0]" :id="picked.id" :enabled="access && !changed" />
        <slot />
      </template>
      <a-empty v-else :description="hint || '请选择一张已审核的' + configs[kind][0] + '查看明细'" />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { configs, sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import type { SourceKind } from '/@/api/business/sample/sample-drafts';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';

  import { sampleModule } from './references';

  const props = defineProps<{ kind: SourceKind | 'order'; draft: DocumentRow; disabled: boolean }>();
  const emit = defineEmits<{ pick: [value?: DocumentRow] }>();
  const user = useUserStore();
  const tableIds = {
    order: TABLE_ID_CONST.BUSINESS.SAMPLE_CRAFT_SOURCE,
    quote: TABLE_ID_CONST.BUSINESS.SAMPLE_HISTORY_SOURCE,
    progress: TABLE_ID_CONST.BUSINESS.SAMPLE_WAGE_PROGRESS_SOURCE,
    capacity: TABLE_ID_CONST.BUSINESS.SAMPLE_WAGE_CAPACITY_SOURCE,
  };
  const sameStyle = computed(() => props.kind === 'quote' || props.kind === 'order');
  const view = (key: string) => user.canViewField('sample' + props.kind[0].toUpperCase() + props.kind.slice(1), key);
  const access = computed(
    () =>
      user.permissionsReady &&
      user.hasPermission('sample:' + props.kind + ':query') &&
      view('status') &&
      view('number') &&
      (!sameStyle.value || (!!props.draft.styleId && view('styleId')))
  );
  const columns = computed(() => [
    { title: configs[props.kind][0] + '编号', dataIndex: 'number', width: 186, configurable: false },
    ...(view('date') ? [{ title: '业务日期', dataIndex: 'date', width: 132 }] : []),
  ]);
  function subtitle(row: DocumentRow) {
    if (sameStyle.value)
      return view('customerId') && user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name')
        ? row.customerName
        : undefined;
    return view('sourceId') && user.hasPermission('sample:order:query') && user.canViewField('sampleOrder', 'number') ? row.sourceName : undefined;
  }
  const rows = ref<DocumentRow[]>([]);
  const query = reactive<HeaderQuery & { pageNum: number; pageSize: number }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const keyword = ref('');
  const loadedKeyword = ref('');
  const loading = ref(false);
  const reading = ref(false);
  const picked = ref<DocumentRow>();
  const hint = ref('');
  const session = captureSession();
  let epoch = 0;
  const changed = computed(() => keyword.value.trim() !== loadedKeyword.value);
  const selectionDisabled = () => props.disabled || !access.value || loading.value || changed.value || !isCurrentSession(session);
  const list = useRecordList(() => rows.value, { disabled: selectionDisabled });
  const selection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: list.current ? [list.current.id] : [],
    getCheckboxProps: (row: DocumentRow) => ({ disabled: selectionDisabled() || !row.id, 'aria-label': '选择' + row.number }),
    onSelect: (row: DocumentRow) => {
      if (!selectionDisabled() && row.id) list.locate(row.id);
    },
  }));

  function clear() {
    ++epoch;
    reading.value = false;
    hint.value = '';
    list.locate(undefined);
    picked.value = undefined;
    emit('pick');
  }
  async function load() {
    if (props.disabled || !access.value || !isCurrentSession(session)) return;
    clear();
    const token = epoch;
    loadedKeyword.value = keyword.value.trim();
    loading.value = true;
    rows.value = [];
    total.value = 0;
    try {
      const { data } = await sampleApi(props.kind).page({
        ...query,
        keyword: loadedKeyword.value || undefined,
        status: 'APPROVED',
        ...(sameStyle.value ? { styleId: props.draft.styleId } : { employeeId: props.draft.employeeId }),
      });
      if (token !== epoch || !access.value || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function search() {
    query.pageNum = 1;
    void load();
  }
  function reset() {
    keyword.value = '';
    query.headerFilters = undefined;
    query.headerSort = undefined;
    search();
  }
  function paginate(page: number, size: number) {
    query.pageNum = changed.value || size !== query.pageSize ? 1 : page;
    query.pageSize = size;
    void load();
  }
  watch(
    keyword,
    () => {
      if (changed.value) {
        clear();
        loading.value = false;
        hint.value = '请查询后再选择来源';
      } else hint.value = '';
    },
    { flush: 'sync' }
  );
  watch(
    () => list.current,
    async (row) => {
      if (!row?.id || selectionDisabled()) return;
      const token = ++epoch;
      picked.value = undefined;
      emit('pick');
      reading.value = true;
      try {
        // 工序在样品订单详情的独立页签中。普通转单投影不提供这一组。
        const { data } = await sampleApi(props.kind).detail(row.id, props.kind !== 'order');
        if (token !== epoch || selectionDisabled()) return;
        if (
          data.id !== row.id ||
          data.version == null ||
          data.version !== row.version ||
          data.status !== 'APPROVED' ||
          (sameStyle.value && data.styleId !== props.draft.styleId)
        ) {
          hint.value = '来源单据已变化，请重新查询';
          message.warning(hint.value);
          list.locate(undefined);
          return;
        }
        picked.value = data;
        emit('pick', data);
      } catch (error) {
        if (token === epoch) {
          hint.value = '读取失败，请重选来源';
          list.locate(undefined);
        }
        throw error;
      } finally {
        if (token === epoch) reading.value = false;
      }
    },
    { flush: 'sync' }
  );
  watch(
    () => [props.kind, props.draft.styleId, props.draft.employeeId, access.value],
    () => {
      if (access.value) reset();
      else {
        clear();
        loading.value = false;
        rows.value = [];
        total.value = 0;
      }
    },
    { immediate: true }
  );
  onBeforeUnmount(() => ++epoch);

  const rowAnchors = useReferenceAnchors();
  const sourceFields = useSourceColumns<DocumentRow>(() => rows.value, () => access.value && !changed.value && rowAnchors.visible('number'), [
    { source: () => sampleModule(props.kind), slot: 'source', label: '来源单据', id: (row) => row.id },
    { source: 'customer', slot: 'customer', label: '客户', id: (row) => row.customerId,
      enabled: () => sameStyle.value && view('customerId') && user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name') },
    { source: 'sampleOrder', slot: 'sampleOrder', label: '样品订单', id: (row) => row.sourceId,
      enabled: () => !sameStyle.value && view('sourceId') && user.hasPermission('sample:order:query') && user.canViewField('sampleOrder', 'number') },
  ]);
</script>

<style scoped>
  .source-browser {
    display: grid;
    grid-template-columns: minmax(340px, 0.95fr) minmax(0, 2fr);
    gap: 16px;
  }
  .source-documents,
  .source-details {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .source-search {
    display: flex;
    gap: 8px;
    margin-bottom: 8px;
  }
  .secondary {
    color: var(--di-text-secondary);
  }
  .reading {
    text-align: center;
    margin: 48px auto;
  }
  @media (max-width: 880px) {
    .source-browser {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
