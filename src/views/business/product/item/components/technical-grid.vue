<template>
  <section ref="host" class="technical-grid" :class="{ variant: shared }" :aria-label="labels.title" :data-change-field="group">
    <RecordTable
      ref="detailTable"
      :table-id="TABLE_ID_CONST.ITEM_TECH[group]"
      size="small"
      bordered
      :columns="columns"
      :data-source="rows"
      :local-page="localPage"
      :pagination="false"
      :row-key="rowKey"
      :row-selection="selection"
      :custom-row="customRow"
      :scroll="{ y: shared ? 'clamp(156px, 32dvh, 380px)' : 'clamp(196px, 53dvh, 680px)' }"
      @query-change="queryChanged"
      @local-rows="syncRows"
      @rows-change="showPage"
    >
      <template #action>
        <strong class="sheet-title"
          >{{ labels.title }}
          <span class="count">{{ matched.length === rows.length ? rows.length : matched.length + ' / ' + rows.length }} 行</span></strong
        >
        <template v-if="editable">
          <a-button :data-design-button="labels.add" type="primary" :disabled="full" @click="append([{}])">{{ labels.add }}</a-button>
          <TechnicalPicker v-if="group !== 'operations'" :draft="draft" :measurement="group === 'measurements'" @append="append" />
          <a-popconfirm
            :open="!!removing.length"
            :disabled="!targets.length"
            :title="'从草稿移除所选 ' + removing.length + ' 行' + labels.title + '？'"
            ok-text="移除"
            cancel-text="取消"
            @open-change="requestRemove"
            @confirm="remove"
          >
            <a-button danger :data-design-button="labels.title + '·移除'" :disabled="!targets.length">
              移除所选{{ targets.length ? '（' + targets.length + '）' : '' }}
            </a-button>
          </a-popconfirm>
        </template>
        <RowSettings :group="group" />
        <a-button v-if="detailTable?.hasQuery" @click="reset">清除筛选与排序</a-button>
        <span v-if="editable && full" class="count">已达 500 行上限</span>
        <span v-if="!user.canEditField('productItem', group)" class="denied">无修改权限</span>
      </template>
      <template #bodyCell="{ record: row, column }">
        <template v-if="column.dataIndex === 'seq'">{{ numbers.get(rowKey(row)) }}</template>
        <RowCell v-else-if="column.dynamic" :rows="[row]" :item="column.dynamic" :group="group" :editable="editable" />
        <ArchiveText
          v-else-if="column.dataIndex === 'position' || column.dataIndex === 'name'"
          :kind="column.dataIndex === 'name' ? 'operation' : 'part'"
          :context="row"
          v-model:value="row[column.dataIndex]"
          :placeholder="column.placeholder"
          :disabled="!editable"
          :maxlength="100"
        />
        <a-select
          v-else-if="column.dataIndex === 'sizeCode'"
          v-model:value="row.sizeCode"
          :aria-label="cellLabel(row, '款码')"
          placeholder="通用款码"
          allow-clear
          show-search
          option-filter-prop="label"
          :options="sizes"
          :disabled="!editable || !canSeeSizes"
          :dropdown-style="sizeSource.columns.value.length ? optionWidth : undefined"
          @dropdown-visible-change="(open: boolean) => showSizes(row, open)"
        >
          <template #option="entry">
            <span class="size-option" :title="[entry.label, entry.reference].filter(Boolean).join('\u3000')">
              {{ entry.label }}<small v-if="entry.reference">{{ entry.reference }}</small>
            </span>
          </template>
        </a-select>
        <DecimalNumber
          v-else-if="column.numeric"
          v-model:value="row[column.dataIndex]"
          :aria-label="cellLabel(row, column.placeholder)"
          :min="0"
          :precision="4"
          :controls="false"
          :placeholder="column.placeholder"
          :disabled="!editable"
        />
        <div v-else class="line-description">
          <a-textarea
            v-model:value="row[column.dataIndex]"
            :aria-label="cellLabel(row, column.placeholder)"
            :placeholder="column.placeholder"
            :maxlength="column.dataIndex === 'instruction' ? 2000 : 500"
            :disabled="!editable"
            :auto-size="{ minRows: 1, maxRows: expanded.has(rowKey(row)) ? 10 : 2 }"
          />
          <a-button
            v-if="longText(row[column.dataIndex])"
            type="text"
            size="small"
            :aria-label="cellLabel(row, expanded.has(rowKey(row)) ? '收起说明' : '展开说明')"
            :aria-expanded="expanded.has(rowKey(row))"
            :title="expanded.has(rowKey(row)) ? '收起说明' : '展开说明'"
            @click="toggle(row)"
          >
            <template #icon><UpOutlined v-if="expanded.has(rowKey(row))" /><DownOutlined v-else /></template>
          </a-button>
        </div>
      </template>
      <template #emptyText>
        <span class="count">{{ rows.length ? '没有符合筛选条件的明细' : labels.empty }}</span>
      </template>
    </RecordTable>
    <div v-if="hasPages" class="query-table-page">
      <span v-if="editable">已选 {{ list.selected.length }} 行</span>
      <a-pagination
        :total="matched.length"
        :current="page"
        :page-size="size"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        show-size-changer
        show-less-items
        show-quick-jumper
        @change="changePage"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
  import { computed, nextTick, reactive, ref, shallowRef, toRaw, watch } from 'vue';
  import { DownOutlined, UpOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import type { Draft, ItemSize } from '/@/api/business/product/item/item-model';
  import { referenceText, useItemSizes } from './variant-reference';
  import ArchiveText from '/@/components/business/archive-text.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns, type DetailRow } from '/@/components/business/design/row-columns';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { captureRows } from '/@/views/business/product/item/components/saved-position';
  import { displayDecimal } from '/@/lib/decimal';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import TechnicalPicker from '/@/views/business/product/item/components/technical-picker.vue';

  type Group = 'measurements' | 'crafts' | 'operations';
  type Line = Draft[Group][number] & DetailRow;
  const props = defineProps<{ group: Group; draft: Draft; readonly: boolean; shared: boolean; retaining?: boolean }>();
  const descriptions = {
    measurements: { title: '尺寸表（厘米）', add: '新增尺寸', empty: '暂无尺寸' },
    crafts: { title: '工艺说明', add: '新增说明', empty: '暂无工艺说明' },
    operations: { title: '二次工艺', add: '新增工序', empty: '暂无二次工艺' },
  };
  const labels = computed(() => descriptions[props.group]);
  const user = useUserStore();
  const editable = computed(() => !props.readonly && user.canViewField('productItem', props.group) && user.canEditField('productItem', props.group));
  const canSeeSizes = computed(() => user.canViewField('productItem', 'sizes'));
  // 尺寸行只存本款编码。按候选真实来源键提示档案，不从历史编码推算来源。
  const picker = shallowRef<Line>();
  function showSizes(row: Line, open: boolean) {
    if (open && editable.value) picker.value = row;
    else if (picker.value === row) picker.value = undefined;
  }
  const optionWidth = { minWidth: 'min(440px, calc(100vw - 24px))', maxWidth: 'calc(100vw - 24px)' };
  const options = computed(() => canSeeSizes.value ? props.draft.sizes.filter((size) => size.code) : []);
  const sizeSource = useItemSizes<ItemSize>({
    rows: () => options.value, id: (size) => size.sizeId,
    enabled: () => props.group === 'measurements' && !!picker.value && editable.value,
  });
  const sizes = computed(() => options.value.map((size) => ({
    value: size.code, label: [size.name, size.code].filter(Boolean).join(' · '), reference: referenceText(sizeSource.columns.value, size),
  })));
  const rows = computed<Line[]>(() => props.draft[props.group]);
  const full = computed(() => rows.value.length >= 500);
  const host = ref<HTMLElement>();
  const wide = ref(false);
  watch(
    host,
    (el, _, cleanup) => {
      if (!el || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        wide.value = el.clientWidth >= 760;
      });
      observer.observe(el);
      cleanup(() => observer.disconnect());
    },
    { flush: 'post' }
  );

  const drafts = new WeakMap<Line, string>();
  let sequence = 0;
  function rowKey(row: Line) {
    if (row.id) return row.id;
    const key = toRaw(row);
    if (!drafts.has(key)) drafts.set(key, 'draft-' + ++sequence);
    return drafts.get(key)!;
  }
  const numbers = computed(() => new Map(rows.value.map((row, index) => [rowKey(row), index + 1])));
  const cellLabel = (row: Line, field: string) => '第 ' + numbers.value.get(rowKey(row)) + ' 行' + field;
  const visible = shallowRef<Line[]>([]);
  const list = useRecordList(() => visible.value, { key: rowKey, disabled: () => !editable.value });
  const selection = computed(() => (editable.value ? { ...list.table.rowSelection, fixed: true, columnWidth: 44 } : undefined));
  const { detailTable, localPage, page, size, matched, hasPages, switchPage, queryChanged, syncRows, reveal } = useDetailPage(rows);
  const expanded = reactive(new Set<string>());
  const longText = (value?: string) => !!value && (value.length > 16 || /[\n\r]/.test(value));
  function toggle(row: Line) {
    const id = rowKey(row);
    if (!expanded.delete(id)) expanded.add(id);
  }

  // 只冻结当前正在录入的行的筛选排序依据，草稿仍实时接收原值与动态列修改。
  const editing = shallowRef<{ line: Line; initial: Line }>();
  function customRow(row: Line, index: number) {
    return {
      ...list.customRow(row, index),
      'data-tech-number': numbers.value.get(rowKey(row)),
      onFocusin() {
        if (editable.value && detailTable.value?.hasQuery && editing.value?.line !== row) editing.value = { line: row, initial: { ...row } };
      },
      onFocusout(event: FocusEvent) {
        if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) editing.value = undefined;
      },
    };
  }
  const lookup = (row: Line) => (editing.value?.line === row ? editing.value.initial : row);
  const customCell = (field: string) => () => ({ 'data-technical-field': field });
  function value(row: Line, key: string) {
    const raw = Reflect.get(lookup(row), key);
    if (key === 'sizeCode') return sizes.value.find((size) => size.value === raw)?.label || raw || '通用款码';
    return raw;
  }
  const rowColumns = useRowColumns();
  const columns = computed(() => {
    function field(dataIndex: string, title: string, width: number, numeric = false, placeholder = title.replace(' *', '')) {
      return {
        dataIndex,
        title,
        width,
        numeric,
        placeholder,
        customCell: customCell(dataIndex),
        align: numeric ? 'right' : 'left',
        ...detailHeader(numeric, (row: Line) => value(row, dataIndex)),
      };
    }
    const fields = {
      measurements: [
        field('position', '测量部位 *', 214),
        field('sizeCode', '款码', 146),
        field('length', '尺寸 *', 128, true),
        field('tolerance', '允许公差 ±', 140, true),
        field('remark', '量法说明', 260),
      ],
      crafts: [field('position', '部位 *', 214), field('instruction', '制作要求与注意事项 *', 398)],
      operations: [
        field('name', '工序名称 *', 214),
        field('position', '加工部位', 200),
        field('quantity', '数量', 134, true),
        field('remark', '工艺要求', 268),
      ],
    }[props.group];
    const [first, ...rest] = fields;
    return [
      { dataIndex: 'seq', title: '行号', width: 52, headerQuery: false, fixed: 'left', align: 'center' },
      { ...first, fixed: wide.value ? 'left' : undefined },
      ...rest,
      ...rowColumns.columns(props.group).map((column) => ({
        ...column,
        customCell: customCell(column.dataIndex),
        headerValue: column.headerValue ? (row: Line) => column.headerValue!(lookup(row)) : undefined,
      })),
    ];
  });

  const removing = shallowRef<Line[]>([]);
  const targets = computed(() => list.targets.filter((row) => rows.value[numbers.value.get(rowKey(row))! - 1] === row));
  function clearSelection() {
    list.clear();
    list.locate(undefined);
    removing.value = [];
    editing.value = undefined;
  }
  function showPage(pageRows: Line[]) {
    visible.value = pageRows;
    removing.value = [];
  }
  function changePage(at: number, limit: number) {
    clearSelection();
    switchPage(at, limit);
  }
  function reset() {
    clearSelection();
    reveal(0);
  }
  watch(rows, () => {
    expanded.clear();
    if (!props.retaining) reset();
  });
  watch(editable, clearSelection);
  function requestRemove(open: boolean) {
    removing.value = open && editable.value ? [...targets.value] : [];
  }
  function remove() {
    const selected = new Set(removing.value);
    if (!editable.value || !selected.size || selected.size !== targets.value.length || !targets.value.every((row) => selected.has(row))) return;
    // 拿草稿行身份删除，绝不能拿表头重排后的行号 splice。
    for (let index = rows.value.length - 1; index >= 0; index--) {
      if (selected.has(rows.value[index])) {
        expanded.delete(rowKey(rows.value[index]));
        rows.value.splice(index, 1);
      }
    }
    clearSelection();
    if (!rows.value.length) reset();
  }
  function append(items: Line[]) {
    if (!editable.value || !items.length) return;
    if (items.length + rows.value.length > 500) return message.warning('每组最多 500 行，请减少选择');
    const first = rows.value.length;
    rows.value.push(...items);
    void revealRow(first);
  }
  async function revealRow(index: number, field?: string) {
    const row = rows.value[index];
    if (!row) return;
    clearSelection();
    reveal(index);
    await nextTick();
    if (row !== rows.value[index] || !host.value?.querySelector) return;
    const target = host.value.querySelector<HTMLElement>('[data-tech-number="' + (index + 1) + '"]');
    if (!target) return;
    const cell = Array.from(target.querySelectorAll<HTMLElement>('[data-technical-field]')).find(
      (el) => el.dataset.technicalField === (field || (props.group === 'operations' ? 'name' : 'position'))
    );
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const body = target.closest<HTMLElement>('.ant-table-body');
    if (!field && body) body.scrollLeft = 0;
    if (field) cell?.scrollIntoView({ block: 'nearest', inline: 'center' });
    cell?.querySelector<HTMLElement>('input:not(:disabled), textarea:not(:disabled), button:not(:disabled)')?.focus({ preventScroll: true });
  }
  function capturePosition() {
    const opened = rows.value.filter((row) => expanded.has(rowKey(row)));
    const restore = captureRows(list, rows.value, rowKey, (row) => {
      const keys = props.group === 'measurements' ? ['position', 'sizeCode', 'length', 'tolerance', 'remark']
        : props.group === 'operations' ? ['name', 'position', 'quantity', 'remark'] : ['position', 'instruction'];
      return JSON.stringify(keys.map((key) => {
        const value = Reflect.get(row, key);
        return ['length', 'quantity', 'tolerance'].includes(key) ? displayDecimal(value) : value?.trim() || '';
      }));
    });
    return () => {
      const lookup = restore(rows.value);
      for (const reference of opened) {
        const row = lookup(reference);
        if (row) expanded.add(rowKey(row));
      }
    };
  }
  defineExpose({ group: props.group, revealRow, capturePosition });
</script>
<style scoped>
  .technical-grid {
    min-width: 0;
  }
  .size-option {
    display: flex;
    gap: 12px;
    align-items: baseline;
  }
  .size-option small {
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--ant-color-text-secondary);
  }
  .technical-grid + .technical-grid {
    padding-top: var(--record-section-gap, 16px);
    border-top: 1px solid var(--di-line);
  }
  .technical-grid :deep(.table-btn-block) {
    margin-bottom: 10px;
  }
  .sheet-title {
    display: inline-flex;
    align-items: baseline;
    gap: 8px;
    margin-inline-end: 4px;
    white-space: nowrap;
  }
  .count {
    color: var(--di-secondary);
    font-weight: normal;
  }
  .denied {
    color: var(--ant-color-error);
  }
  .technical-grid :deep(.ant-input-number),
  .technical-grid :deep(.ant-select),
  .technical-grid :deep(.archive-text) {
    width: 100%;
    min-width: 0;
  }
  .technical-grid :deep(.ant-input-number-input) {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .technical-grid :deep(.ant-table-tbody td:focus-within) {
    box-shadow: inset 0 0 0 1px var(--di-link);
  }
  .line-description {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .line-description :deep(.ant-input) {
    flex: 1;
    min-width: 0;
  }
  .line-description :deep(.ant-btn) {
    flex: none;
  }
  @media (max-width: 540px) {
    .sheet-title {
      flex-basis: 100%;
    }
  }
</style>
