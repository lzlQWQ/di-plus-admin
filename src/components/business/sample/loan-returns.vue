<template>
  <a-button v-if="partial" type="primary" :disabled="disabled" @click="begin">分次归还</a-button>
  <a-button v-if="history" :disabled="disabled" :loading="loading" @click="load(1)">归还记录</a-button>
  <a-modal
    :open="visible"
    :title="(editing ? '分次归还' : '归还记录') + (record.number ? ' · ' + record.number : '')"
    :width="820"
    :closable="!saving"
    :keyboard="!saving"
    :mask-closable="!saving && !editing"
    @cancel="close"
  >
    <div class="return-sheet">
      <div v-if="editing" class="return-tools">
        <span>{{
          pendingPieces ? '逐件借样须扫码归还。按数量借出的行可直接填写件数。' : '只填写本次归还的行，留空不处理。还清后借单自动完成。'
        }}</span>
      </div>
      <span v-if="editing && !showCode">当前无逐件码查看权限。请只填按数量借出的行，逐件借出的样衣需由有权限的同事扫码归还。</span>
      <div v-if="editing && pendingPieces" class="return-tools">
        <template v-if="canScan">
          <a-input
            ref="reader"
            v-model:value="code"
            :disabled="saving"
            :maxlength="64"
            autocomplete="off"
            allow-clear
            aria-label="归还逐件码"
            placeholder="扫描逐件码或输入完整码后按回车"
            @press-enter.prevent="scan"
          />
          <a-button :disabled="saving || !code.trim()" @click="scan()">扫码核对</a-button>
          <span role="status">已扫 {{ scans.size }} 件</span>
        </template>
        <span v-else class="error">逐件归还需扫码权限</span>
      </div>
      <RecordTable
        :table-id="editing ? TABLE_ID_CONST.EMBEDDED.SAMPLE_RETURNS : TABLE_ID_CONST.EMBEDDED.SAMPLE_RETURN_HISTORY"
        :query="editing ? undefined : headers"
        @query-change="!editing && load(1)"
        :columns="columns"
        :key="editing ? 'returns' : 'history'"
        :data-source="editing ? returnRows : events"
        :row-key="editing ? 'lineId' : 'id'"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'max(180px, calc(100dvh - 390px))' }"
        size="small"
        bordered
      >
        <template #action>
          <template v-if="editing">
            <RowSettings group="returns" :disabled="saving" />
            <a-button :disabled="saving" @click="clear">清空填写</a-button>
          </template>
          <a-button v-else :disabled="loading" @click="resetHistory">重置筛选</a-button>
        </template>
        <template #bodyCell="{ column, record: row }">
          <RowCell
            v-if="column.dynamic"
            :rows="[row]"
            :item="column.dynamic"
            group="returns"
            :editable="editing && partial && !disabled && !saving && row.remainingQuantity !== '0'"
          />
          <span v-else-if="column.dataIndex === 'returnDate'">{{ row.returnDate?.replace('T', ' ') }}</span>
          <span v-else-if="column.dataIndex === 'variant'">{{ variant(row.lineId) }}</span>
          <span v-else-if="column.dataIndex === 'pieceCode'">{{ pieces.get(row.lineId) || '—' }}</span>
          <template v-else-if="editing && column.dataIndex === 'returnQuantity'">
            <a-tag v-if="row.remainingQuantity === '0'" color="green">已还清</a-tag>
            <div v-else-if="row.pieceCode" class="return-tools">
              <template v-if="scans.has(row.lineId)">
                <a-tag color="blue">已扫 1 件</a-tag>
                <a-button type="link" size="small" :disabled="saving" @click="scans.delete(row.lineId)">撤销</a-button>
              </template>
              <span v-else>等待扫码</span>
            </div>
            <div v-else class="return-tools">
              <a-input
                v-model:value="values[row.lineId]"
                :aria-label="variant(row.lineId) + ' 本次归还'"
                :disabled="saving"
                inputmode="numeric"
                placeholder="件数"
              />
              <a-button type="link" size="small" :disabled="saving" @click="values[row.lineId] = row.remainingQuantity">还清此行</a-button>
            </div>
          </template>
          <span v-else>{{ row[column.dataIndex] ?? '—' }}</span>
        </template>
        <template #emptyText>
          <a-empty
            :description="
              !editing && !headers.headerFilters?.length && record.status === 'RETURNED' ? '历史整单归还，未记录分次明细' : '暂无归还记录'
            "
          />
        </template>
      </RecordTable>
      <div v-if="!editing && total > 0" class="query-table-page">
        <a-pagination
          :current="page"
          :page-size="pageSize"
          show-size-changer
          show-quick-jumper
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          :disabled="loading"
          @change="load"
        />
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="saving" @click="close">{{ editing ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editing" type="primary" :loading="saving" :disabled="!batch.lines?.length || disabled || !!code.trim()" @click="submit">
          确认归还
        </a-button>
        <template v-if="editing">
          <span v-if="batch.error" role="alert" class="error">{{ batch.error }}</span>
          <span v-else>本次归还 {{ batch.lines?.length }} 行，共 {{ batch.total }} 件</span>
        </template>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RowCell from '../design/row-cell.vue';
  import RowSettings from '../design/row-settings.vue';
  import { provideRowSheet, useRowColumns } from '../design/row-columns';
  import { fieldIssue } from '../design/page-design';
  import type { DocumentRow } from '/@/api/business/sample/sample-api';
  import { recordReturn, returnHistory, type ReturnEntry } from '/@/api/business/sample/loan-returns';
  import { hasPendingPieces, matchReturn, returnBatch, returnDrafts } from './return-batch';

  const props = defineProps<{ record: DocumentRow; partial: boolean; history: boolean; disabled: boolean; showReturned: boolean }>();
  const emit = defineEmits<{ saved: [] }>();
  const visible = ref(false);
  const editing = ref(false);
  const saving = ref(false);
  const loading = ref(false);
  const values = ref<Record<string, string>>({});
  const events = ref<ReturnEntry[]>([]);
  const page = ref(1);
  const headers = ref<HeaderQuery>({});
  const total = ref(0);
  const pageSize = ref(PAGE_SIZE);
  const user = useUserStore();
  const showCode = computed(() => user.canViewField('sampleLoan', 'pieceCode') && user.canViewField('sampleOrder', 'pieceCode'));
  const canScan = computed(() => showCode.value && user.hasPermission('sample:loan:scan'));
  const reader = ref<{ focus: () => void }>();
  const code = ref('');
  const scans = ref(new Map<string, string>());
  const rows = computed(() => props.record.lines ?? []);
  // 归还事件没有旧主键，不能把原借出行的动态值、编辑权限或标识当成本次归还的值。
  const cols = useRowColumns();
  const returnRows = ref<ReturnType<typeof returnDrafts>>([]);
  provideRowSheet(
    () => ({ returns: returnRows.value }),
    () => editing.value && props.partial && !props.disabled
  );
  const pieces = computed(() => new Map(rows.value.map((row) => [row.id, row.pieceCode])));
  const pendingPieces = computed(() => hasPendingPieces(rows.value));
  const variants = computed(() => new Map(rows.value.map((row, i) => [row.id, `${i + 1} · ${row.color} / ${row.size}`])));
  const variant = (id: string) => variants.value.get(id) ?? '—';
  const batch = computed(() => returnBatch(rows.value, values.value, scans.value));
  const columns = computed(() => [
    ...[
      { dataIndex: 'variant', title: '原行 · 颜色 / 尺码', width: 178 },
      ...(showCode.value && rows.value.some((row) => !!row.pieceCode) ? [{ dataIndex: 'pieceCode', title: '逐件码', width: 240 }] : []),
      ...(editing.value
        ? [
            { dataIndex: 'quantity', title: '借出', width: 102 },
            ...(props.showReturned ? [{ dataIndex: 'returnedQuantity', title: '已还', width: 90 }] : []),
            { dataIndex: 'remainingQuantity', title: '待还', width: 102 },
          ]
        : [{ dataIndex: 'returnDate', title: '归还时间', width: 192 }]),
      { dataIndex: 'returnQuantity', title: '本次归还', width: editing.value ? 215 : 112 },
    ].map((column) => ({
      ...column,
      headerQuery: editing.value && column.dataIndex === 'returnQuantity' ? ('resize' as const) : true,
      configurable: !editing.value || column.dataIndex !== 'returnQuantity',
      headerValue: editing.value && column.dataIndex === 'variant' ? (row: { lineId: string }) => variant(row.lineId) : undefined,
    })),
    ...cols.columns('returns').map((column) => (editing.value ? column : { ...column, headerQuery: 'resize' as const, headerValue: undefined })),
  ]);
  let epoch = 0;
  let session = captureSession();

  function clear() {
    returnRows.value = [];
    if (editing.value && visible.value) initReturnRows();
    scans.value.clear();
    values.value = {};
    code.value = '';
  }
  function close() {
    ++epoch;
    visible.value = loading.value = saving.value = false;
    headers.value = {};
    events.value = [];
    total.value = 0;
    clear();
  }
  function initReturnRows() {
    returnRows.value = returnDrafts(rows.value);
  }
  function begin() {
    if (props.disabled || !props.partial) return;
    close();
    session = captureSession();
    editing.value = visible.value = true;
    initReturnRows();
    void nextTick(() => reader.value?.focus());
  }
  function scan(event?: KeyboardEvent) {
    if (event?.isComposing || !editing.value || !canScan.value || !props.partial || saving.value || props.disabled || !isCurrentSession(session))
      return;
    const result = matchReturn(rows.value, scans.value, code.value);
    code.value = '';
    reader.value?.focus();
    if (!result.lineId) return message.warning(result.error);
    scans.value.set(result.lineId, result.code);
  }
  function resetHistory() {
    headers.value = {};
    void load(1);
  }
  async function load(next: number, size = pageSize.value) {
    if (props.disabled || !props.history || !props.record.id || saving.value) return;
    const token = ++epoch;
    session = captureSession();
    editing.value = false;
    loading.value = true;
    try {
      const target = pageSize.value === size ? next : 1;
      events.value = [];
      total.value = 0;
      const { data } = await returnHistory(props.record.id, target, size, headers.value);
      if (token !== epoch || !isCurrentSession(session)) return;
      events.value = data.list;
      total.value = data.total;
      page.value = target;
      pageSize.value = size;
      visible.value = true;
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  async function submit() {
    const { id, version } = props.record;
    if (code.value.trim() || (scans.value.size && !canScan.value)) return;
    const lines = batch.value.lines?.map((line) => ({ ...line }));
    if (!id || version == null || !lines?.length || !props.partial || !editing.value || props.disabled || saving.value || !isCurrentSession(session))
      return;
    // 仅验证实际还样的行，扫码和手工填写都按原借单行主键匹配。
    const drafts = new Map(returnRows.value.map((row) => [row.lineId, row]));
    for (const line of lines) {
      const draft = drafts.get(line.lineId);
      if (!draft) return message.warning('借用明细已变化，请重新打开');
      const issue = fieldIssue(cols.fields('returns'), draft.rowExtensions ?? {}, {}, true);
      if (issue) return message.warning(variant(line.lineId) + ' ' + issue.message);
      cols.patch('returns', draft, undefined, line);
    }
    const token = ++epoch;
    saving.value = true;
    try {
      await recordReturn(id, { version, lines });
      if (token !== epoch || !isCurrentSession(session)) return;
      message.success('已登记归还');
      close();
      emit('saved');
    } catch (error) {
      if (token !== epoch || !isCurrentSession(session)) return;
      const { code: reason } = readSaveFailure(error);
      if (reason == null || reason === 30004 || reason === 30038) {
        close();
        emit('saved');
      }
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
  watch(() => [props.record.id, props.record.version, props.partial, props.history, props.showReturned, canScan.value, showCode.value], close);
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(pageSize.value))) {
        pageSize.value = PAGE_SIZE;
        if (visible.value && !editing.value) void load(1);
      }
    }
  );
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
    align-items: center;
    gap: 8px;
  }
  .return-tools > span {
    margin-inline-end: auto;
  }
  .return-tools .ant-input,
  .return-tools .ant-input-affix-wrapper {
    flex: 1;
    min-width: 100px;
  }
  .error {
    color: var(--ant-color-error);
  }
</style>
