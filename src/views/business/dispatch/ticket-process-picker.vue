<template>
  <div class="process-picker">
    <span v-if="!ticketId" class="hint">请先选择已扫码工票。</span>
    <template v-else>
      <span v-if="state === 'loading'" class="hint" role="status"><a-spin size="small" /> 正在查询本制单工序…</span>
      <a-alert v-else-if="state === 'denied'" type="warning" show-icon message="无权查看本制单工序，请核对制单和工序权限。" />
      <a-alert v-else-if="state === 'error'" type="error" show-icon message="制单工序加载失败，请核对工票和制单是否仍可用。">
        <template #action><a-button size="small" :disabled="disabled" @click="load">重试</a-button></template>
      </a-alert>
      <span v-else-if="!rows.length" class="hint">本制单没有已启用且已审核的工序，可从工序档案选择。</span>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        v-else
        :key="ticketId"
        :table-id="TABLE_ID_CONST.BUSINESS.DISPATCH_TICKET_PROCESSES"
        :columns="sourceDisplayColumns"
        :data-source="rows"
        :row-selection="selection"
        :custom-row="rowEvents"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 176 }"
        row-key="stepId"
        size="small"
        bordered
      >
        <template #action>
          <strong>本制单工序（{{ rows.length }}）</strong>
        </template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'price' || column.dataIndex === 'workHours'">
            {{ displayDecimal(record[column.dataIndex]) }}
          </template>
        </template>
      </RecordTable>
      <CommonSelect
        :key="ticketId"
        type="processOperation"
        :params="{ onlyEnabled: true }"
        :value="value"
        :disabled="disabled"
        placeholder="也可从工序档案选择已审核工序"
        @update:value="manual"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { dispatchApi } from '/@/api/business/dispatch/dispatch-api';
  import type { TicketProcess } from '/@/api/business/dispatch/dispatch-model';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';
  import { useMpsAccess } from '/@/views/business/mps/order/access';

  const props = defineProps<{ ticketId?: Id; value?: Id; disabled: boolean }>();
  const emit = defineEmits<{ 'update:value': [value?: Id] }>();
  const mps = useMpsAccess();
  const readable = computed(() => ['lines', 'steps', 'operationId'].every(mps.view));
  const rows = ref<TicketProcess[]>([]);
  const selected = ref<Id>();
  const state = ref<'loading' | 'ready' | 'error' | 'denied'>('ready');
  const columns = computed(() => [
    ...(mps.view('operationCode') ? [{ title: '工序编码', dataIndex: 'processCode', width: 158 }] : []),
    { title: '工序名称', dataIndex: 'processName', width: 220 },
    ...(mps.view('workHours') ? [{ title: '工时', dataIndex: 'workHours', width: 116 }] : []),
    ...(mps.view('price') ? [{ title: '工价', dataIndex: 'price', width: 116 }] : []),
  ]);
  // 同一工序可以在制单中出现多次，选中行按步骤区分，业务输入仍为工序档案主键。
  function choose(row: TicketProcess) {
    if (props.disabled || !readable.value || !rows.value.includes(row)) return;
    selected.value = row.stepId;
    emit('update:value', row.processId);
  }
  const selection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: selected.value ? [selected.value] : [],
    getCheckboxProps: () => ({ disabled: props.disabled }),
    onSelect: choose,
    columnWidth: 44,
  }));
  const rowEvents = (row: TicketProcess) => ({ onClick: () => choose(row), style: { cursor: props.disabled ? 'default' : 'pointer' } });
  function manual(value?: Id | Id[]) {
    if (props.disabled) return;
    selected.value = undefined;
    emit('update:value', typeof value === 'string' ? value : undefined);
  }
  let sequence = 0;
  async function load() {
    const id = props.ticketId;
    const token = ++sequence;
    selected.value = undefined;
    rows.value = [];
    if (!id || !readable.value) {
      state.value = 'denied';
      return;
    }
    const session = captureSession();
    const current = () => token === sequence && id === props.ticketId && readable.value && isCurrentSession(session);
    state.value = 'loading';
    try {
      const { data } = await dispatchApi.ticketProcesses(id);
      if (!current()) return;
      if (!Array.isArray(data)) {
        state.value = 'error';
        return;
      }
      rows.value = data;
      state.value = 'ready';
    } catch (error) {
      if (!current()) return;
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      state.value = e?.data?.code === 30005 || e?.response?.status === 403 ? 'denied' : 'error';
    }
  }
  watch([() => props.ticketId, readable], load, { immediate: true });
  onBeforeUnmount(() => ++sequence);

  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences(() => rows.value, [
    {
      source: 'processOperation', label: '工序', slot: 'processId',
      enabled: () => !!props.ticketId && state.value === 'ready' && readable.value && rowAnchors.visible('processCode', 'processName'),
      id: row => row.processId,
    },
  ]);
  const sourceDisplayColumns = computed(() => [...(columns.value), ...sourceReferences.value]);
</script>

<style scoped>
  .process-picker {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .hint {
    color: var(--di-secondary);
  }
</style>
