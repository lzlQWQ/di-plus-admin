<template>
  <a-button v-if="allowed" type="link" size="small" :disabled="false" @click.stop="showModal" @dblclick.stop>查看证据</a-button>
  <RecordPanel v-if="allowed" :open="open" :title="title" :dirty="false" @close="close">
    <div v-if="identity" class="identity">{{ identity }}</div>
    <ReferenceValues v-if="open && relationId" source="srmRelation" label="供货组合" :id="relationId"
      :enabled="allowed && user.canViewField('srmScore', 'relationId')" inline />
    <a-form class="query-form" :disabled="loading" @submit.prevent="query">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="统计区间">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="dateChange" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading">查询</a-button>
            <a-button @click="reset">重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-alert v-if="problem" show-icon type="error" :message="problem" />
    <a-spin v-else-if="loading" tip="正在读取评分证据"><div class="loading" /></a-spin>
    <template v-else-if="current && applied">
      <a-tabs v-model:active-key="tab">
        <a-tab-pane v-for="group in groups" :key="group.kind" :tab="group.title" />
      </a-tabs>
      <RecordSection title="统计依据" hint="仅供人工评分参考">
        <a-space wrap :size="[20, 6]">
          <span>{{ applied.dateStart }} 至 {{ applied.dateEnd }}</span>
          <span v-if="view('cutoff') && current.cutoff">截至 {{ current.cutoff }}</span>
          <strong v-if="canCount && current.sampleCount != null">有效样本 {{ current.sampleCount }}</strong>
        </a-space>
        <div v-if="canCount && view('summary') && current.summary" class="summary">{{ current.summary }}</div>
        <div v-if="view('exclusion') && current.exclusion" class="exclusion">{{ current.exclusion }}</div>
        <div v-if="!canCount || current.sampleCount == null" class="hint">未取得可核实的样本数，请按实际情况填写评分说明。</div>
      </RecordSection>
      <RecordSection v-if="view('rows') && base.length && current.rows?.length" child title="来源明细">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button :disabled="!list.single" :title="list.single ? undefined : '请选择一条来源明细'" @click="list.open(list.single)">详情</a-button>
          </div>
          <div class="table-setting-block">
            <TableOperator
              :table-id="TABLE_ID_CONST.SRM.EVIDENCE"
              :model-value="columns"
              :show-fullscreen="false"
              :refresh="refresh"
              @update:model-value="setColumns"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>
        <a-empty v-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
        <template v-else>
          <RecordTable
            :key="tab"
            v-bind="list.table"
            size="small"
            bordered
            row-key="id"
            :data-source="current.rows"
            :columns="personalListColumns"
            :pagination="false"
            :local-page="page"
            :scroll="{ x: 'max-content' }"
            @local-total="total = $event"
            @query-change="page.current = 1"
            @rows-change="pageRows = $event"
          >
            <template #bodyCell="{ column, text, record }">
              <a-button
                v-if="text && (column.dataIndex === 'sourceNo' || (column.dataIndex === 'source' && (!view('sourceNo') || !record.sourceNo)))"
                type="link"
                size="small"
                :disabled="false"
                @click.stop="list.open(record)"
                @dblclick.stop
                >{{ text }}</a-button
              >
              <span v-else class="cell">{{ text ?? '—' }}</span>
            </template>
            <template #emptyText>暂无可查看的来源明细</template>
          </RecordTable>
          <div class="query-table-page">
            <span class="record-count">已选 {{ list.selected.length }} 条</span>
            <a-pagination
              :current="page.current"
              :page-size="page.pageSize"
              :total="total"
              show-less-items
              show-size-changer
              show-quick-jumper
              :page-size-options="PAGE_SIZE_OPTIONS"
              :show-total="showTableTotal"
              @change="changePage"
            />
          </div>
        </template>
        <RecordPreview :list="list" :columns="base" title="评分证据详情">
          <template #children>
            <SourceDetail
              v-if="list.current && view('source') && view('sourceNo') && list.current.sourceKind && list.current.sourceId"
              :key="list.current.id"
              :row="list.current"
            />
          </template>
        </RecordPreview>
      </RecordSection>
    </template>
    <a-empty v-else description="暂无可查看的评分证据" />
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button :disabled="false" @click="requestClose">关闭</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import dayjs from 'dayjs';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useEvidenceColumns } from './references';
  import { captureSession, isCurrentSession, getSessionGeneration } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { evidenceApi } from '/@/api/business/srm/evidence/evidence-api';
  import {
    itemEvidence,
    type EvidenceGroup,
    type EvidenceKind,
    type EvidenceQuery,
    type EvidenceRow,
  } from '/@/api/business/srm/evidence/evidence-model';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { canReference } from '/@/components/business/partner/reference';
  import SourceDetail from '/@/views/business/srm/evidence/components/source-detail.vue';

  const props = defineProps<{ relationId?: Id; itemCode?: string; itemName?: string; archiveName?: string; categoryName?: string }>();
  const user = useUserStore();
  const view = (key: string) => user.canViewField('srmEvidence', key);
  const canCount = computed(() => ['rows', 'source', 'businessDate', 'detail', 'sampleCount'].every(view));
  const base = computed(() =>
    [
      { dataIndex: 'source', title: '业务来源', width: 140 },
      { dataIndex: 'sourceNo', title: '来源单号', width: 206 },
      { dataIndex: 'businessDate', title: '业务日期', width: 144 },
      { dataIndex: 'itemName', title: '物料名称', width: 170 },
      { dataIndex: 'detail', title: '核对依据', width: 320 },
    ].filter((c) => view(c.dataIndex))
  );
  const allowed = computed(
    () =>
      !!props.relationId &&
      !!props.itemCode &&
      user.permissionsReady &&
      ['srm:score:query', 'srm:relation:query', 'srm:directory:query', 'srm:evidence:query'].every((op) => user.hasPermission(op)) &&
      ['relationId', 'items', 'code'].every((key) => user.canViewField('srmScore', key)) &&
      ['archiveId', 'categoryId'].every((key) => user.canViewField('srmRelation', key)) &&
      ['mainName', 'firstName', 'name'].every((key) => user.canViewField('srmDirectory', key)) &&
      (canReference('supplier') || canReference('factory')) &&
      (view('exclusion') || view('cutoff') || (view('rows') && base.value.length > 0))
  );
  const title = computed(() => (user.canViewField('srmScore', 'name') && props.itemName ? '评分证据 · ' + props.itemName : '评分证据'));
  const identity = computed(() =>
    [user.canViewField('srmScore', 'archiveName') && props.archiveName, user.canViewField('srmScore', 'categoryName') && props.categoryName]
      .filter(Boolean)
      .join(' · ')
  );
  const columns = shallowRef<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((field) => field.dataIndex === c.dataIndex));
  }
  watch(base, (next) => setColumns(next), { immediate: true });
  const open = ref(false);
  const dates = ref<[string, string] | null>();
  const applied = shallowRef<EvidenceQuery>();
  const loading = ref(false);
  const problem = ref('');
  const groups = shallowRef<EvidenceGroup[]>([]);
  const tab = ref<EvidenceKind>();
  const current = computed(() => groups.value.find((g) => g.kind === tab.value));
  const page = reactive({ current: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const pageRows = shallowRef<EvidenceRow[]>([]);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...sourceColumns.value],
  );
  const sourceColumns = useEvidenceColumns(
    () => current.value?.rows ?? [],
    () => allowed.value && open.value && !loading.value && !problem.value && ['rows', 'source', 'sourceNo'].every(view) &&
      referenceVisible('sourceNo')
  );
  const list = useRecordList(() => pageRows.value);
  function changePage(n: number, size: number) {
    page.current = page.pageSize === size ? n : 1;
    page.pageSize = size;
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(page.pageSize))) changePage(1, PAGE_SIZE);
    }
  );
  watch(
    [tab, groups],
    () => {
      list.closePreview();
      list.locate(undefined);
      list.clear();
      pageRows.value = [];
      page.current = 1;
      total.value = 0;
    },
    { flush: 'sync' }
  );

  let request = 0;
  function close() {
    request++;
    open.value = false;
    loading.value = false;
    groups.value = [];
    applied.value = undefined;
    problem.value = '';
  }
  watch([allowed, () => props.relationId, () => props.itemCode, () => user.permissionVersion, getSessionGeneration], close);
  onBeforeUnmount(() => {
    request++;
  });
  function showModal() {
    if (!allowed.value || !isCurrentSession(captureSession())) return;
    open.value = true;
    reset();
  }
  function reset() {
    const today = dayjs(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date()));
    dates.value = [
      today
        .month(today.month() < 6 ? 0 : 6)
        .startOf('month')
        .format('YYYY-MM-DD'),
      today.format('YYYY-MM-DD'),
    ];
    tab.value = itemEvidence[props.itemCode || ''];
    query();
  }
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : undefined;
  }
  function query() {
    const from = dates.value?.[0],
      to = dates.value?.[1];
    if (!from || !to || from < '1000-01-01' || from > to || dayjs(to).diff(dayjs(from), 'day') >= 366) {
      groups.value = [];
      problem.value = '请选择起止日期，含首尾最多 366 天。';
      return;
    }
    if (props.relationId) void load({ relationId: props.relationId, dateStart: from, dateEnd: to });
  }
  function refresh() {
    if (applied.value) void load(applied.value);
  }
  async function load(params: EvidenceQuery) {
    const session = captureSession();
    if (loading.value || !open.value || !allowed.value || !isCurrentSession(session) || params.relationId !== props.relationId) return;
    const ticket = ++request;
    groups.value = [];
    problem.value = '';
    loading.value = true;
    const active = () => ticket === request && allowed.value && isCurrentSession(session);
    try {
      const { data } = await evidenceApi.queryList(params);
      if (!active()) return;
      applied.value = params;
      groups.value = data;
      if (!current.value) tab.value = data[0]?.kind;
    } catch (e) {
      if (active()) {
        problem.value = '评分证据查询失败，请核对权限或日期后重新查询。';
        errorReporter.captureError(e);
      }
    } finally {
      if (ticket === request) loading.value = false;
    }
  }
</script>

<style scoped>
  .identity {
    font-weight: 600;
    margin-bottom: 12px;
    overflow-wrap: anywhere;
  }
  .loading {
    min-height: 120px;
  }
  .summary,
  .exclusion,
  .hint {
    margin-top: 8px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .hint,
  .exclusion {
    color: var(--di-secondary);
  }
  .cell {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .query-form-item,
  .query-form-item :deep(.ant-picker) {
    max-width: 100%;
    min-width: 0;
  }
</style>
