<template>
  <div class="scope">
    <span aria-live="polite">当前 {{ visible.length }} / {{ rows.length }} 个标段，已选 {{ selected.length }} 个</span>
    <span v-if="hidden">隐藏 {{ hidden }} 个，批量操作不影响隐藏项</span>
    <a-button v-if="hidden" :disabled="disabled" @click="showAll">查看全部标段（{{ rows.length }}）</a-button>
  </div>
  <RecordTable
    @column-visibility="rowAnchors.changed"
    ref="table"
    :table-id="TABLE_ID_CONST.BUSINESS.BID_AWARD_RESULT"
    row-key="id"
    :columns="columns"
    :data-source="rows"
    :row-selection="{ selectedRowKeys: selected, onChange: select, getCheckboxProps }"
    :pagination="false"
    :scroll="{ x: 'max-content', y: 'min(38dvh, 400px)' }"
    bordered
    size="small"
    @local-rows="keepVisible"
  >
    <template #action>
      <a-button :disabled="disabled || !visible.length" @click="toggleAll">
        {{ all ? '清空选择' : '全选当前（' + visible.length + '）' }}
      </a-button>
      <a-checkbox v-model:checked="onlyEmpty" :disabled="disabled">仅补未登记</a-checkbox>
      <a-button :disabled="disabled || !win.length" @click="fill(true)">设为中标（{{ win.length }}）</a-button>
      <a-button :disabled="disabled || !lose.length" @click="fill(false)">设为未中标（{{ lose.length }}）</a-button>
    </template>
    <template #bodyCell="{ column, record }">
      <a-radio-group v-if="column.dataIndex === 'passed'" v-model:value="record.passed" :disabled="disabled">
        <a-radio :value="true">中标</a-radio>
        <a-radio :value="false">未中标</a-radio>
      </a-radio-group>
      <a-input v-else-if="column.dataIndex === 'opinion'" v-model:value="record.opinion" :disabled="disabled" placeholder="选填本标段说明" :maxlength="500" />
    </template>
    <template #emptyText>没有符合筛选条件的标段，请查看全部标段</template>
  </RecordTable>
  <a-modal
    v-if="change"
    :open="true"
    centered
    title="核对标段结果覆盖范围"
    :mask-closable="false"
    @cancel="change = undefined"
  >
    <p>当前勾选 {{ selected.length }} 个标段，将 {{ change.rows.length }} 个设为「{{ change.passed ? '中标' : '未中标' }}」。</p>
    <p>其中 {{ change.conflicts.length }} 个已有相反结果，将被覆盖。隐藏的 {{ hidden }} 个标段及各行说明均保留。</p>
    <div class="conflicts">覆盖标段序号 {{ change.conflicts.map((row) => row.seq).join('、') }}</div>
    <template #footer>
      <a-space wrap>
        <a-button @click="change = undefined">取消</a-button>
        <a-button type="primary" danger :disabled="disabled" @click="confirm">确认覆盖（{{ change.conflicts.length }}）</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef } from 'vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import type { Row } from '/@/api/business/project/project-model';
  import { useProjectReference } from '/@/views/business/project/use-project-reference';

  const rows = defineModel<Row[]>({ required: true });
  const props = defineProps<{ disabled: boolean; view: (field: string) => boolean }>();
  const rowAnchors = useReferenceAnchors();
  const quoteFields = useProjectReference('bid', 'quote', () => rows.value,
    () => props.view('targetId') && rowAnchors.visible('targetIdLabel') && !!rows.value.length);
  const columns = computed(() => [
    { title: '标段', dataIndex: 'seq', width: 66, headerQuery: false },
    ...(props.view('itemName') ? [{ title: '款名', dataIndex: 'itemName', width: 180 }] : []),
    ...(props.view('targetId') ? [{ title: '关联报价', dataIndex: 'targetIdLabel', width: 196 }] : []),
    ...quoteFields.value,
    ...(props.view('quantity') ? [{ title: '件数', dataIndex: 'quantity', width: 96 }] : []),
    { title: '结果 *', dataIndex: 'passed', width: 192, headerQuery: false },
    { title: '说明', dataIndex: 'opinion', width: 220, headerQuery: false },
  ]);
  const table = ref<RecordTableHandle>();
  const visible = shallowRef<readonly Row[]>([]);
  const hidden = computed(() => rows.value.length - visible.value.length);
  const selected = ref<string[]>([]);
  const onlyEmpty = ref(true);
  const all = computed(() => !!visible.value.length && selected.value.length === visible.value.length);
  const change = shallowRef<{ passed: boolean; rows: Row[]; conflicts: Row[] }>();
  const ready = computed(() => !props.disabled && !hidden.value && !change.value);
  const getCheckboxProps = () => ({ disabled: props.disabled });
  function keepVisible(next: readonly Row[]) {
    change.value = undefined;
    visible.value = next;
    const ids = new Set(next.map((row) => row.id));
    selected.value = selected.value.filter((key) => ids.has(key));
  }
  function select(keys: string[]) {
    if (props.disabled || change.value) return;
    const ids = new Set(visible.value.map((row) => row.id));
    selected.value = [...new Set(keys.filter((key) => ids.has(key)))];
  }
  const toggleAll = () => select(all.value ? [] : visible.value.map((row) => row.id!));
  function showAll() {
    if (props.disabled || change.value) return;
    selected.value = [];
    onlyEmpty.value = true;
    table.value?.reset();
  }
  const targets = computed(() => {
    const ids = new Set(selected.value);
    return visible.value.filter((row) => ids.has(row.id!) && (!onlyEmpty.value || row.passed === undefined));
  });
  const win = computed(() => targets.value.filter((row) => row.passed !== true));
  const lose = computed(() => targets.value.filter((row) => row.passed !== false));
  function apply(items: Row[], passed: boolean) {
    for (const row of items) row.passed = passed;
    selected.value = [];
    onlyEmpty.value = true;
  }
  function fill(passed: boolean) {
    if (props.disabled || change.value) return;
    const items = passed ? win.value : lose.value;
    if (!items.length) return;
    const conflicts = items.filter((row) => row.passed !== undefined);
    if (conflicts.length) change.value = { passed, rows: items, conflicts };
    else apply(items, passed);
  }
  function confirm() {
    const pending = change.value;
    change.value = undefined;
    if (props.disabled || !pending) return;
    // 筛选、选择或手填结果变化后不沿用之前确认的范围。
    const current = pending.passed ? win.value : lose.value;
    if (current !== pending.rows) return;
    apply(current, pending.passed);
  }
  defineExpose({ ready, captureScroll: () => table.value?.captureScroll?.() });
</script>
<style scoped>
  .scope {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin-bottom: 8px;
  }
  .conflicts {
    max-height: 24dvh;
    overflow: auto;
    overflow-wrap: anywhere;
  }
</style>
