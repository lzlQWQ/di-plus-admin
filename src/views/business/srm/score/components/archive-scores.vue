<template>
  <a-alert v-if="canQuery && archiveId && !view('archiveId')" type="warning" message="按供方查阅评分需要往来单位字段查看权" />
  <section v-else-if="canQuery" class="archive-scores">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="!archiveId && view('archiveName')" class="query-form-item" label="供方">
          <a-input v-model:value="query.keyword" allow-clear :maxlength="100" placeholder="供方名称" style="width: 180px" />
        </a-form-item>
        <a-form-item v-if="view('categoryName')" class="query-form-item" label="供货分类">
          <a-input v-model:value="query.categoryName" allow-clear :maxlength="100" placeholder="主类、一级或二级" style="width: 180px" />
        </a-form-item>
        <a-form-item v-if="view('cooperationState')" class="query-form-item" label="合作状态">
          <EnumSelect v-model:value="query.cooperationState" :options="Object.values(states)" width="126px" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="view('effectiveGrade')" class="query-form-item" label="生效等级">
          <EnumSelect v-model:value="query.effectiveGrade" :options="scoreGrades" width="100px" placeholder="全部" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="hasMoreFilters" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              {{ expanded ? '收起筛选' : '更多筛选' }}{{ !expanded && moreFilterCount ? '（' + moreFilterCount + '）' : '' }}
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
      <a-row v-if="expanded && hasMoreFilters" class="query-form-row">
        <a-form-item v-if="view('primaryFlag')" class="query-form-item" label="供货属性">
          <BooleanSelect v-model:value="query.primaryFlag" :width="132" true-label="主要分类" false-label="其他分类" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="canFilterOwner" class="query-form-item" label="维护人">
          <CommonSelect v-model:value="query.ownerId" type="user" width="160px" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="canFilterCenter" class="query-form-item" label="待首评中心">
          <EnumSelect v-model:value="query.center" enum-name="SRM_SCORE_CENTER_ENUM" width="136px" placeholder="全部" />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button :disabled="disabled" :title="hint" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="user.hasPermission('srm:score:submit')" type="primary" :disabled="!!scoreHint" :title="scoreHint" @click="startScore"
            >发起评分</a-button
          >
          <a-button v-for="action in actions" :key="action.key" :disabled="!!action.issue" :title="action.issue" @click="changeRelation(action.key)">
            {{ action.label }}
          </a-button>
          <a-button v-if="canReview" :disabled="disabled" :title="hint" @click="review">评估任务</a-button>
          <a-button
            v-if="view('ruleId') && user.hasPermission('srm:rules:query')"
            :disabled="disabled || !list.single?.ruleId"
            :title="hint || (!list.single?.ruleId ? '未匹配规则' : '')"
            @click="ruleDetail"
            >查看规则</a-button
          >
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.SRM.SCORE"
            :refresh="reload"
            :show-fullscreen="!archiveId"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="评分档案加载失败，请刷新核对" />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :query="query"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        size="small"
        bordered
        @query-change="search"
      >
        <template #emptyText>
          <a-empty v-if="!loading" :description="emptyHint" />
        </template>
        <template #bodyCell="{ column, record, text }">
          <a
            v-if="column.dataIndex === 'archiveName' && text && view('relationId') && record.relationId"
            @click.stop="list.open(record)"
            @dblclick.stop
            >{{ text }}</a
          >
          <span v-else-if="column.dataIndex === 'primaryFlag'">{{ text == null ? '—' : text ? '主要分类' : '其他分类' }}</span>
          <a-tag v-else-if="column.dataIndex === 'cooperationState' && text" :color="state(text)?.color">{{ state(text)?.desc ?? '—' }}</a-tag>
          <span v-else-if="column.dataIndex === 'gradeSource'">{{ gradeSources[text] ?? text ?? '—' }}</span>
          <span v-else-if="['devScore', 'supplyScore', 'totalScore'].includes(column.dataIndex)">{{ displayDecimal(text) }}</span>
          <span v-else-if="['devManual', 'supplyManual'].includes(column.dataIndex)">{{
            progress(record, column.dataIndex === 'devManual' ? 'DEV' : 'SUPPLY')
          }}</span>
        </template>
        <template v-if="view('items') || view('devRemark') || view('supplyRemark')" #expandedRowRender="{ record }">
          <ScoreBreakdown :row="record" />
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <span v-if="list.single && !busy && user.hasPermission('srm:score:submit') && scoreHint" class="score-hint" role="status" :title="scoreHint">
          {{ scoreHint }}
        </span>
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
    <ScoreForm ref="form" :key="epoch" :navigation="list.navigation" :supply-blocked="supplyBlocked" @reload-list="changed" />
    <RelationForm v-if="actions.length" ref="relation" :key="'r' + epoch" :archive-type="archiveType" :supply-blocked="supplyBlocked" @reload-list="changed" />
    <RuleForm v-if="view('ruleId') && user.hasPermission('srm:rules:query')" ref="rules" :key="'v' + epoch" readonly />
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, defineAsyncComponent, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useEvaluationReferences } from '/@/components/business/srm/references';
  import type { Id } from '/@/types/id';
  import { scoreApi } from '/@/api/business/srm/score/score-api';
  import type { Center, Score, ScoreQuery } from '/@/api/business/srm/score/score-model';
  import { gradeSources, scoreGrades } from '/@/constants/business/srm/score/score-const';
  import { SRM_RELATION_STATE_ENUM as states } from '/@/constants/business/srm/relation/relation-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import ScoreForm from '/@/views/business/srm/score/form.vue';
  import { scoreHintFor } from '/@/views/business/srm/score/score-hint';
  import { canAct, relationEntryIssue } from '/@/views/business/srm/relation/change';
  import ScoreBreakdown from '/@/views/business/srm/score/components/score-breakdown.vue';
  const RelationForm = defineAsyncComponent(() => import('/@/views/business/srm/relation/form.vue'));
  const RuleForm = defineAsyncComponent(() => import('/@/views/business/srm/rules/form.vue'));
  const props = defineProps<{ archiveId?: Id; archiveType?: 'SUPPLIER' | 'FACTORY'; supplyBlocked?: boolean }>();
  const emit = defineEmits(['changed']);
  const user = useUserStore(),
    router = useRouter();
  const canQuery = computed(() => user.permissionsReady && user.hasPermission('srm:score:query'));
  const view = (k: string) => user.canViewField('srmScore', k) && (k !== 'ownerName' || user.canViewField('systemUser', 'realName'));
  const expanded = ref(false);
  const canFilterOwner = computed(() => view('ownerName') && user.hasPermission('system:user:query'));
  const canFilterCenter = computed(() => view('devManual') && view('supplyManual'));
  const hasMoreFilters = computed(() => view('primaryFlag') || canFilterOwner.value || canFilterCenter.value);
  const state = (v: string) => states[v as keyof typeof states];
  const query = reactive<ScoreQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const moreFilterCount = computed(() => [query.primaryFlag, query.ownerId, query.center].filter((v) => v != null && v !== '').length);
  const emptyHint = computed(() => {
    if (query.keyword || query.categoryName || query.effectiveGrade || query.cooperationState || moreFilterCount.value || query.headerFilters?.length)
      return '未找到符合条件的评分档案，请调整筛选条件或重置';
    return user.hasPermission('srm:relation:query')
      ? '暂无可查看的评分档案，请先在「供货组合与交接」核对供方和供货分类'
      : '暂无可查看的评分档案';
  });
  const rows = ref<Score[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0),
    epoch = ref(0),
    loading = ref(false),
    failed = ref(false);
  const form = shallowRef<InstanceType<typeof ScoreForm>>(),
    relation = shallowRef<InstanceType<typeof RelationForm>>(),
    rules = shallowRef<InstanceType<typeof RuleForm>>();
  const busy = computed(() => loading.value || !!form.value?.busy || !!relation.value?.saving || !!rules.value?.busy);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => undefined, () => [...columns.value, ...linkedColumns.value], () => false,
  );
  const linkedColumns = useEvaluationReferences<Score>({
    mode: 'score', rows: () => rows.value, type: () => props.archiveType,
    enabled: () => canQuery.value && !failed.value && !loading.value,
    field: (key) => {
      if (!view(key)) return false;
      if (key === 'archiveId' || key === 'archiveName') return referenceVisible('archiveName');
      if (key === 'applicationId') return referenceVisible('effectiveGrade', 'gradeSource');
      return referenceVisible('categoryName');
    },
  });
  async function requestClose() {
    if (rules.value?.open && !(await rules.value.requestClose())) return false;
    if (relation.value?.open && !(await relation.value.requestClose())) return false;
    return form.value?.requestClose() ?? true;
  }
  const list = useRecordList(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: requestClose,
    open: (r) => view('relationId') && r.relationId && form.value?.showModal(r.relationId),
  });
  const hint = computed(() =>
    !list.single ? '请选择一条评分档案' : busy.value ? '正在处理中' : !view('relationId') || !list.single.relationId ? '缺少供货组合查看权' : ''
  );
  const disabled = computed(() => !!hint.value);
  const available = computed(() => list.single?.allowedCenters?.filter((c) => !list.single?.pendingCenters?.includes(c)) ?? []);
  const scoreHint = computed(() => {
    if (props.supplyBlocked) return '当前供方暂不能发起评分';
    if (hint.value) return hint.value;
    if (!list.single) return '';
    const reason = scoreHintFor(list.single, view);
    if (reason || available.value.length) return reason;
    return '已有评分申请待审批，请在「评分申请与审批」查看';
  });
  async function startScore() {
    const row = list.single;
    if (!row || scoreHint.value || !user.hasPermission('srm:score:submit') || !(await requestClose())) return;
    if (list.single?.id !== row.id || scoreHint.value) return;
    list.locate(row.id);
    await form.value?.showModal(row.relationId, available.value.length === 1 ? available.value[0] : undefined);
  }
  const options = [
    { key: 'STATE', label: '变更合作状态' },
    { key: 'PRIMARY', label: '设为主要分类' },
    { key: 'TRANSFER', label: '变更维护人' },
  ] as const;
  type Shortcut = (typeof options)[number]['key'];
  const shortcutIssue = (key: Shortcut) =>
    props.supplyBlocked ? '当前供方暂不能变更组合' : hint.value || relationEntryIssue(user, key, view('primaryFlag') ? list.single?.primaryFlag : undefined);
  const actions = computed(() => props.supplyBlocked ? [] : options.filter((a) => canAct(user, a.key)).map((a) => ({ ...a, issue: shortcutIssue(a.key) })));
  async function changeRelation(key: Shortcut) {
    const target = list.single;
    if (!target || shortcutIssue(key) || !(await requestClose()) || list.single?.id !== target.id || shortcutIssue(key)) return;
    relation.value?.showModal({ id: target.relationId }, key);
  }
  async function ruleDetail() {
    const id = list.single?.ruleId;
    if (!id || disabled.value || !(await requestClose())) return;
    if (list.single?.ruleId === id && view('ruleId') && user.hasPermission('srm:rules:query')) rules.value?.showModal(id);
  }
  const canReview = computed(() => user.hasPermission('srm:review:query') && user.canViewField('srmReview', 'relationId'));
  async function review() {
    const relationId = list.single?.relationId;
    if (!relationId || disabled.value || !(await requestClose())) return;
    if (canReview.value && list.single?.relationId === relationId) await router.push({ path: '/business/srm/review/list', query: { relationId } });
  }
  function progress(row: Score, center: Center) {
    if (row.pendingCenters?.includes(center)) return '审批中';
    const manual = center === 'DEV' ? row.devManual : row.supplyManual;
    return manual == null ? '—' : manual ? '已人工评分' : '待首次评分';
  }
  const labels = {
    archiveName: '供方名称',
    categoryName: '供货分类路径',
    cooperationState: '合作状态',
    effectiveGrade: '生效等级',
    devScore: '开发分',
    supplyScore: '供应链分',
    totalScore: '综合分',
    primaryFlag: '供货属性',
    ownerName: '维护人',
    gradeSource: '等级来源',
    devManual: '开发进度',
    supplyManual: '供应链进度',
    effectiveTime: '生效时间',
    gradeReason: '定级依据',
  };
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => view(c.dataIndex));
  }
  let seq = 0;
  async function load() {
    if (!canQuery.value || (props.archiveId && !view('archiveId'))) return;
    const key = ++seq,
      session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await scoreApi.queryPage({ ...query, archiveId: props.archiveId });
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
  function changed() {
    emit('changed');
    void list.refreshAfterSave(load);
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
  function clear() {
    Object.assign(query, {
      pageNum: 1,
      keyword: undefined,
      categoryName: undefined,
      primaryFlag: undefined,
      ownerId: undefined,
      cooperationState: undefined,
      effectiveGrade: undefined,
      center: undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
  }
  async function reset() {
    if (await requestClose()) {
      clear();
      await search();
    }
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, canQuery.value, props.archiveId, props.archiveType],
    () => {
      ++epoch.value;
      ++seq;
      rows.value = [];
      total.value = 0;
      loading.value = false;
      expanded.value = false;
      clear();
      list.clear();
      setColumns(
        Object.entries(labels).map(([dataIndex, title]) => ({
          dataIndex,
          title,
          width: ['categoryName', 'archiveName', 'gradeReason', 'effectiveTime'].includes(dataIndex) ? 220 : 135,
          headerQuery: ['devScore', 'supplyScore', 'totalScore', 'effectiveGrade', 'gradeSource', 'effectiveTime'].includes(dataIndex)
            ? true
            : 'resize',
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
  .archive-scores {
    container-type: inline-size;
    min-width: 0;
  }
  .score-hint {
    flex: 1 1 0;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
