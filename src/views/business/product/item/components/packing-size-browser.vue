<template>
  <a-modal :open="true" title="选择要展开的款码" :width="680" :mask-closable="false" @cancel="emit('cancel')">
    <div class="packing-browser" @input.stop @change.stop>
      <strong>{{ caption }}</strong>
      <div class="criteria">
        <a-input v-model:value="keyword" allow-clear placeholder="款码编码或名称" aria-label="搜索款码" />
        <a-button :disabled="!keyword && !detailTable?.hasQuery" @click="reset">重置</a-button>
      </div>
      <div class="candidate-list">
        <RecordTable
          ref="detailTable"
          :on-column-visibility="props.onColumnVisibility"
          :table-id="TABLE_ID_CONST.ITEM_TECH.packingSizePicker"
          :columns="columns"
          :data-source="filtered"
          row-key="code"
          :row-selection="selection"
          :custom-row="list.customRow"
          :record-view="list.table.recordView"
          :local-page="localPage"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'clamp(128px, 36vh, 368px)' }"
          size="small"
          bordered
          @query-change="queryChanged"
          @local-rows="visibleChanged"
        >
          <template #action>
            <a-button :disabled="!capacity || !available.length || selected.length === available.length" @click="selectAll">
              全选当前结果（{{ available.length }}）
            </a-button>
            <a-button :disabled="!selected.length" @click="list.clear()">清空选择</a-button>
            <slot name="reference-retry" />
          </template>
          <template #emptyText>没有符合条件的款码</template>
        </RecordTable>
        <div class="query-table-page">
          <span class="record-count">已选 {{ selected.length }} 项</span>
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
          <span v-else>共 {{ matched.length }} 项</span>
        </div>
      </div>
      <div role="status" class="impact">
        <span v-if="!choices.some(selectable)">该模板和箱型已覆盖全部启用款码。</span>
        <span v-else-if="!capacity" class="over-limit">本款已满 200 条箱规。保留原行款码 {{ sourceCode }}，请先移除不需要的箱规再展开。</span>
        <span v-else-if="over" class="over-limit">本款最多保存 200 条箱规，本次最多可选 {{ capacity }} 项。请减少选择。</span>
        <span v-else-if="sourceCode">保留原行款码 {{ sourceCode }}，将新增 {{ additions }} 条箱规。</span>
        <span v-else-if="selected.length">全码原行将改为 {{ selected[0].code }}，另新增 {{ additions }} 条箱规。未选款码不适用该全码行。</span>
        <span v-else>原行适用全码。确认后按款号中的顺序展开，仅保留所选款码。</span>
        <span v-if="!over && capacity && capacity < available.length">本次最多可选 {{ capacity }} 项。</span>
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :disabled="!selected.length || over" @click="confirm">确认展开（{{ selected.length }}）</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
  import type { SheetReference } from '/@/views/business/product/item/components/tech-sheet-view';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';

  type Choice = SheetReference & { code: string; name: string; state: string };
  const props = defineProps<{
    onColumnVisibility?: (keys?: readonly string[]) => void;
    caption: string;
    choices: Choice[];
    sourceCode?: string;
    remaining: number;
    referenceColumns?: readonly ReferenceColumn<Choice>[];
  }>();
  const emit = defineEmits<{ confirm: [codes: string[]]; cancel: [] }>();
  const columns = computed(() => [
    { dataIndex: 'code', title: '款码编码', width: 152, configurable: false },
    { dataIndex: 'name', title: '款码名称', width: 180 },
    { dataIndex: 'state', title: '箱规状态', width: 144, configurable: false },
    ...(props.referenceColumns ?? []),
  ]);
  const selectable = (row: Choice) => row.state === '可选';
  const keyword = ref('');
  const filtered = computed(() => {
    const search = keyword.value.trim().toLowerCase();
    return search ? props.choices.filter((row) => [row.code, row.name].some((text) => text?.toLowerCase().includes(search))) : props.choices;
  });
  const { detailTable, matched, hasPages, page, size, localPage, reveal, switchPage, queryChanged, syncRows } = useDetailPage(filtered);
  const list = useRecordList(() => props.choices, { key: (row) => row.code, open: toggle });
  const available = computed(() => matched.value.filter(selectable));
  const selected = computed(() => {
    const keys = new Set(list.selected.map((row) => row.code));
    const visible = new Set(available.value.map((row) => row.code));
    return props.choices.filter((row) => keys.has(row.code) && visible.has(row.code));
  });
  const capacity = computed(() => Math.max(0, props.remaining + (props.sourceCode ? 0 : 1)));
  const over = computed(() => selected.value.length > capacity.value);
  const additions = computed(() => Math.max(0, selected.value.length - (props.sourceCode ? 0 : 1)));
  const selection = computed(() => ({
    ...list.table.rowSelection,
    fixed: true,
    columnWidth: 48,
    preserveSelectedRowKeys: true,
    getCheckboxProps: (row: Choice) => ({ disabled: !capacity.value || !selectable(row), 'aria-label': '选择款码 ' + row.code }),
    onChange: setChecked,
  }));
  function setChecked(keys: (string | number)[]) {
    if (!capacity.value) return;
    const visible = new Set(available.value.map((row) => row.code));
    list.table.rowSelection.onChange(keys.filter((key) => typeof key === 'string' && visible.has(key)));
  }
  function selectAll() {
    setChecked(available.value.map((row) => row.code));
  }
  function visibleChanged(rows: Choice[]) {
    syncRows(rows);
    if (list.selected.length) setChecked(list.table.rowSelection.selectedRowKeys);
  }
  function toggle(row: Choice) {
    if (!selectable(row)) return;
    const codes = new Set(selected.value.map((choice) => choice.code));
    if (!codes.delete(row.code)) codes.add(row.code);
    setChecked([...codes]);
  }
  function reset() {
    keyword.value = '';
    reveal(0);
  }
  function confirm() {
    if (selected.value.length && !over.value)
      emit(
        'confirm',
        selected.value.map((row) => row.code)
      );
  }
  watch(keyword, () => {
    page.value = 1;
  });
</script>
<style scoped>
  .packing-browser {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    overflow-wrap: anywhere;
  }
  .criteria {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .criteria > :first-child {
    flex: 1;
    min-width: 0;
  }
  .candidate-list {
    min-width: 0;
  }
  .candidate-list .query-table-page {
    margin-top: 0;
  }
  .impact {
    color: var(--di-secondary);
  }
  .over-limit {
    color: var(--ant-color-error);
  }
</style>
