<template>
  <div ref="host" class="batch-grid" :style="{ '--identity-width': identityWidth + 'px' }">
    <RecordTable
      ref="table"
      row-key="id"
      :table-id="tableId"
      :columns="columns"
      :data-source="preparing ? [] : rows"
      :loading="preparing"
      :scroll="{ y: dialog ? 'clamp(108px, 90dvh - 216px, 70dvh)' : 'clamp(116px, 100dvh - 232px, 74dvh)' }"
      :pagination="false"
      size="small"
      bordered
      @local-rows="trackVisible"
    >
      <template #action>
        <span v-if="preparing" role="status">正在加载 {{ rows.length }} 条备注…</span>
        <span v-else aria-live="polite">
          共 {{ rows.length }} 条，已修改 {{ changed.size }} 条<span v-if="hiddenCount">（含筛选隐藏的 {{ hiddenCount }} 条）</span>
        </span>
        <a-button v-if="table?.hasQuery" type="link" size="small" @click="table.reset()">重置筛选和排序</a-button>
      </template>
      <template #bodyCell="{ record, column }">
        <div v-if="column.dataIndex === 'identity'" class="identity" :class="{ changed: changed.has(record.id) }">
          <span class="sequence" :title="changed.has(record.id) ? '已修改' : undefined">{{ record.index + 1 }}</span>
          <div>
            <strong>{{ record.label }}</strong>
            <div v-if="record.detail" class="secondary">{{ record.detail }}</div>
            <slot name="context" :index="record.index" />
          </div>
        </div>
        <div v-else class="editor" :data-position="record.index" :data-code="column.dataIndex" @focusin="reveal">
          <slot
            :index="record.index"
            :id="record.id"
            :field="column.dataIndex"
            :title="column.title"
            :label="'第 ' + (record.index + 1) + ' 行 · ' + record.label + ' · ' + column.title"
          />
        </div>
      </template>
    </RecordTable>
  </div>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';

  type Entry = { id: string; index: number; label: string; detail?: string; original: Record<string, string> };
  const props = defineProps<{
    tableId: number;
    title: string;
    dialog?: boolean;
    rows: Entry[];
    fields: { dataIndex: string; title: string; configurable?: boolean }[];
    changed: Set<string>;
  }>();
  const host = ref<HTMLElement>();
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const preparing = ref(typeof requestAnimationFrame === 'function' && props.rows.length * props.fields.length >= 100);
  const visible = shallowRef<Set<string>>();
  function trackVisible(rows: Entry[]) {
    visible.value = new Set(rows.map(({ id }) => id));
  }
  const hiddenCount = computed(() => visible.value ? [...props.changed].filter((id) => !visible.value?.has(id)).length : 0);
  const width = ref(980);
  const identityWidth = computed(() => Math.max(112, Math.min(240, Math.floor(width.value * 0.36))));
  const fieldWidth = computed(() => {
    // 预留表体滚动条，按能完整容纳的列数平分宽度，避免全屏时仅末列差几个像素。
    const space = width.value - identityWidth.value - 20;
    const count = Math.max(1, Math.min(props.fields.length, Math.floor(space / 156)));
    return Math.max(120, Math.floor(space / count));
  });
  const columns = computed(() => [
    {
      dataIndex: 'identity', title: props.title, width: identityWidth.value, fixed: 'left',
      headerValue: (row: Entry) => [row.label, row.detail].filter(Boolean).join(' '),
    },
    ...props.fields.map((field) => ({
      ...field,
      width: fieldWidth.value,
      // 按容器测量后的宽度布局，避免长字段名把输入框撑出固定列右侧的可视区。
      personalOrder: true,
      // 按打开时的备注筛选和排序，输入时不会跳行或把当前行筛掉。
      headerValue: (row: Entry) => row.original[field.dataIndex],
    })),
  ]);
  let observer: ResizeObserver | undefined;
  let frame: number | undefined;
  onMounted(() => {
    // 大批次先绘制窗口与加载提示，再挂载整批输入控件。
    if (preparing.value) {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => { preparing.value = false; });
      });
    }
    if (!host.value || typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (!next || next === width.value) return;
      width.value = next;
      void nextTick(reveal);
    });
    observer.observe(host.value);
  });
  onBeforeUnmount(() => {
    observer?.disconnect();
    if (frame != null) cancelAnimationFrame(frame);
  });
  function reveal() {
    // 调宽或切换焦点时只滚动表体，防止当前输入框被固定列盖住。
    requestAnimationFrame(() => {
      const cell = document.activeElement?.closest('.editor')?.closest('td');
      const body = cell?.closest<HTMLElement>('.ant-table-body');
      if (!cell || !body || !host.value?.contains(cell)) return;
      const bounds = cell.getBoundingClientRect();
      const left = cell.parentElement?.querySelector('.ant-table-cell-fix-left')?.getBoundingClientRect().right;
      const right = body.getBoundingClientRect().left + body.clientWidth;
      if (left != null && bounds.left < left) body.scrollLeft += bounds.left - left;
      else if (bounds.right > right) body.scrollLeft += bounds.right - right;
    });
  }
  async function focus(index: number, field: string) {
    if (table.value?.hasQuery) table.value.reset();
    await nextTick();
    const cells = host.value?.querySelectorAll?.<HTMLElement>('[data-position="' + index + '"]') ?? [];
    const cell = Array.from(cells).find((node) => node.dataset.code === field);
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    cell?.querySelector<HTMLElement>('input, textarea')?.focus();
  }
  defineExpose({ focus });
</script>
<style scoped>
  .batch-grid {
    min-width: 0;
    max-width: 100%;
  }
  .batch-grid :deep(.ant-table-body) {
    scroll-padding-inline-start: var(--identity-width);
  }
  .batch-grid :deep(.table-btn-block) {
    align-items: center;
    margin-bottom: 8px;
  }
  .identity {
    display: flex;
    gap: 8px;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .sequence,
  .secondary {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .sequence {
    font-variant-numeric: tabular-nums;
  }
  .changed .sequence {
    color: var(--record-accent);
    font-weight: 600;
  }
  .editor :deep(textarea) {
    field-sizing: content;
    resize: vertical;
    max-height: min(9em, 25dvh);
    min-height: 4em;
  }
  @media (max-height: 480px) {
    .batch-grid :deep(.ant-table-tbody > tr.ant-table-row > td.ant-table-cell) {
      padding-block: 4px;
    }
    .identity {
      line-height: 1.3;
    }
    .editor :deep(textarea) {
      min-height: 3.2em;
      max-height: 3.5em;
    }
  }
</style>
