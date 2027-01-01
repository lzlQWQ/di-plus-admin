<template>
  <RecordPanel ref="panel" :open="!!record" :navigation="navigation" :title="title" :busy="busy" @close="emit('close')">
    <div class="cost-detail">
      <div class="identity">
        <a-space wrap>
          <a-tag v-if="view('confirmed') && confirmed != null" :color="confirmed ? 'success' : 'default'">{{
            confirmed ? '已确认' : '未确认'
          }}</a-tag>
          <span v-if="view('date') && identity?.date">开单 {{ identity.date }}</span>
          <a-button v-if="orderPath" type="link" size="small" :disabled="busy" @click="openSource()">查看制单</a-button>
        </a-space>
        <span class="hint">仅用于内部核算，不生成财务凭证。</span>
      </div>
      <a-tabs v-if="rights.can('history') || rights.allocations()" :active-key="tab" @change="switchTab">
        <a-tab-pane key="trial" tab="实时试算" />
        <a-tab-pane v-if="rights.can('history')" key="history" tab="核算记录" />
        <a-tab-pane v-if="rights.allocations() && (confirmed || tab === 'allocation')" key="allocation" tab="分摊归集" />
        <a-tab-pane v-if="rights.allocations() && rights.can('history')" key="closures" tab="归集记录" />
      </a-tabs>
      <ClosureRecords
        v-if="closureTab && record && rights.allocations() && (tab !== 'closures' || rights.can('history'))"
        :key="record.id + '/' + tab"
        :id="record.id"
        :history="tab === 'closures'"
        @busy="busy = $event"
      />
      <a-empty v-else-if="closureTab" description="请核对归集资料的访问权限" />
      <a-spin v-else :spinning="loading">
        <a-alert v-if="failed" :type="saveNotice ? 'warning' : 'error'" show-icon :message="saveNotice || '核算数据加载失败'">
          <template #action><a-button size="small" @click="load">重新加载</a-button></template>
        </a-alert>
        <a-empty v-else-if="!loading && !current" description="暂无核算记录" />
        <div v-else-if="current" class="results">
          <div class="heading" v-if="tab === 'history'">
            <a-select v-model:value="index" aria-label="选择核算记录" class="event-select" :options="events" />
            <span class="hint">结案归集保留未确认金额，撤销记录保留原确认金额。</span>
          </div>
          <div v-else-if="view('changed') && current.changed" role="status">
            <a-alert type="warning" show-icon message="来源已变化，当前试算未覆盖已确认结果。请核对核算记录，需更新时先撤销确认。" />
          </div>
          <ReferenceValues
            v-if="tab === 'history' && current.number && view('number')"
            source="mpsOrder"
            label="当前制单"
            :id="current.id"
            :enabled="rights.can('history') && current.id === record?.id && !!orderPath"
          />
          <dl v-if="metrics.length" class="metrics">
            <div v-for="key in metrics" :key="key" :class="{ important: key === 'totalAmount' || key === 'unitCost' }">
              <dt>{{ titles[key] }}</dt>
              <dd>{{ displayDecimal(current[key]) }}</dd>
            </div>
          </dl>
          <a-alert
            v-if="tab === 'trial' && notices.length"
            type="warning"
            show-icon
            :message="'有 ' + notices.length + ' 项待核对，请补齐后重新试算'"
          >
            <template #description>
              <ul class="issues">
                <li v-for="(text, i) in notices" :key="i">{{ text }}</li>
              </ul>
            </template>
          </a-alert>
          <template v-if="linesBase.length && current.lines">
            <div>
              <div class="table-btn-block detail-tools">
                <div class="table-operate-block">
                  <strong>费用明细</strong>
                  <a-checkbox v-if="rights.line('issue') && hasIssue" v-model:checked="onlyIssues">只看缺项</a-checkbox>
                </div>
                <div class="table-setting-block">
                  <TableOperator
                    :key="columnKey"
                    :model-value="columns"
                    :table-id="TABLE_ID_CONST.BUSINESS.MPS_COST_LINES"
                    :show-fullscreen="false"
                    :refresh="load"
                    @update:model-value="setColumns"
                    @columns-state="referenceSettingsChanged"
                  />
                </div>
              </div>
              <a-empty v-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
              <RecordTable
                v-else
                :key="tableKey"
                size="small"
                bordered
                row-key="key"
                :columns="personalListColumns"
                :data-source="lines"
                :scroll="{ x: 'max-content', y: 'min(44vh, 500px)' }"
                :pagination="false"
              >
                <template #bodyCell="{ column, text, record: line }">
                  <a v-if="column.dataIndex === 'sourceNo' && tracePath(line)" @click="openSource(line)">{{ text }}</a>
                  <span v-else-if="column.align === 'right'" class="numeric">{{ displayDecimal(text) }}</span>
                  <a-typography-text v-else-if="column.dataIndex === 'issue' && text" type="warning">{{ text }}</a-typography-text>
                  <template v-else>{{ text || '—' }}</template>
                </template>
                <template #emptyText>暂无可查看的费用明细</template>
              </RecordTable>
            </div>
          </template>
          <dl v-if="tab === 'trial' && fields?.length && current.extensions" class="extensions">
            <div v-for="item in fields" :key="item.field.code">
              <dt>{{ item.field.name }}</dt>
              <dd>{{ display?.(item.field.code, current) || '—' }}</dd>
            </div>
          </dl>
          <a-space
            v-if="tab === 'trial' && (view('operatorName') || view('operationTime')) && (current.operationTime || current.operatorName)"
            wrap
            class="hint"
          >
            <span v-if="view('operatorName')">上次操作人 {{ current.operatorName || '—' }}</span>
            <span v-if="view('operationTime')">{{ time(current.operationTime) }}</span>
          </a-space>
        </div>
      </a-spin>
    </div>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="busy" @click="close">关闭</a-button>
        <a-button v-if="!closureTab" :loading="loading" :disabled="busy" @click="load"><ReloadOutlined />{{ tab === 'trial' ? '重新试算' : '刷新记录' }}</a-button>
        <a-button
          v-if="action"
          :type="action === 'confirm' ? 'primary' : 'default'"
          :danger="action === 'revoke'"
          :disabled="!payload"
          :loading="busy"
          @click="submit"
        >
          {{ actionLabel }}
        </a-button>
        <span v-if="action && !payload && !notices.length" class="hint">核算资料不完整或当前记录只读</span>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import ClosureRecords from '/@/views/business/cost/components/closure-records.vue';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { useRouter } from 'vue-router';
  import { Modal, message } from 'ant-design-vue';
  import { ReloadOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import type { Visible } from '/@/components/business/design/page-design';
  import { modules } from '/@/components/business/design/modules';
  import { costApi } from '/@/api/business/cost/cost-api';
  import {
    costAccess,
    costUpdate,
    sourceModule,
    titles,
    lineTitles,
    amounts,
    type CostRow,
    type CostLine,
    type Operation,
  } from '/@/api/business/cost/cost-model';

  const props = defineProps<{
    record?: CostRow;
    historyFirst: boolean;
    navigation: RecordNavigation;
    fields?: Visible[];
    display?: (key: string, row: CostRow) => string;
  }>();
  const emit = defineEmits<{ close: []; reloadList: [id?: Id] }>();
  const user = useUserStore(),
    router = useRouter();
  const rights = costAccess(user),
    { view } = rights;
  const busy = ref(false),
    loading = ref(false),
    saveNotice = ref(''),
    failed = ref(false);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const tab = ref<'trial' | 'history' | 'allocation' | 'closures'>('trial');
  const closureTab = computed(() => tab.value === 'allocation' || tab.value === 'closures');
  const entries = ref<CostRow[]>([]);
  const index = ref(0),
    onlyIssues = ref(false);
  const current = computed(() => entries.value[index.value]);
  const identity = computed(() => failed.value ? undefined : tab.value === 'trial' && current.value ? current.value : props.record);
  const confirmed = computed(() => tab.value === 'history' ? entries.value[0]?.confirmed : identity.value?.confirmed);
  const title = computed(() => '制单成本核算' + (view('number') && identity.value?.number ? ' · ' + identity.value.number : ''));
  const time = (text?: string) => text?.replace('T', ' ') || '—';
  const metrics = computed(() => (['totalQuantity', ...Object.keys(amounts)] as ('totalQuantity' | keyof typeof amounts)[]).filter(view));
  const notices = computed(() => (view('issues') ? current.value?.issues || [] : []));
  const events = computed(() =>
    entries.value.map((row, i) => ({
      label: [
        view('confirmed') && row.confirmed != null ? (row.confirmed ? '确认' : row.collected ? '结案归集' : '撤销') : '记录 ' + (entries.value.length - i),
        view('operationTime') && time(row.operationTime),
        view('operatorName') && row.operatorName,
      ]
        .filter(Boolean)
        .join(' · '),
      value: i,
    }))
  );
  const lineWidths: Record<string, number> = { kind: 88, sourceNo: 178, name: 177, quantity: 100, price: 94, amount: 104, issue: 200 };
  const hasIssue = computed(() => rights.line('issue') && current.value?.lines?.some((line) => line.issue));
  const tableKey = computed(() => [props.record?.id, tab.value, index.value].join('/'));
  watch(tableKey, () => {
    onlyIssues.value = false;
  });
  // 一张来源单可包含多条费用行，序号仅用于只读明细渲染，不参与追溯、核算或提交。
  const lines = computed(() =>
    (current.value?.lines ?? []).map((line, i) => ({ ...line, key: i })).filter((line) => !onlyIssues.value || !hasIssue.value || line.issue)
  );
  const orderPath = computed(() =>
    view('number') && identity.value?.number && user.canViewField('mpsOrder', 'lines') ? modules.mpsOrder.path : undefined
  );
  function tracePath(line: CostLine) {
    const resource = sourceModule(line, rights);
    if (!resource) return;
    const meta = modules[resource];
    if (user.hasPermission(meta.permission + ':query') && user.canViewField(resource, 'number')) return meta.path;
  }
  // 来源类型沿用穿透的大小写敏感映射。历史页关联列显示当前原单资料，不写入核算快照。
  const lineSources: NonNullable<ReturnType<typeof sourceModule>>[] = [
    'supplyIssue', 'supplyExtra', 'supplyRefund', 'supplyProgress', 'supplyAccept',
    'cooperationProcess', 'cooperationProcessin', 'cooperationProcessreturn', 'cooperationFabricpick', 'cooperationAccessorypick',
    'cooperationConsume', 'cooperationRefund', 'cooperationSettle', 'stockFactoryreject',
  ];
  const columns = ref<TableColumn[]>([]);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...referenceColumns.value],
  );
  const lineReferences = lineSources.map((source) => {
    const id = (row: CostLine) => sourceModule(row, rights) === source && tracePath(row) ? row.sourceId : undefined;
    return useReferenceFields<CostLine>({
      source,
      slot: 'costLine',
      label: '当前' + modules[source].title,
      view: 'detail',
      rows: () => lines.value,
      id,
      enabled: () => !!props.record && current.value?.id === props.record.id && !failed.value &&
        (!loading.value && referenceVisible('sourceNo')) && (tab.value === 'trial' || rights.can('history')) &&
        lines.value.some((row) => !!id(row)),
    });
  });
  const referenceColumns = computed(() => lineReferences.flatMap((field) => field.columns.value));
  const linesBase = computed<TableColumn[]>(() => [
    ...Object.entries(lineTitles)
      .filter(([key]) => rights.line(key))
      .map(([dataIndex, title]) => ({
        dataIndex,
        title,
        width: lineWidths[dataIndex],
        align: ['quantity', 'price', 'amount'].includes(dataIndex) ? 'right' : undefined,
      })),
  ]);
  const columnKey = computed(() => linesBase.value.map((c) => c.dataIndex + ':' + c.title).join('/'));
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => linesBase.value.some((base) => base.dataIndex === c.dataIndex));
  }
  watch(columnKey, () => setColumns(linesBase.value), { immediate: true });
  async function openSource(line?: CostLine) {
    const path = line ? tracePath(line) : orderPath.value,
      usageId = line ? line.sourceId : props.record?.id;
    if (!path || !usageId || busy.value) return;
    const session = captureSession();
    if ((await panel.value?.requestClose()) && isCurrentSession(session)) await router.push({ path, query: { usageId } });
  }

  let generation = 0;
  async function load() {
    if (busy.value) return;
    const token = ++generation,
      session = captureSession(),
      id = props.record?.id;
    const history = tab.value === 'history';
    const valid = () =>
      token === generation && isCurrentSession(session) && props.record?.id === id && rights.allowed() && (!history || rights.can('history'));
    entries.value = [];
    index.value = 0;
    onlyIssues.value = false;
    failed.value = false;
    loading.value = false;
    if (!id || closureTab.value || !valid()) return;
    loading.value = true;
    try {
      const result = history ? (await costApi.history(id)).data : [(await costApi.detail(id)).data];
      if (!valid()) return;
      if (result.some((row) => row.id !== id)) throw new Error('制单不匹配');
      entries.value = result;
      saveNotice.value = '';
    } catch {
      if (valid()) {
        failed.value = true;
        errorReporter.captureError(new Error('制单成本读取失败'));
      }
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function switchTab(next: string | number) {
    if (busy.value || next === tab.value || (next === 'history' && !rights.can('history'))) return;
    if (next === 'allocation' || next === 'closures') {
      if (!rights.allocations() || (next === 'allocation' ? !confirmed.value : !rights.can('history'))) return;
      tab.value = next;
    } else {
      tab.value = next === 'history' ? 'history' : 'trial';
    }
    void load();
  }
  watch(
    () => props.record,
    () => {
      saveNotice.value = '';
      tab.value = props.historyFirst && rights.can('history') ? 'history' : 'trial';
      void load();
    },
    { immediate: true }
  );

  const action = computed<Operation | undefined>(() => {
    if (tab.value !== 'trial' || current.value?.confirmed == null) return;
    const op = current.value.confirmed ? 'revoke' : 'confirm';
    return rights.authorized(op) ? op : undefined;
  });
  const payload = computed(() => (action.value && current.value ? costUpdate(action.value, current.value, rights) : undefined));
  const actionLabel = computed(() => (action.value === 'revoke' ? '撤销确认' : '确认成本'));
  async function submit() {
    const op = action.value,
      body = payload.value;
    if (!op || !body || busy.value || loading.value) return;
    busy.value = true;
    const token = generation,
      session = captureSession();
    const valid = () => token === generation && isCurrentSession(session) && props.record?.id === body.id && rights.allowed();
    let saved = false;
    let restore: (() => Promise<void>) | undefined;
    try {
      const accepted = await new Promise<boolean>((resolve) =>
        Modal.confirm({
          title: actionLabel.value + '？',
          content: op === 'confirm' ? '将保存当前试算结果和费用明细，不生成财务凭证。' : '原核算记录仍可追溯。撤销后需重新试算并确认。',
          cancelText: '取消',
          okText: actionLabel.value,
          okType: op === 'revoke' ? 'danger' : 'primary',
          onOk: () => {
            resolve(true);
          },
          afterClose: () => resolve(false),
        })
      );
      if (!accepted || !valid() || payload.value !== body) return;
      restore = panel.value?.captureScroll?.();
      await costApi[op](body);
      if (!valid()) return;
      if (op === 'revoke') {
        message.success('已撤销成本确认');
        emit('close');
        emit('reloadList');
        return;
      }
      saved = true;
      const { data } = await costApi.detail(body.id);
      if (!valid()) return;
      if (data?.id !== body.id || data.revision == null || data.revision <= body.revision || data.version == null) {
        throw new Error('制单或核算版本不匹配');
      }
      entries.value = [data];
      message.success('制单成本已确认');
      emit('reloadList', body.id);
    } catch (error) {
      if (!valid()) return;
      const { code } = readSaveFailure(error);
      const unknown = code == null || code === 30004;
      entries.value = [];
      failed.value = true;
      if (saved) {
        saveNotice.value = '制单成本已确认，暂时无法读取最新试算，请重新加载核对。';
        emit('reloadList', body.id);
      } else if (unknown && op === 'confirm') {
        saveNotice.value = '确认结果未知，请重新加载核对。';
        emit('reloadList', body.id);
      } else if (unknown) {
        emit('close');
        emit('reloadList');
      }
    } finally {
      if (token === generation) busy.value = false;
      if (saved && valid() && !failed.value) await restore?.();
    }
  }
  onBeforeUnmount(() => {
    generation++;
  });
  defineExpose({ busy, requestClose: () => panel.value?.requestClose() ?? true });
</script>

<style scoped>
  .cost-detail,
  .results {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap, 16px);
    min-width: 0;
  }
  .identity,
  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }
  .hint,
  dt {
    font-size: 13px;
    color: var(--di-secondary);
  }
  .metrics,
  .extensions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr));
    gap: 12px 16px;
    margin: 0;
  }
  .metrics {
    padding: 14px 16px;
    background: var(--di-canvas);
    border: 1px solid var(--di-line);
    border-radius: 8px;
  }
  dd {
    margin: 4px 0 0;
    overflow-wrap: anywhere;
  }
  .important dd {
    font-weight: 600;
    font-size: 18px;
    color: var(--di-link);
  }
  .numeric,
  dd {
    font-variant-numeric: tabular-nums;
  }
  .event-select {
    width: min(100%, 350px);
  }
  .issues {
    margin: 0;
    padding-left: 18px;
    max-height: min(20vh, 168px);
    overflow: auto;
    overflow-wrap: anywhere;
  }
  .cost-detail :deep(.ant-tabs-nav) {
    margin: 0;
  }
  .detail-tools {
    align-items: center;
  }
</style>
