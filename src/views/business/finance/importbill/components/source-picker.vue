<template>
  <a-modal
    :open="true"
    title="选择已过账采购入库"
    :width="920"
    centered
    :body-style="{ maxHeight: 'calc(100dvh - 168px)', overflow: 'auto' }"
    :mask-closable="!picked.length"
    @cancel="emit('cancel')"
  >
    <form v-if="!reviewing" class="source-query" @submit.prevent="load(1, term)">
      <a-input v-model:value.trim="term" placeholder="入库单号或批次" aria-label="查找入库单号或批次" :maxlength="100" allow-clear />
      <a-button type="primary" html-type="submit" :loading="loading">查询</a-button>
      <a-button :disabled="loading" @click="term = ''; load(1, '')">重置</a-button>
    </form>
    <RecordTable
      ref="table"
      :table-id="TABLE_ID_CONST.BUSINESS.IMPORT_BILL_SOURCE"
      :columns="columns"
      :data-source="rows"
      row-key="sourceId"
      :row-selection="selection"
      :custom-row="list.customRow"
      :loading="loading"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'clamp(160px, 65dvh - 160px, 440px)' }"
      :empty-hint="failed ? '查询失败，请重新查询' : '当前页无可选入库，可翻页或按单号、批次查询'"
      size="small"
      bordered
      @column-visibility="anchors.changed"
      @rows-change="sync"
    >
      <template #action>
        <a-button :disabled="loading || (!picked.length && !reviewing)" @click="reviewing = !reviewing">
          {{ reviewing ? '返回候选' : '查看已选（' + picked.length + '）' }}
        </a-button>
        <a-button :disabled="loading || !picked.length" @click="clear">清空本次选择</a-button>
        <a-button v-if="table?.hasQuery" @click="table?.reset()">清除表头筛选与排序</a-button>
        <span>草稿已有 {{ existing.length }} 个批次，最多再选 {{ Math.max(0, 50 - existing.length - picked.length) }} 个</span>
      </template>
      <template #bodyCell="{ column, text, record }">
        <a-button v-if="column.dataIndex === 'sourceNumber'" type="link" :disabled="disabled(record)" @click.stop="toggle(record)" @dblclick.stop>
          {{ text }}
        </a-button>
        <span v-else-if="column.dataIndex === 'sourceQty'">{{ displayDecimal(text) }}</span>
      </template>
    </RecordTable>
    <a-space v-if="!reviewing" class="source-pages">
      <a-button :disabled="loading || page <= 1" @click="load(page - 1, keyword)">上一页</a-button>
      <span>第 {{ page }} 页</span>
      <a-button :disabled="loading || page >= 10000" @click="load(page + 1, keyword)">下一页</a-button>
    </a-space>
    <template #footer>
      <a-space wrap>
        <span v-if="hidden" role="status">本次另选 {{ hidden }} 个当前未显示批次</span>
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :disabled="loading || failed || !picked.length" @click="accept">添加 {{ picked.length }} 个批次</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, ref, onBeforeUnmount, onMounted } from 'vue';
  import { message } from 'ant-design-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useFinanceColumns } from '/@/components/business/finance/reference-columns';
  import { importBillApi as api } from '/@/api/business/finance/importbill/importbill-api';
  import { access, type Source } from '/@/api/business/finance/importbill/importbill-model';

  const props = defineProps<{ existing: Source[] }>();
  const emit = defineEmits<{ choose: [rows: Source[]]; cancel: [] }>();
  const user = useUserStore();
  const session = captureSession();
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const term = ref('');
  const keyword = ref('');
  const page = ref(1);
  const loading = ref(false);
  const failed = ref(false);
  const reviewing = ref(false);
  const candidates = ref<Source[]>([]);
  const picked = ref<Source[]>([]);
  const visible = ref<Source[]>([]);
  const rows = computed(() => reviewing.value ? picked.value : candidates.value);
  const anchors = useReferenceAnchors();
  const rights = computed(() => access(user).source);
  let active = true;
  let sequence = 0;
  const current = () => active && isCurrentSession(session) && rights.value;
  const reference = useFinanceColumns<Source>({
    source: 'supplyInbound', slot: 'sourceId', label: '采购入库',
    rows: () => rows.value, id: (row) => row.sourceId,
    enabled: () => current() && !loading.value && !failed.value && anchors.visible('sourceNumber'),
  });
  const columns = computed(() => [
    { title: '入库单号', dataIndex: 'sourceNumber', width: 210, configurable: false },
    { title: '入库批次', dataIndex: 'sourceBatch', width: 200 },
    { title: '入库数量', dataIndex: 'sourceQty', align: 'right', width: 160 },
    ...reference.value,
  ]);
  const list = useRecordList<Source>(() => visible.value, {
    key: (row) => row.sourceId, open: toggle, disabled: () => !current() || loading.value || failed.value,
  });
  const used = computed(() => new Set(props.existing.map((row) => row.sourceId)));
  const keys = computed(() => new Set(picked.value.map((row) => row.sourceId)));
  const hidden = computed(() => picked.value.filter((row) => !visible.value.some((item) => item.sourceId === row.sourceId)).length);
  function sync(next: readonly Source[]) {
    visible.value = [...next];
  }
  function disabled(row: Source) {
    return loading.value || failed.value || !current() || used.value.has(row.sourceId)
      || (!keys.value.has(row.sourceId) && props.existing.length + picked.value.length >= 50);
  }
  function toggle(row: Source) {
    if (disabled(row) || !rows.value.some((item) => item.sourceId === row.sourceId)) return;
    if (keys.value.has(row.sourceId)) picked.value = picked.value.filter((item) => item.sourceId !== row.sourceId);
    else picked.value = [...picked.value, row];
  }
  const selection = computed(() => ({
    selectedRowKeys: [...keys.value], columnWidth: 48, preserveSelectedRowKeys: true,
    getCheckboxProps: (row: Source) => ({ disabled: disabled(row), 'aria-label': '选择 ' + row.sourceNumber }),
    onChange(ids: Id[]) {
      if (loading.value || failed.value || !current()) return;
      const wanted = new Set(ids);
      const shown = new Set(visible.value.map((row) => row.sourceId));
      const keep = picked.value.filter((row) => !shown.has(row.sourceId));
      const next = visible.value.filter((row) => wanted.has(row.sourceId) && !used.value.has(row.sourceId));
      if (keep.length + next.length + props.existing.length > 50) {
        message.warning('每张进口单最多选择五十个入库批次');
        return;
      }
      picked.value = [...keep, ...next];
    },
  }));
  function clear() {
    picked.value = [];
    reviewing.value = false;
  }
  async function load(next: number, search: string) {
    if (!current() || loading.value || next < 1 || next > 10000) return;
    const ticket = ++sequence;
    loading.value = true;
    failed.value = false;
    candidates.value = [];
    try {
      const rows = await api.sources(search, next);
      if (!current() || ticket !== sequence) return;
      page.value = next;
      keyword.value = search;
      candidates.value = rows.filter((row) => !used.value.has(row.sourceId));
    } catch {
      if (current() && ticket === sequence) failed.value = true;
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  function accept() {
    if (!current() || failed.value || loading.value || !picked.value.length || picked.value.some((row) => used.value.has(row.sourceId))) return;
    emit('choose', picked.value);
  }
  onMounted(() => void load(1, ''));
  onBeforeUnmount(() => { active = false; ++sequence; });
</script>

<style scoped>
  .source-query { display: flex; gap: 8px; margin-bottom: 12px; }
  .source-query :deep(.ant-input-affix-wrapper) { max-width: 360px; }
  .source-pages { display: flex; justify-content: flex-end; margin-top: 12px; }
</style>
