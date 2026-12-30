<template>
  <a-modal
    open
    title="生成尺寸预览"
    :width="820"
    :mask-closable="false"
    :body-style="{ maxHeight: '65vh', overflow: 'auto' }"
    @cancel="emit('cancel')"
  >
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="table"
      :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_SIZE_PART_GENERATE_PREVIEW"
      :columns="[...columns, ...sizeFields, ...partFields]"
      :data-source="changes"
      row-key="key"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content', y: '36vh' }"
      empty-hint="清除表头筛选后查看全部尺寸变化"
      @query-change="overwrite = false"
      @local-rows="visible = $event"
    >
      <template #action>
        <span>基准尺码 {{ base }} · {{ detailSkip ? '明细跳码' : '前后跳规则' }}</span>
        <span>显示 {{ visible.length }} / {{ changes.length }} 项变化</span>
        <a-button v-if="table?.hasQuery" @click="reset">清除表头筛选和排序</a-button>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'before'">{{ displayDecimal(record.before) }}</template>
        <template v-else-if="column.dataIndex === 'after'">{{ displayDecimal(record.after) }}</template>
        <template v-else-if="column.dataIndex === 'status'">
          <a-tag :color="record.before === null ? 'green' : 'orange'">{{ record.status }}</a-tag>
        </template>
      </template>
    </RecordTable>
    <div class="preview-notice" aria-live="polite">
      <span>仅将当前显示的变化填入草稿，保存后生效。</span>
      <a-checkbox v-if="existing" v-model:checked="overwrite">允许覆盖已有的 {{ existing }} 个尺寸值</a-checkbox>
    </div>
    <template #footer>
      <a-space wrap style="display: flex; justify-content: flex-start">
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :danger="overwrite" :disabled="!affected.length" @click="apply">
          {{ overwrite ? (existing === visible.length ? '确认覆盖' : '确认覆盖并补空值') : '仅补空值' }}（{{ affected.length }}）
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, ref, shallowRef } from 'vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';

  export interface GeneratedSizeChange {
    key: string;
    rowKey: string;
    sizeId: Id;
    part: string;
    size: string;
    before: string | null;
    after: string;
    status: string;
  }

  const props = defineProps<{ base: string; detailSkip: boolean; changes: GeneratedSizeChange[]; partIds: ReadonlyMap<string, Id>; enabled: boolean }>();
  const emit = defineEmits<{ cancel: []; apply: [keys: string[], overwrite: boolean] }>();
  const columns = [
    { title: '部位', dataIndex: 'part', width: 230, configurable: false },
    { title: '尺码', dataIndex: 'size', width: 110, configurable: false },
    { title: '当前值', dataIndex: 'before', width: 130, align: 'right', headerCompare: compareNumber, configurable: false },
    { title: '推算值', dataIndex: 'after', width: 130, align: 'right', headerCompare: compareNumber, configurable: false },
    { title: '状态', dataIndex: 'status', width: 124 },
  ];
  const table = ref<{ hasQuery: boolean; reset(): void }>();
  const visible = shallowRef(props.changes);
  const overwrite = ref(false);
  const existing = computed(() => visible.value.filter((item) => item.before !== null).length);
  const affected = computed(() => visible.value.filter((item) => overwrite.value || item.before === null));

  function reset() {
    overwrite.value = false;
    table.value?.reset();
  }

  function apply() {
    if (affected.value.length) emit('apply', affected.value.map((item) => item.key), overwrite.value);
  }

  const rowAnchors = useReferenceAnchors();
  const { columns: sizeFields } = useReferenceFields<GeneratedSizeChange>({
    source: 'productSize', label: '尺码', slot: 'size', rows: () => props.changes,
    id: (row) => row.sizeId, enabled: () => props.enabled && rowAnchors.visible('size'),
  });
  const { columns: partFields } = useReferenceFields<GeneratedSizeChange>({
    source: 'productSizePart', label: '尺寸部位', slot: 'part', rows: () => props.changes,
    id: (row) => props.partIds.get(row.rowKey), enabled: () => props.enabled && rowAnchors.visible('part'),
  });
</script>

<style scoped>
  .preview-notice {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-top: 12px;
    align-items: center;
  }
</style>
