<template>
  <section v-if="can('query')" class="reviews">
    <a-tabs v-if="!embedded && !incident" :active-key="tab" @change="switchTab">
      <a-tab-pane v-if="view('status')" key="pending" tab="待评分" />
      <a-tab-pane v-if="approvals.length" key="approval" tab="待审批" />
      <a-tab-pane v-if="transferAccess" key="transfer" tab="待接手" />
      <a-tab-pane v-if="exceptions.length" key="exception" tab="配置异常" />
      <a-tab-pane key="all" tab="全部评估" />
    </a-tabs>
    <template v-if="tab === 'approval' && approvals.length">
      <a-radio-group v-if="approvals.length > 1" class="sub-nav" :value="approval" button-style="solid" @change="switchApproval($event.target.value)">
        <a-radio-button v-for="item in approvals" :key="item" :value="item">{{ approvalLabels[item] }}</a-radio-button>
      </a-radio-group>
      <Applications v-if="approval === 'score' && approvalAccess" ref="inbox" mine />
      <RelationList v-else-if="approval === 'relation' && relationAccess" ref="inbox" mine />
      <ProfileList v-else-if="approval === 'profile' && profileAccess" ref="inbox" pending />
    </template>
    <RelationList v-else-if="tab === 'transfer' && transferAccess" ref="inbox" mine transfers />
    <template v-else-if="showReviews">
      <a-alert v-if="scopeDenied" type="warning" message="请核对评估任务的供货组合或往来单位查看权限" show-icon />
      <a-alert v-if="routeId" type="info" show-icon message="仅显示所选供货组合的评估任务" class="sub-nav">
        <template #action><a-button type="link" @click="clearScope">查看全部组合</a-button></template>
      </a-alert>
      <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
        <a-row class="query-form-row">
          <a-form-item v-if="tab === 'exception' && !incident" label="异常" class="query-form-item">
            <a-radio-group :value="exception" button-style="solid" @change="switchException($event.target.value)">
              <a-radio-button v-for="key in exceptions" :key="key" :value="key">{{ labels[key] }}</a-radio-button>
            </a-radio-group>
          </a-form-item>
          <a-form-item v-if="view('kind')" label="评估类型" class="query-form-item">
            <EnumSelect v-model:value="query.kind" enum-name="SRM_REVIEW_KIND_ENUM" width="130px" placeholder="全部类型" />
          </a-form-item>
          <a-form-item v-if="view('center')" label="评估中心" class="query-form-item">
            <EnumSelect v-model:value="query.center" enum-name="SRM_REVIEW_CENTER_ENUM" width="142px" placeholder="全部中心" />
          </a-form-item>
          <a-form-item v-if="view('status') && tab === 'all'" label="状态" class="query-form-item">
            <EnumSelect v-model:value="query.status" enum-name="SRM_REVIEW_STATUS_ENUM" width="125px" placeholder="全部状态" />
          </a-form-item>
          <a-form-item v-if="view('overdue')" label="逾期" class="query-form-item">
            <BooleanSelect v-model:value="query.overdue" placeholder="全部" true-label="已逾期" false-label="未逾期" :width="116" />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-space wrap>
              <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
              <a-button @click="reset"><ReloadOutlined />重置</a-button>
              <QuickFilter :key="epoch" :module="resource" :base="base" :value="query.extensionFilter" @apply="apply" @apply-defaults="defaults" />
            </a-space>
          </a-form-item>
        </a-row>
      </a-form>
      <a-card size="small" :bordered="false">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button :disabled="busy || !list.single" :title="selectionHint" @click="list.single && list.open(list.single)">详情</a-button>
            <IncidentRetry
              v-if="incident"
              :kind="incident"
              :row="list.single"
              :disabled="busy || !!form?.isOpen || !!scoreForm?.isOpen"
              @busy="scanning = $event"
              @reload-list="reload"
            />
            <a-button v-if="!incident && !supplyBlocked && score()" type="primary" :title="scoreHint" :disabled="busy || !!scoreHint" @click="startScore()">发起评估</a-button>
            <a-button
              v-if="!incident && !supplyBlocked && keep(false) && !batchVisible"
              :title="keepHint"
              :disabled="busy || !!keepHint"
              @click="list.single && !keepHint && list.open(list.single)"
            >
              保持原评分
            </a-button>
            <a-button
              v-if="!incident && batchVisible"
              type="primary"
              :title="batchIssue(list.selected)"
              :disabled="busy || !!batchIssue(list.selected)"
              @click="startBatch"
              >批量保持原评分（{{ list.selected.length }}）</a-button
            >
            <a-button
              v-if="source()"
              :disabled="busy || !list.single?.applicationId"
              :title="selectionHint || (!list.single?.applicationId ? '该任务没有可查看的评分申请' : '')"
              @click="list.single?.applicationId && openSource(list.single.applicationId)"
            >
              查看评分申请
            </a-button>
            <a-popconfirm
              v-if="can('scan') && !embedded && !incident"
              title="检查全公司应评任务，补建缺失的任务并重发失败的站内提醒？"
              ok-text="确认执行"
              cancel-text="取消"
              :disabled="busy"
              @confirm="scan"
            >
              <a-button :disabled="busy" :loading="scanning">补建任务并重发提醒</a-button>
            </a-popconfirm>
            <CompanyTools
              ref="company"
              :key="epoch"
              :module="resource"
              :columns="columns"
              :rows="rows"
              :targets="list.targets"
              :unsaved="!!form?.dirty"
              inline-values
              :embedded="embedded"
              @changed="refresh"
            />
          </div>
          <div class="table-setting-block">
            <TableOperator
              :key="epoch"
              :model-value="columns"
              :table-id="TABLE_ID_CONST.SRM.REVIEW"
              :show-fullscreen="!embedded"
              :refresh="refresh"
              @columns-state="referenceSettingsChanged"
              @update:model-value="setColumns"
            />
          </div>
        </div>
        <a-alert v-if="failed" type="error" show-icon message="评估任务加载失败，请重新查询" />
        <RecordTable
          v-else
          :custom-row="list.customRow"
          :row-selection="selection"
          row-key="id"
          :columns="personalListColumns"
          :data-source="rows"
          :query="query"
          :loading="loading"
          :pagination="false"
          :scroll="{ x: 'max-content' }"
          size="small"
          bordered
          @query-change="search"
        >
          <template #emptyText>
            <a-empty v-if="!loading" :description="emptyHint" />
          </template>
          <template #bodyCell="{ record, column }">
            <EnumTag v-if="column.dataIndex === 'center'" enum-name="SRM_REVIEW_CENTER_ENUM" :value="record.center" />
            <EnumTag v-else-if="column.dataIndex === 'kind'" enum-name="SRM_REVIEW_KIND_ENUM" :value="record.kind" />
            <EnumTag v-else-if="column.dataIndex === 'status'" enum-name="SRM_REVIEW_STATUS_ENUM" :value="record.status" />
            <a-tag v-else-if="column.dataIndex === 'overdue' && record.overdue" color="red">已逾期</a-tag>
            <a-tag v-else-if="column.dataIndex === 'inApproval' && record.inApproval" color="processing">审批中</a-tag>
            <template v-else-if="visible.includes(column.dataIndex)">{{ display(record, column.dataIndex, view) }}</template>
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
      <ReviewForm
        ref="form"
        :key="'task' + epoch"
        :navigation="list.navigation"
        :allow-score="!incident && !supplyBlocked"
        :supply-blocked="supplyBlocked"
        @reload-list="saved"
        @source="openSource"
        @score="startScore"
      />
      <ScoreForm v-if="scoreAccess" ref="scoreForm" :key="'score' + epoch" :supply-blocked="supplyBlocked" @reload-list="saved" />
    </template>
  </section>
  <a-result v-else-if="user.permissionsReady" status="403" title="没有评估任务查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, defineAsyncComponent, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { message } from 'ant-design-vue';
  import { ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { reviewApi } from '/@/api/business/srm/review/review-api';
  import { canReadIncident, type TaskIncident } from '/@/api/business/srm/incident/incident-model';
  import IncidentRetry from '/@/views/business/srm/incident/components/retry.vue';
  import type { ReviewQuery, ReviewTask } from '/@/api/business/srm/review/review-model';
  import { useEvaluationReferences } from '/@/components/business/srm/references';
  import enums, { reviewAccess, batchIssue, fields, headerFields, display, labels, resource } from '/@/constants/business/srm/review/review-const';
  import ReviewForm from '/@/views/business/srm/review/form.vue';
  import ScoreForm from '/@/views/business/srm/score/form.vue';

  const Applications = defineAsyncComponent(() => import('/@/views/business/srm/score/components/applications.vue'));
  const RelationList = defineAsyncComponent(() => import('/@/views/business/srm/relation/list.vue'));
  const ProfileList = defineAsyncComponent(() => import('/@/views/business/srm/profile/list.vue'));
  defineOptions({ name: 'SrmReviewList' });
  const props = defineProps<{ archiveId?: Id; relationId?: Id; incident?: TaskIncident; supplyBlocked?: boolean }>();
  const user = useUserStore();
  const { can, view, score, source, keep, keepIssue } = reviewAccess(user);
  const router = useRouter();
  const route = useRoute();
  const embedded = computed(() => props.archiveId !== undefined || props.relationId !== undefined);
  const routeId = ref<Id>();
  const scopeDenied = computed(
    () =>
      (!!props.incident && !canReadIncident(props.incident)) ||
      (props.archiveId !== undefined && !view('archiveId')) ||
      ((props.relationId !== undefined || routeId.value !== undefined) && !view('relationId'))
  );
  const tab = ref('pending');
  const scoreAccess = computed(() => user.hasPermission('srm:score:query'));
  const approvalAccess = computed(() => scoreAccess.value && user.canViewField('srmScore', 'status'));
  const relationAccess = computed(() => user.hasPermission('srm:relation:query'));
  const transferAccess = computed(() => relationAccess.value && user.canViewField('srmRelationChange', 'action'));
  const profileAccess = computed(
    () => user.hasPermission('srm:profile:query') && (user.hasPermission('partner:supplier:query') || user.hasPermission('partner:factory:query'))
  );
  const approvalLabels = { score: '评分审批', relation: '组合变更', profile: '准入与档案变更' };
  type Approval = keyof typeof approvalLabels;
  const approvals = computed<Approval[]>(() => {
    const result: Approval[] = [];
    if (approvalAccess.value) result.push('score');
    if (relationAccess.value) result.push('relation');
    if (profileAccess.value) result.push('profile');
    return result;
  });
  const approval = ref<Approval>();
  type Exception = 'unclaimed' | 'noticeFailed';
  const exceptions = computed(() => (can('exceptions') ? (['unclaimed', 'noticeFailed'] as Exception[]).filter(view) : []));
  const exception = ref<Exception>();
  const showReviews = computed(() => ['pending', 'all', 'exception'].includes(tab.value));
  const inbox = shallowRef<{ requestClose: () => boolean | Promise<boolean> }>();
  const form = shallowRef<InstanceType<typeof ReviewForm>>();
  const scoreForm = shallowRef<InstanceType<typeof ScoreForm>>();
  const company = shallowRef<InstanceType<typeof CompanyTools>>();
  const query = reactive<ReviewQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const columns = ref<TableColumn[]>([]);
  const rows = ref<ReviewTask[]>([]);
  const failed = ref(false);
  const total = ref(0);
  const loading = ref(false);
  const scanning = ref(false);
  const epoch = ref(0);
  const busy = computed(() => loading.value || scanning.value || !!form.value?.busy || !!scoreForm.value?.busy);
  const visible = computed(() => fields.filter(view));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...linkedColumns.value],
  );
  const linkedColumns = useEvaluationReferences<ReviewTask>({
    mode: 'review', rows: () => rows.value,
    enabled: () => can('query') && showReviews.value && !scopeDenied.value && !loading.value && !failed.value,
    field: (key) => {
      if (!view(key)) return false;
      // 任务列表用分类路径显示供货组合，用“评分在审”显示关联申请。
      if (key === 'relationId') return referenceVisible('categoryPath');
      if (key === 'applicationId') return source() && referenceVisible('inApproval');
      return referenceVisible('archiveName');
    },
  });
  const list = useRecordList<ReviewTask>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: requestClose,
    open: (row) => {
      const show = () => form.value?.showModal([row]);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  const selection = computed(() => ({ ...list.table.rowSelection, fixed: true }));
  const selectionHint = computed(() => (list.single ? '' : '请选择一条评估任务'));
  const scoreHint = computed(() => (list.single ? scoreIssue(list.single) : selectionHint.value));
  const keepHint = computed(() => (list.single ? keepIssue(list.single) : selectionHint.value));
  const emptyHint = computed(() => {
    if (Object.keys(base.value).length || query.headerFilters?.length || query.extensionFilter) return '未找到符合条件的任务，请调整筛选条件或重置';
    if (tab.value === 'exception') return exception.value === 'noticeFailed' ? '暂无提醒发送失败的任务' : '暂无待认领的任务';
    if (tab.value === 'pending') return '暂无待评分任务，可在「全部评估」查看历史记录';
    return '暂无可查看的评估任务';
  });
  const batchVisible = computed(() => !props.supplyBlocked && keep(true) && list.selected.length > 1 && list.selected.every((row) => row.status === 'PENDING'));
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => visible.value.some((key) => key === col.dataIndex));
  }
  async function requestClose() {
    if (busy.value) return false;
    if (inbox.value && !(await inbox.value.requestClose())) return false;
    if (scoreForm.value && !(await scoreForm.value.requestClose())) return false;
    return (await form.value?.requestClose()) ?? true;
  }

  async function startBatch() {
    if (!batchVisible.value || batchIssue(list.selected) || !(await requestClose())) return;
    if (batchVisible.value && !batchIssue(list.selected)) await form.value?.showModal(list.selected);
  }
  function scoreIssue(row: ReviewTask) {
    if (props.supplyBlocked) return '当前供方暂不能发起评估';
    if (!score() || !row.center || !row.relationId) return '需有评分权限和供货组合、中心查看权';
    if (row.status !== 'PENDING') return '仅待评分任务可以发起评估';
    if (view('inApproval') && row.inApproval) return '本中心评分已在审';
    return row.canScore === true ? '' : '请核对待评状态和本中心评分授权';
  }
  async function startScore(detail?: ReviewTask) {
    // 详情切换过上下条后，原勾选行可能与当前任务不同。
    const row = detail ?? list.single;
    const revision = epoch.value;
    if (props.incident || !row || scoreIssue(row) || !(await requestClose()) || revision !== epoch.value) return;
    const latest = detail ? list.current : list.single;
    if (latest?.id !== row.id || row.relationId !== latest.relationId || row.center !== latest.center) return;
    const target = detail ?? latest;
    if (!target.relationId || !target.center || scoreIssue(target)) return;
    list.locate(target.id);
    await scoreForm.value?.showModal(target.relationId, target.center);
  }
  async function openSource(id: Id) {
    if ((await requestClose()) && source()) await scoreForm.value?.showApplication(id);
  }

  let ticket = 0;
  const saved = () => list.refreshAfterSave(reload);
  async function reload() {
    if (!can('query') || !showReviews.value || scopeDenied.value) return;
    const sequence = ++ticket;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const params: ReviewQuery = { ...query, archiveId: props.archiveId, relationId: props.relationId ?? routeId.value };
      if (tab.value === 'pending' || (tab.value === 'exception' && view('status'))) params.status = 'PENDING';
      if (tab.value === 'exception') {
        if (!exception.value || !exceptions.value.includes(exception.value)) return;
        params[exception.value] = true;
      }
      const { data } = await reviewApi.queryPage(params);
      if (sequence !== ticket || !isCurrentSession(session)) return;
      const lastPage = Math.max(1, Math.ceil(data.total / query.pageSize));
      if (query.pageNum > lastPage) {
        query.pageNum = lastPage;
        await reload();
        return;
      }
      rows.value = data.list;
      total.value = Number(data.total);
    } catch (error) {
      if (sequence !== ticket || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (sequence === ticket) loading.value = false;
    }
  }
  async function scan() {
    const session = captureSession();
    const revision = epoch.value;
    if (
      embedded.value ||
      props.incident ||
      !can('scan') ||
      !(await requestClose()) ||
      !isCurrentSession(session) ||
      revision !== epoch.value ||
      scanning.value ||
      !can('scan')
    )
      return;
    scanning.value = true;
    try {
      const { data } = await reviewApi.scan();
      if (!isCurrentSession(session) || revision !== epoch.value) return;
      message[data.failed ? 'warning' : 'success'](`已处理 ${data.processed} 条，发送提醒 ${data.sent} 条，失败 ${data.failed} 条`);
    } catch (error) {
      if (!isCurrentSession(session) || revision !== epoch.value) return;
      errorReporter.captureError(error);
      if (readSaveFailure(error).code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
    } finally {
      scanning.value = false;
      if (isCurrentSession(session) && revision === epoch.value) await reload();
    }
  }
  const base = computed(() => {
    const values: Record<string, string> = {};
    if (view('kind') && query.kind) values.kind = query.kind;
    if (view('center') && query.center) values.center = query.center;
    if (view('status') && tab.value === 'all' && query.status) values.status = query.status;
    if (view('overdue') && query.overdue != null) values.overdue = query.overdue ? 'true' : 'false';
    return values;
  });
  function clear(values: Record<string, string> = {}, extensionFilter?: string) {
    query.kind = view('kind') ? Object.values(enums.SRM_REVIEW_KIND_ENUM).find((item) => item.value === values.kind)?.value : undefined;
    query.center = view('center') ? Object.values(enums.SRM_REVIEW_CENTER_ENUM).find((item) => item.value === values.center)?.value : undefined;
    query.status =
      view('status') && tab.value === 'all'
        ? Object.values(enums.SRM_REVIEW_STATUS_ENUM).find((item) => item.value === values.status)?.value
        : undefined;
    query.overdue = view('overdue') && ['true', 'false'].includes(values.overdue) ? values.overdue === 'true' : undefined;
    Object.assign(query, { pageNum: 1, extensionFilter, headerFilters: undefined, headerSort: undefined });
    list.clear();
    list.locate(undefined);
  }
  async function defaults(values: Record<string, string>, extensionFilter?: string) {
    if (!(await requestClose())) return;
    clear(values, extensionFilter);
    await reload();
  }
  const reset = () => defaults({});
  async function apply(value?: string) {
    if (!(await requestClose())) return;
    query.extensionFilter = value;
    query.pageNum = 1;
    await reload();
  }
  async function page(pageNum: number, pageSize: number) {
    if (!(await requestClose())) return;
    query.pageNum = pageSize === query.pageSize ? pageNum : 1;
    query.pageSize = pageSize;
    await reload();
  }
  const search = () => page(1, query.pageSize);
  const refresh = () => page(query.pageNum, query.pageSize);
  async function switchTab(key: string | number) {
    if (typeof key !== 'string' || key === tab.value || !(await requestClose())) return;
    tab.value = key;
    if (showReviews.value) {
      clear();
      await reload();
    }
  }
  async function switchApproval(key: Approval) {
    if (approvals.value.includes(key) && (await requestClose())) approval.value = key;
  }
  async function switchException(key: Exception) {
    if (!exceptions.value.includes(key) || !(await requestClose())) return;
    exception.value = key;
    query.pageNum = 1;
    await reload();
  }
  async function clearScope() {
    if (!(await requestClose())) return;
    const { relationId, ...rest } = route.query;
    if (relationId) await router.replace({ query: rest });
  }
  watch(
    () => [route.path, route.query.relationId, embedded.value],
    () => {
      if (embedded.value || route.path !== '/business/srm/review/list') return;
      const key = route.query.relationId;
      routeId.value = typeof key === 'string' && /^\d+$/.test(key) ? key : undefined;
    },
    { immediate: true }
  );

  watch(
    () => [
      user.loginStamp,
      user.permissionVersion,
      user.fieldPermissionMap,
      can('query'),
      visible.value.join(),
      scopeDenied.value,
      props.incident,
      props.archiveId,
      props.relationId,
      routeId.value,
    ],
    () => {
      ++epoch.value;
      ++ticket;
      rows.value = [];
      total.value = 0;
      loading.value = false;
      tab.value = props.incident ? 'exception' : embedded.value || routeId.value || !view('status') ? 'all' : 'pending';
      approval.value = approvals.value[0];
      exception.value = props.incident ?? exceptions.value[0];
      columns.value = visible.value.map((dataIndex) => ({
        dataIndex,
        key: dataIndex,
        title: labels[dataIndex],
        width: ['archiveName', 'categoryPath', 'reason'].includes(dataIndex) ? 225 : ['createTime', 'completedTime'].includes(dataIndex) ? 174 : 130,
        headerQuery: headerFields.includes(dataIndex) ? true : 'resize',
      }));
      clear();
      void reload();
    },
    { immediate: true }
  );

  watch(
    () => PAGE_SIZE_OPTIONS.join(),
    () => {
      if (PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) return;
      query.pageNum = 1;
      query.pageSize = PAGE_SIZE;
      void reload();
    }
  );
  onBeforeUnmount(() => {
    ++ticket;
    ++epoch.value;
  });
  defineExpose({ requestClose, reload });
</script>

<style scoped>
  .reviews {
    min-width: 0;
    container-type: inline-size;
  }
  .sub-nav {
    margin-bottom: 12px;
  }
  /* 窄栏两列显示短下拉，查询操作仍独占一行。 */
  @container query (min-width: 244px) and (max-width: 560px) {
    .reviews .query-form-row > .query-form-item:has(.ant-select) {
      flex: 1 1 calc(50% - 4px);
    }
    .reviews .query-form-item:has(.ant-select) :deep(.ant-form-item-row) {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-auto-rows: max-content;
    }
    .reviews .query-form-item:has(.ant-select) :deep(.ant-form-item-control) {
      min-height: 32px;
      max-width: 100%;
    }
    .reviews .query-form-item:has(.ant-select) :deep(.ant-form-item-label) {
      flex: auto;
      max-width: none;
      text-align: start;
      padding-bottom: 2px;
    }
  }
  @container (max-width: 420px) {
    .reviews .query-form-item :deep(.ant-btn),
    .reviews .table-operate-block :deep(.ant-btn) {
      padding-inline: 8px;
    }
  }
</style>
