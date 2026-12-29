<template>
  <div v-if="can('query')" class="srm-rules">
    <a-form class="query-form" :model="query" :disabled="locked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name')" label="规则名称" class="query-form-item">
          <a-input v-model:value.trim="query.name" allow-clear :maxlength="100" placeholder="输入规则名称" style="width: 184px" />
        </a-form-item>
        <a-form-item v-if="view('scope')" label="适用范围" class="query-form-item">
          <EnumSelect v-model:value="query.scope" enum-name="SRM_RULE_SCOPE_ENUM" width="184px" placeholder="全部范围" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit"
              ><template #icon><SearchOutlined /></template>查询</a-button
            >
            <a-button @click="reset"
              ><template #icon><ReloadOutlined /></template>重置</a-button
            >
            <QuickFilter module="srmRules" :value="query.extensionFilter" :base="base" @apply="applyFilter" @apply-defaults="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('create')" type="primary" :disabled="locked" @click="create(false)"
            ><template #icon><PlusOutlined /></template>新建</a-button
          >
          <a-button :disabled="locked || !list.single" :title="singleHint" @click="detail">详情</a-button>
          <a-button v-if="can('create')" :disabled="locked || !list.single" :title="singleHint" @click="create(true)">复制新版本</a-button>
          <a-button v-if="can('trial') && canReason" :disabled="locked || !list.single" :title="singleHint" @click="trial">试算</a-button>
          <a-button v-if="hasSettings" :disabled="locked" @click="showSettings(false)">组织与周期</a-button>
          <a-button v-if="hasSwitches" :disabled="locked" @click="showSettings(true)">业务开关</a-button>
          <CompanyTools ref="tools" module="srmRules" :columns="columns" :rows="rows" :targets="list.targets" inline-values @changed="refresh" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.SRM.RULES"
            :refresh="refresh"
            @update:model-value="updateColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="规则加载失败，请刷新重试" />
      <RecordTable
        v-else
        row-key="id"
        v-bind="list.table"
        :columns="tools?.arranged ?? columns"
        :data-source="rows"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        :loading="loading"
        :pagination="false"
        :query="query"
        @query-change="search"
      >
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'scope'">{{ scopeDesc(text) }}</template>
          <template v-else-if="column.dataIndex === 'status'">
            <a-tag v-if="text" :color="text === 'ACTIVE' ? 'success' : text === 'DRAFT' ? 'processing' : 'default'">{{ statusDesc(text) }}</a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="['devWeight', 'supplyWeight', 'minCoverage'].includes(column.dataIndex)">{{
            text == null ? '—' : displayDecimal(text) + '%'
          }}</template>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="pageChange"
        />
      </div>
    </a-card>
    <RuleForm ref="form" :navigation="list.navigation" @reload-list="reload" />
    <CompanySettings ref="settings" />
  </div>
  <a-result v-else status="403" title="没有评分规则查询权限" />
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { rulesApi } from '/@/api/business/srm/rules/rules-api';
  import { settingLabels, switchLabels, canViewSetting, type RuleQuery, type RuleVO } from '/@/api/business/srm/rules/rules-model';
  import { SRM_RULE_SCOPE_ENUM, SRM_RULE_STATUS_ENUM } from '/@/constants/business/srm/rules/rules-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import RuleForm from './form.vue';
  import CompanySettings from './components/company-settings.vue';

  const CompanyTools = defineAsyncComponent(() => import('/@/components/business/design/company-tools.vue'));
  const tools = shallowRef<InstanceType<typeof CompanyTools>>();
  const form = shallowRef<InstanceType<typeof RuleForm>>();
  const settings = shallowRef<InstanceType<typeof CompanySettings>>();
  const user = useUserStore();
  const can = (action: string) => user.permissionsReady && user.hasPermission('srm:rules:' + action);
  const view = (key: string) => user.canViewField('srmRules', key);
  const scopeDesc = (value: unknown) => Object.values(SRM_RULE_SCOPE_ENUM).find((item) => item.value === value)?.desc ?? '—';
  const statusDesc = (value: unknown) => Object.values(SRM_RULE_STATUS_ENUM).find((item) => item.value === value)?.desc ?? '—';
  const canReason = computed(() => user.canEditField('srmRules', 'reason'));
  const hasSettings = computed(() => Object.keys(settingLabels).some((key) => canViewSetting(user, key)));
  const hasSwitches = computed(() => Object.keys(switchLabels).some(view));
  const query = reactive<RuleQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const base = computed(() => ({ name: view('name') ? query.name ?? '' : '', scope: view('scope') ? query.scope ?? '' : '' }));
  const rows = shallowRef<RuleVO[]>([]);
  const total = ref(0);
  const failed = ref(false);
  const loading = ref(false);
  const locked = computed(() => loading.value || !!form.value?.busy || !!settings.value?.open || !can('query'));
  const list = useRecordList<RuleVO>(() => rows.value, {
    open: (row) => form.value?.showModal(row.id),
    isOpen: () => !!form.value?.open,
    beforeLeave: () => form.value?.requestClose() ?? true,
    disabled: () => locked.value,
  });
  const singleHint = computed(() => (list.single ? undefined : '请选中一条规则版本'));
  const all: TableColumn[] = [
    { title: '规则名称', dataIndex: 'name', width: 216 },
    { title: '版本号', dataIndex: 'versionNo', width: 108 },
    { title: '适用范围', dataIndex: 'scope', width: 178 },
    { title: '版本状态', dataIndex: 'status', width: 126 },
    { title: '生效日期', dataIndex: 'effectiveDate', width: 140 },
    { title: '开发权重', dataIndex: 'devWeight', width: 124 },
    { title: '供应链权重', dataIndex: 'supplyWeight', width: 140 },
    { title: '供应链最低覆盖率', dataIndex: 'minCoverage', width: 176 },
    { title: '发布时间', dataIndex: 'publishedTime', width: 180 },
    { title: '创建时间', dataIndex: 'createTime', width: 180 },
  ];
  const allowed = computed(() => all.filter((c) => view(c.dataIndex)));
  const signature = computed(() => (can('query') ? allowed.value.map((c) => c.dataIndex).join(',') : 'denied'));
  const columns = ref<TableColumn[]>([]);
  function updateColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => allowed.value.some((c) => c.dataIndex === col.dataIndex));
  }
  let sequence = 0;
  onBeforeUnmount(() => {
    sequence++;
  });
  watch(
    signature,
    () => {
      columns.value = allowed.value.map((c) => ({ ...c }));
      rows.value = [];
      list.clear();
      total.value = 0;
      sequence++;
      if (can('query')) void reset();
    },
    { immediate: true }
  );

  function detail() {
    const row = list.single;
    if (!row || locked.value) return;
    if (tools.value) tools.value.detail(row.id, () => list.open(row));
    else void list.open(row);
  }
  async function showSettings(switches: boolean) {
    if (locked.value || !(await form.value?.requestClose())) return;
    await settings.value?.showModal(switches);
  }
  async function create(copy: boolean) {
    const id = copy ? list.single?.id : undefined;
    if (locked.value || !can('create') || (copy && !id)) return;
    await form.value?.showModal(id, 'create');
  }
  async function trial() {
    const row = list.single;
    if (!row || locked.value || !can('trial') || !canReason.value) return;
    if (await form.value?.showModal(row.id, 'trial')) list.locate(row.id);
  }
  async function reload() {
    if (!can('query')) return;
    const session = captureSession();
    const ticket = ++sequence;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await rulesApi.page({ ...query, name: view('name') ? query.name : undefined, scope: view('scope') ? query.scope : undefined });
      if (ticket !== sequence || !isCurrentSession(session) || !can('query')) return;
      rows.value = data.list;
      total.value = data.total;
    } catch (error) {
      if (ticket !== sequence || !isCurrentSession(session)) return;
      rows.value = [];
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  async function pageChange(pageNum: number, pageSize: number) {
    if (locked.value || !((await form.value?.requestClose()) ?? true)) return;
    query.pageNum = pageSize === query.pageSize ? pageNum : 1;
    query.pageSize = pageSize;
    await reload();
  }
  function search() {
    return pageChange(1, query.pageSize);
  }
  function refresh() {
    return pageChange(query.pageNum, query.pageSize);
  }
  function applyFilter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function applyDefaults(next: Record<string, string>, value?: string) {
    query.name = view('name') ? next.name : undefined;
    query.scope = view('scope') ? next.scope : undefined;
    applyFilter(value);
  }
  async function reset() {
    if (!((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum: 1, name: undefined, scope: undefined, extensionFilter: undefined, headerFilters: [], headerSort: undefined });
    await reload();
  }
</script>
