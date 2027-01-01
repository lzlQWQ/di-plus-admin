<template>
  <RecordPanel :open="!!target" :title="title" :navigation="navigation" :dirty="false" :initial-dock-width="1000" @close="emit('close')">
    <a-spin :spinning="loading">
      <a-alert v-if="failed" type="error" show-icon message="进度详情加载失败">
        <template #action><a-button size="small" @click="load">重新加载</a-button></template>
      </a-alert>
      <section v-if="current" class="sheet">
        <div class="summary">
          <a-space wrap>
            <strong>整单进度</strong>
            <template v-if="view('dueDate') && current.dueDate">交期 {{ current.dueDate }}</template>
            <a-tag v-if="view('overdue') && current.overdue" color="error">逾期未完</a-tag>
            <a-tag v-if="view('completed') && current.completed != null" :color="current.completed ? 'success' : 'processing'">{{
              formatted('completed', current.completed)
            }}</a-tag>
            <a-tag v-if="view('ready') && current.ready != null" :color="current.ready ? 'success' : 'warning'">{{
              formatted('ready', current.ready)
            }}</a-tag>
          </a-space>
          <dl v-if="metrics.length">
            <div v-for="key in metrics" :key="key" :class="{ accent: key === 'pendingQty' || key === 'completionRate' }">
              <dt>{{ titles[key] }}</dt>
              <dd>{{ formatted(key, current[key]) }}</dd>
            </div>
          </dl>
        </div>
        <a-tabs v-if="tabs.length > 1" v-model:active-key="tab">
          <a-tab-pane v-for="entry in tabs" :key="entry.key" :tab="entry.name" />
        </a-tabs>
        <TaskProgress v-if="tab === 'tasks' && rights.tasks()" :key="current.orderId" :order-id="current.orderId" @open="openTask" />
        <SelfReceipts
          v-else-if="tab === 'receipts' && showReceipts"
          :key="current.orderId"
          :order-id="current.orderId"
          :line-id="split ? target?.id : undefined"
          :milestone-name="view('nodeName') ? milestoneName : undefined"
        />
        <dl v-else-if="tab === 'source'" class="facts">
          <div v-for="entry in facts" :key="entry.key">
            <dt>{{ entry.label }}</dt>
            <dd>{{ entry.value }}</dd>
          </div>
        </dl>
        <template v-else-if="tableTab">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-checkbox v-if="split && view('lines')" v-model:checked="onlyLine">仅当前配码行</a-checkbox>
              <a-select
                v-if="material && usages.length"
                v-model:value="usage"
                :options="usages"
                aria-label="使用部位"
                placeholder="全部部位"
                style="width: 150px"
                allow-clear
              />
              <a-checkbox v-if="showFilter" v-model:checked="unfinished">{{ material ? '仅缺料' : '仅未完工' }}</a-checkbox>
              <span v-if="usageProgress">{{ usageProgress }}</span>
              <span v-if="supportedPieces">可齐套 {{ supportedPieces }} 件</span>
              <span v-if="material" class="note">已满足量取过账净领料和已审库存抵扣可用余量，不计在途和补料。</span>
              <span v-else class="note">按订单明细行核对，报工合格与外协收货不重复计入成品净入库。</span>
            </div>
            <div class="table-setting-block">
              <TableOperator
                :key="columnKey"
                :table-id="material ? TABLE_ID_CONST.BUSINESS.ORDER_TRACK_MATERIAL : TABLE_ID_CONST.BUSINESS.ORDER_TRACK_DETAIL"
                :model-value="columns"
                :show-fullscreen="false"
                :refresh="load"
                @update:model-value="setColumns"
              />
            </div>
          </div>
          <a-empty v-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
          <RecordTable
            v-else
            :key="columnKey"
            row-key="id"
            size="small"
            bordered
            :data-source="entries"
            :local-value="localValue"
            :columns="columns"
            :pagination="false"
            :scroll="{ x: 'max-content' }"
            :row-class-name="rowClass"
          >
            <template #bodyCell="{ column, text }">
              <a-tag v-if="['ready', 'completed'].includes(column.dataIndex) && text != null" :color="text ? 'success' : 'warning'">
                {{ formatted(column.dataIndex, text) }}
              </a-tag>
              <span v-else :class="{ accent: column.dataIndex === 'shortageQty' || column.dataIndex === 'pendingQty' }">{{
                formatted(column.dataIndex, text)
              }}</span>
            </template>
            <template #emptyText>{{ unfinished ? '暂无符合条件的明细' : '暂无可查看的明细' }}</template>
          </RecordTable>
        </template>
        <span class="note">— 表示暂无数据或当前无权查看。</span>
      </section>
    </a-spin>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button @click="close">关闭</a-button>
        <a-button v-if="canOpen" @click="openSource('order')">查看生产订单</a-button>
        <a-button v-if="canOpen && rights.plan(current?.status)" @click="openSource('plan')">物料计划</a-button>
        <a-button v-if="canOpen && rights.schedule()" @click="openSource('schedule')">查看排产</a-button>
        <a-button v-if="canOpen && rights.tasks()" @click="openSource('tasks')">订单任务</a-button>
        <a-button v-if="canDispatch" @click="openSource('dispatch')">工序进度</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { useRouter } from 'vue-router';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { referenceId } from '/@/components/business/workforce/references';
  import { trackApi } from '/@/api/business/track/track-api';
  import { taskPath } from '/@/api/business/tasks/tasks-model';
  import { useDispatchAccess } from '/@/constants/business/dispatch/dispatch-const';
  import TaskProgress from './components/task-progress.vue';
  import SelfReceipts from './components/self-receipts.vue';
  import {
    access,
    detailFields,
    materialTitles,
    titles,
    orderFields,
    quantities,
    formatted,
    trackColumn,
    type TrackRow,
  } from '/@/api/business/track/track-model';
  import { statusNames } from '/@/api/business/order/order-api';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import type { Visible } from '/@/components/business/design/page-design';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';

  const props = defineProps<{
    target?: TrackRow;
    milestoneName?: string;
    split: boolean;
    navigation: RecordNavigation;
    fields?: Visible[];
    display?: (key: string, row: TrackRow) => string;
  }>();
  const emit = defineEmits<{ close: [] }>();
  const router = useRouter();
  const user = useUserStore();
  const rights = access(user);
  const lineRights = access(user, () => true);
  const { view } = rights;
  const current = ref<TrackRow>();
  const loading = ref(false);
  const failed = ref(false);
  const unfinished = ref(false);
  const onlyLine = ref(false);
  const tab = ref<string>();
  const title = computed(() => (view('orderNo') && current.value?.orderNo ? '订单进度 · ' + current.value.orderNo : '订单进度'));
  const metrics = computed(() =>
    orderFields.filter((key) => view(key) && (Object.hasOwn(quantities, key) || ['readyCount', 'materialCount'].includes(key)))
  );
  const facts = computed(() => {
    const row = current.value;
    if (!row) return [];
    const fixed = ([
      'orderNo', 'status', 'externalNo', 'orderDate', 'dueDate', 'factoryName', 'factoryDueDate', 'nodeName',
      'plannedDate', 'actualDate', 'nodeState', 'nodeRemark', 'lastScheduledDate', 'itemCode', 'itemName', 'po',
    ] as const)
      .filter(view)
      .map((key) => ({
        key,
        label: titles[key],
        value: key === 'status' ? (row.status === 'APPROVED' ? '已审核' : statusNames[row.status || ''] || '—') : row[key] || '—',
      }));
    return [
      ...fixed,
      ...(props.fields || []).map(({ field }) => ({ key: field.code, label: field.name, value: props.display?.(field.code, row) || '—' })),
    ];
  });
  const lineFields = computed(() => (view('lines') ? detailFields.filter(lineRights.view) : []));
  const materials = computed(() => Object.keys(materialTitles).filter(rights.material));
  // 单项用料字段失效时保留仍有权的部位筛选。重新授权必须重读详情，不能恢复内存中的旧量。
  function trimMaterials(row: TrackRow) {
    const hidden = (Object.keys(materialTitles) as (keyof typeof materialTitles)[]).filter((key) => !rights.material(key));
    for (const item of row.materials || []) {
      for (const key of hidden) delete item[key];
    }
  }
  watch(materials, (next, previous) => {
    if (!props.target || !rights.allowed() || !view('materials')) return;
    if (loading.value || next.some((key) => !previous.includes(key))) void load();
    else if (current.value) trimMaterials(current.value);
  }, { flush: 'sync' });
  // 单据只因关联可读或存在被裁剪的来源时，不从进度详情继续下钻入库凭据。
  const showReceipts = computed(() => rights.selfReceipts() && !!current.value?.lines?.length &&
    current.value.lines.every((line) => line.canOperate === true && line.stockInQty != null && line.reportedQty != null && line.outsourcedQty != null));
  const tabs = computed(() => [
    ...(lineFields.value.length ? [{ key: 'lines', name: '分色分码' }] : []),
    ...(showReceipts.value ? [{ key: 'receipts', name: '自制入库' }] : []),
    ...(materials.value.length ? [{ key: 'materials', name: '齐料明细' }] : []),
    ...(facts.value.length ? [{ key: 'source', name: '订单资料' }] : []),
    ...(rights.tasks() ? [{ key: 'tasks', name: '任务进度' }] : []),
  ]);
  const material = computed(() => tab.value === 'materials');
  const tableTab = computed(() => material.value || tab.value === 'lines');
  const showFilter = computed(() => (material.value ? rights.material('ready') : lineRights.view('completed')));
  const sourceDimensions = { po: 'PO', itemCode: '对应款号', color: '款色', size: '尺码' };
  const sourceKeys = computed(() =>
    (Object.keys(sourceDimensions) as (keyof typeof sourceDimensions)[]).filter((key) => lineFields.value.includes(key))
  );
  const base = computed(() => {
    if (!material.value) return lineFields.value.map((key) => trackColumn(key, false, true));
    const cols = materials.value.map((key) => trackColumn(key, true, true));
    return [
      ...cols.slice(0, 5),
      ...sourceKeys.value.map((key) => ({ ...trackColumn(key, false, true), dataIndex: 'style_' + key, title: sourceDimensions[key] })),
      ...cols.slice(5),
    ];
  });
  const columnKey = computed(() => [tab.value, ...base.value.map((c) => c.dataIndex)].join('/'));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((b) => b.dataIndex === c.dataIndex));
  }
  watch(
    columnKey,
    () => {
      unfinished.value = false;
      setColumns(base.value);
    },
    { immediate: true }
  );
  watch(
    tabs,
    (entries) => {
      if (!entries.some((entry) => entry.key === tab.value)) tab.value = entries[0]?.key;
    },
    { immediate: true }
  );
  const usage = ref<string>();
  const scopedMaterials = computed(() => {
    const line = onlyLine.value && props.split && view('lines') ? props.target?.id : undefined;
    return (current.value?.materials || []).filter((row) => !line || row.productionLineId === line);
  });
  const usages = computed(() => {
    if (!material.value || !rights.material('usageName')) return [];
    const labels = scopedMaterials.value.flatMap((row) => (row.usageName ? [row.usageName] : []));
    return [...new Set(labels)].map((value) => ({ value, label: value }));
  });
  watch([current, onlyLine, material, () => rights.material('usageName')], () => (usage.value = undefined));
  const matchedMaterials = computed(() =>
    usage.value && usages.value.length ? scopedMaterials.value.filter((row) => row.usageName === usage.value) : scopedMaterials.value
  );
  const usageProgress = computed(() => {
    const rows = matchedMaterials.value;
    if (!usage.value || !usages.value.length || !rights.material('ready') || !rows.length || rows.some((row) => row.ready == null)) return '';
    return `该部位已齐 ${rows.filter((row) => row.ready).length} / ${rows.length} 项`;
  });
  // 只在同一配码行内按最少可制作的物料取整。不同配码的用料不互相抵扣。
  const supportedPieces = computed(() => {
    const rows = matchedMaterials.value;
    if (!material.value || !view('lines') || !rights.material('availableSets') || !rows.length) return '';
    const line = rows[0].productionLineId;
    if (!line || rows.some((row) => row.productionLineId !== line || !/^\d+$/.test(row.availableSets ?? ''))) return '';
    return rows.map((row) => BigInt(row.availableSets!)).reduce((min, value) => (value < min ? value : min)).toString();
  });
  const entries = computed(() => {
    const filter = showFilter.value && unfinished.value;
    const selectedId = onlyLine.value && props.split && view('lines') ? props.target?.id : undefined;
    if (material.value) {
      // 物料组合可能相同，按授权的订单行定位 PO 和款色码，绝不按名称或位置猜测。
      const byId = new Map(current.value?.lines?.map((line) => [line.id, line]));
      return matchedMaterials.value
        .filter((row) => !filter || row.ready === false)
        .map((row) => {
          const line = row.productionLineId && byId.get(row.productionLineId);
          return { ...row, ...Object.fromEntries(sourceKeys.value.map((key) => ['style_' + key, line && line[key]])) };
        });
    }
    return (current.value?.lines || []).filter((row) => (!selectedId || row.id === selectedId) && (!filter || row.completed === false));
  });
  function rowClass(row: { id: string; productionLineId?: string }) {
    return props.split && (material.value ? row.productionLineId : row.id) === props.target?.id ? 'source-row' : '';
  }
  function localValue(row: Record<string, unknown>, key: string) {
    return typeof row[key] === 'boolean' ? formatted(key, row[key]) : row[key];
  }
  let detailSession = captureSession();
  const canOpen = computed(() => view('orderNo') && !!current.value?.orderNo && !!referenceId(current.value.orderId) &&
    current.value.orderId === props.target?.orderId);
  const dispatch = useDispatchAccess();
  // 仅按生产订单主键进入派工实际进度，逐单范围与可见工票由服务端取交集。
  const canDispatch = computed(() => canOpen.value && view('lines') && dispatch.can('query') && dispatch.view('ticketId')
    && dispatch.sources() && rights.canIssue());
  // 任务页以真实主键复核详情、责任人和办理权限。
  function openTask(taskId: string) {
    if (!isCurrentSession(detailSession) || !canOpen.value || !rights.tasks() || !referenceId(taskId)) return;
    emit('close');
    void router.push({ path: taskPath, query: { taskId } });
  }
  function openSource(source: 'order' | 'plan' | 'schedule' | 'tasks' | 'dispatch') {
    const orderId = current.value?.orderId;
    if (!isCurrentSession(detailSession) || !canOpen.value || !orderId || (source === 'plan' && !rights.plan(current.value?.status)) || (source === 'schedule' && !rights.schedule()))
      return;
    if (source === 'tasks' && !rights.tasks()) return;
    if (source === 'dispatch' && !canDispatch.value) return;
    emit('close');
    if (source === 'dispatch') {
      void router.push({ path: '/business/dispatch/list', query: { productionId: orderId } });
      return;
    }
    if (source === 'tasks') {
      void router.push({ path: taskPath, query: { productionId: orderId } });
      return;
    }
    if (source === 'order') {
      void router.push({ path: '/business/order/production-order/list', query: { usageId: orderId } });
      return;
    }
    const path = source === 'schedule' ? '/business/supply/schedule/list' : '/business/order/material-plan/list';
    void router.push({ path, query: { orderId } });
  }
  let sequence = 0;
  async function load() {
    const token = ++sequence;
    const orderId = props.target?.orderId;
    const session = captureSession();
    const active = () => token === sequence && isCurrentSession(session) && rights.allowed() && props.target?.orderId === orderId;
    current.value = undefined;
    failed.value = false;
    loading.value = false;
    if (!orderId || !referenceId(orderId) || !rights.allowed()) return;
    loading.value = true;
    try {
      const { data } = await trackApi.detail(orderId, view('nodeName') ? props.milestoneName : undefined);
      if (!active()) return;
      if (!data || data.orderId !== orderId || data.id !== orderId ||
        (data.lines && (!Array.isArray(data.lines) || data.lines.some((line) => line?.orderId !== orderId || !referenceId(line.id))))) {
        failed.value = true;
        return;
      }
      trimMaterials(data);
      detailSession = session;
      current.value = data;
    } catch {
      if (active()) failed.value = true;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  watch(
    () => props.target,
    () => {
      unfinished.value = false;
      onlyLine.value = false;
      tab.value = tabs.value[0]?.key;
      void load();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    current.value = undefined;
    ++sequence;
  });
</script>
<style scoped>
  .sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }
  .summary {
    padding: 12px 16px;
    background: color-mix(in srgb, var(--record-primary) 5%, var(--record-panel-bg));
    border-radius: 6px;
  }
  .summary dl {
    margin-top: 12px;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 110px), 1fr));
    gap: 12px 16px;
    margin: 0;
  }
  .facts {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  }
  .note,
  dt {
    color: var(--di-secondary);
    font-size: 13px;
  }
  dd {
    margin: 3px 0 0;
    overflow-wrap: anywhere;
  }
  .summary dd,
  .accent {
    font-weight: 600;
  }
  .accent {
    color: var(--di-link);
  }
  .sheet :deep(.ant-tabs-nav) {
    margin-bottom: 0;
  }
  .sheet :deep(.source-row > td) {
    background: var(--di-selected);
  }
  .sheet :deep(.source-row > td:first-child) {
    box-shadow: inset 3px 0 var(--di-link);
  }
</style>
