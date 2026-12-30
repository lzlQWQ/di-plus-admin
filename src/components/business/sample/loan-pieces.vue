<template>
  <a-button data-design-button="逐件借样" data-design-trigger="saved" :disabled="disabled" @click="open">逐件借样</a-button>
  <a-modal :open="visible" title="逐件借样" :width="780" :mask-closable="false" @cancel="close">
    <div class="piece-picker">
      <ReferenceValues source="sampleOrder" label="样品订单" :id="sourceId" :enabled="visible && !disabled" />
      <div class="piece-tools">
        <a-input
          ref="reader"
          v-model:value="code"
          :maxlength="64"
          aria-label="借样逐件码"
          placeholder="扫描逐件码或输入完整码后按回车"
          autocomplete="off"
          allow-clear
          @press-enter.prevent="scan"
        />
        <a-button :disabled="!code.trim() || disabled" @click="scan()">扫码选中</a-button>
        <a-button :disabled="loading || disabled" @click="reset">重置筛选</a-button>
      </div>
      <span class="piece-note" role="status">
        <template v-if="lastScan">已选 {{ lastScan.pieceCode }} · {{ lastScan.color }} / {{ lastScan.size }}</template>
        <template v-else>可连续扫码或跨页勾选。每码一件，保存借单时核对是否已借出。</template>
      </span>
      <div v-if="selected.size" class="tags">
        <a-tag v-for="row in selected.values()" :key="row.pieceCode" closable @close.prevent="selected.delete(row.pieceCode)">
          {{ row.pieceCode }} · {{ row.color }} / {{ row.size }}
        </a-tag>
      </div>
      <RecordTable
        :table-id="TABLE_ID_CONST.EMBEDDED.SAMPLE_PIECES"
        row-key="pieceCode"
        size="small"
        bordered
        :loading="loading"
        :columns="columns"
        :query="headers"
        @query-change="changePage(1, size)"
        :data-source="rows"
        :row-selection="selection"
        :scroll="{ y: 'max(150px, calc(100dvh - 480px))' }"
        :pagination="false"
      >
        <template #emptyText>
          <a-empty description="当前样品订单暂无可选逐件码" />
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ selected.size }} 件</span>
        <a-pagination
          :current="page"
          :page-size="size"
          :total="total"
          :show-total="showTableTotal"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :disabled="loading"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="changePage"
        />
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :loading="pending.size > 0" :disabled="!selected.size || disabled || !!code.trim()" @click="apply">
          带入所选（{{ selected.size }}）
        </a-button>
        <a-button :disabled="!selected.size || pending.size > 0" @click="selected.clear()">清空选择</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { availablePieces, type SamplePiece } from '/@/api/business/sample/loan-returns';
  import type { Line } from '/@/api/business/sample/sample-api';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { addPieces } from './return-batch';

  const props = defineProps<{ sourceId: string; lines: Line[]; disabled: boolean }>();
  const emit = defineEmits<{ append: [lines: Line[]] }>();
  const reader = ref<{ focus: () => void }>();
  const visible = ref(false);
  const loading = ref(false);
  const code = ref('');
  const lastCode = ref('');
  const pending = ref(new Set<string>());
  const selected = ref(new Map<string, SamplePiece>());
  const lastScan = computed(() => selected.value.get(lastCode.value));
  const rows = ref<SamplePiece[]>([]);
  const headers = ref<HeaderQuery>({});
  const page = ref(1);
  const size = ref(PAGE_SIZE);
  const total = ref(0);
  const used = computed(() => new Set(props.lines.map((row) => row.pieceCode)));
  const columns = [
    { dataIndex: 'pieceCode', title: '逐件码', width: 280, headerQuery: true },
    { dataIndex: 'color', title: '颜色', width: 150, headerQuery: true },
    { dataIndex: 'size', title: '尺码', width: 110, headerQuery: true },
  ];
  const selection = computed(() => ({
    selectedRowKeys: [...selected.value.keys()],
    getCheckboxProps: (row: SamplePiece) => ({ disabled: used.value.has(row.pieceCode) || pending.value.has(row.pieceCode) }),
    onChange(keys: string[]) {
      if (!active()) return;
      const checked = new Set(keys);
      for (const row of rows.value) {
        if (used.value.has(row.pieceCode) || pending.value.has(row.pieceCode)) continue;
        if (checked.has(row.pieceCode)) selected.value.set(row.pieceCode, row);
        else selected.value.delete(row.pieceCode);
      }
    },
  }));
  let epoch = 0;
  let session = captureSession();
  const active = (current = epoch) => visible.value && !props.disabled && current === epoch && isCurrentSession(session);
  function close() {
    ++epoch;
    visible.value = loading.value = false;
    rows.value = [];
    selected.value.clear();
    pending.value.clear();
    headers.value = {};
    lastCode.value = code.value = '';
    total.value = 0;
  }
  function reset() {
    headers.value = {};
    void changePage(1, size.value);
  }
  function open() {
    if (props.disabled || !props.sourceId) return;
    close();
    session = captureSession();
    visible.value = true;
    void nextTick(() => reader.value?.focus());
    void changePage(1, size.value);
  }
  async function changePage(next: number, pageSize: number) {
    if (loading.value || !active()) return;
    const current = epoch;
    loading.value = true;
    try {
      const target = pageSize === size.value ? next : 1;
      // 精确扫描独立于可见列表条件，列表查询表头作用于原订单的全部实物标签。
      rows.value = [];
      total.value = 0;
      const { data } = await availablePieces(props.sourceId, target, pageSize, undefined, headers.value);
      if (!active(current)) return;
      rows.value = data.list;
      total.value = data.total;
      page.value = target;
      size.value = pageSize;
    } finally {
      if (current === epoch) loading.value = false;
    }
  }
  async function scan(event?: KeyboardEvent) {
    const key = code.value.trim();
    if (event?.isComposing || !active() || !key) return;
    code.value = '';
    reader.value?.focus();
    if (used.value.has(key) || selected.value.has(key) || pending.value.has(key)) return message.warning('该件已在明细或选择中，请勿重复扫描');
    const current = epoch;
    pending.value.add(key);
    try {
      const { data } = await availablePieces(props.sourceId, 1, size.value, key);
      if (!active(current)) return;
      const row = data.list.find((item) => item.pieceCode === key);
      if (!row || data.list.length !== 1 || !row.color || !row.size) return message.warning('未匹配到当前样品单的逐件码，请核对');
      selected.value.set(key, row);
      lastCode.value = key;
    } finally {
      if (epoch === current) pending.value.delete(key);
    }
  }
  function apply() {
    if (!active() || pending.value.size || code.value.trim()) return;
    const result = addPieces(props.lines, [...selected.value.values()]);
    if (!result.lines) return message.warning(result.error);
    emit('append', result.lines);
    close();
  }
  watch(() => [props.sourceId, props.disabled], close);
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(size.value))) {
        close();
        size.value = PAGE_SIZE;
      }
    }
  );
  onBeforeUnmount(close);
</script>

<style scoped>
  .piece-picker {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    margin-top: 16px;
  }
  .piece-tools,
  .tags {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .piece-tools .ant-input-affix-wrapper {
    min-width: 0;
    flex: 1 1 220px;
  }
  .piece-note {
    color: var(--di-text-secondary);
    overflow-wrap: anywhere;
  }
  .tags {
    max-height: 86px;
    overflow: auto;
  }
  .tags .ant-tag {
    margin: 0;
    white-space: normal;
    overflow-wrap: anywhere;
  }
</style>
