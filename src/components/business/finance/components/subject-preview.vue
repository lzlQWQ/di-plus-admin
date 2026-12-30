<template>
  <RecordPanel :open="true" :dirty="false" :dialog-width="780" title="核对往来科目" @close="emit('cancel')">
    <div class="subject-preview">
      <div class="subject-name">带入科目 <strong>{{ name }}</strong></div>
      <div class="subject-totals" role="status">
        <span>已勾选 {{ rows.length }} 行</span>
        <span>补齐空白 {{ blank }} 行</span>
        <span>替换 {{ replace ? different : 0 }} 行</span>
        <span>跳过 {{ rows.length - affected }} 行</span>
      </div>
      <a-checkbox v-if="different" v-model:checked="replace">同时替换 {{ different }} 行已填的其他科目</a-checkbox>
      <div>
        <RecordTable
          ref="detailTable"
          :table-id="TABLE_ID_CONST.BUSINESS.FINANCE_SUBJECT_PREVIEW"
          row-key="key"
          :columns="columns"
          :data-source="preview"
          :local-page="localPage"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'min(44dvh, 430px)' }"
          size="small"
          bordered
          @query-change="queryChanged"
          @local-rows="syncRows"
        >
          <template #action>
            <a-button v-if="detailTable?.hasQuery" @click="reveal(0)">查看全部所选</a-button>
            <span v-if="filtered" class="subject-hint" role="status">请恢复全部所选行后再确认带入。</span>
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'amount'">{{ displayDecimal(record.amount) || '—' }}</template>
            <template v-else>{{ record[column.dataIndex] || '—' }}</template>
          </template>
        </RecordTable>
        <div v-if="hasPages" class="query-table-page">
          <a-pagination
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
        </div>
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :disabled="!affected || filtered" @click="apply">带入 {{ affected }} 行</a-button>
        <span class="subject-hint">只更新当前草稿，保存后生效。</span>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script lang="ts">
  export interface SubjectPreviewRow {
    key: string;
    position: number;
    origin?: string;
    amount?: string;
    prior?: string;
    change: 'blank' | 'same' | 'different';
  }
</script>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';

  const props = defineProps<{ name: string; rows: SubjectPreviewRow[]; showAmount: boolean; showOrigin: boolean }>();
  const emit = defineEmits<{ cancel: []; confirm: [replace: boolean] }>();
  const replace = ref(false);
  const blank = computed(() => props.rows.filter((row) => row.change === 'blank').length);
  const different = computed(() => props.rows.filter((row) => row.change === 'different').length);
  const affected = computed(() => blank.value + (replace.value ? different.value : 0));
  const preview = computed(() => props.rows.map((row) => ({
    ...row,
    prior: row.change === 'blank' ? '未填写' : row.change === 'same' ? props.name : row.prior || '已填其他科目',
    outcome: row.change === 'blank' ? '补齐空白' : row.change === 'same' ? '相同，跳过' : replace.value ? '替换' : '保留原科目',
  })));
  const columns = computed(() => [
    { title: '原行号', dataIndex: 'position', headerQuery: false, configurable: false, width: 76 },
    ...(props.showOrigin ? [{ title: '来源单据', dataIndex: 'origin', width: 176 }] : []),
    { title: '原科目', dataIndex: 'prior', configurable: false, width: 208 },
    ...(props.showAmount ? [{ title: '原币金额', dataIndex: 'amount', align: 'right', width: 158,
      ...detailHeader(true, (row: SubjectPreviewRow) => row.amount) }] : []),
    { title: '本次处理', dataIndex: 'outcome', configurable: false, width: 148 },
  ]);
  const { detailTable, page, size, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } = useDetailPage(preview);
  const filtered = computed(() => matched.value.length !== props.rows.length);
  function apply() {
    if (affected.value && !filtered.value) emit('confirm', replace.value);
  }
</script>

<style scoped>
  .subject-preview {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .subject-name { overflow-wrap: anywhere; }
  .subject-totals { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .subject-hint { color: var(--di-secondary); font-size: 13px; }
</style>
