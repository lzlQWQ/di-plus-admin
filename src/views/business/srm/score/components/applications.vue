<template>
  <section v-if="canQuery" class="applications">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('center')" class="query-form-item" label="评分中心">
          <EnumSelect v-model:value="query.center" enum-name="SRM_SCORE_CENTER_ENUM" width="145px" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="!mine && view('status')" class="query-form-item" label="审批状态">
          <EnumSelect v-model:value="query.status" enum-name="SRM_SCORE_STATUS_ENUM" width="126px" placeholder="全部" />
        </a-form-item>
        <a-form-item class="query-form-item"
          ><a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset()"><ReloadOutlined />重置</a-button>
            <QuickFilter
              :key="epoch"
              module="srmScore"
              :value="query.extensionFilter"
              :base="base"
              @apply="filter"
              @apply-defaults="reset"
            /> </a-space
        ></a-form-item>
      </a-row>
    </a-form>
    <a-card :bordered="false" size="small">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button :disabled="busy || !list.single" :title="!list.single ? '请选择一条评分申请' : ''" @click="list.single && list.open(list.single)"
            >详情</a-button
          >
          <CompanyTools
            ref="company"
            module="srmScore"
            :rows="rows"
            :columns="columns"
            :targets="list.targets"
            :unsaved="form?.dirty"
            :embedded="mine"
            @changed="reload"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.SRM.SCORE_APPLICATION"
            :refresh="reload"
            :show-fullscreen="!mine"
            @columns-state="referenceSettingsChanged"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="评分申请加载失败，请刷新核对" />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :pagination="false"
        size="small"
        bordered
        :query="query"
        :loading="loading"
        @query-change="search"
      >
        <template #emptyText>
          <a-empty v-if="!loading" :description="emptyHint" />
        </template>
        <template #bodyCell="{ column, record, text }">
          <a v-if="column.dataIndex === 'applicationNo' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <span v-else-if="column.dataIndex === 'center'">{{ centerName(record) }}</span>
          <a-tag v-else-if="column.dataIndex === 'status' && text" :color="text === 'PENDING' ? 'gold' : text === 'APPROVED' ? 'green' : undefined">{{
            statusName(record)
          }}</a-tag>
          <span v-else-if="column.dataIndex === 'applicationType'">{{ text === 'FIRST' ? '首次评分' : text === 'REVIEW' ? '复评' : '—' }}</span>
          <span v-else-if="['devScore', 'supplyScore', 'totalScore'].includes(column.dataIndex)">{{ displayDecimal(text) }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :disabled="busy"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="page"
        />
      </div>
    </a-card>
    <ScoreForm ref="form" :key="epoch" :navigation="list.navigation" @reload-list="changed" />
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useEvaluationReferences } from '/@/components/business/srm/references';
  import { scoreApi } from '/@/api/business/srm/score/score-api';
  import type { Application, ScoreQuery } from '/@/api/business/srm/score/score-model';
  import { SRM_SCORE_CENTER_ENUM as centers, SRM_SCORE_STATUS_ENUM as statuses } from '/@/constants/business/srm/score/score-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import ScoreForm from '/@/views/business/srm/score/form.vue';
  const props = defineProps<{ mine?: boolean }>();
  const emit = defineEmits(['changed', 'reloadList']);
  const user = useUserStore();
  const view = (k: string) =>
    user.canViewField('srmScore', k) && (!['applicantName', 'approverName'].includes(k) || user.canViewField('systemUser', 'realName'));
  const canQuery = computed(() => user.permissionsReady && user.hasPermission('srm:score:query') && (!props.mine || view('status')));
  const query = reactive<ScoreQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const emptyHint = computed(() => {
    if (query.center || query.status || query.extensionFilter || query.headerFilters?.length) return '未找到符合条件的评分申请，请调整筛选条件或重置';
    if (props.mine) return '暂无需要您审批的评分申请';
    return user.hasPermission('srm:score:submit') ? '暂无评分申请，请在「分类评分档案」选择供方和分类后发起评分' : '暂无可查看的评分申请';
  });
  const rows = ref<Application[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0),
    epoch = ref(0),
    loading = ref(false),
    failed = ref(false);
  const form = shallowRef<InstanceType<typeof ScoreForm>>(),
    company = shallowRef<InstanceType<typeof CompanyTools>>();
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...linkedColumns.value],
  );
  const linkedColumns = useEvaluationReferences<Application>({
    mode: 'application', rows: () => rows.value,
    enabled: () => canQuery.value && !failed.value && !loading.value,
    // 申请列表只显示供货分类路径，不另设供货组合和评分规则的主键列。
    field: (key) => view(key) && referenceVisible(key === 'relationId' || key === 'ruleId' ? 'categoryName' : 'archiveName'),
  });
  const busy = computed(() => loading.value || !!form.value?.busy);
  const requestClose = () => form.value?.requestClose() ?? true;
  const list = useRecordList(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: requestClose,
    open: (r) => {
      const show = () => form.value?.showApplication(r.id);
      return company.value ? company.value.detail(r.id, show) : show();
    },
  });
  const labels = {
    applicationNo: '申请单号',
    archiveName: '供方名称',
    categoryName: '供货分类路径',
    center: '评分中心',
    applicationType: '申请类型',
    status: '审批状态',
    applicantName: '申请人',
    departmentName: '申请部门',
    approverName: '审批人',
    createTime: '申请时间',
    devScore: '开发分',
    supplyScore: '供应链分',
    totalScore: '预计综合分',
    effectiveGrade: '预计等级',
    decisionTime: '办理时间',
    opinion: '办理意见',
  };
  const centerName = (r: Application) => (r.center ? centers[r.center]?.desc : '—');
  const statusName = (r: Application) => (r.status ? statuses[r.status]?.desc : '—');
  const base = computed(() => {
    const values: Record<string, string> = {};
    if (view('center') && query.center) values.center = query.center;
    if (!props.mine && view('status') && query.status) values.status = query.status;
    return values;
  });
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => view(c.dataIndex));
  }
  let seq = 0;
  async function load() {
    if (!canQuery.value) return;
    const key = ++seq,
      session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await scoreApi.applications({ ...query, mine: props.mine || undefined, status: props.mine ? 'PENDING' : query.status });
      if (key !== seq || !isCurrentSession(session)) return;
      const lastPage = Math.max(1, Math.ceil(data.total / query.pageSize));
      if (query.pageNum > lastPage) {
        query.pageNum = lastPage;
        await load();
        return;
      }
      rows.value = data.list;
      total.value = Number(data.total);
    } catch (e) {
      if (key !== seq || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(e);
    } finally {
      if (key === seq) loading.value = false;
    }
  }
  function changed(id?: string) {
    emit('changed');
    emit('reloadList');
    void list.refreshAfterSave(load, id);
  }
  async function page(pageNum: number, pageSize: number) {
    if (!(await requestClose())) return;
    Object.assign(query, { pageNum: query.pageSize === pageSize ? pageNum : 1, pageSize });
    list.clear();
    list.locate(undefined);
    await load();
  }
  const search = () => page(1, query.pageSize);
  const reload = () => page(query.pageNum, query.pageSize);
  async function filter(value?: string) {
    if (await requestClose()) {
      query.extensionFilter = value;
      await search();
    }
  }
  function clear(values: Record<string, string> = {}, extensionFilter?: string) {
    Object.assign(query, {
      pageNum: 1,
      center: view('center') && Object.hasOwn(centers, values.center) ? values.center : undefined,
      status: !props.mine && view('status') && Object.hasOwn(statuses, values.status) ? values.status : undefined,
      extensionFilter,
      headerFilters: undefined,
      headerSort: undefined,
    });
  }
  async function reset(values: Record<string, string> = {}, extensionFilter?: string) {
    if (await requestClose()) {
      clear(values, extensionFilter);
      await search();
    }
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, canQuery.value, props.mine],
    () => {
      ++seq;
      ++epoch.value;
      rows.value = [];
      total.value = 0;
      loading.value = false;
      clear();
      list.clear();
      setColumns(
        Object.entries(labels).map(([dataIndex, title]) => ({
          dataIndex,
          title,
          width: ['applicationNo', 'archiveName', 'categoryName', 'createTime', 'decisionTime', 'opinion'].includes(dataIndex) ? 210 : 135,
          headerQuery: ['applicationNo', 'center', 'status', 'createTime', 'decisionTime'].includes(dataIndex) ? true : 'resize',
        }))
      );
      void load();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => ++seq);
  defineExpose({ requestClose, reload });
</script>
<style scoped>
  .applications {
    container-type: inline-size;
    min-width: 0;
  }
</style>
