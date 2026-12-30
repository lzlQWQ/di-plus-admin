<template>
  <div ref="host" class="craft-grid" data-change-field="lines">
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="table"
      :table-id="TABLE_ID_CONST.ADJUST_CRAFTS[kind]"
      row-key="key"
      :columns="columns"
      :data-source="rows"
      :custom-row="rowProps"
      :row-selection="selection"
      :scroll="scroll"
      :pagination="false"
      :local-page="localPage"
      size="small"
      bordered
      @query-change="queryChanged"
      @local-rows="syncRows"
    >
      <template #action>
        <template v-if="writable">
          <a-button type="primary" :disabled="busy || !target || target.crafts.length >= 60" @click="add"> <PlusOutlined />添加工序 </a-button>
          <a-button danger :disabled="busy || !list.selected.length" @click="remove">移除所选</a-button>
        </template>
        <a-button v-if="table?.hasQuery" :disabled="busy" @click="resetQuery">清空筛选</a-button>
        <RowSettings v-if="!history && view('craftName')" group="adjustmentCrafts" :disabled="busy || dirty" />
        <span v-if="writable" class="target" role="status">
          <template v-if="target"> {{ target.crafts.length >= 60 ? '已达 60 项' : '新增至' }} · {{ caption(target.lineId) }} </template>
          <template v-else-if="list.selected.length > 1">已选 {{ list.selected.length }} 项，新增时请选择一行</template>
          <template v-else-if="list.current && occupied(list.current.line)">该行已有占用，不能调价</template>
          <template v-else>点击产出行后添加工序</template>
        </span>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'caption'">
          <span class="caption">{{ caption(record.line.lineId) }}</span>
          <span v-if="occupied(record.line)" class="locked">已占用</span>
        </template>
        <template v-else-if="column.dataIndex === 'unitPrice'">{{ priceText(record) }}</template>
        <template v-else-if="column.dataIndex === 'quantity'">{{ displayDecimal(record.line.quantity) }}</template>
        <span v-else-if="!record.craft" class="empty">{{ column.dataIndex === firstField ? '未拆价' : '—' }}</span>
        <RowCell
          v-else-if="column.dynamic"
          :item="column.dynamic"
          :rows="[record.craft]"
          group="adjustmentCrafts"
          :editable="canChange(record) && !busy"
        />
        <template v-else-if="column.dataIndex === 'name'">
          <a-input v-if="canChange(record)" v-model:value="record.craft.name" :maxlength="80" :disabled="busy" aria-label="工序名称" />
          <span v-else class="caption">{{ record.craft.name || '—' }}</span>
        </template>
        <DecimalNumber
          v-else-if="canChange(record)"
          v-model:value="record.craft.price"
          :min="0"
          :controls="false"
          :disabled="busy"
          aria-label="工价"
        />
        <span v-else>{{ displayDecimal(record.craft.price) }}</span>
      </template>
      <template #emptyText>没有匹配的计价明细，请调整表头筛选</template>
    </RecordTable>
    <div class="query-table-page">
      <span class="record-count">
        {{ outputs.length }} 行产出 · {{ craftCount }} 项工序
        <template v-if="list.selected.length"> · 已选 {{ list.selected.length }} 项</template>
        <template v-if="rows.length !== matched.length"> · 匹配 {{ matched.length }} 行</template>
      </span>
      <a-pagination
        v-if="hasPages"
        :total="matched.length"
        :current="page"
        :page-size="size"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        show-size-changer
        show-quick-jumper
        @change="switchPage"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, ref, toRaw } from 'vue';
  import { Modal } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import type { AdjustmentKind, Craft } from '/@/api/business/cooperation/adjustment/adjustment-model';
  import { occupied, unitPrice, type DraftLine } from '/@/components/business/cooperation/adjustment/draft';
  import { useCooperationFields } from '../../references';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    kind: AdjustmentKind;
    outputs: DraftLine[];
    caption: (id: Id) => string;
    originalLine: (id: Id) => object | undefined;
    view: (key: string) => boolean;
    writable: boolean;
    history: boolean;
    busy: boolean;
    dirty: boolean;
    wide: boolean;
    scroll: object;
  }>();
  type PricingRow = { key: string; line: DraftLine; craft?: Craft };
  const host = ref<HTMLElement>();
  const rowFields = useRowColumns();
  let serial = 0;
  const draftKeys = new WeakMap<Craft, string>();
  function craftKey(item: Craft) {
    if (item.id) return item.id;
    const raw = toRaw(item);
    if (!draftKeys.has(raw)) draftKeys.set(raw, 'draft-' + ++serial);
    return draftKeys.get(raw)!;
  }

  // 展示行仅引用真实草稿。尚未拆价的产出也可定位，不能把空占位当成工序提交。
  const rows = computed<PricingRow[]>(() =>
    props.outputs.flatMap<PricingRow>((line) =>
      line.crafts.length ? line.crafts.map((craft) => ({ key: craftKey(craft), line, craft })) : [{ key: 'empty-' + line.lineId, line }]
    )
  );
  const craftCount = computed(() => props.outputs.reduce((sum, line) => sum + line.crafts.length, 0));
  const firstField = computed(() => (props.view('craftName') ? 'name' : 'price'));
  // 每个产出只合计自身工序。表头排序比较时共用同一结果，避免按每次比较重新逐项相加。
  const totals = computed(
    () =>
      new Map(
        props.outputs.map((line) => [
          line,
          computed(() => {
            if (props.view('craftPrice') && line.crafts.some((item) => item.price == null || item.price === '')) return '待填工价';
            return displayDecimal(unitPrice(line));
          }),
        ])
      )
  );
  const priceText = (row: PricingRow) => totals.value.get(row.line)?.value ?? '—';
  const rowAnchors = useReferenceAnchors();
  const lineFields = useCooperationFields<PricingRow>({
    kind: props.kind, fields: ['styleId', 'materialId'], rows: () => rows.value, subject: row => props.originalLine(row.line.lineId),
    visible: key => props.view('lines') && props.view(key) && rowAnchors.visible('caption'),
  });
  const columns = computed(() => [
    {
      title: '原单产出行',
      dataIndex: 'caption',
      width: props.wide ? 232 : 184,
      fixed: props.wide && 'left',
      configurable: false,
      headerValue: (row: PricingRow) => props.caption(row.line.lineId) + (occupied(row.line) ? ' 已占用' : ''),
    },
    ...(props.view('craftName')
      ? [
          {
            title: '工序名称',
            dataIndex: 'name',
            width: 182,
            configurable: false,
            headerValue: (row: PricingRow) => (row.craft ? row.craft.name ?? '' : '未拆价'),
          },
        ]
      : []),
    ...(props.view('craftPrice')
      ? [
          {
            title: '工价（元）',
            dataIndex: 'price',
            width: 142,
            configurable: false,
            align: 'right',
            headerValue: (row: PricingRow) => (!row.craft && firstField.value === 'price' ? '未拆价' : displayDecimal(row.craft?.price)),
            headerCompare: compareNumber,
          },
        ]
      : []),
    ...(props.view('price')
      ? [
          {
            title: '产出单价',
            dataIndex: 'unitPrice',
            width: 128,
            align: 'right',
            headerValue: priceText,
            headerCompare: compareNumber,
          },
        ]
      : []),
    { title: '产出数量', dataIndex: 'quantity', width: 124, align: 'right', ...detailHeader(true, (row: PricingRow) => row.line.quantity) },
    ...lineFields.value,
    ...(props.view('craftName')
      ? rowFields.columns('adjustmentCrafts').map((column) => ({
          ...column,
          headerValue: column.headerValue ? (row: PricingRow) => (row.craft ? column.headerValue!(row.craft) : '') : undefined,
        }))
      : []),
  ]);

  const { detailTable: table, localPage, matched, page, size, offset, hasPages, switchPage, queryChanged, syncRows, reveal } = useDetailPage(rows);
  const list = useRecordList(() => matched.value.slice(offset.value, offset.value + size.value), {
    key: (row) => row.key,
    disabled: () => props.busy,
    open: focusCurrent,
  });
  function rowProps(row: PricingRow, index: number) {
    return {
      ...list.customRow(row, index),
      onFocusin(event: FocusEvent) {
        if (!props.busy && !(event.target as Element)?.closest?.('.ant-table-selection-column')) list.locate(row.key);
      },
    };
  }
  const canChange = (row: PricingRow) => props.writable && !occupied(row.line);
  const canRemove = (row: PricingRow) =>
    !!row.craft &&
    canChange(row) &&
    !rowFields.fields('adjustmentCrafts').some((item) => !item.edit && row.craft?.id && row.craft.rowExtensions?.[item.field.code]?.length);
  const selection = computed(() =>
    props.writable
      ? {
          ...list.table.rowSelection,
          getCheckboxProps: (row: PricingRow) => ({ disabled: props.busy || !canRemove(row) }),
        }
      : undefined
  );
  const target = computed(() => {
    const row = list.single ?? (!list.targets.length && props.outputs.length === 1 ? matched.value[offset.value] : undefined);
    return row && canChange(row) ? row.line : undefined;
  });
  function resetQuery() {
    list.clear();
    reveal(0);
  }
  function focusCurrent() {
    const row = host.value?.querySelector?.<HTMLElement>('tr[aria-current="true"]');
    row?.scrollIntoView({ block: 'nearest' });
    row?.querySelector<HTMLInputElement>('input:not([type="checkbox"]):not(:disabled)')?.focus();
  }
  function locate(lineId?: Id, craft?: Craft) {
    const index = rows.value.findIndex((row) => row.line.lineId === lineId && (!craft || row.craft === craft));
    list.clear();
    reveal(index);
    list.locate(rows.value[index]?.key);
    if (index >= 0) nextTick(focusCurrent);
  }
  function add() {
    const line = target.value;
    if (props.busy || !line || line.crafts.length >= 60 || !props.outputs.includes(line)) return;
    line.crafts.push({});
    locate(line.lineId, line.crafts[line.crafts.length - 1]);
  }

  let confirmation: ReturnType<typeof Modal.confirm> | undefined;
  onBeforeUnmount(() => {
    confirmation?.destroy();
    confirmation = undefined;
  });
  function remove() {
    const picked = list.selected;
    if (props.busy || confirmation || !picked.length || !picked.every(canRemove)) return;
    const count = new Set(picked.map((row) => row.line)).size;
    confirmation = Modal.confirm({
      title: '移除 ' + count + ' 行产出的 ' + picked.length + ' 项工序？',
      content: '移除最后一项后，可在加工明细中直接修改单价。',
      okText: '移除',
      okType: 'danger',
      cancelText: '取消',
      onOk() {
        if (
          props.busy ||
          !confirmation ||
          list.selected.length !== picked.length ||
          !picked.every((row) => list.selected.includes(row) && canRemove(row) && row.line.crafts.includes(row.craft!))
        )
          return;
        for (const { line, craft } of picked) line.crafts.splice(line.crafts.indexOf(craft!), 1);
        list.clear();
      },
      afterClose: () => {
        confirmation = undefined;
      },
    });
  }
  defineExpose({ locate });
</script>
<style scoped lang="less">
  .craft-grid {
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }
  .target,
  .caption {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .target,
  .empty {
    color: var(--di-secondary);
  }
  .locked {
    display: inline-block;
    margin-left: 8px;
    color: var(--di-secondary);
    font-size: 12px;
  }
  :deep(.ant-input-number) {
    width: 100%;
  }
  :deep(.ant-input-number-input) {
    text-align: right;
  }
</style>
