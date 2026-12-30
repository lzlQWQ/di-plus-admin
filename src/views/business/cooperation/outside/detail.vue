<template>
  <RecordPanel :open="true" :dirty="false" :title="title" :navigation="navigation" @close="emit('close')">
    <section v-if="info.length || amounts.length || sourceSummary" class="overview" aria-label="领料明细">
      <div v-if="info.length" class="info">
        <span v-for="entry in info" :key="entry.label"
          >{{ entry.label }} <b>{{ entry.value }}</b></span
        >
      </div>
      <small v-if="sourceSummary" class="source-summary">{{ sourceSummary }}</small>
      <dl v-if="amounts.length">
        <div v-for="entry in amounts" :key="entry.label" :class="{ emphasis: entry.key === 'available' }">
          <dt>{{ entry.label }}</dt>
          <dd>{{ entry.value }}</dd>
        </div>
      </dl>
    </section>
    <div class="table-btn-block">
      <div class="table-operate-block">
        <strong>过账与冲销</strong>
        <span class="hint">正数增加在外余额，负数减少。待过账占用暂不计入流水。</span>
      </div>
      <div class="table-setting-block">
        <TableOperator
          :key="columnKey"
          :table-id="TABLE_ID_CONST.BUSINESS.COOP_OUTSIDE_EVENTS"
          :model-value="columns"
          :refresh="load"
          :show-fullscreen="false"
          @update:model-value="setColumns"
          @columns-state="referenceSettingsChanged"
        />
      </div>
    </div>
    <a-alert v-if="failed" message="读取在外流水失败，请刷新重试" type="error" show-icon />
    <a-empty v-else-if="!columns.length" description="所有列已隐藏，请在列设置中恢复" />
    <RecordTable
      v-else
      row-key="id"
      :columns="personalListColumns"
      :data-source="events"
      :query="paging"
      :loading="loading"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content' }"
      @query-change="load"
    >
      <template #bodyCell="{ column, text }">
        <a-typography-text
          v-if="column.dataIndex === 'delta' && text != null"
          :type="displayDecimal(text).startsWith('-') ? 'danger' : displayDecimal(text) === '0' ? undefined : 'success'"
          >{{ signed(text) }}</a-typography-text
        >
        <template v-else-if="column.align === 'right'">{{ displayDecimal(text) }}</template>
        <template v-else>{{ text || '—' }}</template>
      </template>
    </RecordTable>
    <div v-if="!failed" class="query-table-page">
      <a-pagination
        :current="paging.pageNum"
        :page-size="paging.pageSize"
        :total="total"
        :disabled="loading"
        show-less-items
        show-size-changer
        show-quick-jumper
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        @change="page"
      />
    </div>
    <template #footer="{ close }"><a-button @click="close">关闭</a-button><slot /></template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { outsideApi, type OutsideRow, type OutsideEvent } from '/@/api/business/cooperation/outside-api';
  import { useEventFields, useOutsideFields } from '/@/components/business/cooperation/outside-references';
  import { referenceText } from '/@/components/business/cooperation/references';
  import { useUserStore } from '/@/store/modules/system/user';
  const props = defineProps<{ row: OutsideRow; navigation: RecordNavigation }>();
  const emit = defineEmits<{ close: [] }>();
  const user = useUserStore();
  const view = (key: string) =>
    user.permissionsReady && user.hasPermission('cooperation:outside:query') && user.canViewField('cooperationOutside', key);
  const title = computed(() => (view('number') && props.row.number ? '在外流水 · ' + props.row.number : '在外流水'));
  const labels = {
    factoryName: '加工厂',
    materialName: '物料',
    spec: '规格',
    batch: '批号',
    warehouseName: '发料仓',
    unit: '单位',
    sourceNumber: '加工单',
    date: '领料日期',
  };
  const quantities = {
    quantity: '领出',
    returned: '已退料',
    consumed: '实耗',
    lossQuantity: '损耗',
    balance: '在外余额',
    reserved: '待过账占用',
    available: '可退 / 可核销',
  };
  const info = computed(() =>
    (Object.keys(labels) as (keyof typeof labels)[])
      .filter((key) => view(key) && props.row[key])
      .map((key) => ({ label: labels[key], value: props.row[key] }))
  );
  const amounts = computed(() =>
    (Object.keys(quantities) as (keyof typeof quantities)[])
      .filter(view)
      .map((key) => ({ key, label: quantities[key], value: displayDecimal(props.row[key]) }))
  );
  const fields = {
    eventTime: ['过账时间', 176],
    actionName: ['业务动作', 146],
    number: ['关联单号', 204],
    delta: ['在外变动', 128],
    lossQuantity: ['其中损耗', 120],
    runningBalance: ['变动后在外余额', 154],
  } as const;
  const baseColumns = computed(() =>
    (Object.keys(fields) as (keyof typeof fields)[]).filter(view).map((dataIndex) => ({
      title: fields[dataIndex][0],
      dataIndex,
      width: fields[dataIndex][1],
      ellipsis: true,
      headerQuery: 'resize' as const,
      align: ['delta', 'lossQuantity', 'runningBalance'].includes(dataIndex) ? 'right' : 'left',
    }))
  );
  const columnKey = computed(() => baseColumns.value.map((c) => c.dataIndex).join(','));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => baseColumns.value.some((b) => b.dataIndex === c.dataIndex));
  }
  watch(columnKey, () => setColumns(baseColumns.value), { immediate: true });
  function signed(text: string) {
    const number = displayDecimal(text);
    return /^(?!0$)\d/.test(number) ? '+' + number : number;
  }
  const events = ref<OutsideEvent[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false);
  const sourceFields = useOutsideFields(() => [props.row], key => !loading.value && !failed.value && view(key), 'detail', () => true);
  const sourceSummary = computed(() => referenceText(sourceFields.value, props.row));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => displayColumns.value,
  );
  const eventFields = useEventFields(
    () => events.value,
    key => !loading.value && !failed.value && view(key) && (key === 'kind' || referenceVisible(key))
  );
  const displayColumns = computed(() => [...columns.value, ...eventFields.value]);
  const paging = reactive({ pageNum: 1, pageSize: PAGE_SIZE });
  function page(num: number, size: number) {
    paging.pageNum = size === paging.pageSize ? num : 1;
    paging.pageSize = size;
    void load();
  }
  let generation = 0;
  async function load() {
    const token = ++generation,
      session = captureSession(),
      lineId = props.row.id;
    const active = () => generation === token && isCurrentSession(session) && props.row.id === lineId && !!columnKey.value;
    if (!active() || !lineId) return;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await outsideApi.events({ lineId, ...paging });
      if (!active()) return;
      events.value = data.list;
      total.value = Number(data.total);
    } catch {
      if (!active()) return;
      failed.value = true;
      total.value = 0;
      events.value = [];
      errorReporter.captureError(new Error('读取在外流水失败'));
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  watch(
    [() => props.row.id, columnKey],
    () => {
      events.value = [];
      total.value = 0;
      paging.pageNum = 1;
      void load();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => generation++);
</script>
<style scoped>
  .source-summary {
    overflow-wrap: anywhere;
    color: var(--di-secondary);
  }
  .overview {
    display: grid;
    gap: 12px;
    margin-bottom: var(--record-section-gap);
    padding: 14px 16px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--record-primary) 5%, var(--record-panel-bg));
  }
  .info {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 20px;
  }
  .info span,
  dt,
  .hint {
    color: var(--di-secondary);
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .info b,
  dd {
    color: var(--di-text);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 98px), 1fr));
    gap: 8px;
  }
  dd {
    margin: 2px 0 0;
    font-size: 16px;
    font-variant-numeric: tabular-nums;
  }
  .emphasis dd {
    color: var(--di-link);
  }
</style>
