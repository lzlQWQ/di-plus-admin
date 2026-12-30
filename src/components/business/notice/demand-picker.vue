<template>
  <a-modal open title="选择来源明细" width="min(1080px, 96vw)" :mask-closable="false" @cancel="emit('close')">
    <div class="find">
      <a-input-search
        v-model:value="keyword"
        placeholder="搜索物料或来源明细"
        allow-clear
        :maxlength="100"
        aria-label="搜索来源明细"
        enter-button="查询"
        @search="load"
      />
      <span>已在通知中的来源行不可重复选择</span>
    </div>
    <RecordTable
      @column-visibility="rowAnchors.changed"
      :table-id="TABLE_ID_CONST.NOTICE_DEMAND[kind]"
      row-key="value"
      size="small"
      bordered
      :columns="sourceDisplayColumns"
      :loading="loading"
      :data-source="choices"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'max(180px, 48dvh)' }"
      :row-selection="{ selectedRowKeys: keys, onChange: select, preserveSelectedRowKeys: true, getCheckboxProps: checkbox }"
    >
      <template #bodyCell="{ column, text }">
        <strong v-if="column.dataIndex === 'remaining'">{{ displayDecimal(text) }}</strong>
        <template v-else>{{ text || '—' }}</template>
      </template>
      <template #emptyText>{{ failed ? '读取失败，请重新查询' : '没有可选明细，请核对来源、剩余数量和权限' }}</template>
    </RecordTable>
    <template #footer>
      <div class="toolbar">
        <a-space wrap>
          <a-button @click="emit('close')">取消</a-button>
          <a-button type="primary" :disabled="loading || failed || !keys.length" @click="confirm">带入所选</a-button>
          <a-button v-if="keys.length" type="link" @click="chosen.clear()">清空选择</a-button>
        </a-space>
        <span>已选 {{ keys.length }} 行<span v-if="view('remaining')"> · 默认带入可通知数量，可逐行调整</span></span>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { noticeApi } from '/@/api/business/notice/notice-api';
  import type { Kind, Notice, NoticeOption, Line } from '/@/api/business/notice/notice-model';
  import { useAccess, titles, labelKey } from './access';
  import { fromDemand } from './lines';
  const props = defineProps<{ kind: Kind; draft: Partial<Notice> }>();
  const emit = defineEmits<{ close: []; add: [rows: Line[]] }>();
  const { view, source, write } = useAccess(props.kind);
  const api = noticeApi(props.kind);
  const session = captureSession();
  const keyword = ref(''),
    loading = ref(false),
    failed = ref(false);
  const choices = ref<NoticeOption[]>([]);
  const chosen = reactive(new Map<string, NoticeOption>());
  const keys = computed(() => [...chosen.keys()]);
  const used = computed(() => new Set(props.draft.lines?.map((row) => row.demand)));
  const columns = computed(() =>
    ['demand', 'materialId', 'spec', 'color', 'unit', 'remaining'].filter(view).map((key) => ({
      dataIndex: key === 'demand' ? 'label' : labelKey(key),
      title: titles[key],
      width: key === 'demand' ? 300 : key === 'materialId' ? 225 : 136,
      ...detailHeader(key === 'remaining', (row: NoticeOption) => Reflect.get(row, key === 'demand' ? 'label' : labelKey(key))),
    }))
  );
  function checkbox(row: NoticeOption) {
    return { disabled: used.value.has(row.value) || row.remaining === '0' };
  }
  function select(ids: (string | number)[]) {
    if (loading.value) return;
    for (const row of choices.value) {
      if (ids.includes(row.value) && !checkbox(row).disabled) chosen.set(row.value, row);
      else chosen.delete(row.value);
    }
  }
  let generation = 0;
  function valid() {
    return isCurrentSession(session) && source(props.draft.sourceType) && ['lines', 'demand', 'quantity'].every((key) => write(key, !props.draft.id));
  }
  async function load() {
    if (!valid() || !props.draft.sourceId) return;
    const token = ++generation;
    const { id, sourceType, sourceId, mpsId, warehouseId } = props.draft;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.options({
        field: 'demand',
        id,
        sourceType,
        sourceId,
        mpsId,
        warehouseId,
        keyword: keyword.value.trim() || undefined,
      });
      if (token !== generation || !valid()) return;
      choices.value = data;
      for (const row of data) if (chosen.has(row.value)) chosen.set(row.value, row);
    } catch {
      if (token === generation) {
        failed.value = true;
        choices.value = [];
      }
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function confirm() {
    if (!valid() || loading.value || failed.value || !chosen.size) return;
    if ((props.draft.lines?.length ?? 0) + keys.value.length > 500) return message.warning('每单最多 500 行，请减少选择或分单通知');
    const selected = [...chosen.values()];
    if (selected.some((row) => checkbox(row).disabled)) return message.warning('选择的明细已不可用，请重新选择');
    emit(
      'add',
      selected.map((row) => fromDemand(row, view))
    );
  }
  onMounted(load);
  onBeforeUnmount(() => {
    generation++;
  });

  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences(() => choices.value, [
    {
      source: () => props.kind === 'fabric' ? 'materialItem' : 'materialAccessory', label: '物料', slot: 'materialId',
      enabled: () => view('materialId') && view('demand') && source(props.draft.sourceType)
        && !loading.value && !failed.value && rowAnchors.visible('materialIdLabel'), id: row => row.materialId,
    },
  ]);
  const sourceDisplayColumns = computed(() => [...(columns.value), ...sourceReferences.value]);
</script>
<style scoped>
  .find,
  .toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
    color: var(--di-secondary);
  }
  .find {
    margin-bottom: 14px;
  }
  .find :deep(.ant-input-search) {
    width: min(100%, 360px);
  }
  .toolbar {
    justify-content: space-between;
  }
</style>
