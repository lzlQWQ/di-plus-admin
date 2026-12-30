<template>
  <a-result v-if="!authorized" status="403" title="没有档案查询权限" />
  <div v-else class="profile-list">
    <a-tabs v-if="!embedded" :active-key="resource" @change="switchMode(type, $event === 'srmProfileChange')">
      <a-tab-pane key="srmProfile" tab="供方档案" />
      <a-tab-pane key="srmProfileChange" tab="准入与变更申请" />
    </a-tabs>
    <a-form class="query-form" :model="query" :disabled="loading" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="!archiveId" label="供方类型" class="query-form-item">
          <a-radio-group v-if="partner(1) && partner(2)" :value="type" button-style="solid" @change="switchMode($event.target.value, changes)">
            <a-radio-button :value="1">供应商</a-radio-button>
            <a-radio-button :value="2">加工厂</a-radio-button>
          </a-radio-group>
          <span v-else>{{ type === 1 ? '供应商' : '加工厂' }}</span>
        </a-form-item>
        <template v-if="!changes">
          <a-form-item v-if="['code', 'name', 'shortName'].every(sourceView)" label="供方" class="query-form-item">
            <a-input v-model:value.trim="query.keyword" allow-clear placeholder="编码 / 全称 / 简称" />
          </a-form-item>
          <a-form-item v-if="sourceView('creditCode')" label="信用代码" class="query-form-item">
            <a-input v-model:value.trim="query.creditCode" allow-clear placeholder="统一社会信用代码" />
          </a-form-item>
          <a-form-item v-if="view('invoiceAbility')" label="开票能力" class="query-form-item">
            <EnumSelect v-model:value="query.invoiceAbility" enum-name="SRM_PROFILE_ABILITY_ENUM" width="120px" placeholder="全部" />
          </a-form-item>
          <a-form-item v-if="sourceView('status')" label="启停状态" class="query-form-item">
            <EnumSelect v-model:value="query.status" enum-name="PARTNER_SUPPLIER_STATUS_ENUM" width="110px" placeholder="全部" />
          </a-form-item>
          <a-form-item v-if="view('admitted')" label="本地准入" class="query-form-item">
            <BooleanSelect v-model:value="query.admitted" true-label="已准入" false-label="未准入" :width="110" placeholder="全部" />
          </a-form-item>
        </template>
        <template v-else>
          <a-form-item
            v-if="canFilterArchive"
            label="已有档案"
            class="query-form-item"
            :extra="query.archiveId ? '未关联档案的准入申请不在筛选结果中' : undefined"
          >
            <ReferenceSelect
              :key="archiveKind"
              :kind="archiveKind"
              :value="query.archiveId"
              :disabled="loading"
              :placeholder="sourceView('code') ? '编码或名称' : '档案名称'"
              aria-label="按已有档案筛选申请"
              style="width: min(238px, 100%)"
              include-disabled
              archive-filter
              @pick="query.archiveId = $event?.id"
            />
          </a-form-item>
          <a-form-item v-if="view('status') && !pending" label="办理状态" class="query-form-item">
            <EnumSelect v-model:value="query.status" enum-name="SRM_PROFILE_STATUS_ENUM" width="125px" placeholder="全部" :disabled="query.mine" />
          </a-form-item>
          <a-form-item v-if="!pending" class="query-form-item">
            <a-checkbox v-model:checked="query.mine" @change="query.status = query.mine && view('status') ? 'PENDING' : undefined"
              >仅待我审批</a-checkbox
            >
          </a-form-item>
        </template>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading">查询</a-button>
            <a-button @click="reset">重置</a-button>
            <QuickFilter
              :key="resource"
              :module="resource"
              :value="query.extensionFilter"
              @apply="
                (v?: string) => {
                  query.extensionFilter = v;
                  search();
                }
              "
            />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canDetail" :disabled="loading || !list.single" title="选择一条查看详情" @click="list.open(list.single)">详情</a-button>
          <ProfileActions v-if="!embedded && !changes" :archive-type="type" :targets="list.targets" :disabled="loading" @reload-list="saved" />
          <a-button v-if="archiveId && canDetail" :disabled="loading" @click="form?.showModal(type, 'DETAIL', [archiveId])">供货资料</a-button>
          <CompanyTools
            v-if="!archiveId"
            ref="tools"
            :key="resource"
            :targets="list.targets"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :embedded="embedded"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :model-value="columns"
            :table-id="changes ? TABLE_ID_CONST.SRM.PROFILE_CHANGE : TABLE_ID_CONST.SRM.PROFILE"
            :show-fullscreen="!embedded"
            :refresh="refresh"
            @columns-state="referenceSettingsChanged"
            @update:model-value="updateColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="列表加载失败，请刷新重试" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :data-source="rows"
        :columns="personalListColumns"
        :loading="loading"
        :pagination="false"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        :query="query"
        @query-change="search"
      >
        <template #bodyCell="{ column, record }">
          <TextEllipsis v-if="['code', 'number'].includes(column.dataIndex)" :text="record[column.dataIndex] || '—'">
            <a v-if="canDetail && record[column.dataIndex]" @click.stop="list.open(record)">{{ record[column.dataIndex] }}</a>
            <template v-else>{{ record[column.dataIndex] || '—' }}</template>
          </TextEllipsis>
          <template v-else-if="enums[column.dataIndex]">
            <EnumTag :value="record[column.dataIndex]" :enum-name="enums[column.dataIndex]" />
            <div v-if="!changes && type === 1 && column.dataIndex === 'status' && sourceView('status') && record.externalMode">
              <EnumTag enum-name="PARTNER_SUPPLIER_EXTERNAL_MODE_ENUM" :value="record.externalMode" />
            </div>
            <div v-if="column.dataIndex === 'stage' && view('stage') && view('status') && record.status === 'PENDING' && supplySignProgress(record)">
              {{ supplySignProgress(record) }}
            </div>
          </template>
          <template v-else-if="column.dataIndex === 'admitted'">{{ record.admitted == null ? '—' : record.admitted ? '已准入' : '未准入' }}</template>
          <template v-else-if="column.dataIndex === 'exited'">{{ record.exited == null ? '—' : record.exited ? '已清退' : '未清退' }}</template>
          <template v-else-if="column.dataIndex === 'archiveName'">{{ record.proposed?.name || record.previous?.name || '—' }}</template>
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
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="page"
        />
      </div>
    </a-card>
    <ProfileForm ref="form" :key="archiveId" :archive-id="archiveId" :navigation="archiveId ? undefined : list.navigation" @reload-list="saved" />
  </div>
</template>

<script setup lang="ts">
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef, watch } from 'vue';
  import { profileApi } from '/@/api/business/srm/profile/profile-api';
  import { supplySignProgress, type Application, type Profile, type ArchiveType, type ProfileQuery } from '/@/api/business/srm/profile/profile-model';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { canReference, type PartnerKind } from '/@/components/business/partner/reference';
  import ReferenceSelect from '/@/components/business/partner/reference-select.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TextEllipsis from '/@/components/framework/text-ellipsis/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ProfileForm from '/@/views/business/srm/profile/form.vue';
  import { usePartyReferences } from '/@/components/business/srm/references';
  import ProfileActions from '/@/views/business/srm/profile/components/profile-actions.vue';

  const props = defineProps<{ pending?: boolean; archiveId?: Id; archiveType?: ArchiveType }>();
  const user = useUserStore();
  const partner = (kind: ArchiveType) => user.hasPermission(kind === 1 ? 'partner:supplier:query' : 'partner:factory:query');
  const embedded = computed(() => props.archiveId !== undefined || !!props.pending);
  const type = ref<ArchiveType>(props.archiveType ?? (partner(1) ? 1 : 2));
  const changes = ref(embedded.value);
  const resource = computed(() => (changes.value ? 'srmProfileChange' : 'srmProfile'));
  const authorized = computed(
    () =>
      (props.archiveId === undefined || !!props.archiveId) && user.permissionsReady && user.hasPermission('srm:profile:query')
      && user.canViewField('srmProfile', 'archiveType') && partner(type.value)
  );
  const canDetail = computed(() => user.hasPermission(type.value === 1 ? 'partner:supplier:detail' : 'partner:factory:detail'));
  const sourceView = (field: string) => user.canViewField(type.value === 1 ? 'partnerSupplier' : 'partnerFactory', field);
  const archiveKind = computed<PartnerKind>(() => (type.value === 1 ? 'supplier' : 'factory'));
  const canFilterArchive = computed(() => authorized.value && changes.value && !embedded.value && canReference(archiveKind.value));
  const view = (field: string) =>
    user.canViewField(resource.value, field) &&
    (field !== 'relationCount' || user.hasPermission('srm:relation:query')) &&
    (field !== 'supplyType' || type.value === 2 || sourceView('supplierType'));
  const enums = computed<Record<string, string>>(() => ({
    action: 'SRM_PROFILE_ACTION_ENUM',
    stage: 'SRM_PROFILE_STAGE_ENUM',
    status: changes.value ? 'SRM_PROFILE_STATUS_ENUM' : 'PARTNER_SUPPLIER_STATUS_ENUM',
    supplyType: 'SRM_PROFILE_SUPPLY_ENUM',
    invoiceAbility: 'SRM_PROFILE_ABILITY_ENUM',
  }));
  const allowed = computed(() => {
    const labels: Record<string, string> = changes.value
      ? {
          number: '申请单号',
          archiveName: '档案全称',
          action: '申请类型',
          status: '办理状态',
          stage: '流程节点',
          reason: '申请原因',
          createByName: '申请人',
          approverName: '审批人',
          createTime: '申请时间',
        }
      : {
          code: '档案编码',
          name: '全称',
          admitted: '本地准入',
          status: '启停状态',
          supplyType: '供货类型',
          shortName: '简称',
          creditCode: '信用代码',
          invoiceAbility: '开票能力',
          exited: '清退状态',
          relationCount: '供货组合数',
          updateTime: '更新时间',
        };
    const headers = changes.value
      ? ['action', 'status', 'stage', 'createTime']
      : ['code', 'name', 'shortName', 'status', 'supplyType', 'invoiceAbility'];
    return Object.entries(labels)
      .filter(([key]) =>
        key === 'archiveName'
          ? sourceView('name')
          : !changes.value && ['code', 'name', 'shortName', 'status', 'creditCode'].includes(key)
          ? sourceView(key)
          : view(key)
      )
      .map(([dataIndex, title]) => ({
        dataIndex,
        title,
        width: ['name', 'archiveName', 'creditCode', 'reason'].includes(dataIndex)
          ? 240
          : ['code', 'number'].includes(dataIndex)
          ? 200
          : dataIndex.endsWith('Time')
          ? 180
          : 135,
        headerQuery: headers.includes(dataIndex) ? true : ('resize' as const),
      }));
  });
  const columns = ref<TableColumn[]>([]);
  function updateColumns(next: TableColumn[]) {
    const authorized = new Map(allowed.value.map((col) => [col.dataIndex, col]));
    const selected = permittedColumns(next, (column) => authorized.has(column.dataIndex));
    // 保留个人隐藏列的授权原始定义，重新打开列设置时仍可恢复。
    for (const column of selected) Object.assign(column, { headerQuery: authorized.get(column.dataIndex)?.headerQuery });
    columns.value = selected;
  }
  const signature = computed(() => [type.value, resource.value, ...allowed.value.map((col) => col.dataIndex)].join('|'));
  const form = ref<InstanceType<typeof ProfileForm>>();
  const tools = ref<InstanceType<typeof CompanyTools>>();
  const query = ref<ProfileQuery>({ pageNum: 1, pageSize: PAGE_SIZE, archiveType: type.value });
  const rows = shallowRef<(Application | Profile)[]>([]);
  const total = ref(0);
  const failed = ref(false);
  const loading = ref(false);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => tools.value, () => [...(tools.value?.arranged ?? columns.value), ...archiveColumns.value], () => !props.archiveId,
  );
  const archiveColumns = usePartyReferences<Application | Profile>({
    rows: () => rows.value, id: (row) => row.archiveId, type: (row) => row.archiveType,
    refreshKey: () => rows.value,
    enabled: () => authorized.value && !failed.value && !loading.value && sourceView('name') &&
      referenceVisible(changes.value ? 'archiveName' : 'name'),
    profile: () => changes.value, current: true,
  });
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value,
    isOpen: () => !!form.value?.open,
    beforeLeave: async () => (form.value ? form.value.requestClose() : true),
    open: (row) => canDetail.value && form.value?.showModal(type.value, changes.value ? 'APPLICATION' : 'DETAIL', [row.id], row),
  });
  let sequence = 0;
  const saved = () => list.refreshAfterSave(refresh);
  async function refresh() {
    const seq = ++sequence;
    if (!authorized.value) return;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const params = { ...query.value, archiveType: type.value };
      if (!canFilterArchive.value) delete params.archiveId;
      const result = changes.value
        ? await profileApi.changes({ ...params, archiveId: props.archiveId ?? params.archiveId, mine: props.pending || query.value.mine || undefined })
        : await profileApi.queryPage(params);
      if (seq !== sequence || !isCurrentSession(session)) return;
      rows.value = result.data.list;
      total.value = result.data.total;
    } catch {
      if (seq === sequence && isCurrentSession(session)) {
        failed.value = true;
        rows.value = [];
        total.value = 0;
      }
    } finally {
      if (seq === sequence) loading.value = false;
    }
  }
  async function leave() {
    const session = captureSession();
    return (!form.value?.open || (await form.value.requestClose())) && isCurrentSession(session);
  }
  async function page(pageNum: number, pageSize: number) {
    if (!(await leave())) return;
    query.value.pageNum = pageNum;
    query.value.pageSize = pageSize;
    await refresh();
  }
  function search() {
    return page(1, query.value.pageSize);
  }
  async function reset() {
    if (!(await leave())) return;
    query.value = { archiveType: type.value, pageNum: 1, pageSize: query.value.pageSize };
    await refresh();
  }
  async function switchMode(nextType: ArchiveType, history: boolean) {
    if (!(await leave())) return;
    type.value = nextType;
    changes.value = history;
  }
  watch(
    () => [props.archiveId, props.archiveType, props.pending, user.permissionsReady, user.permissionVersion, user.fieldPermissionMap],
    () => {
      type.value = props.archiveType ?? (partner(type.value) ? type.value : partner(1) ? 1 : 2);
      changes.value = embedded.value || changes.value;
    }
  );
  watch(
    () => [
      signature.value, authorized.value, canFilterArchive.value, props.archiveId, props.pending,
      user.loginStamp, user.permissionVersion, user.fieldPermissionMap,
    ],
    () => {
      sequence++;
      rows.value = [];
      total.value = 0;
      loading.value = false;
      list.clear();
      columns.value = allowed.value;
      query.value = { archiveType: type.value, pageNum: 1, pageSize: query.value.pageSize };
      void refresh();
    },
    { immediate: true }
  );
  defineExpose({ requestClose: leave });
</script>
