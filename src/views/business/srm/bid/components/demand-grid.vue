<template>
  <div ref="host" class="demand-grid variant" :inert="busy || undefined" data-change-field="lines">
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="detailTable"
      aria-label="询价需求明细"
      :table-id="TABLE_ID_CONST.BUSINESS.SRM_BID_DEMAND"
      :columns="[...columns, ...categoryColumns, ...pricingColumns, ...processColumns]"
      :data-source="rows"
      :local-page="localPage"
      :custom-row="customRow"
      :scroll="{ x: 'max-content', y: 'clamp(180px, 34dvh, 440px)' }"
      :pagination="false"
      row-key="key"
      size="small"
      bordered
      @local-rows="syncRows"
      @rows-change="alignSelection"
      @query-change="changeQuery"
    >
      <template #action>
        <slot />
        <span class="count">{{
          matched.length === rows.length ? '共 ' + rows.length + ' 行' : '显示 ' + matched.length + ' / ' + rows.length + ' 行'
        }}</span>
        <a-button v-if="detailTable?.hasQuery" :disabled="busy" @click="reset">重置筛选和排序</a-button>
      </template>
      <template #bodyCell="{ record, column }">
        <span v-if="column.dataIndex === 'idx'" class="number">{{ numbers.get(record.key) }}</span>
        <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="editable && !busy" />
        <template v-else-if="column.dataIndex === 'process'">
          <button v-if="editable && record.kind" type="button" class="detail-link" :disabled="busy" @click="editDetail(record, 'process')">
            {{ processText(record) || '填写工艺参数' }}
          </button>
          <template v-else>{{ processText(record) || '—' }}</template>
          <FilePreview
            v-if="docId && showArtwork(record) && record.artwork"
            :key="record.artwork.id"
            :file-list="[record.artwork]"
            :content-reader="fileReader(record.artwork)"
          />
        </template>
        <template v-else-if="view(column.dataIndex)">
          <button
            v-if="editable && column.dataIndex === 'categoryName' && create('categoryId')"
            type="button"
            class="detail-link"
            :disabled="busy"
            @click="editDetail(record, 'categoryId')"
          >
            {{ record.categoryName || '选择供货分类' }}
          </button>
          <EnumSelect
            v-else-if="editable && column.dataIndex === 'kind' && create('kind')"
            enum-name="SRM_BID_KIND_ENUM"
            :value="record.kind"
            :aria-label="inputLabel(record, 'kind')"
            :hidden-option="hiddenKinds"
            :disabled="busy"
            @update:value="emit('kind', record.key, $event)"
          />
          <DecimalNumber
            v-else-if="editable && column.dataIndex === 'quantity' && create('quantity')"
            v-model:value="record.quantity"
            :aria-label="inputLabel(record, 'quantity')"
            :controls="false"
            :min="0"
            :disabled="busy"
            placeholder="大于零"
          />
          <a-input
            v-else-if="editable && column.dataIndex === 'unitName' && create('unitName')"
            v-model:value.trim="record.unitName"
            :aria-label="inputLabel(record, 'unitName')"
            :disabled="busy"
            :maxlength="32"
            :placeholder="record.kind === 'TRIM' ? '米、厘米' : '件、个'"
          />
          <span v-else :class="{ number: column.dataIndex === 'quantity' }">{{ cell(record, column.dataIndex) || '—' }}</span>
        </template>
      </template>
      <template #emptyText>{{ rows.length ? '没有符合筛选条件的需求行' : '暂无可见需求行' }}</template>
    </RecordTable>
    <div v-if="hasPages" class="query-table-page">
      <span class="record-count">{{ selected ? '当前第 ' + numbers.get(selected) + ' 行' : '未选行' }}</span>
      <a-pagination
        :current="page"
        :page-size="size"
        :total="matched.length"
        :disabled="busy"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        show-size-changer
        show-less-items
        show-quick-jumper
        @change="switchPage"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onMounted, shallowRef, toRef } from 'vue';
  import { createBidFileReader } from '/@/api/business/srm/bid/bid-api';
  import { bidAccess, type BidLine, type Kind } from '/@/api/business/srm/bid/bid-model';
  import { useSrmReference } from '/@/components/business/srm/references';
  import { labels, lineStates, processFields, SRM_BID_KIND_ENUM } from '/@/constants/business/srm/bid/bid-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import { masterRow } from '/@/components/framework/record-list/master-row';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';

  type Row = Partial<BidLine> & { key: string };
  const props = defineProps<{ rows: Row[]; docId?: Id; busy: boolean; editable: boolean; hiddenKinds: string[] }>();
  const selected = defineModel<string>('selected', { required: true });
  const emit = defineEmits<{ kind: [key: string, kind?: Kind]; editDetail: [field: string] }>();
  const { view, create } = bidAccess(useUserStore());
  const rowAnchors = useReferenceAnchors();
  const categoryColumns = useSrmReference<Row>({
    source: 'srmDirectory', slot: 'category', label: '供货分类', view: 'detail',
    rows: () => props.rows, id: (row) => row.categoryId, enabled: () => view('lines') && view('categoryId') && rowAnchors.visible('categoryName'),
  });
  const pricingColumns = useSrmReference<Row>({
    source: 'materialPricing', slot: 'pricing', label: '采购价', view: 'detail', rows: () => props.rows,
    id: (row) => row.pricingId, enabled: () => !!props.docId && view('lines') && view('pricingId') && rowAnchors.ready.value,
  });
  const processColumns = useSrmReference<Row>({
    source: 'cooperationProcess', slot: 'process', label: '外协加工单', view: 'detail', rows: () => props.rows,
    id: (row) => row.cooperationId, enabled: () => !!props.docId && view('lines') && view('cooperationId') && rowAnchors.ready.value,
  });
  const rowFields = useRowColumns();
  const fileReader = computed(() => createBidFileReader(props.docId));
  const host = shallowRef<HTMLElement>();
  const numbers = computed(() => new Map(props.rows.map((row, index) => [row.key, index + 1])));
  const {
    detailTable,
    page,
    size,
    hasPages,
    matched,
    localPage,
    switchPage,
    queryChanged,
    syncRows,
    reveal: revealPage,
  } = useDetailPage(toRef(props, 'rows'));
  const inputLabel = (row: Row, key: string) => '第 ' + numbers.value.get(row.key) + ' 行' + labels[key];
  const showArtwork = (row: Row) => view('kind') && row.kind === 'EMBROIDERY' && view('artworkId');
  function processText(row: Row, filter = false) {
    if (!view('kind') || !row.kind) return '';
    return processFields[row.kind]
      .filter(view)
      .flatMap((key) => {
        if (key === 'artworkId') return !props.docId || filter ? row.artwork?.fileName || [] : [];
        const value = Reflect.get(row, key);
        return value == null || value === '' ? [] : [labels[key] + ' ' + (key === 'width' ? displayDecimal(value) : value)];
      })
      .join(' · ');
  }
  function cell(row: Row, key: string) {
    if (key === 'process') return processText(row, true);
    if (!view(key)) return '';
    if (key === 'kind') return row.kind && SRM_BID_KIND_ENUM[row.kind]?.desc;
    if (key === 'lineStatus') return row.lineStatus && lineStates[row.lineStatus];
    if (key === 'quantity') return displayDecimal(row.quantity);
    return Reflect.get(row, key);
  }
  // 本地筛选和排序读取正在编辑行的入焦值，避免用户键入第一位时行就被换走。
  const editing = shallowRef<Row>();
  function hold(row = props.rows.find((item) => item.key === selected.value)) {
    if (props.editable && detailTable.value?.hasQuery && row && row.key !== editing.value?.key) editing.value = { ...row };
  }
  function release(event: FocusEvent) {
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) editing.value = undefined;
  }
  const lookup = (row: Row) => (editing.value?.key === row.key ? editing.value : row);
  const columns = computed(() => {
    const fields: [string, number][] = [
      ['kind', 116],
      ['categoryName', 172],
      ['quantity', 126],
      ['unitName', 96],
      ['process', 216],
    ];
    if (props.docId) fields.push(['lineStatus', 138], ['roundNo', 96], ['deadline', 178]);
    return [
      { title: '行号', dataIndex: 'idx', fixed: 'left', width: 54, headerQuery: false },
      ...fields
        .filter(([key]) => (key === 'process' ? view('kind') && Object.values(processFields).flat().some(view) : view(key)))
        .map(([key, width]) => ({
          title: key === 'process' ? '规格与工艺参数' : labels[key],
          dataIndex: key,
          configurable: !!props.docId,
          width,
          customCell: () => ({ 'data-demand-column': key }),
          ...detailHeader(key === 'quantity' || key === 'roundNo', (row: Row) => cell(lookup(row), key)),
        })),
      ...rowFields.columns('lines').map((column) => ({
        ...column,
        customCell: () => ({ 'data-demand-column': column.dataIndex }),
        headerValue: column.headerValue ? (row: Row) => column.headerValue!(lookup(row)) : undefined,
      })),
    ];
  });

  function select(row: Row) {
    if (!props.busy && row.key !== selected.value) selected.value = row.key;
  }
  function editDetail(row: Row, field: string) {
    if (props.busy || !props.editable) return;
    select(row);
    emit('editDetail', field);
  }
  function customRow(row: Row, index: number) {
    const active = row.key === selected.value;
    return {
      ...masterRow(active, !selected.value && index === 0, () => select(row)),
      class: ['record-row', { 'record-row-even': index % 2 === 1 }],
      'aria-current': active || undefined,
      onFocusin() {
        select(row);
        hold(row);
      },
      onFocusout: release,
    };
  }
  function alignSelection(rows: Row[]) {
    if (props.busy || rows.some((row) => row.key === selected.value)) return;
    selected.value = rows[0]?.key ?? '';
  }
  function reset() {
    detailTable.value?.reset();
    changeQuery();
  }
  function changeQuery() {
    editing.value = undefined;
    queryChanged();
  }
  async function scrollCurrent(field?: string) {
    await nextTick();
    const row = host.value?.querySelector?.<HTMLTableRowElement>('tr[aria-current="true"]');
    if (!row) return;
    const cell = field && Array.from(row.cells).find((item) => item.dataset.demandColumn === field);
    if (cell) cell.querySelector<HTMLElement>('input,textarea,button')?.focus({ preventScroll: true });
    (cell || row).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function reveal(index: number, field?: string) {
    editing.value = undefined;
    revealPage(index);
    void scrollCurrent(field);
  }
  function retainSelection() {
    // 保存回读保留当前查询与排序。若原行不再匹配，使用当前结果页内的第一行。
    editing.value = undefined;
    const rows = matched.value;
    const index = rows.findIndex((row) => row.key === selected.value);
    if (index >= 0) page.value = Math.floor(index / size.value) + 1;
    else selected.value = rows[(page.value - 1) * size.value]?.key ?? rows[0]?.key ?? '';
  }
  // 删除前按表格当前筛选、排序取相邻行。唯一命中被删时暂不展示其他行的明细。
  function neighborBeforeRemoval() {
    const rows = matched.value;
    const index = rows.findIndex((row) => row.key === selected.value);
    return index < 0 ? '' : rows[index + 1]?.key ?? rows[index - 1]?.key ?? '';
  }
  // 首次打开可能定位到第二页的待审行。首屏渲染前先确定对应分页。
  const initial = (numbers.value.get(selected.value) ?? 1) - 1;
  revealPage(initial);
  onMounted(() => {
    if (initial > 0) void scrollCurrent();
  });
  defineExpose({ reveal, hold, release, retainSelection, neighborBeforeRemoval });
</script>
<style scoped>
  .demand-grid {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .demand-grid :deep(.ant-input-number),
  .demand-grid :deep(.ant-select) {
    width: 100%;
    min-width: 0;
  }
  .number {
    font-variant-numeric: tabular-nums;
  }
  .count {
    color: var(--di-secondary);
    white-space: nowrap;
  }
  .detail-link {
    width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    font: inherit;
    color: var(--di-link);
    text-align: left;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .detail-link:hover,
  .detail-link:focus-visible {
    text-decoration: underline;
  }
</style>
