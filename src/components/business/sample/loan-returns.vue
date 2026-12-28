<template>
  <a-button v-if="partial" type="primary" :disabled="disabled" @click="begin">分次归还</a-button>
  <a-button v-if="history" :disabled="disabled" :loading="loading" @click="load(1)">归还记录</a-button>
  <a-modal
    :open="visible"
    :title="(editing ? '分次归还' : '归还记录') + (record.number ? ' · ' + record.number : '')"
    :width="820"
    :closable="!saving"
    :keyboard="!saving"
    :mask-closable="!saving"
    @cancel="close"
  >
    <div class="return-sheet">
      <div v-if="editing" class="return-tools">
        <span>只填写本次归还的行，留空不处理。还清后借单自动完成。</span>
        <a-button size="small" :disabled="saving" @click="values = {}">清空填写</a-button>
      </div>
      <RecordTable
        :columns="columns"
        :data-source="editing ? rows : events"
        row-key="id"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'max(180px, calc(100dvh - 390px))' }"
        size="small"
        bordered
      >
        <template #bodyCell="{ column, record: row }">
          <span v-if="column.dataIndex === 'date'">{{ row.returnDate?.replace('T', ' ') }}</span>
          <span v-else-if="column.dataIndex === 'variant'">{{ variant(editing ? row.id : row.lineId) }}</span>
          <template v-else-if="editing && column.dataIndex === 'returnQuantity'">
            <div v-if="row.remainingQuantity !== '0'" class="return-tools">
              <a-input
                v-model:value="values[row.id]"
                :aria-label="variant(row.id) + ' 本次归还'"
                :disabled="saving"
                inputmode="numeric"
                placeholder="件数"
              />
              <a-button type="link" size="small" :disabled="saving" @click="values[row.id] = row.remainingQuantity">还清此行</a-button>
            </div>
            <a-tag v-else color="green">已还清</a-tag>
          </template>
          <span v-else>{{ row[column.dataIndex] ?? '—' }}</span>
        </template>
        <template #emptyText>
          <a-empty :description="!editing && record.status === 'RETURNED' ? '历史整单归还，未记录分次明细' : '暂无归还记录'" />
        </template>
      </RecordTable>
      <a-pagination
        v-if="!editing && total > pageSize"
        :current="page"
        :page-size="pageSize"
        :show-size-changer="false"
        :total="total"
        :disabled="loading"
        @change="load"
      />
    </div>
    <template #footer>
      <div class="return-tools">
        <template v-if="editing">
          <span v-if="batch.error" role="alert" class="error">{{ batch.error }}</span>
          <span v-else>本次归还 {{ batch.lines?.length }} 行，共 {{ batch.total }} 件</span>
        </template>
        <a-button :disabled="saving" @click="close">{{ editing ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editing" type="primary" :loading="saving" :disabled="!batch.lines?.length || disabled" @click="submit">确认归还</a-button>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { DocumentRow } from '/@/api/business/sample/sample-api';
  import { recordReturn, returnHistory, type ReturnEntry } from '/@/api/business/sample/loan-returns';
  import { returnBatch } from './return-batch';

  const props = defineProps<{ record: DocumentRow; partial: boolean; history: boolean; disabled: boolean; showReturned: boolean }>();
  const emit = defineEmits<{ saved: [] }>();
  const visible = ref(false);
  const editing = ref(false);
  const saving = ref(false);
  const loading = ref(false);
  const values = ref<Record<string, string>>({});
  const events = ref<ReturnEntry[]>([]);
  const page = ref(1);
  const total = ref(0);
  const pageSize = 20;
  const rows = computed(() => props.record.lines ?? []);
  const variants = computed(() => new Map(rows.value.map((row, i) => [row.id, `${i + 1} · ${row.color} / ${row.size}`])));
  const variant = (id: string) => variants.value.get(id) ?? '—';
  const batch = computed(() => returnBatch(rows.value, values.value));
  const columns = computed(() =>
    [
      { dataIndex: 'variant', title: '原行 · 颜色 / 尺码', width: 178 },
      ...(editing.value
        ? [
            { dataIndex: 'quantity', title: '借出', width: 102 },
            ...(props.showReturned ? [{ dataIndex: 'returnedQuantity', title: '已还', width: 90 }] : []),
            { dataIndex: 'remainingQuantity', title: '待还', width: 102 },
          ]
        : [{ dataIndex: 'date', title: '归还时间', width: 192 }]),
      { dataIndex: 'returnQuantity', title: '本次归还', width: editing.value ? 215 : 112 },
    ].map((column) => ({ ...column, headerQuery: false }))
  );
  let epoch = 0;
  let session = captureSession();

  function close() {
    ++epoch;
    visible.value = loading.value = saving.value = false;
    events.value = [];
    total.value = 0;
    values.value = {};
  }
  function begin() {
    if (props.disabled || !props.partial) return;
    close();
    session = captureSession();
    editing.value = visible.value = true;
  }
  async function load(next: number) {
    if (props.disabled || !props.history || !props.record.id || saving.value) return;
    const token = ++epoch;
    session = captureSession();
    editing.value = false;
    loading.value = true;
    try {
      const { data } = await returnHistory(props.record.id, next, pageSize);
      if (token !== epoch || !isCurrentSession(session)) return;
      events.value = data.list;
      total.value = data.total;
      page.value = next;
      visible.value = true;
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  async function submit() {
    const { id, version } = props.record;
    const lines = batch.value.lines;
    if (!id || version == null || !lines?.length || !props.partial || !editing.value || props.disabled || saving.value || !isCurrentSession(session))
      return;
    const token = ++epoch;
    saving.value = true;
    try {
      await recordReturn(id, { version, lines });
      if (token !== epoch || !isCurrentSession(session)) return;
      message.success('已登记归还');
      close();
      emit('saved');
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
  watch(() => [props.record.id, props.record.version, props.partial, props.history, props.showReturned], close);
  onBeforeUnmount(close);
</script>

<style scoped>
  .return-sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .return-tools {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
  }
  .return-tools > span {
    margin-inline-end: auto;
  }
  .return-tools .ant-input {
    flex: 1;
    min-width: 100px;
  }
  .error {
    color: var(--ant-color-error);
  }
</style>
