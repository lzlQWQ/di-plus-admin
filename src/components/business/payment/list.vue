<template>
  <div v-if="can('query')" class="product-catalog material-catalog">
    <a-form class="query-form" :model="query" :disabled="locked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="showGroups" label="付款分类" class="query-form-item">
          <a-tree-select
            v-model:value="query.categoryIds"
            multiple
            tree-default-expand-all
            allow-clear
            :tree-data="paymentTree"
            v-bind="treeScrollProps(paymentTree)"
            style="width: 240px"
            placeholder="选择一组或多组方式"
            @dropdown-visible-change="loadGroups"
            tree-node-label-prop="title"
          >
            <template #title="{ title, value }">
              {{ title }} <ReferenceLabel :detail="categoryInfo(value)" />
            </template>
          </a-tree-select>
        </a-form-item>
        <a-form-item class="query-form-item" label="关键字">
          <a-input v-model:value.trim="query.keyword" allow-clear :placeholder="account ? '变更单号 / 备注' : '编码 / 名称 / 备注'" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space><a-button type="primary" html-type="submit">查询</a-button><a-button @click="reset">重置</a-button></a-space>
        </a-form-item>
        <a-form-item class="query-form-item"
          ><QuickFilter
            :module="resource"
            :value="query.extensionFilter"
            @apply="
              (value?: string) => {
                query.extensionFilter = value;
                search();
              }
            "
        /></a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="locked" @click="form?.showModal(undefined, false, props.sourceAccount, props.supplier)">新建</a-button>
          <a-button :disabled="locked || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button
            v-if="
              resource === 'basicPayMethod' &&
              can('move') &&
              showGroups &&
              view('sortOrder') &&
              ['parentId', 'sortOrder'].some((key) => user.canEditField(resource, key))
            "
            :disabled="locked || !list.single"
            @click="list.single && form?.showModal(list.single, true)"
            >移动</a-button
          >
          <template v-if="account && view('approved')">
            <a-button v-if="can('approve')" :disabled="locked || !allowed('approve')" @click="act('approve')">审核</a-button>
            <a-button v-if="can('revoke')" :disabled="locked || !allowed('revoke')" @click="act('revoke')">撤审</a-button>
          </template>
          <a-button v-if="can('delete')" danger :disabled="locked || !allowed('delete')" @click="act('delete')">删除</a-button>
          <a-button v-if="canHistory" :disabled="locked || !list.single" @click="showHistory">变更记录</a-button>
          <CompanyTools inline-values ref="tools" :module="resource" :targets="list.targets" :columns="columns" :rows="rows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :table-id="page.table"
            :model-value="settings"
            :refresh="refresh"
            @update:model-value="changeColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" show-icon type="error" message="加载失败，请刷新核对" />
      <RecordTable
        v-else
        v-bind="list.table"
        :columns="displayColumns"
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
        <template #bodyCell="{ column, record }">
          <template v-if="page.fields.some((key: string) => key === column.dataIndex)">{{ formatValue(column.dataIndex, record) }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          show-size-changer
          show-quick-jumper
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          @change="changePage"
        />
      </div>
    </a-card>
    <a-modal v-model:open="historyOpen" title="变更记录 · 最近 100 次操作" :footer="null">
      <a-empty v-if="!history.length" description="暂无变更记录" />
      <a-timeline v-else>
        <a-timeline-item v-for="(entry, index) in history" :key="index">{{ entry.occurTime }} · {{ entry.operation }}</a-timeline-item>
      </a-timeline>
    </a-modal>
    <PaymentForm
      :key="user.loginStamp + '/' + user.permissionVersion"
      ref="form"
      :resource="resource"
      :navigation="list.navigation"
      @reload-list="afterSave"
    />
  </div>
  <a-result v-else status="403" title="请检查查询权限" />
</template>
<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, ref, shallowRef, reactive, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { basicPayMethodApi } from '/@/api/business/basic/pay-method/pay-method-api';
  import { accountSource, categoryTree, formatValue, labels, paymentPages, type PaymentModule } from '/@/constants/business/basic/pay-method/pay-method-const';
  import type { PaymentQuery, PaymentRow } from '/@/api/business/basic/pay-method/pay-method-model';
  import { partnerAccountChangeApi } from '/@/api/business/partner/account-change/account-change-api';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { usePartyTable, canReadParty } from '/@/components/business/partner/party-fields';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { useFinanceColumns } from '/@/components/business/finance/reference-columns';
  import PaymentForm from '/@/components/business/payment/form.vue';
  import '/@/components/business/product/catalog.less';

  import type { PartnerAccountVO } from '/@/api/business/partner/account/account-model';
  const props = defineProps<{ resource: PaymentModule; sourceAccount?: PartnerAccountVO; supplier?: boolean }>();
  const emit = defineEmits<{ accountChanged: [] }>();
  const resource = props.resource;
  const page = paymentPages[resource];
  const user = useUserStore();
  const can = (op: string) => user.hasPermission(page.permission + ':' + op);
  const view = (key: string) => user.canViewField(resource, key);
  const account = resource === 'partnerAccountChange';
  const form = shallowRef<InstanceType<typeof PaymentForm>>();
  const tools = shallowRef<InstanceType<typeof CompanyTools>>();
  const query = reactive<PaymentQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<PaymentRow[]>([]);
  const categories = ref<PaymentRow[]>([]);
  const paymentTree = computed(() => categoryTree(categories.value));
  const showGroups = computed(() => resource === 'basicPayMethod' && ['name', 'category', 'parentId'].every(view));
  const categoryInfo = useReferenceOptions({
    source: 'basicPayMethod', label: '付款分类', rows: () => paymentTree.value, enabled: () => can('query') && showGroups.value,
  });
  let groupSeq = 0;
  async function loadGroups(visible: boolean) {
    if (!visible || !showGroups.value || !can('query')) return;
    const ticket = ++groupSeq;
    const session = captureSession();
    try {
      const { data } = await basicPayMethodApi.categories();
      if (ticket === groupSeq && showGroups.value && isCurrentSession(session)) categories.value = data;
    } catch (error) {
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
    }
  }
  const total = ref(0);
  const loading = ref(false);
  const busy = ref(false);
  const failed = ref(false);
  const locked = computed(() => busy.value || loading.value || !!form.value?.saving);
  const authorized = computed(() => [
    ...page.fields
      .filter((key) => view(key) && !accountSource(key) && !['accountId', 'imageId', 'sourceVersion'].includes(key))
      .map((key) => ({
        title: labels[key],
        dataIndex: key,
        width: key === 'remark' ? 260 : 165,
        headerQuery: ['archiveId', 'parentId'].includes(key) ? false : undefined,
      })),
    ...(['createTime', 'updateTime'] as const)
      .filter(view)
      .map((key) => ({ title: key === 'createTime' ? '创建时间' : '更新时间', dataIndex: key, width: 176 })),
  ]);
  const signature = computed(() => authorized.value.map((c) => c.dataIndex).join('|'));
  const columns = shallowRef<TableColumn[]>([]);
  const arranged = () => tools.value?.arranged ?? columns.value;
  const {
    settings, columns: displayColumns, visible: referenceVisible, changed: referenceSettingsChanged,
  } = usePartyTable<PaymentRow, TableColumn>(
    () => columns.value, arranged, () => ({ archiveId: [...suppliers.value, ...factories.value], parentId: parents.value }),
    () => tools.value?.referencesReady === true
  );
  const hasColumn = (key: string): boolean => can('query') && !loading.value && !failed.value && view(key) && referenceVisible(key);
  const parents = useFinanceColumns<PaymentRow>({
    source: 'basicPayMethod', label: '上级分类', slot: 'parent',
    rows: () => rows.value, id: (row) => row.parentId,
    enabled: () => resource === 'basicPayMethod' && view('name') && hasColumn('parentId'),
  });
  function archiveFields(supplier: boolean) {
    const selected = computed(() => rows.value.filter((row) => row.supplier === supplier && !!row.archiveId));
    return useFinanceColumns<PaymentRow>({
      source: supplier ? 'partnerSupplier' : 'partnerFactory',
      label: supplier ? '供应商' : '加工厂',
      slot: supplier ? 'supplier' : 'factory',
      rows: () => selected.value,
      id: (row) => row.supplier === supplier ? row.archiveId : undefined,
      enabled: () => account && hasColumn('archiveId') && view('supplier') && canReadParty(supplier ? 'SUPPLIER' : 'FACTORY')
        && selected.value.length > 0,
    });
  }
  const suppliers = archiveFields(true);
  const factories = archiveFields(false);
  watch(
    authorized,
    (value) => {
      columns.value = value;
    },
    { immediate: true }
  );
  function changeColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => authorized.value.some((c) => c.dataIndex === col.dataIndex));
  }
  const list = useRecordList<PaymentRow>(() => rows.value, {
    disabled: () => locked.value,
    open: (row) => form.value?.showModal(row),
    isOpen: () => !!form.value?.open,
    beforeLeave: () => form.value?.requestClose() ?? true,
  });
  const history = ref<Array<{ operation: string; occurTime: string }>>([]);
  const historyOpen = ref(false);
  const canHistory = computed(
    () =>
      can('query') &&
      user.hasPermission('support:dataChangeLog:query') &&
      (account ? view('approved') && view('approvedTime') : resource !== 'basicPayMethod' || (view('parentId') && view('sortOrder')))
  );
  async function showHistory() {
    const row = list.single;
    if (!row || !canHistory.value || locked.value) return;
    const session = captureSession();
    busy.value = true;
    try {
      const { data } = await page.api.queryHistory(row.id);
      if (!isCurrentSession(session) || list.single?.id !== row.id || !canHistory.value) return;
      history.value = data;
      historyOpen.value = true;
    } catch (error) {
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      busy.value = false;
    }
  }
  let seq = 0;
  function afterSave(id?: PaymentRow['id']) {
    return list.refreshAfterSave(() => load(true), id);
  }
  function refresh() {
    return load(false);
  }
  async function load(saved: boolean) {
    if (!can('query')) return;
    const session = captureSession();
    const ticket = ++seq;
    loading.value = true;
    failed.value = false;
    if (!saved) list.clear();
    try {
      const { data } = await page.api.queryPage(props.sourceAccount ? { ...query, accountId: props.sourceAccount.id } : { ...query });
      if (ticket !== seq || !isCurrentSession(session) || !can('query')) return;
      rows.value = data.list;
      total.value = data.total;
    } catch (error) {
      if (ticket === seq && isCurrentSession(session) && !isStaleSessionError(error)) {
        rows.value = [];
        total.value = 0;
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (ticket === seq) loading.value = false;
    }
  }
  watch(
    () => [user.loginStamp, user.permissionVersion, can('query')],
    () => {
      historyOpen.value = false;
      history.value = [];
      seq++;
      groupSeq++;
      categories.value = [];
      query.categoryIds = undefined;
      rows.value = [];
      total.value = 0;
      list.clear();
      if (can('query')) void refresh();
    },
    { immediate: true }
  );
  function search() {
    query.pageNum = 1;
    void refresh();
  }
  function reset() {
    Object.assign(query, { keyword: undefined, categoryIds: undefined, extensionFilter: undefined, headerFilters: [], headerSort: undefined });
    search();
  }
  function changePage(pageNum: number, pageSize: number) {
    Object.assign(query, { pageNum, pageSize });
    void refresh();
  }
  const actions = { approve: '审核', revoke: '撤审', delete: '删除' };
  type Action = keyof typeof actions;
  function allowed(op: Action) {
    const row = list.single;
    if (!row || !can(op) || !can('query')) return false;
    if (op === 'delete') return account ? row.approved === false : resource !== 'basicPurpose' || row.systemPreset === false;
    if (!account || row.approved !== (op === 'revoke') || row.supplier == null) return false;
    const partner = row.supplier ? 'supplier' : 'factory';
    return (
      ['query', 'accountQuery', 'accountUpdate'].every((key) => user.hasPermission('partner:' + partner + ':' + key)) &&
      ['accountId', 'archiveId', 'imageId', 'beforePayee', 'beforeBankAccount', 'payee', 'bankAccount', 'approved'].every(view) &&
      ['payee', 'bankAccount'].every((key) => user.canViewField('partnerAccount', key))
    );
  }
  async function act(op: Action) {
    const row = list.single;
    if (!row || locked.value || !allowed(op)) return;
    await runRecordBatch({
      action: actions[op],
      rows: [row],
      label: (r) => r.number || r.name || page.title,
      busy,
      refresh,
      execute: async (r) => {
        if (!allowed(op) || list.single?.id !== r.id) throw new Error('记录或权限已变化');
        const target = { id: r.id, version: r.version };
        if (op === 'delete') return page.api.delete(target);
        const response = await partnerAccountChangeApi[op](target);
        if (props.sourceAccount) emit('accountChanged');
        return response;
      },
    });
  }
  async function requestClose() {
    return !busy.value && ((await form.value?.requestClose()) ?? true);
  }
  defineExpose({ requestClose });
</script>
