<template>
  <div v-if="canQuery" class="product-catalog material-catalog relations">
    <div :class="{ 'relation-heading': archiveId }">
      <a-tabs v-if="!mine && !scanFailed && mayQueryChanges" :active-key="tab" @change="switchTab">
        <a-tab-pane key="srmRelation" tab="供货组合" />
        <a-tab-pane key="srmRelationChange" tab="变更与审批" />
      </a-tabs>
      <a-alert v-if="summaryFailed" type="error" message="分类汇总加载失败，请刷新核对" />
      <div v-else-if="!changes && overview.length" class="overview">
        <div v-for="group in overview" :key="group.title">
          <strong>{{ group.title }}（{{ group.paths.length }}）</strong>
          <template v-if="group.paths.length">
            <span v-for="(item, index) in group.paths.slice(0, expanded ? undefined : 3)" :key="item.id">
              {{ index ? '、' : '' }}{{ item.categoryPath || '—' }}
              <span v-if="summaryText(item.categoryId)" class="summary-reference">{{ summaryText(item.categoryId) }}</span>
            </span>
          </template>
          <span v-else>—</span>
        </div>
        <a-button v-if="canExpand" type="link" @click="expanded = !expanded">{{ expanded ? '收起' : '展开全部' }}</a-button>
      </div>
    </div>
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <template v-if="!changes">
          <a-form-item v-if="!archiveId && view('archiveId') && canReference(user, archiveType, true)" class="query-form-item" label="供方">
            <a-input v-model:value.trim="query.keyword" :maxlength="120" allow-clear placeholder="编码或名称" />
          </a-form-item>
          <a-form-item v-if="view('categoryId') && canQueryDirectory(user)" class="query-form-item" label="供货分类">
            <CategorySelect
              v-model:value="query.categoryId"
              width="230px"
              :main-name="archiveType === 'FACTORY' ? '加工厂' : archiveType === 'SUPPLIER' ? '原料厂' : undefined"
              include-disabled
            />
          </a-form-item>
          <a-form-item v-if="view('cooperationState')" class="query-form-item" label="合作状态">
            <EnumSelect v-model:value="query.cooperationState" enum-name="SRM_RELATION_STATE_ENUM" width="140px" placeholder="全部" />
          </a-form-item>
        </template>
        <template v-else>
          <a-form-item v-for="kind in archiveKinds" :key="kind" class="query-form-item" :label="kind === 'supplier' ? '供应商' : '加工厂'">
            <ReferenceSelect
              :kind="kind"
              :value="archive?.kind === kind ? archive.id : undefined"
              :disabled="busy"
              :placeholder="archivePlaceholder(kind)"
              :aria-label="kind === 'supplier' ? '按供应商筛选变更' : '按加工厂筛选变更'"
              style="width: min(208px, 100%)"
              include-disabled
              archive-filter
              @pick="pickArchive(kind, $event?.id)"
            />
          </a-form-item>
          <a-form-item v-if="!transfers && view('action')" class="query-form-item" label="变更类型">
            <EnumSelect v-model:value="query.action" enum-name="SRM_RELATION_ACTION_ENUM" width="165px" placeholder="全部" />
          </a-form-item>
          <a-form-item v-if="!mine && view('status')" class="query-form-item" label="审批状态">
            <EnumSelect v-model:value="query.status" enum-name="SRM_RELATION_STATUS_ENUM" width="130px" placeholder="全部" :disabled="query.mine" />
          </a-form-item>
          <a-form-item v-if="!mine" class="query-form-item"><a-checkbox :checked="query.mine" @update:checked="setMine">待我处理</a-checkbox></a-form-item>
          <a-form-item v-if="query.relationId" class="query-form-item">
            <a-tag
              closable
              @close="
                query.relationId = undefined;
                search();
              "
              >仅当前组合</a-tag
            >
          </a-form-item>
        </template>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit">查询</a-button>
            <a-button @click="reset">重置</a-button>
            <a-button v-if="!changes && hasMoreFilters" type="link" :aria-expanded="moreFilters" @click="moreFilters = !moreFilters">
              {{ moreFilters ? '收起筛选' : '更多筛选' }}{{ !moreFilters && filterCount ? '（' + filterCount + '）' : '' }}
            </a-button>
          </a-space>
        </a-form-item>
        <a-form-item class="query-form-item">
          <QuickFilter :key="tab" :module="tab" :value="query.extensionFilter" @apply="applyFilter" />
        </a-form-item>
      </a-row>
      <a-row v-if="!changes && moreFilters" class="query-form-row">
        <a-form-item v-if="view('primaryFlag')" class="query-form-item" label="分类属性">
          <BooleanSelect v-model:value="query.primaryFlag" true-label="主要分类" false-label="其他分类" :width="120" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="view('enabled')" class="query-form-item" label="关联状态">
          <BooleanSelect v-model:value="query.enabled" true-label="有效" false-label="已解除" :width="110" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="view('ownerId') && canSelectUser(user)" class="query-form-item" label="维护人">
          <CommonSelect v-model:value="query.ownerId" type="user" width="160px" placeholder="全部人员" />
        </a-form-item>
        <a-form-item v-if="view('effectiveGrade')" class="query-form-item" label="等级">
          <EnumSelect v-model:value="query.effectiveGrade" enum-name="SRM_SCORE_GRADE_ENUM" width="100px" placeholder="全部" />
        </a-form-item>
        <a-form-item
          v-if="canFilterCenter"
          class="query-form-item"
          label="待评中心"
        >
          <EnumSelect v-model:value="query.center" enum-name="SRM_REVIEW_CENTER_ENUM" width="150px" placeholder="全部" />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <p v-if="!mine && !archiveId && !scanFailed" class="context-note">
        <template v-if="changes">
          <template v-if="archiveKinds.length > 1">供应商和加工厂限选一家，改选后替换当前档案。</template>
          选择申请查看变更前后内容。勾选「待我处理」后查询，可集中办理审批和交接。
        </template>
        <template v-else>每行代表一家供方的一个供货分类。选中一行后，可单独办理该分类的变更或交接。</template>
      </p>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button
            :type="changes ? 'primary' : 'default'"
            :disabled="busy || !list.single"
            :title="list.single ? '' : '请选择一条记录'"
            @click="list.single && list.open(list.single)"
          >
            {{ changes ? '详情与处理' : '详情' }}
          </a-button>
          <IncidentRetry
            v-if="scanFailed"
            kind="scan"
            :row="list.single"
            :disabled="busy || !!form?.open"
            @busy="retrying = $event"
            @reload-list="refresh"
          />
          <template v-else-if="!changes">
            <a-button
              v-for="item in actions"
              :key="item.value"
              :danger="item.value === 'REMOVE'"
              :type="item.value === 'ADD' ? 'primary' : 'default'"
              :title="item.issue"
              :disabled="busy || !!item.issue"
              @click="start(item.value)"
              >{{ item.desc }}</a-button
            >
            <a-button
              v-if="mayQueryChanges && user.canViewField('srmRelationChange', 'relationId')"
              :disabled="busy || !list.single"
              :title="list.single ? '' : '请先选择一条组合'"
              @click="switchTab('srmRelationChange', list.single?.id)"
              >变更记录</a-button
            >
          </template>
          <CompanyTools :key="tab" ref="tools" :module="tab" :targets="list.targets" :columns="columns" :rows="rows" inline-values />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :table-id="changes ? TABLE_ID_CONST.SRM.RELATION_CHANGE : TABLE_ID_CONST.SRM.RELATION"
            :show-fullscreen="!archiveId && !mine"
            :model-value="columns"
            :refresh="refresh"
            @columns-state="referenceSettingsChanged"
            @update:model-value="changeColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="记录加载失败，请刷新重试" />
      <RecordTable
        v-else
        :key="tab"
        v-bind="list.table"
        :columns="personalListColumns"
        :data-source="rows"
        :loading="loading"
        size="small"
        row-key="id"
        :pagination="false"
        bordered
        :scroll="{ x: 'max-content' }"
        :query="query"
        @query-change="search"
      >
        <template #bodyCell="{ column, record, text }">
          <a v-if="(column.dataIndex === 'number' || column.dataIndex === 'archiveName') && text" href="#" @click.prevent.stop="list.open(record)">
            {{ text }}
          </a>
          <EnumTag
            v-else-if="['cooperationState', 'targetState', 'previousState'].includes(column.dataIndex)"
            enum-name="SRM_RELATION_STATE_ENUM"
            :value="record[column.dataIndex]"
          />
          <EnumTag v-else-if="column.dataIndex === 'action'" enum-name="SRM_RELATION_ACTION_ENUM" :value="record.action" />
          <EnumTag v-else-if="column.dataIndex === 'status'" enum-name="SRM_RELATION_STATUS_ENUM" :value="record.status" />
          <template v-else-if="column.dataIndex === 'primaryFlag'">{{
            record.primaryFlag == null ? '—' : record.primaryFlag ? '主要分类' : '其他分类'
          }}</template>
          <template v-else-if="column.dataIndex === 'enabled'">
            <a-tag v-if="record.enabled != null" :color="record.enabled ? 'success' : 'default'">{{ record.enabled ? '有效' : '已解除' }}</a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex?.endsWith('Time')">{{ text?.replace('T', ' ') || '—' }}</template>
        </template>
        <template #emptyText>{{ emptyText }}</template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="changePage"
        />
      </div>
    </a-card>
    <RelationForm :key="context" ref="form" :navigation="list.navigation" :archive-type="archiveType" :allow-actions="!scanFailed && !supplyBlocked"
      :supply-blocked="supplyBlocked" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="请检查供货组合及往来单位查询和字段权限" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import { relationApi } from '/@/api/business/srm/relation/relation-api';
  import { incidentApi } from '/@/api/business/srm/incident/incident-api';
  import { canReadIncident } from '/@/api/business/srm/incident/incident-model';
  import IncidentRetry from '/@/views/business/srm/incident/components/retry.vue';
  import type { RelationQuery, ChangeQuery, RelationVO, RelationChangeVO, RelationAction } from '/@/api/business/srm/relation/relation-model';
  import { useRelationReferences } from './references';
  import { useIdReferences } from '/@/components/business/srm/references';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { canReference as canSelectArchive, type PartnerKind } from '/@/components/business/partner/reference';
  import ReferenceSelect from '/@/components/business/partner/reference-select.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import CategorySelect from '/@/views/business/srm/directory/components/category-select.vue';
  import RelationForm from '/@/views/business/srm/relation/form.vue';
  import {
    actionIssue,
    relationActions,
    canQueryDirectory,
    canSelectUser,
    canReference,
    canSeeGrade,
    canSeePath,
  } from '/@/views/business/srm/relation/change';
  import '/@/components/business/product/catalog.less';

  const props = defineProps<{ archiveId?: Id; archiveType?: 'SUPPLIER' | 'FACTORY'; mine?: boolean; transfers?: boolean; scanFailed?: boolean;
    supplyBlocked?: boolean; externalManaged?: boolean }>();
  const emit = defineEmits<{ changed: [] }>();
  const user = useUserStore();
  const mayQueryChanges = computed(() => !props.archiveId || user.canViewField('srmRelationChange', 'archiveId'));
  const canQuery = computed(
    () =>
      user.permissionsReady &&
      user.hasPermission('srm:relation:query') &&
      (!props.scanFailed || canReadIncident('scan')) &&
      canReference(user, props.archiveType) &&
      (!props.archiveId || user.canViewField('srmRelation', 'archiveId')) &&
      (!props.transfers || user.canViewField('srmRelationChange', 'action'))
  );
  const context = computed(() =>
    [user.loginStamp, user.permissionVersion, canQuery.value, props.archiveId, props.archiveType, props.mine, props.transfers, props.scanFailed].join('/')
  );
  type Tab = 'srmRelation' | 'srmRelationChange';
  const tab = ref<Tab>('srmRelation');
  const changes = computed(() => tab.value === 'srmRelationChange');
  const view = (key: string) =>
    user.canViewField(tab.value, key) &&
    (!['categoryId', 'categoryIds', 'replacementId'].includes(key) || canSeePath(user)) &&
    (key !== 'effectiveGrade' || canSeeGrade(user));
  const query = ref<RelationQuery & ChangeQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const moreFilters = ref(false);
  const canFilterCenter = computed(() => user.hasPermission('srm:review:query') && user.canViewField('srmReview', 'center'));
  const hasMoreFilters = computed(
    () => ['primaryFlag', 'enabled', 'effectiveGrade'].some(view) || (view('ownerId') && canSelectUser(user)) || canFilterCenter.value
  );
  const filterCount = computed(() => {
    const { primaryFlag, enabled, ownerId, effectiveGrade, center } = query.value;
    return [primaryFlag, enabled, ownerId, effectiveGrade, center].filter((item) => item != null && item !== '').length;
  });
  function setMine(checked: boolean) {
    query.value.mine = checked;
    query.value.status = checked && view('status') ? 'PENDING' : undefined;
    if (checked && query.value.headerFilters?.length) {
      query.value.headerFilters = query.value.headerFilters.filter((item) => item.field !== 'status');
    }
  }
  const rows = shallowRef<Array<RelationVO | RelationChangeVO>>([]);
  const total = ref(0);
  const failed = ref(false);
  const loading = ref(false);
  const form = shallowRef<InstanceType<typeof RelationForm>>();
  const tools = shallowRef<InstanceType<typeof CompanyTools>>();
  const retrying = ref(false);
  const busy = computed(() => loading.value || retrying.value || !!form.value?.saving);
  // 申请查询只有一个档案主键。类型只用于选择候选，不能把组合主键或名称当成档案主键。
  const archive = shallowRef<{ kind: PartnerKind; id: Id }>();
  const archiveKinds = computed<PartnerKind[]>(() => {
    if (!canQuery.value || !changes.value || props.archiveId !== undefined || props.mine || props.transfers || props.scanFailed) return [];
    if (query.value.relationId || !view('archiveId')) return [];
    return (['supplier', 'factory'] as const).filter(canSelectArchive);
  });
  function archivePlaceholder(kind: PartnerKind) {
    if (archive.value && archive.value.kind !== kind) return '改选后替换当前档案';
    return kind === 'factory' || user.canViewField('partnerSupplier', 'code') ? '编码或名称' : '档案名称';
  }
  function pickArchive(kind: PartnerKind, id?: Id) {
    if (busy.value || !archiveKinds.value.includes(kind) || (!id && archive.value?.kind !== kind)) return;
    archive.value = id ? { kind, id } : undefined;
  }
  const list = useRecordList(() => rows.value, {
    disabled: () => busy.value,
    open: (row) => {
      const show = () => form.value?.showModal(row, changes.value ? 'CHANGE' : 'DETAIL');
      return tools.value ? tools.value.detail(row.id, show) : show();
    },
    isOpen: () => !!form.value?.open,
    beforeLeave: () => form.value?.requestClose() ?? true,
  });
  const actions = computed(() => props.supplyBlocked ? [] : relationActions(user, list.single));
  const emptyText = computed(() => {
    if (loading.value) return '正在查询';
    if (props.scanFailed) return '暂无评估补扫异常';
    if (props.transfers) return '暂无待接手的供货组合';
    if (changes.value) return props.mine || query.value.mine ? '暂无待我处理的申请' : '没有符合条件的变更申请';
    if (props.supplyBlocked) return '暂无可查看的供货组合';
    if (props.externalManaged) {
      return user.hasPermission('srm:profile:query') && user.hasPermission('srm:profile:admit') && user.hasPermission('partner:supplier:detail')
        ? '没有符合条件的组合。尚未准入时，可在「供方准入与变更」选择「关联准入」，填写供货分类和维护人。'
        : '没有符合条件的供货组合';
    }
    return user.hasPermission('srm:profile:query')
      ? '没有符合条件的组合。新供方请先在「供方准入与变更」完成准入。'
      : '没有符合条件的供货组合';
  });
  function start(action: RelationAction) {
    if (!props.supplyBlocked && !busy.value && list.single && !actionIssue(user, action, list.single)) void form.value?.showModal(list.single, action);
  }

  const relationColumns = [
    ['archiveName', '供方', 'archiveId'],
    ['categoryPath', '供货分类', 'categoryId'],
    ['cooperationState', '合作状态'],
    ['effectiveGrade', '生效等级'],
    ['primaryFlag', '分类属性'],
    ['ownerName', '维护人', 'ownerId'],
    ['enabled', '关联状态'],
    ['archiveCode', '供方编码', 'archiveId'],
    ['formalRound', '正式合作次数'],
    ['formalTime', '本次正式合作起始'],
    ['stateTime', '状态生效时间'],
    ['removedTime', '解除时间'],
  ];
  const changeColumnsSpec = [
    ['number', '申请单号'],
    ['archiveName', '供方', 'archiveId'],
    ['categoryPath', '申请分类', 'categoryIds'],
    ['action', '变更类型'],
    ['status', '审批状态'],
    ['previousState', '原状态'],
    ['targetState', '目标状态'],
    ['previousOwnerName', '原维护人', 'previousOwnerId'],
    ['targetOwnerName', '接手人', 'targetOwnerId'],
    ['replacementPath', '替代主要分类', 'replacementId'],
    ['reason', '申请原因'],
    ['approverName', '审批人', 'approverId'],
    ['opinion', '审批意见'],
  ];
  const authorized = computed(() => {
    const supported = changes.value
      ? ['action', 'status', 'reason', 'createTime', 'updateTime']
      : ['primaryFlag', 'cooperationState', 'enabled', 'formalTime', 'stateTime', 'removedTime', 'createTime', 'updateTime'];
    return [
      ...(changes.value ? changeColumnsSpec : relationColumns),
      ['createByName', '创建人', 'createBy'],
      ['createTime', '创建时间'],
      ['updateByName', '更新人', 'updateBy'],
      ['updateTime', '更新时间'],
    ]
      .filter(
        ([field, , key]) =>
          view(key || field) &&
          (field !== 'archiveCode' || canReference(user, props.archiveType, true)) &&
          (!['ownerId', 'previousOwnerId', 'targetOwnerId', 'approverId'].includes(key) || user.canViewField('systemUser', 'realName'))
      )
      .map(([dataIndex, title]) => ({
        title,
        dataIndex,
        headerQuery: supported.includes(dataIndex) ? undefined : 'resize',
        width: ['categoryPath', 'archiveName', 'reason', 'replacementPath'].includes(dataIndex)
          ? 235
          : dataIndex.endsWith('Time') || dataIndex === 'number' || dataIndex === 'archiveCode'
          ? 195
          : 126,
      }));
  });
  const signature = computed(() => context.value + tab.value + authorized.value.map((c) => c.dataIndex).join('|'));
  const columns = shallowRef<TableColumn[]>([]);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => tools.value, () => [...(tools.value?.arranged ?? columns.value), ...linkedColumns.value],
  );
  const linkedColumns = useRelationReferences({
    rows: () => rows.value, changes: () => changes.value, type: () => props.archiveType, view: 'list',
    refreshKey: () => rows.value,
    enabled: () => canQuery.value && !failed.value && !loading.value && (!changes.value || mayQueryChanges.value),
    field: (key) => {
      const column = key === 'archiveId' ? 'archiveName' : key === 'replacementId' ? 'replacementPath' : 'categoryPath';
      return view(key) && referenceVisible(column);
    },
  });
  watch(
    authorized,
    (current) => {
      columns.value = current;
    },
    { immediate: true }
  );
  function changeColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => authorized.value.some((c) => c.dataIndex === col.dataIndex));
  }

  const summary = shallowRef<RelationVO[]>([]);
  const summaryFailed = ref(false);
  const expanded = ref(false);
  const overview = computed(() => {
    if (!props.archiveId || changes.value || !['enabled', 'primaryFlag', 'categoryId'].every(view)) return [];
    return [true, false].map((flag) => ({
      title: flag ? '主要分类' : '其他分类',
      paths: summary.value.filter((item) => item.enabled && item.primaryFlag === flag),
    }));
  });
  const canExpand = computed(() => overview.value.some((group) => group.paths.length > 3));
  const summaryText = useIdReferences({
    source: 'srmDirectory', slot: 'summary', label: '供货分类',
    enabled: () => canQuery.value && !summaryFailed.value && !loading.value && !!overview.value.length,
    ids: () => overview.value.flatMap((group) => group.paths.slice(0, expanded.value ? undefined : 3)
      .flatMap((row) => row.categoryId ? [row.categoryId] : [])),
  });
  let sequence = 0;
  async function refresh(retain = false) {
    if (!canQuery.value || (props.archiveType && !props.archiveId) || (changes.value && !mayQueryChanges.value)) return;
    const session = captureSession();
    const ticket = ++sequence;
    const valid = () => ticket === sequence && isCurrentSession(session) && canQuery.value;
    loading.value = true;
    failed.value = summaryFailed.value = false;
    if (!retain) list.clear();
    const selected = archive.value;
    const archiveId = props.archiveId ?? (selected && archiveKinds.value.includes(selected.kind) ? selected.id : undefined);
    const input = { ...query.value, archiveId };
    if (!input.effectiveGrade) delete input.effectiveGrade;
    if (props.mine) input.mine = true;
    if (props.transfers) input.action = 'TRANSFER';
    if (props.archiveId && overview.value.length) {
      void relationApi
        .archive(props.archiveId)
        .then(({ data }) => {
          if (valid()) summary.value = data;
        })
        .catch((error) => {
          if (valid()) {
            summaryFailed.value = true;
            errorReporter.captureError(error);
          }
        });
    }
    try {
      const { data } = props.scanFailed ? await incidentApi.scans(input) : changes.value ? await relationApi.changes(input) : await relationApi.queryPage(input);
      if (!valid()) return;
      rows.value = data.list;
      total.value = data.total;
    } catch (error) {
      if (!valid() || isStaleSessionError(error)) return;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  const search = () => {
    query.value.pageNum = 1;
    void refresh();
  };
  function applyFilter(value?: string) {
    query.value.extensionFilter = value;
    search();
  }
  function reset() {
    archive.value = undefined;
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    void refresh();
  }
  function changePage(pageNum: number, pageSize: number) {
    query.value.pageNum = query.value.pageSize === pageSize ? pageNum : 1;
    query.value.pageSize = pageSize;
    void refresh();
  }
  let previousQuery: RelationQuery | undefined;
  async function switchTab(next: string | number, relationId?: Id) {
    if (next === tab.value || (next !== 'srmRelation' && next !== 'srmRelationChange') || busy.value) return;
    const session = captureSession();
    if (form.value && !(await form.value.requestClose())) return;
    if (!isCurrentSession(session)) return;
    if (!changes.value) previousQuery = query.value;
    archive.value = undefined;
    tab.value = next;
    list.locate(undefined);
    rows.value = [];
    total.value = 0;
    query.value = next === 'srmRelation' && previousQuery ? previousQuery : { pageNum: 1, pageSize: query.value.pageSize, relationId };
    void refresh();
  }
  function saved() {
    emit('changed');
    void list.refreshAfterSave(() => refresh(true));
  }
  watch(
    context,
    () => {
      ++sequence;
      rows.value = [];
      total.value = 0;
      summary.value = [];
      previousQuery = undefined;
      archive.value = undefined;
      moreFilters.value = false;
      expanded.value = false;
      loading.value = false;
      list.locate(undefined);
      tab.value = props.mine || props.transfers ? 'srmRelationChange' : 'srmRelation';
      query.value = { pageNum: 1, pageSize: PAGE_SIZE };
      void refresh();
    },
    { immediate: true }
  );
  watch(archiveKinds, (kinds) => {
    if (!archive.value || kinds.includes(archive.value.kind)) return;
    archive.value = undefined;
    rows.value = [];
    total.value = 0;
    search();
  });
  watch(
    () => PAGE_SIZE_OPTIONS.join(),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(query.value.pageSize))) changePage(1, PAGE_SIZE);
    }
  );
  onBeforeUnmount(() => {
    ++sequence;
  });
  defineExpose({ requestClose: async () => retrying.value ? false : form.value?.requestClose() ?? true });
</script>

<style scoped lang="less">
  .relations {
    min-width: 0;
  }
  .relation-heading:not(:empty) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 24px;
    margin-bottom: 8px;
    :deep(.ant-tabs-nav), .overview {
      margin-bottom: 0;
    }
  }
  @media (max-width: 480px) {
    .relations .table-operate-block :deep(.ant-btn) {
      padding-inline: 8px;
    }
  }
  .context-note {
    margin: 0 0 12px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  @media screen and (max-width: 767px) {
    .context-note {
      display: none;
    }
  }
  .summary-reference {
    color: var(--di-secondary);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .overview {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 20px;
    margin-bottom: 12px;
    overflow-wrap: anywhere;
    strong {
      color: var(--di-secondary);
    }
  }
</style>
