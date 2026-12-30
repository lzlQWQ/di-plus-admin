<template>
  <div v-if="allowed" class="report">
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-button :disabled="loading || !list.single" :title="list.single ? undefined : '请选择一条记录'" @click="list.open(list.single)"
          >详情</a-button
        >
        <a-button
          v-if="canExport"
          v-privilege="'srm:selection:export'"
          :loading="exporting"
          :disabled="loading || !!failed || !total"
          @click="exportExcel"
          >导出</a-button
        >
        <ReportEditions
          v-if="!embedded && !query.editionId && ['DETAIL', 'DISTRIBUTION', 'RATIO'].includes(query.report)"
          :params="query"
          :disabled="loading || !!failed || !total"
        >
          <template #default="{ edition }">
            <ReportTable :key="edition.editionId" :params="edition" embedded>
              <template #related="scope"><slot name="related" v-bind="scope" /></template>
            </ReportTable>
          </template>
        </ReportEditions>
      </div>
      <div class="table-setting-block">
        <TableOperator
          :key="columnKey"
          :model-value="columns"
          :table-id="tableIds[query.report]"
          :refresh="load"
          :show-fullscreen="!embedded"
          @update:model-value="changeColumns"
          @columns-state="referenceSettingsChanged"
        />
      </div>
    </div>
    <a-alert v-if="failed" show-icon type="error" message="报表加载失败，请检查筛选条件和权限后刷新" />
    <a-empty v-else-if="!columns.length" description="暂无可见列，请检查权限或个人列设置" />
    <template v-else>
      <RecordTable
        size="small"
        bordered
        :query="query"
        :columns="personalListColumns"
        :data-source="records"
        :row-key="rowKey"
        :loading="loading"
        v-bind="list.table"
        :pagination="false"
        :scroll="embedded ? { x: 'max-content', y: 320 } : { x: 'max-content' }"
        @query-change="pageChange(1, query.pageSize)"
      >
        <template #bodyCell="{ record, column }">
          <a
            v-if="(column.dataIndex === 'sourceNo' && record.sourceNo) || (column.dataIndex === 'supplierCount' && record.supplierCount)"
            href="#"
            @click.prevent.stop="list.open(record)"
            >{{ record[column.dataIndex] }}</a
          >
          <a-tag v-else-if="column.dataIndex === 'grade' && record.grade">{{ gradeLabel(record.grade) }}</a-tag>
          <template v-else>{{ display(record, column.dataIndex) }}</template>
        </template>
        <template #emptyText>{{ loading ? '正在查询' : query.report === 'RATIO' ? '无可选记录' : '暂无数据' }}</template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :total="total"
          :show-total="showTableTotal"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="pageChange"
        />
      </div>
    </template>
    <RecordPreview :title="titles[query.report]" :list="list" :columns="[...base, ...previewColumns]">
      <template #value="{ record, column }">{{ display(record, column.dataIndex) }}</template>
      <template v-if="$slots.related && list.current && (query.report !== 'RATIO' || query.editionId)" #children>
        <slot name="related" :record="list.current" :params="query" />
      </template>
    </RecordPreview>
  </div>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { selectionApi } from '/@/api/business/srm/selection/selection-api';
  import { archiveTypeOf, usePartyReferences, useSelectionItems, useSrmReference } from '/@/components/business/srm/references';
  import ReportEditions from '/@/views/business/srm/selection/components/report-editions.vue';
  import { gradeLabel, stateLabel, canReadEditions, canReadReport, type SelectionQuery, type SelectionRow } from '/@/api/business/srm/selection/selection-model';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, getSessionGeneration, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ params: SelectionQuery; embedded?: boolean }>();
  defineSlots<{
    related?: (scope: { record: SelectionRow; params: SelectionQuery }) => unknown;
  }>();
  const user = useUserStore();
  const tableIds = {
    DETAIL: TABLE_ID_CONST.SRM.SELECTION,
    EXCEPTION: TABLE_ID_CONST.SRM.SELECTION_EXCEPTION,
    HISTORY: TABLE_ID_CONST.SRM.SELECTION_HISTORY,
    RATIO: TABLE_ID_CONST.SRM.SELECTION_RATIO,
    DISTRIBUTION: TABLE_ID_CONST.SRM.SELECTION_DISTRIBUTION,
    PARTNERS: TABLE_ID_CONST.SRM.SELECTION_PARTNERS,
  };
  const titles = {
    DETAIL: '未选优质供方明细',
    EXCEPTION: '选商异常',
    RATIO: '采购未选优质供方占比',
    DISTRIBUTION: '等级分布',
    HISTORY: '选商事件',
    PARTNERS: '供货组合',
  };
  const events: Record<string, string> = {
    FIRST: '首次保存',
    CHANGE: '变更',
    DRAFT: '采购草稿',
    SUBMIT: '提交',
    EFFECTIVE: '审批生效',
    REVERSE: '冲销',
  };
  const labels: Record<string, string> = {
    sourceNo: '来源编号',
    event: '事件',
    occurTime: '发生时间',
    archiveName: '供方名称',
    archiveCode: '供方编码',
    itemCode: '物料编码',
    itemName: '物料名称',
    mainName: '主分类',
    firstName: '一级分类',
    categoryName: '二级分类',
    grade: '生效等级',
    state: '合作状态',
    operatorName: '选择人',
    departmentName: '部门',
    reason: '选用理由',
    confirmed: '已确认',
    qualityCount: '当时可选 S、A 家数',
    exception: '异常原因',
    ruleId: '规则标识',
    scoreVersion: '评分版本',
    importance: '重要性',
    totalCount: '有效选择次数',
    missedCount: '未选优质次数',
    unratedCount: '未定级次数',
    improvableCount: '可改善次数',
    ratio: '未选优质供方占比',
    supplierCount: '类内供方家数',
    uniqueCount: '跨类去重总家数',
  };
  const query = ref({ ...props.params });
  const allowed = computed(() => {
    const { report, sourceId, categoryId, grade } = props.params;
    if (props.params.editionId && !canReadEditions(props.params)) return false;
    if (!canReadReport(report, props.params.groupBy, props.params.scene)) return false;
    if (report === 'HISTORY') return !!sourceId;
    if (report === 'PARTNERS') return !!categoryId && !!grade;
    return true;
  });
  const canExport = computed(() => allowed.value && user.hasPermission('srm:selection:export'));
  function view(field: string) {
    if (!user.canViewField('srmSelection', field)) return false;
    if (field === 'importance') return user.canViewField('srmDirectory', 'importance');
    if (field === 'ruleId') return user.canViewField('srmScore', 'ruleId');
    if (field === 'improvableCount') return user.canViewField('srmSelection', 'qualityCount');
    if (field === 'operatorName') return user.canViewField('systemUser', 'realName');
    return true;
  }
  const base = computed(() => {
    const { report, groupBy } = query.value;
    const path = ['mainName', 'firstName', 'categoryName'];
    const headers = [...path, 'grade', 'state'];
    const facts = ['sourceNo', 'itemCode', 'itemName', 'archiveCode', 'archiveName'];
    let fields: string[];
    if (report === 'RATIO') {
      const dims = groupBy === 'CATEGORY' ? path : groupBy === 'FIRST' ? path.slice(0, 2) : [];
      fields = [...dims, 'ratio', 'missedCount', 'totalCount', 'unratedCount', 'improvableCount'];
    } else if (report === 'DISTRIBUTION') {
      fields = [...path, 'grade', 'supplierCount', 'importance', 'uniqueCount', 'occurTime'];
    } else if (report === 'PARTNERS') {
      headers.push('archiveCode', 'archiveName');
      fields = ['archiveCode', 'archiveName', 'grade', 'state', ...path];
    } else {
      headers.push(...facts);
      fields = [
        'occurTime',
        'event',
        'sourceNo',
        ...(report !== 'DETAIL' ? ['exception'] : []),
        'archiveName',
        'grade',
        'state',
        'qualityCount',
        'reason',
        'itemCode',
        'itemName',
        ...path,
        'operatorName',
        'departmentName',
        'archiveCode',
        'confirmed',
        'ruleId',
        'scoreVersion',
      ];
    }
    return fields.filter(view).map((dataIndex) => ({
      dataIndex,
      title: dataIndex === 'occurTime' && report === 'DISTRIBUTION' ? '数据截止时间' : labels[dataIndex],
      width: ['occurTime', 'sourceNo', 'itemName', 'archiveName', 'ruleId'].includes(dataIndex)
        ? 185
        : ['reason', 'exception'].includes(dataIndex)
        ? 220
        : 138,
      headerQuery: headers.includes(dataIndex) ? true : 'resize',
    }));
  });
  const columns = shallowRef<TableColumn[]>([]);
  const columnKey = computed(() => query.value.report + ':' + base.value.map((c) => c.dataIndex).join(','));
  watch(
    columnKey,
    () => {
      columns.value = base.value;
    },
    { immediate: true }
  );
  function changeColumns(next: TableColumn[]) {
    const permitted = new Set(base.value.map((c) => c.dataIndex));
    columns.value = permittedColumns(next, (c) => permitted.has(c.dataIndex));
  }
  function display(row: object, field?: string) {
    if (!field || !view(field)) return '—';
    const value = Reflect.get(row, field);
    if (value == null || value === '') return '—';
    if (field === 'grade') return gradeLabel(value);
    if (field === 'state') return stateLabel(value);
    if (field === 'event') return events[value] ?? '—';
    if (field === 'occurTime') return value.replace('T', ' ');
    if (typeof value === 'boolean') return value ? '是' : '否';
    return value;
  }
  const loading = ref(false);
  const exporting = ref(false);
  const failed = ref(false);
  const records = shallowRef<SelectionRow[]>([]);
  const total = ref(0);
  const rowKey = (row: SelectionRow) =>
    row.id ?? JSON.stringify([row.mainName, row.firstName, row.categoryId, row.categoryName, row.grade, row.archiveId, row.archiveCode]);
  const list = useRecordList(() => records.value, { key: rowKey, disabled: () => loading.value || !allowed.value });
  // 固化报表不可改写。所有实时投影明确标注当前来源，绝不将分组键、历史行 ID 或单号代作来源 ID。
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => undefined, () => [...columns.value, ...linkedColumns.value], () => false,
  );
  function useReportReferences(detail: boolean) {
    const rows = () => detail ? (list.current ? [list.current] : []) : records.value;
    const available = () => allowed.value && !failed.value && !loading.value && (!detail || (list.previewOpen && !!list.current));
    const shown = (key: string) => available() && view(key) &&
      (detail ? base.value.some((column) => column.dataIndex === key) : referenceVisible(key));
    const scope = {
      rows, view: detail ? 'detail' as const : 'list' as const,
      refreshKey: () => detail ? list.current : records.value,
    };
    const category = useSrmReference<SelectionRow>({
      ...scope, source: 'srmDirectory', slot: 'category', label: '当前供货分类', id: (row) => row.categoryId,
      enabled: () => shown('categoryName') && view('categoryId'),
    });
    const parties = usePartyReferences<SelectionRow>({
      ...scope, current: true, id: (row) => row.archiveId, enabled: () => shown('archiveName') && view('archiveId'),
      type: (row) => query.value.report === 'PARTNERS' ? (view('mainName') ? archiveTypeOf(row.mainName) : undefined) : 1,
    });
    const rule = useSrmReference<SelectionRow>({
      ...scope, source: 'srmRules', slot: 'rule', label: '当前评分规则', id: (row) => row.ruleId, enabled: () => shown('ruleId'),
    });
    const items = useSelectionItems(rows, () => shown('itemName') && view('itemId') && view('mainName'), true, scope.view, scope.refreshKey);
    function purchase(source: string, name: string) {
      const matches = (row: SelectionRow) => row.scene === 'PURCHASE' && row.mainName === name;
      return useSrmReference<SelectionRow>({
        ...scope, source, slot: 'purchase', label: '当前' + name + '采购单',
        enabled: () => shown('sourceNo') && ['sourceId', 'scene', 'mainName'].every(view) && rows().some(matches),
        rows: () => rows().filter(matches), id: (row) => matches(row) ? row.sourceId : undefined,
      });
    }
    const fabric = purchase('fabricPurchase', '面料');
    const accessory = purchase('accessoryPurchase', '辅料');
    return computed(() => [...parties.value, ...category.value, ...items.value, ...fabric.value, ...accessory.value, ...rule.value]);
  }
  const linkedColumns = useReportReferences(false);
  const previewColumns = useReportReferences(true);
  let sequence = 0;
  function clear() {
    sequence++;
    list.clear();
    list.locate(undefined);
    list.closePreview();
    total.value = 0;
    records.value = [];
    failed.value = false;
    loading.value = false;
  }
  async function load() {
    clear();
    if (!allowed.value || !base.value.length) return;
    const ticket = sequence;
    const session = captureSession();
    const current = () => ticket === sequence && isCurrentSession(session) && allowed.value;
    loading.value = true;
    try {
      const { data } = await selectionApi.queryPage({ ...query.value });
      if (!current()) return;
      records.value = data.list;
      total.value = Number(data.total);
    } catch (e) {
      if (!current() || isStaleSessionError(e)) return;
      failed.value = true;
      errorReporter.captureError(e);
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  async function exportExcel() {
    if (!canExport.value || exporting.value || !total.value || loading.value) return;
    const session = captureSession();
    exporting.value = true;
    try {
      await selectionApi.exportExcel({ ...query.value });
    } catch (e) {
      if (isCurrentSession(session) && !isStaleSessionError(e)) errorReporter.captureError(e);
    } finally {
      exporting.value = false;
    }
  }
  function pageChange(page: number, size: number) {
    query.value.pageNum = query.value.pageSize === size ? page : 1;
    query.value.pageSize = size;
    void load();
  }
  watch(
    [() => props.params, allowed, getSessionGeneration, () => user.fieldPermissions, () => user.permissionVersion],
    ([params, enabled, generation, fields, version], previous) => {
      const sameContext =
        enabled &&
        generation === previous[2] &&
        fields === previous[3] &&
        version === previous[4] &&
        params.report === query.value.report &&
        params.editionId === query.value.editionId &&
        params.sourceId === query.value.sourceId &&
        (!props.embedded || params.categoryId === query.value.categoryId);
      const retained = sameContext && params.headerFilters === undefined
        ? { headerFilters: query.value.headerFilters, headerSort: query.value.headerSort }
        : {};
      query.value = { ...params, ...retained, pageSize: sameContext ? query.value.pageSize : params.pageSize };
      void load();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    sequence++;
  });
</script>
<style scoped>
  .report {
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
