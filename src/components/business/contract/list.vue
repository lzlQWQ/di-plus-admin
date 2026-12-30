<template>
  <div v-if="can('query')" class="product-catalog material-catalog">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item"
          ><a-input v-model:value.trim="query.keyword" allow-clear placeholder="编号、名称或备注"
        /></a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit"
              ><template #icon><SearchOutlined /></template>查询</a-button
            >
            <a-button @click="reset"
              ><template #icon><ReloadOutlined /></template>重置</a-button
            >
            <QuickFilter :module="resource" :value="query.extensionFilter" @apply="apply" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" :disabled="locked" type="primary" @click="create(false)"
            ><template #icon><PlusOutlined /></template>新建</a-button
          >
          <a-button :disabled="locked || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button
            v-if="resource === 'basicContractParty' && can('share') && user.canEditField(resource, 'sharedIds')"
            :disabled="locked || !list.single"
            @click="sharing"
            >共享公司</a-button
          >
          <a-button v-if="resource === 'basicCapacity' && can('add') && can('generate')" :disabled="locked" @click="create(true)">生成分期</a-button>
          <template v-if="resource === 'basicAgreement'">
            <a-button v-if="can('copy') && can('add')" :disabled="locked || !list.single" @click="copy">复制新增</a-button>
            <a-button v-if="can('approve') && view('approved')" :disabled="locked || list.single?.approved !== false" @click="review(true)"
              >审核</a-button
            >
            <a-button v-if="can('unapprove') && view('approved')" :disabled="locked || list.single?.approved !== true" @click="review(false)"
              >撤审</a-button
            >
          </template>
          <CompanyTools
            ref="tools"
            :targets="list.targets"
            :module="resource"
            :columns="columns"
            :rows="rows"
            inline-values
            :unsaved="editor?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :model-value="settings"
            :table-id="meta.tableId"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="读取失败，请刷新重试" />
      <RecordTable
        v-else
        v-bind="list.table"
        :columns="displayColumns"
        :data-source="rows"
        :loading="loading"
        size="small"
        row-key="id"
        bordered
        :pagination="false"
        :query="query"
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'disabledFlag'">{{ text ? '停用' : '启用' }}</template>
          <template v-else-if="column.dataIndex === 'approved'">{{ text ? '已审核' : '待审核' }}</template>
          <template v-else-if="decimalKeys.has(column.dataIndex)">{{ displayDecimal(text) }}</template>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-quick-jumper
          @change="page"
        />
      </div>
    </a-card>
    <ContractForm ref="editor" :resource="resource" :navigation="list.navigation" @reload-list="afterSave" />
  </div>
  <a-result v-else status="403" title="需要当前模块查询权" />
</template>

<script setup lang="ts">
  import { computed, ref, reactive, onMounted, watch, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useFinanceColumns } from '/@/components/business/finance/reference-columns';
  import { usePartyTable } from '/@/components/business/partner/party-fields';
  import { canReadContractSource, contractSources, type ContractKey } from './references';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import ContractForm from '/@/components/business/contract/form.vue';
  import { contractApi } from '/@/api/business/basic/contract/contract-api';
  import type { ContractQuery, ContractResource, ContractRow } from '/@/api/business/basic/contract/contract-model';
  import { contracts } from '/@/constants/business/basic/contract/contract-const';

  const { resource } = defineProps<{ resource: ContractResource }>();
  const meta = contracts[resource];
  const user = useUserStore();
  const can = (key: string) => user.hasPermission(meta.permission + ':' + key);
  const view = (key: string) => user.canViewField(resource, key);
  const session = captureSession();
  const tools = shallowRef<InstanceType<typeof CompanyTools>>();
  const editor = shallowRef<InstanceType<typeof ContractForm>>();
  const rows = ref<ContractRow[]>([]);
  const query = reactive<ContractQuery>({ pageNum: 1, pageSize: PAGE_SIZE, headerFilters: [] });
  const total = ref(0);
  const failed = ref(false);
  const loading = ref(false);
  const busy = ref(false);
  const locked = computed(() => !isCurrentSession(session) || loading.value || busy.value || !!editor.value?.saving || !!editor.value?.loading);
  const columns = ref<TableColumn[]>([]);
  const arranged = () => tools.value?.arranged ?? columns.value;
  const fieldName = (key: string) => key.replace(/Id$/, 'Name');
  const {
    settings, columns: displayColumns, visible: referenceVisible, changed: referenceSettingsChanged,
  } = usePartyTable<ContractRow, TableColumn>(
    () => columns.value,
    arranged,
    () => Object.fromEntries(projections.map(({ anchor, values }) => [anchor, values.value])),
    () => tools.value?.referencesReady === true
  );
  const projections = (Object.keys(contractSources) as ContractKey[]).map((key) => {
    const anchor = fieldName(key);
    const values = useFinanceColumns<ContractRow>({
      ...contractSources[key],
      slot: key,
      rows: () => rows.value,
      id: (row) => row[key],
      enabled: (): boolean => !loading.value && !failed.value && isCurrentSession(session) && can('query') && view(key)
        && referenceVisible(anchor) && canReadContractSource(key),
    });
    return { anchor, values };
  });
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (column) => meta.fields.some((field) => field.key !== 'sharedIds'
      && view(field.key) && column.dataIndex === (field.kind === 'ref' ? fieldName(field.key) : field.key)));
  }
  const decimalKeys = new Set(meta.fields.filter((f) => f.kind === 'decimal').map((f) => f.key));
  watch(
    () => meta.fields.filter((f) => f.key !== 'sharedIds' && view(f.key)),
    (fields) => {
      columns.value = fields.map((f) => ({
        dataIndex: f.kind === 'ref' ? fieldName(f.key) : f.key,
        title: f.label,
        width: f.kind === 'ref' || (f.max ?? 0) > 100 ? 195 : 150,
        ellipsis: true,
        headerQuery: f.kind !== 'ref',
      }));
    },
    { immediate: true }
  );
  const list = useRecordList<ContractRow>(() => rows.value, {
    disabled: () => locked.value,
    open: (row) => editor.value?.showModal(row),
    isOpen: () => !!editor.value?.open,
    beforeLeave: (row): Promise<boolean> | boolean => (editor.value?.open && list.current?.id === row.id ? false : leave()),
  });
  async function leave(): Promise<boolean> {
    return !locked.value && (!editor.value?.open || (await editor.value.requestClose())) && isCurrentSession(session);
  }
  let seq = 0;
  function afterSave(id?: ContractRow['id']) {
    return list.refreshAfterSave(load, id);
  }
  async function load() {
    if (!can('query') || !isCurrentSession(session)) return;
    const token = ++seq;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await contractApi[resource].page({ ...query });
      if (token !== seq || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = data.total;
    } catch (e) {
      if (token === seq && isCurrentSession(session) && !isStaleSessionError(e)) {
        rows.value = [];
        failed.value = true;
        errorReporter.captureError(e);
      }
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  async function refresh() {
    if (await leave()) await load();
  }
  async function page(pageNum: number, pageSize: number) {
    if (!(await leave())) return;
    Object.assign(query, { pageNum, pageSize });
    await load();
  }
  async function reset() {
    if (!(await leave())) return;
    Object.assign(query, { pageNum: 1, keyword: undefined, extensionFilter: undefined, headerSort: undefined, headerFilters: [] });
    await load();
  }
  function search() {
    return page(1, query.pageSize);
  }
  function apply(filter?: string) {
    query.extensionFilter = filter;
    return search();
  }
  async function create(periods: boolean) {
    if (!can('add') || !(await leave())) return;
    list.locate(undefined);
    await editor.value?.showModal(undefined, periods ? 'periods' : 'normal');
  }
  const actionTargets = useRecordAction({ targets: () => list.targets, blocked: () => locked.value || !can('query'), leave });
  async function copy() {
    const action = actionTargets.capture(() => !!list.single && can('copy') && can('add'));
    if (!action || !(await action.prepare()) || !list.single) return;
    await editor.value?.showModal(list.single, 'copy');
  }
  async function sharing() {
    const action = actionTargets.capture(() => !!list.single && can('share') && user.canEditField(resource, 'sharedIds'));
    if (!action || !(await action.prepare()) || !list.single) return;
    list.locate(list.single.id);
    await editor.value?.showModal(list.single, 'share');
  }
  function review(approve: boolean) {
    const action = approve ? 'approve' : 'unapprove';
    const row = list.single;
    if (!row) return;
    const identity = () => [view('number') && row.number, view('name') && row.name].filter(Boolean).join(' · ');
    const label = identity();
    const request = actionTargets.capture(() =>
      resource === 'basicAgreement' && can(action) && view('approved') && list.single?.approved === !approve && label === identity());
    if (!request) return;
    request.confirm({
      title: (approve ? '确认审核' : '确认撤审') + (label ? '「' + label + '」' : '所选框架协议') + '？',
      content: approve ? '审核后协议可用于发单，修改前须撤审。' : '已被发单引用的协议不能撤审。',
      async onOk() {
        busy.value = true;
        try {
          await contractApi[action](request.items[0]);
          if (isCurrentSession(session)) {
            message.success(approve ? '已审核' : '已撤审');
            await load();
          }
        } catch (e) {
          if (isCurrentSession(session) && !isStaleSessionError(e)) errorReporter.captureError(e);
        } finally {
          busy.value = false;
        }
      },
    });
  }
  onMounted(load);
</script>
