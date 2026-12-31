<template>
  <a-button :disabled="disabled || !rows.length" @click="start">按组派工</a-button>
  <a-modal v-if="open" :open="open" title="按组派工" :width="976" :keyboard="!pending" :mask-closable="!pending" @cancel="requestClose">
    <div class="dispatch">
      <RecordTable
        ref="table"
        :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_DISPATCH_TASKS"
        :columns="columns"
        :data-source="rows"
        :row-key="rowKey"
        :custom-row="list.customRow"
        :row-selection="selection"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'clamp(132px, 30dvh, 320px)' }"
        bordered
        size="small"
        @local-rows="syncVisible"
      >
        <template #action>
          <strong>排期明细（{{ rows.length }}）</strong>
          <span class="hint">选一行分配给多名员工</span>
          <a-button v-if="table?.hasQuery" @click="table.reset()">清除筛选和排序</a-button>
        </template>
        <template #bodyCell="{ column, record, text }">
          <template v-if="column.dataIndex === 'seq'">{{ positions.get(record) }}</template>
          <template v-else-if="column.dataIndex === 'nodeName'">
            <strong>{{ record.nodeName || '未选节点' }}</strong>
            <div v-if="issue(record)" class="hint">{{ issue(record) }}</div>
          </template>
          <template v-else-if="column.dataIndex === 'quantity'">{{ displayDecimal(text) }}</template>
          <template v-else>{{ text || '—' }}</template>
        </template>
        <template #emptyText><a-empty description="没有匹配的任务，可清除筛选后重选" /></template>
      </RecordTable>
      <div aria-live="polite">
        <strong v-if="current">第 {{ positions.get(current) }} 行 · {{ current.orderLineName }} · {{ current.nodeName }} · {{ displayDecimal(current.quantity) }} 件</strong>
        <span v-if="hidden" class="hint"> 所选任务已被筛选隐藏，请恢复显示或重选任务。</span>
        <span v-else-if="!current" class="hint">请回排期明细补齐配码行、节点、日期和正整数件数，并核对返修明细权限。</span>
      </div>
      <a-form layout="vertical" class="assignment">
        <a-form-item label="派工组" required>
          <a-input v-model:value="name" aria-label="派工组" :disabled="locked" :maxlength="120" placeholder="输入派工组名称" />
        </a-form-item>
        <a-form-item label="人员" required>
          <a-select
            v-model:value="picked"
            aria-label="人员"
            mode="multiple"
            show-search
            placeholder="按分配顺序选择人员"
            :disabled="locked"
            :options="options"
            :filter-option="false"
            :loading="loading"
            @search="load"
          />
        </a-form-item>
      </a-form>
      <div v-if="loadError" role="alert" class="hint">
        未能读取人员，请检查网络和员工查询权限。
        <a-button type="link" :loading="loading" @click="load('')">重新读取</a-button>
      </div>
      <p v-if="!preview" class="hint">
        {{ picked.length && name.trim() ? '每人至少分配一件，请核对件数和人员。' : '填写派工组并选择人员后可预览分配件数。' }}
      </p>
      <template v-else>
        <p class="hint">按选人顺序均分，余件依次分配。首行保留原备注和扩展字段，其余行请另行补充。</p>
        <a-space wrap
          ><a-tag v-for="(row, i) in preview" :key="picked[i]">{{ row.employeeName }} · {{ row.quantity }} 件</a-tag></a-space
        >
      </template>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="requestClose">取消</a-button>
        <a-button type="primary" :disabled="locked || !preview" @click="apply">分配到排期</a-button>
      </a-space>
    </template>
  </a-modal>
  <a-modal
    v-if="pending"
    :open="true"
    :title="pending.close ? '放弃本次派工？' : '放弃选择并切换任务？'"
    :mask-closable="false"
    @cancel="pending = undefined"
  >
    第 {{ current && positions.get(current) }} 行的人员或派工组还未分配到排期。
    <template #footer>
      <a-space wrap>
        <a-button @click="pending = undefined">继续编辑</a-button>
        <a-button danger type="primary" @click="discard">{{ pending.close ? '放弃派工' : '放弃并切换' }}</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { sampleApi, type Option, type Line } from '/@/api/business/sample/sample-api';
  import { distributeTask } from '/@/api/business/sample/repair';
  import { hasOrderLine } from '/@/api/business/sample/task-source';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';

  const props = defineProps<{ rows: Line[]; disabled: boolean; repair: boolean }>();
  const emit = defineEmits<{ apply: [rows: Line[]] }>();
  const user = useUserStore();
  const open = ref(false),
    loading = ref(false),
    loadError = ref(false),
    name = ref(''),
    picked = ref<string[]>([]),
    people = ref<Option[]>([]);
  const columns = [
    { title: '行', dataIndex: 'seq', width: 48, headerQuery: false },
    { title: '样单配码行', dataIndex: 'orderLineName', width: 233, configurable: false },
    { title: '节点', dataIndex: 'nodeName', width: 158, configurable: false },
    { title: '件数', dataIndex: 'quantity', width: 102, align: 'right', headerCompare: compareNumber, configurable: false },
    { title: '开始日期', dataIndex: 'startDate', width: 138 },
    { title: '完成日期', dataIndex: 'endDate', width: 138 },
    { title: '原派工组', dataIndex: 'teamName', width: 128 },
    { title: '原人员', dataIndex: 'employeeName', width: 120 },
  ];
  const table = shallowRef<{ hasQuery: boolean; reset(): void }>();
  const pending = shallowRef<{ close: true } | { close: false; target: Line }>();
  const visible = shallowRef<Line[]>([]);
  const positions = computed(() => new Map(props.rows.map((row, i) => [row, i + 1])));
  let term = '',
    epoch = 0,
    sequence = 0,
    session = captureSession();
  const keys = new WeakMap<Line, number>();
  function rowKey(row: Line) {
    if (row.id) return row.id;
    if (!keys.has(row)) keys.set(row, ++sequence);
    return keys.get(row)!;
  }
  function issue(row: Line) {
    if (!props.repair && row.repairLineId) return '无返修明细修改权';
    if (!hasOrderLine(row)) return '请先选择样单配码行';
    if (!row.nodeId || !row.startDate || !row.endDate) return '请先补齐节点和日期';
    if (!/^[1-9]\d{0,17}$/.test(String(row.quantity ?? ''))) return '件数须为正整数';
  }
  function syncVisible(rows: Line[]) {
    visible.value = rows;
  }
  const list = useRecordList(() => props.rows, {
    key: rowKey,
    disabled: () => !open.value || props.disabled || !!pending.value,
    beforeLeave(row) {
      if (row === list.current) return true;
      if (issue(row) || !visible.value.includes(row)) return false;
      if (!dirty.value) return true;
      pending.value = { close: false, target: row };
      return false;
    },
  });
  const current = computed(() => list.current);
  const dirty = computed(() => !!picked.value.length || name.value !== String(current.value?.teamName ?? ''));
  const hidden = computed(() => !!current.value && !visible.value.includes(current.value));
  const locked = computed(() => !open.value || props.disabled || !!pending.value || !current.value || !!issue(current.value) || hidden.value);
  const selection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: current.value ? [rowKey(current.value)] : [],
    getCheckboxProps: (row: Line) => ({ disabled: props.disabled || !!issue(row), 'aria-label': '选择第 ' + positions.value.get(row) + ' 行' }),
    onSelect: (row: Line) => list.open(row),
  }));
  const options = computed(() => people.value.map((p) => ({ value: p.id, label: p.label })));
  const preview = computed(() => {
    const row = current.value;
    if (!row || issue(row)) return;
    const byId = new Map(people.value.map((person) => [person.id, person]));
    const selected = picked.value.map((id) => byId.get(id)).filter((item): item is Option => !!item);
    return selected.length === picked.value.length ? distributeTask(row, name.value, selected) : undefined;
  });
  watch(
    current,
    (row) => {
      name.value = String(row?.teamName ?? '');
      picked.value = [];
      if (open.value && row && (term || loadError.value)) void load('');
    },
    { flush: 'sync' }
  );
  function start() {
    if (open.value || props.disabled || !props.rows.length) return;
    const first = props.rows.find((row) => !issue(row));
    session = captureSession();
    visible.value = props.rows;
    list.locate(first && rowKey(first));
    open.value = true;
    if (first) void load('');
  }
  function close() {
    ++epoch;
    pending.value = undefined;
    open.value = false;
    loading.value = false;
    loadError.value = false;
    term = '';
    list.locate(undefined);
    visible.value = [];
    name.value = '';
    picked.value = [];
    people.value = [];
  }
  function requestClose() {
    if (pending.value) return;
    if (dirty.value) pending.value = { close: true };
    else close();
  }
  function discard() {
    const action = pending.value;
    pending.value = undefined;
    if (!action || !open.value) return;
    if (action.close || !isCurrentSession(session)) return close();
    if (!props.disabled && visible.value.includes(action.target) && !issue(action.target)) list.locate(rowKey(action.target));
  }
  async function load(keyword: string) {
    if (locked.value || !isCurrentSession(session)) return;
    const token = ++epoch;
    term = keyword;
    loading.value = true;
    loadError.value = false;
    try {
      const { data } = await sampleApi('schedule').options('employeeId', keyword);
      if (token !== epoch || !open.value || !isCurrentSession(session)) return;
      const prior = people.value.filter((p) => picked.value.includes(p.id) && !data.some((row) => row.id === p.id));
      people.value = [...prior, ...data];
    } catch {
      if (token === epoch && open.value && isCurrentSession(session)) {
        people.value = people.value.filter((person) => picked.value.includes(person.id));
        loadError.value = true;
      }
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function apply() {
    const row = current.value;
    if (locked.value || !row || !preview.value || !isCurrentSession(session)) return;
    const index = props.rows.indexOf(row);
    if (index < 0) return;
    if (preview.value.length + props.rows.length > 501) return message.warning('排期明细最多 500 行');
    const rows = [...props.rows];
    rows.splice(index, 1, ...preview.value);
    close();
    emit('apply', rows);
  }
  watch([() => props.rows, () => user.permissionVersion, () => user.fieldPermissionMap], close);
  onBeforeUnmount(close);
</script>
<style scoped>
  .dispatch {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .hint {
    margin: 0;
    color: var(--di-secondary);
  }
  .assignment {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 12px;
  }
  .assignment :deep(.ant-form-item) {
    min-width: 0;
    margin-bottom: 0;
  }
  .dispatch :deep(.record-row) {
    overflow-wrap: anywhere;
  }
  @media (max-width: 600px) {
    .assignment {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
