<template>
  <div v-if="!plan && options.length" class="overview">
    <div class="tree">
      <div class="hint">系列 / 中类 / 小类</div>
      <a-tree :tree-data="tree" :selected-keys="selected ? [selected] : []" default-expand-all block-node
        @select="selectQuota" />
    </div>
    <div class="summary">
      <strong>{{ active?.label || '选择左侧额度行查看本批分配' }}</strong>
      <div v-if="active" class="metrics">
        <a-statistic v-if="active.quota.quantity != null" title="企划款数" :value="active.quota.quantity" />
        <a-statistic v-if="active.quota.allocated != null" title="已分配" :value="active.quota.allocated" />
        <a-statistic title="本批款数" :value="active.current" />
        <a-statistic v-if="active.left != null" title="本批后剩余" :value="active.left" />
      </div>
      <div v-if="active && active.left == null" class="hint">当前没有完整的分配统计，保存时将重新核对余额。</div>
      <template v-if="active && canAppend">
        <a-space wrap class="assign">
          <CommonSelect v-model:value="employee" type="annualSource" :params="{ annualSource: 'designerId' }"
            placeholder="选择设计师" style="width: 185px" remote-search allow-clear :disabled="busy" @option-change="pickEmployee" />
          <a-input v-model:value="itemName" placeholder="企划款名，可逐行调整" :maxlength="160" style="width: 210px" />
          <a-input-number v-model:value="amount" :min="1" :max="50" :precision="0" addon-after="款" style="width: 130px" />
          <a-button type="primary" :disabled="!canDistribute" @click="distribute">分配给设计师</a-button>
        </a-space>
        <div class="hint">一款一行，每批最多五十款。已保存的本批名额会计入“已分配”。</div>
      </template>
    </div>
  </div>
  <RecordTable
    ref="table"
    :table-id="plan ? TABLE_ID_CONST.BUSINESS.ANNUAL_PLAN_LINES : TABLE_ID_CONST.BUSINESS.ANNUAL_ALLOCATION_LINES"
    :row-key="identity" :columns="columns" :data-source="rows" :local-value="display"
    bordered size="small" :pagination="false" :scroll="{ x: 'max-content', y: 'max(240px,calc(100dvh - 535px))' }"
    @column-visibility="anchors.changed"
  >
    <template #action>
      <a-button v-if="canAppend && plan" type="primary" :disabled="busy || rows.length >= 500" @click="append">添加额度</a-button>
      <a-button v-if="table?.hasQuery" @click="table.reset()">重置筛选与排序</a-button>
      <RowSettings group="lines" :disabled="busy || dirty" />
    </template>
    <template #bodyCell="{ record, column }">
      <span v-if="column.dataIndex === 'position'">{{ rowNumber(record) }}</span>
      <RowCell v-else-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="lines" :editable="writable('lines') && !busy" />
      <a-button v-else-if="column.dataIndex === 'remove'" danger type="link"
        :disabled="busy || !mayRemove(kind, record, writable)" @click="remove(record)">移除</a-button>
      <template v-else-if="visible.includes(column.dataIndex)">
        <a v-if="column.dataIndex === 'styleId' && record.styleId && record.styleIdLabel"
          @click.stop="openProduct(record)">{{ record.styleIdLabel }}</a>
        <span v-else-if="!mutable(column.dataIndex)">{{ display(record, column.dataIndex) }}</span>
        <a-select v-else-if="column.dataIndex === 'quotaId'" v-model:value="record.quotaId" :options="options" class="full"
          :disabled="busy" option-filter-prop="label" placeholder="额度行" show-search @change="quotaChanged(record)" />
        <CommonSelect v-else-if="column.dataIndex.endsWith('Id')" v-model:value="record[column.dataIndex]"
          class="full" type="annualSource" remote-search allow-clear :disabled="busy || (column.dataIndex === 'categoryId' && !record.middleId)"
          :params="{ annualSource: column.dataIndex, annualParentId: column.dataIndex === 'categoryId' ? record.middleId : undefined }"
          :placeholder="'选择' + column.title" @option-change="(value?: string, label?: string) => pick(record, column.dataIndex, value, label)" />
        <a-input-number v-else-if="column.dataIndex === 'quantity' || column.dataIndex === 'listingMonth'" class="full"
          v-model:value="record[column.dataIndex]" :min="1" :max="column.dataIndex === 'listingMonth' ? 12 : 99999" :precision="0" :disabled="busy" />
        <a-input-number v-else-if="column.dataIndex === 'tagPrice' || column.dataIndex === 'targetCost'" class="full"
          v-model:value="record[column.dataIndex]" string-mode :min="0" :precision="4" :disabled="busy" />
        <a-input v-else v-model:value="record[column.dataIndex]" :disabled="busy" allow-clear
          :maxlength="column.dataIndex === 'lineRemark' ? 500 : column.dataIndex === 'theme' ? 120 : 160" />
      </template>
    </template>
  </RecordTable>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import type { Draft, Kind, Line } from '/@/api/business/annual/annual-model';
  import type { Id } from '/@/types/id';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useSourceRowNumber } from '/@/components/business/design/detail-page';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { labels, capacity, mandatory, details, mayRemove, display as render, type Field } from './rules';

  const props = defineProps<{
    kind: Kind;
    draft: Draft;
    previous?: Line[];
    quotas: Line[];
    busy: boolean;
    dirty: boolean;
    shown: (key: Field) => boolean;
    writable: (key: Field) => boolean;
  }>();
  const emit = defineEmits<{ product: [id: Id] }>();
  const plan = props.kind === 'plan';
  const table = ref<RecordTableHandle>();
  const dynamic = useRowColumns();
  const anchors = useReferenceAnchors();
  const rows = computed(() => props.draft.lines ?? []);
  const rowNumber = useSourceRowNumber(rows);
  const required = mandatory(props.kind);
  const canAppend = computed(() => props.writable('lines') && required.every(props.writable));
  const visible = computed(() => details(props.kind).filter(props.shown));
  const options = computed(() => capacity(rows.value, props.quotas, props.previous));
  const selected = ref<Id>();
  const active = computed(() => options.value.find((option) => option.value === selected.value));
  type Node = { key: string; title: string; selectable?: boolean; children?: Node[] };
  const tree = computed(() => {
    const roots: Node[] = [];
    function branch(nodes: Node[], key: string, title: string) {
      let node = nodes.find((n) => n.key === key);
      if (!node) {
        node = { key, title, selectable: false, children: [] };
        nodes.push(node);
      }
      return node.children!;
    }
    for (const option of options.value) {
      const line = option.quota;
      const series = branch(roots, 's' + line.seriesId, line.seriesIdLabel!);
      const middle = branch(series, 'm' + line.seriesId + '-' + line.middleId, line.middleIdLabel!);
      middle.push({ key: option.value, title: option.label.split(' · ')[0] + ' · ' + line.categoryIdLabel +
        (option.left == null ? '' : '（余 ' + option.left + '）') });
    }
    return roots;
  });
  const employee = ref<Id>();
  const employeeLabel = ref('');
  const itemName = ref('');
  const amount = ref(1);
  const canDistribute = computed(() => canAppend.value && !props.busy && !!active.value && !!employee.value &&
    !!itemName.value.trim() && Number.isSafeInteger(amount.value) && amount.value > 0 && rows.value.length + amount.value <= 50 &&
    (active.value.left == null || amount.value <= active.value.left));
  const selectQuota = (keys: (string | number)[]) => {
    if (!props.busy) selected.value = typeof keys[0] === 'string' ? keys[0] : undefined;
  };
  watch(() => props.quotas, () => {
    selected.value = options.value[0]?.value;
    employee.value = undefined;
    employeeLabel.value = itemName.value = '';
    amount.value = 1;
  }, { immediate: true });
  function pickEmployee(id?: Id, label?: string) {
    employee.value = id;
    employeeLabel.value = label ?? '';
  }
  function distribute() {
    const target = active.value;
    if (!canDistribute.value || !target) return;
    table.value?.reset();
    for (let i = 0; i < amount.value; i++) {
      rows.value.push({ quotaId: target.value, quotaIdLabel: target.label, designerId: employee.value,
        designerIdLabel: employeeLabel.value, itemName: itemName.value.trim() });
    }
    amount.value = 1;
    itemName.value = '';
  }

  function source(key: 'middleId' | 'categoryId' | 'styleId') {
    return useReferenceFields<Line>({
      source: key === 'styleId' ? 'productItem' : 'productCategory', label: labels[key], slot: key,
      rows: () => rows.value, id: (row) => row[key],
      enabled: () => visible.value.includes(key) && anchors.visible(key) && props.shown('lines'),
    }).columns;
  }
  const middle = source('middleId'), category = source('categoryId'), styles = source('styleId');
  const attached = (key: Field) => key === 'middleId' ? middle.value : key === 'categoryId' ? category.value :
    key === 'styleId' ? styles.value : [];
  const columns = computed(() => [
    { title: '行号', dataIndex: 'position', width: 64, fixed: 'left', headerQuery: false },
    ...visible.value.flatMap((key) => [
      { title: labels[key] + (required.includes(key) ? ' *' : ''), dataIndex: key,
        width: key === 'quotaId' ? 290 : key.endsWith('Id') || key === 'itemName' ? 198 : 155,
        customCell: () => ({ 'data-field': key }) },
      ...attached(key),
    ]),
    ...dynamic.columns('lines').map((column) => ({ ...column, customCell: () => ({ 'data-field': column.dataIndex }) })),
    ...(canAppend.value ? [{ title: '操作', dataIndex: 'remove', width: 75, fixed: 'right', headerQuery: false }] : []),
  ]);
  const ids = new WeakMap<Line, string>();
  let index = 0;
  function identity(row: Line) {
    if (row.id) return row.id;
    if (!ids.has(row)) ids.set(row, 'draft-' + ++index);
    return ids.get(row)!;
  }
  const mutable = (key: Field) => props.writable('lines') && props.writable(key);
  function display(row: Line, key: string) {
    return visible.value.includes(key as Field) ? render(row, key as Field) : '';
  }
  function quotaChanged(row: Line) {
    row.quotaIdLabel = options.value.find((option) => option.value === row.quotaId)?.label;
  }
  function pick(row: Line, key: Field, id?: string, label?: string) {
    if (props.busy || !mutable(key)) return;
    if (key === 'middleId') {
      row.categoryId = undefined;
      row.categoryIdLabel = undefined;
    }
    if (['middleId', 'categoryId', 'seriesId', 'designerId'].includes(key) && !row.confirmed?.includes(key)) {
      (row.confirmed ??= []).push(key);
    }
    Object.assign(row, { [key]: id, [key + 'Label']: label });
  }
  function append() {
    if (props.busy || !plan || !canAppend.value || rows.value.length >= 500) return;
    table.value?.reset();
    rows.value.push({ quantity: 1 });
  }
  function remove(row: Line) {
    if (props.busy || !canAppend.value || !mayRemove(props.kind, row, props.writable)) return;
    const position = rows.value.indexOf(row);
    if (position >= 0) rows.value.splice(position, 1);
  }
  function openProduct(row: Line) {
    if (!props.busy && !props.dirty && props.shown('styleId') && row.styleId && row.styleIdLabel) emit('product', row.styleId);
  }
</script>

<style scoped>
  .full { width: 100%; }
  .overview { display: grid; grid-template-columns: minmax(210px, 29%) minmax(0, 1fr); gap: 18px; margin-bottom: 14px; }
  .summary, .tree { padding: 12px; border: 1px solid var(--ant-color-border-secondary, #e5e7eb); border-radius: 6px; }
  .tree { max-height: 260px; overflow: auto; }
  .metrics { display: flex; flex-wrap: wrap; gap: 12px 32px; padding-block: 10px; }
  .hint { color: var(--ant-color-text-secondary); margin: 6px 0; }
  @media (max-width: 740px) { .overview { grid-template-columns: 1fr; } }
</style>
