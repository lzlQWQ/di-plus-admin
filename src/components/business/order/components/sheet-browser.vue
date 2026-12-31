<template>
  <a-modal
    :open="true"
    :title="title"
    :width="group === 'productionBom' ? 1120 : 840"
    :mask-closable="false"
    :body-style="{ minHeight: '120px', maxHeight: 'calc(100dvh - 170px)', overflow: 'auto' }"
    centered
    @cancel="emit('cancel')"
  >
    <div v-if="loading" class="reading" role="status"><a-spin />正在读取可带入的资料…</div>
    <div v-else class="sheet-browser">
      <p class="source">{{ caption }}</p>
      <form class="finder" @submit.prevent.stop="search">
        <a-input
          v-model:value="term"
          :aria-label="placeholder"
          :placeholder="placeholder"
          allow-clear
          class="keyword"
          @keydown.enter="avoidComposition"
        />
        <a-button html-type="submit" type="primary">查询</a-button>
        <a-button @click="reset">重置</a-button>
      </form>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        ref="detailTable"
        :table-id="TABLE_ID_CONST.ORDER_SHEET_PICK[group]"
        :columns="[...columns, ...referenceFields, ...sizeFields]"
        :data-source="filtered"
        :local-page="localPage"
        row-key="key"
        :custom-row="list.customRow"
        :row-selection="whole ? undefined : selection"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'clamp(138px, calc(100dvh - 430px), 440px)' }"
        size="small"
        bordered
        empty-hint="可调整搜索条件或重置筛选"
        @query-change="page = 1"
        @local-rows="syncRows"
      >
        <template #action>
          <template v-if="!whole">
            <a-button :disabled="!available.length || allExceeded || selected.length === available.length" @click="selectAll">
              全选查询结果（{{ available.length }}）
            </a-button>
            <a-button :disabled="!selected.length" @click="checked = []">清空已选</a-button>
          </template>
          <span class="summary" role="status">{{ summary }}</span>
        </template>
        <template #bodyCell="{ record, column }">
          <a-tag v-if="column.dataIndex === 'kind'" :color="tag(record.kind)">{{ record.kind }}</a-tag>
          <template v-else>
            <span v-if="changed(record, column.dataIndex)" class="old"> {{ text(record.before, column.dataIndex) || '—' }} → </span>
            <span :class="{ changed: changed(record, column.dataIndex) }">{{ text(record.row, column.dataIndex) || '—' }}</span>
          </template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span v-if="whole">整版共 {{ rows.length }} 行</span>
        <span v-else>已选 {{ selected.length }} 行</span>
        <a-pagination
          v-if="hasPages"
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
        <span v-else>共 {{ matched.length }} 行</span>
      </div>
      <span class="notice" :class="{ caution: exceeded || hiddenVersion }" role="status">{{ notice }}</span>
    </div>
    <template #footer>
      <a-space wrap class="browser-footer">
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button :disabled="blocked" type="primary" @click="accept">
          {{ whole ? '整版带入' : '带入所选' }}{{ selected.length ? '（' + selected.length + '）' : '' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSheetColumns, useOrderColumns } from '/@/components/business/order/reference-columns';
  import { computed, ref } from 'vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import { childLabel, sheets, type PickSheet, type SheetCandidate, type SheetRow } from '/@/components/business/order/components/production-sheets';

  const props = defineProps<{
    group: PickSheet;
    title: string;
    caption: string;
    loading: boolean;
    rows: SheetCandidate[];
    existingCount: number;
    whole: boolean;
    visible: (field: string) => boolean;
  }>();
  const emit = defineEmits<{ cancel: []; confirm: [keys: string[]] }>();
  const numeric = new Set(['ratio', 'value', 'tolerance', 'quantity', 'lossRate', 'price']);
  const fields = {
    ratioPlans: ['po', 'color', 'sizeName', 'ratio'],
    measurements: ['position', 'sizeCode', 'value', 'tolerance', 'method', 'remark'],
    productionBom: [
      'materialId',
      'usageName',
      'quantity',
      'unitName',
      'lossRate',
      'styleColor',
      'styleSize',
      'po',
      'specName',
      'colorNumber',
      'price',
      'childItemId',
      'mateSource',
      'spareFlag',
      'remark',
    ],
  };
  const placeholder = computed(() =>
    props.group === 'ratioPlans' ? '搜索 PO、颜色或尺码' : props.group === 'measurements' ? '搜索部位、尺码或测量方法' : '搜索物料、部位、色码或 PO'
  );
  function text(row: SheetRow | undefined, key: string) {
    if (!row || !props.visible(key)) return '';
    if (key === 'materialId')
      return [props.visible('materialCode') && row.materialCode, props.visible('materialName') && row.materialName].filter(Boolean).join(' · ');
    if (key === 'childItemId') return childLabel(row);
    if (row[key] == null) return '';
    if (key === 'spareFlag') return row[key] ? '是' : '否';
    return numeric.has(key) ? displayDecimal(row[key]) : String(row[key]);
  }
  function changed(item: SheetCandidate, key: string) {
    return item.kind === '更新' && text(item.before, key) !== text(item.row, key);
  }
  const tag = (kind: SheetCandidate['kind']) => (kind === '更新' ? 'blue' : kind === '新增' ? 'green' : 'default');
  const columns = computed(() => {
    const labels: Record<string, string> = sheets[props.group].fields;
    return [
      { title: '处理', dataIndex: 'kind', width: 102, configurable: false },
      ...fields[props.group]
        .filter((key) => props.visible(key) && (!['remark', 'childItemId'].includes(key) || props.rows.some(({ row }) => !!row[key])))
        .map((key) => ({
          title: labels[key],
          dataIndex: key,
          width: ['materialId', 'method', 'remark'].includes(key) ? 214 : 144,
          align: numeric.has(key) ? 'right' : 'left',
          configurable:
            !['materialId', 'position', 'sizeName', 'po', 'color', 'value', 'quantity', 'sizeCode'].includes(key) &&
            !props.rows.some((row) => changed(row, key)),
          ...detailHeader(numeric.has(key), (item: SheetCandidate) => text(item.row, key)),
        })),
    ];
  });
  const term = ref('');
  const keyword = ref('');
  const checked = ref<string[]>([]);
  const filtered = computed(() => {
    if (!keyword.value) return props.rows;
    const keys = fields[props.group].filter(props.visible);
    return props.rows.filter(({ row }) => keys.some((key) => text(row, key).toLocaleLowerCase().includes(keyword.value)));
  });
  const { detailTable, matched, syncRows, page, size, localPage, hasPages, switchPage, reveal } = useDetailPage(filtered, checked, (row) => row.key);
  function avoidComposition(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229) event.preventDefault();
  }
  function search() {
    keyword.value = term.value.trim().toLocaleLowerCase();
    page.value = 1;
  }
  function reset() {
    keyword.value = term.value = '';
    reveal(0);
  }

  const pickable = (row: SheetCandidate) => row.kind === '新增' || row.kind === '更新';
  const available = computed(() => matched.value.filter(pickable));
  const availableKeys = computed(() => new Set(available.value.map((row) => row.key)));
  const selected = computed(() => {
    if (props.whole) return props.rows.filter(pickable);
    const keys = new Set(checked.value);
    return available.value.filter((row) => keys.has(row.key));
  });
  const hiddenVersion = computed(() => props.whole && matched.value.length !== props.rows.length);
  const added = computed(() => selected.value.filter((row) => row.kind === '新增').length);
  const remaining = computed(() => Math.max(0, 1000 - props.existingCount));
  const exceeded = computed(() => added.value > remaining.value);
  const allExceeded = computed(() => available.value.filter((row) => row.kind === '新增').length > remaining.value);
  const blocked = computed(() => props.loading || hiddenVersion.value || exceeded.value || !selected.value.length);
  const summary = computed(() => {
    if (!props.rows.length) return '暂无可带入的资料';
    if (!selected.value.length) {
      if (!available.value.length) return matched.value.length ? '当前结果无可带入的变更' : '无匹配记录';
      return '勾选需要带入的行';
    }
    const updates = selected.value.length - added.value;
    const counts = '新增 ' + added.value + ' 行，更新 ' + updates + ' 行，保留原表 ' + (props.existingCount - updates) + ' 行';
    return (props.whole ? '整版将' : '将') + counts;
  });
  const notice = computed(() => {
    if (exceeded.value) return '带入后超过 1000 行，最多还可新增 ' + remaining.value + ' 行。';
    if (hiddenVersion.value) return '审核版本须整版带入，请重置筛选后核对全部明细。';
    if (props.whole) return '审核版本按整版合并。已有备注、相同行和未匹配的原行均保留。';
    if (allExceeded.value) return '最多还可新增 ' + remaining.value + ' 行，请缩小范围或按需勾选。';
    if (props.group === 'ratioPlans') return '只追加勾选的尺码，配比初值为 1，已有方案不变。';
    return '箭头前为原值，后为带入值。未勾选行和已有备注保持不变。';
  });
  const list = useRecordList(() => matched.value.slice((page.value - 1) * size.value, page.value * size.value), {
    key: (row) => row.key,
    disabled: () => props.loading,
    open(row) {
      if (props.whole || !availableKeys.value.has(row.key)) return;
      checked.value = checked.value.includes(row.key) ? checked.value.filter((key) => key !== row.key) : [...checked.value, row.key];
    },
  });
  const selection = computed(() => ({
    selectedRowKeys: checked.value,
    preserveSelectedRowKeys: true,
    getCheckboxProps: (item: SheetCandidate) => ({ disabled: !pickable(item) }),
    onChange(keys: string[]) {
      checked.value = [...new Set(keys.filter((key) => availableKeys.value.has(key)))];
    },
  }));
  function selectAll() {
    if (!props.whole && !allExceeded.value) checked.value = [...availableKeys.value];
  }
  function accept() {
    if (!blocked.value)
      emit(
        'confirm',
        selected.value.map((row) => row.key)
      );
  }
  const user = useUserStore();
  const rowAnchors = useReferenceAnchors();
  const referenceFields = useSheetColumns<SheetCandidate>(() => filtered.value, entry => entry.row, () => props.group,
    key => props.visible(key) && (!['materialId', 'childItemId'].includes(key) || rowAnchors.visible(key)),
    () => !props.loading && rowAnchors.ready.value);
  const sizeFields = useOrderColumns<SheetCandidate>({
    source: 'productSize', label: '尺码', slot: 'planSize', rows: () => filtered.value,
    id: candidate => candidate.kind === '新增' ? candidate.sizeId : undefined,
    enabled: () => !props.loading && props.group === 'ratioPlans' && props.visible('sizeName') && props.visible('itemId') &&
      rowAnchors.visible('sizeName') &&
      user.hasPermission('order:productionorder:query') && user.canViewField('productionOrder', 'ratioPlans') &&
      canQueryItem(user) && user.canViewField('productItem', 'sizes') &&
      filtered.value.some(entry => entry.kind === '新增' && !!entry.sizeId),
  });
</script>
<style scoped>
  .sheet-browser {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }
  .source {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .reading,
  .finder {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .reading {
    min-height: 120px;
    justify-content: center;
  }
  .browser-footer {
    display: flex;
    justify-content: flex-start;
  }
  .keyword {
    width: min(320px, 100%);
  }
  .query-table-page > :first-child {
    margin-inline-end: auto;
  }
  .sheet-browser :deep(.table-btn-block) {
    margin: 0;
  }
  .sheet-browser :deep(.ant-table-cell) {
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
  }
  .old,
  .summary,
  .notice {
    color: var(--di-secondary);
  }
  .changed {
    color: var(--di-link);
    font-weight: 500;
  }
  .caution {
    color: var(--ant-color-error, var(--di-text));
  }
  @media (max-width: 540px) {
    .sheet-browser {
      gap: 8px;
    }
    .keyword {
      width: 100%;
    }
  }
</style>
