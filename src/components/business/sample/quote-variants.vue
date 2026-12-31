<template>
  <a-modal open :title="'追加色码报价 · ' + code" :width="810" @cancel="emit('cancel')">
    <a-spin :spinning="!options" tip="正在核对款号和可选色码">
      <div class="picker">
        <template v-if="options">
          <a-alert v-if="options.excluded" type="warning" show-icon message="已排除名称或编码重复、缺失或不可用的选项，请核对款号档案。" />
          <template v-if="mode">
            <RecordTable
              @column-visibility="rowAnchors.changed"
              :query="query"
              :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_BATCH_VARIANTS"
              :columns="[...columns, ...axes]"
              :data-source="rows"
              :row-selection="selection"
              :custom-row="customRow"
              row-key="key"
              size="small"
              bordered
              :pagination="false"
              :scroll="{ x: 'max-content', y: 'clamp(144px, calc(100dvh - 446px), 398px)' }"
              @query-change="page = 1"
            >
              <template #action>
                <a-segmented v-if="modes.length > 1" aria-label="报价范围" :value="mode" :options="modes" @change="switchMode" />
                <strong v-else>{{ modes[0].label }}</strong>
                <a-button v-if="query.headerFilters?.length || query.headerSort" @click="reset">清除筛选和排序</a-button>
                <a-button v-if="selected.length" @click="selected = []">取消选择</a-button>
              </template>
              <template #bodyCell="{ column, record }">
                <template v-if="column.dataIndex === 'state'">
                  {{ existing.has(record.key) ? '本批已有' : keys.includes(record.key) ? '已勾选' : blocked(record) ? '已达上限' : '可选' }}
                </template>
                <template v-else>
                  <strong>{{ record[column.dataIndex] }}</strong>
                  <span class="hint">{{ record[column.dataIndex + 'Code'] }}</span>
                </template>
              </template>
              <template #emptyText><a-empty description="没有匹配的色码，请调整筛选条件" /></template>
            </RecordTable>
            <div class="query-table-page">
              <span class="record-count" role="status">已选 {{ selected.length }} 组，最多 {{ capacity }} 组</span>
              <a-pagination
                :current="page"
                :page-size="size"
                :page-size-options="PAGE_SIZE_OPTIONS"
                show-size-changer
                show-quick-jumper
                show-less-items
                :show-total="showTableTotal"
                :total="total"
                @change="changePage"
              />
            </div>
            <div v-if="selected.length" class="chosen" aria-label="已选色码">
              <a-tag v-for="row in selected" :key="row.key" closable @close.prevent="toggle(row)">{{ label(row) }}</a-tag>
            </div>
            <a-checkbox v-if="empty" :checked="reuse" :disabled="selected.length > remaining" @change="reuse = $event.target.checked">
              首组填入当前空白行，其余新增
            </a-checkbox>
            <span>每组生成一张草稿。用料和费用需逐行填写。切换范围会清空勾选，筛选会取消不匹配的勾选。</span>
          </template>
          <a-empty v-else description="没有符合报价要求的款色或尺码，请核对款号档案和必填配置" />
        </template>
      </div>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :disabled="!selected.length || selected.length > capacity" @click="apply"
          >确认所选（{{ selected.length }}）</a-button
        >
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, reactive, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { variantKey, type Axis, type AxisChoice, type QuoteVariant, type VariantOptions } from './quote-variants';

  const props = defineProps<{
    code?: string;
    options?: VariantOptions;
    required: Axis[];
    existing: Set<string>;
    remaining: number;
    empty: boolean;
  }>();
  const emit = defineEmits<{ cancel: []; apply: [rows: QuoteVariant[], reuse: boolean] }>();
  type Mode = Axis | 'both';
  const modes = computed(() => {
    const list: { label: string; value: Mode }[] = [];
    const colors = props.options?.color.length;
    const sizes = props.options?.size.length;
    if (colors && sizes) list.push({ label: '色码组合', value: 'both' });
    if (colors && !props.required.includes('size')) list.push({ label: '只分款色', value: 'color' });
    if (sizes && !props.required.includes('color')) list.push({ label: '只分尺码', value: 'size' });
    return list;
  });
  const chosenMode = ref<Mode>();
  const mode = computed(() => modes.value.find((m) => m.value === chosenMode.value)?.value ?? modes.value[0]?.value);
  const reuse = ref(props.empty);
  const capacity = computed(() => props.remaining + (props.empty && reuse.value ? 1 : 0));
  const columns = computed(() => [
    ...(mode.value === 'size' ? [] : [{ title: '款色 / 编码', dataIndex: 'color', width: 242, configurable: false }]),
    ...(mode.value === 'color' ? [] : [{ title: '尺码 / 编码', dataIndex: 'size', width: 242, configurable: false }]),
    { title: '选择状态', dataIndex: 'state', width: 108, headerQuery: false, configurable: false },
  ]);
  const query = reactive<HeaderQuery>({});
  const page = ref(1);
  const size = ref(PAGE_SIZE);
  function changePage(next: number, limit: number) {
    page.value = limit === size.value ? next : 1;
    size.value = limit;
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(size.value))) changePage(1, PAGE_SIZE);
    }
  );
  function reset() {
    query.headerFilters = [];
    query.headerSort = undefined;
    page.value = 1;
  }
  function switchMode(value: Mode) {
    if (value === mode.value) return;
    chosenMode.value = value;
    selected.value = [];
    reset();
  }
  function axisList(axis: Axis): readonly (AxisChoice | undefined)[] {
    if (!mode.value || !props.options) return [];
    if (axis !== mode.value && mode.value !== 'both') return [undefined];
    return queryLocal(
      props.options[axis],
      {
        headerFilters: query.headerFilters?.filter((f) => f.field === axis),
        headerSort: query.headerSort?.field === axis ? query.headerSort : undefined,
      },
      (row) => row.name + ' ' + row.code
    );
  }
  const colors = computed(() => axisList('color'));
  const sizes = computed(() => axisList('size'));
  const total = computed(() => colors.value.length * sizes.value.length);
  // 先对各轴筛选排序，只构造本页组合。按尺码排序时以尺码为外层。
  const rows = computed(() => {
    const offset = (page.value - 1) * size.value;
    const bySize = query.headerSort?.field === 'size';
    const n = bySize ? colors.value.length : sizes.value.length;
    return Array.from({ length: Math.min(size.value, Math.max(0, total.value - offset)) }, (_, i) => {
      const a = Math.floor((offset + i) / n),
        b = (offset + i) % n;
      const color = colors.value[bySize ? b : a],
        size = sizes.value[bySize ? a : b];
      const variant = { color: color?.name, size: size?.name };
      return {
        ...variant, colorCode: color?.code, sizeCode: size?.code, key: variantKey(variant),
        colorId: color?.colorId, sizeId: size?.sizeId,
      };
    });
  });
  type Row = (typeof rows.value)[number];
  const label = (row: Row) => [row.color, row.size].filter(Boolean).join(' / ');
  const selected = ref<Row[]>([]);
  watch([colors, sizes, () => props.existing], () => {
    if (!selected.value.length) return;
    const allowedColors = new Set(colors.value.map((c) => c?.name));
    const allowedSizes = new Set(sizes.value.map((s) => s?.name));
    selected.value = selected.value.filter((r) => !props.existing.has(r.key) && allowedColors.has(r.color) && allowedSizes.has(r.size));
  });
  const keys = computed(() => selected.value.map((r) => r.key));
  const blocked = (r: Row) => props.existing.has(r.key) || (!keys.value.includes(r.key) && selected.value.length >= capacity.value);
  function toggle(row: Row) {
    if (keys.value.includes(row.key)) selected.value = selected.value.filter((r) => r.key !== row.key);
    else if (rows.value.includes(row) && !blocked(row)) selected.value.push(row);
  }
  const selection = computed(() => ({
    selectedRowKeys: keys.value,
    preserveSelectedRowKeys: true,
    hideSelectAll:
      rows.value.filter((r) => !props.existing.has(r.key) && !keys.value.includes(r.key)).length > capacity.value - selected.value.length,
    getCheckboxProps: (r: Row) => ({ disabled: blocked(r), 'aria-label': '选择 ' + label(r) }),
    onChange(ids: string[]) {
      const pageKeys = new Set(rows.value.map((row) => row.key));
      const picked = new Set(ids);
      const keep = selected.value.filter((row) => !pageKeys.has(row.key) || picked.has(row.key));
      const additions = rows.value.filter((row) => picked.has(row.key) && !keys.value.includes(row.key) && !props.existing.has(row.key));
      if (keep.length + additions.length <= capacity.value) selected.value = [...keep, ...additions];
    },
  }));
  function customRow(row: Row) {
    return {
      tabindex: blocked(row) ? -1 : 0,
      'aria-disabled': blocked(row),
      'aria-selected': keys.value.includes(row.key),
      onClick(event: MouseEvent) {
        if (event.detail < 2 && !(event.target as Element)?.closest?.('input, label, button, .ant-table-selection-column')) toggle(row);
      },
      onKeydown(event: KeyboardEvent) {
        if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        toggle(row);
      },
    };
  }
  function apply() {
    if (!selected.value.length || selected.value.length > capacity.value) return;
    emit(
      'apply',
      selected.value.map(({ color, size }) => ({ color, size })),
      props.empty && reuse.value
    );
  }

  const user = useUserStore();
  const rowAnchors = useReferenceAnchors();
  const axes = useSourceColumns<Row>(() => rows.value, () => !!props.options && !!mode.value &&
    user.hasPermission('sample:quote:query') && canQueryItem(user) && user.canViewField('sampleQuote', 'styleId'), [
    { source: 'productColor', slot: 'color', label: '颜色', id: (row) => row.colorId,
      enabled: () => mode.value !== 'size' && rowAnchors.visible('color') &&
        user.canViewField('sampleQuote', 'color') && user.canViewField('productItem', 'colors') },
    { source: 'productSize', slot: 'size', label: '尺码', id: (row) => row.sizeId,
      enabled: () => mode.value !== 'color' && rowAnchors.visible('size') &&
        user.canViewField('sampleQuote', 'size') && user.canViewField('productItem', 'sizes') },
  ]);
</script>
<style scoped>
  .picker {
    display: grid;
    gap: 12px;
    min-height: 120px;
    grid-template-columns: minmax(0, 1fr);
  }
  .picker :deep(.ant-table-row) {
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .picker :deep(.ant-table-row[aria-disabled='true']) {
    cursor: not-allowed;
    color: var(--di-secondary);
  }
  .hint {
    margin-inline-start: 8px;
    color: var(--di-secondary);
  }
  .chosen {
    display: flex;
    flex-wrap: wrap;
    max-height: 76px;
    overflow: auto;
    gap: 4px;
  }
  .chosen :deep(.ant-tag) {
    white-space: normal;
    overflow-wrap: anywhere;
    max-width: 100%;
  }
</style>
