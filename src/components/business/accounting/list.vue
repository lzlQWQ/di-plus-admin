<template>
  <section v-if="can('query')" class="accounting-list">
    <a-form class="query-form" :model="query" :disabled="blocked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item" label="编号"
          ><a-input v-model:value.trim="query.keyword" allow-clear placeholder="输入编号" :maxlength="80"
        /></a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态"
          ><a-select v-model:value="query.status" allow-clear placeholder="全部状态" style="width: 150px"
            ><a-select-option v-for="state in statuses" :key="state" :value="state">{{ states[state] }}</a-select-option></a-select
          ></a-form-item
        >
        <a-form-item class="query-form-item"
          ><a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button
            ><a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter :module="meta.resource" :value="query.extensionFilter" :base="base" @apply="filter" @apply-defaults="defaults" /> </a-space
        ></a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="create('add')"><PlusOutlined />新建</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <template v-if="kind === 'voucher' && can('add')">
            <a-button v-if="can('generate')" :disabled="blocked" @click="create('generate')">按模板制证</a-button>
            <a-button v-if="can('external')" :disabled="blocked" @click="create('external')">导入外来凭证</a-button>
          </template>
          <a-button v-for="op in operations" :key="op" :danger="op === 'void'" :disabled="!ready(op)" @click="confirm(op)">{{
            actions[op]
          }}</a-button>
          <a-button v-if="user.hasPermission('support:dataChangeLog:query') && view('status')" :disabled="blocked || !list.single" @click="history"
            >变更记录</a-button
          >
          <CompanyTools
            ref="company"
            :module="meta.resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!form?.visible || busy"
            inline-values
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator :key="columnKey" :table-id="meta.table" :model-value="columns" :refresh="refresh" @update:model-value="setColumns" />
        </div>
      </div>
      <a-alert v-if="failed" message="加载失败，请刷新重试" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        :empty-hint="emptyHints[kind]"
        row-key="id"
        :query="query"
        :columns="company?.arranged ?? columns"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'number'" @click.stop="list.open(record)">{{ text }}</a>
          <a-tag
            v-else-if="column.dataIndex === 'status'"
            :color="text === 'FAILED' ? 'error' : ['APPROVED', 'ENABLED', 'UPLOADED'].includes(text) ? 'success' : 'default'"
            >{{ states[text] }}</a-tag
          >
          <template v-else-if="column.dataIndex === 'sourceType'">{{ sourceNames[text] }}</template>
          <template v-else-if="column.dataIndex === 'amount'">{{ text ? displayDecimal(text) : '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span
        ><a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="blocked"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <AccountingForm ref="form" :kind="kind" :navigation="list.navigation" @reload-list="afterSave" />
    <a-modal v-model:open="historyOpen" title="变更记录" :footer="null"
      ><a-list :data-source="events" :pagination="{ pageSize: PAGE_SIZE }"
        ><template #renderItem="{ item }"
          ><a-list-item>{{ item.operation }} · {{ item.occurTime }}</a-list-item></template
        ></a-list
      ></a-modal
    >
    <a-modal v-model:open="confirmOpen" :title="actions[pending]" :closable="!busy" :mask-closable="false" :keyboard="!busy">
      <p>确认对已选 {{ targets.length }} 条记录执行{{ actions[pending] }}？</p>
      <template v-if="['upload', 'retry'].includes(pending)">
        <p>仅记录本地模拟结果，不连接外部财务系统。</p>
        <a-checkbox v-model:checked="simulateFailure">模拟接收方拒绝</a-checkbox>
      </template>
      <template #footer
        ><a-space class="left"
          ><a-button :disabled="busy" @click="confirmOpen = false">取消</a-button
          ><a-button type="primary" :loading="busy" @click="execute">确定</a-button></a-space
        ></template
      >
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, reactive, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { provideDesign } from '/@/components/business/design/page-design';
  import AccountingForm from '/@/components/business/accounting/form.vue';
  import { accountingApi as api } from '/@/api/business/finance/accounting/accounting-api';
  import {
    actions,
    allowed,
    labels,
    states,
    sourceNames,
    pages,
    type Entry,
    type Kind,
    type Query,
    type Save,
  } from '/@/api/business/finance/accounting/accounting-model';

  const { kind } = defineProps<{ kind: Kind }>();
  const emptyHints: Record<Kind, string> = {
    book: '可按账套编号和启停状态查询财务账套',
    template: '制证模板使用已启用的账套和已审核的借贷科目',
    voucher: '模板制证可选已过账往来单或已结转成本分摊单',
  };
  const user = useUserStore(),
    meta = pages[kind];
  provideDesign(meta.resource, true);
  const can = (op: string) => user.hasPermission('finance:' + kind + ':' + op);
  const view = (key: string) => user.canViewField(meta.resource, key);
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<Entry[]>([]),
    loading = ref(false),
    busy = ref(false),
    failed = ref(false),
    total = ref(0);
  const confirmOpen = ref(false),
    pending = ref(''),
    targets = ref<Entry[]>([]),
    simulateFailure = ref(false);
  const historyOpen = ref(false),
    events = ref<{ operation: string; occurTime: string }[]>([]);
  const statuses = kind === 'voucher' ? ['DRAFT', 'APPROVED', 'FAILED', 'UPLOADED', 'VOID'] : ['DISABLED', 'ENABLED'];
  const operations = computed(() =>
    view('status')
      ? [...new Set(statuses.flatMap((s) => allowed[s] ?? []))].filter(
          (op) => can(op) && (!op.startsWith('batch') || can(op === 'batchApprove' ? 'approve' : 'unapprove'))
        )
      : []
  );
  const base = computed(() => ({ status: query.status ?? '', keyword: query.keyword ?? '' }));
  const form = ref<InstanceType<typeof AccountingForm>>(),
    company = ref<InstanceType<typeof CompanyTools>>();
  const blocked = computed(() => busy.value || loading.value || !!form.value?.busy || !can('query'));
  const list = useRecordList<Entry>(() => rows.value, {
    disabled: () => blocked.value,
    open: (r) => form.value?.showModal('update', r.id),
    isOpen: () => !!form.value?.visible,
    beforeLeave: () => leave(),
  });
  const keys = computed(() =>
    [
      'number',
      'status',
      ...(kind === 'voucher' ? ['date', 'externalNo', 'amount', 'attempts', 'failure'] : kind === 'book' ? ['name'] : ['name', 'sourceType']),
      'remark',
      'createTime',
      'updateTime',
    ].filter(view)
  );
  const columnKey = computed(() => keys.value.join(','));
  const fresh = () =>
    keys.value.map((dataIndex) => ({
      dataIndex,
      title: labels[dataIndex],
      ellipsis: true,
      width: 180,
      headerQuery: ['createTime', 'updateTime', 'number'].includes(dataIndex) ? true : ('resize' as const),
    }));
  const columns = ref(fresh());
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (c) => keys.value.includes(c.dataIndex));
  }
  async function leave() {
    return !form.value?.visible || !!(await form.value.requestClose());
  }
  async function create(mode: Save) {
    const session = captureSession();
    if (!blocked.value && (await leave()) && isCurrentSession(session)) await form.value?.showModal(mode);
  }
  function ready(op: string) {
    const selected = op.startsWith('batch') ? list.selected : list.single ? [list.single] : [];
    return (
      !blocked.value &&
      !form.value?.visible &&
      selected.length > 0 &&
      selected.length <= 100 &&
      selected.every((row) => allowed[row.status ?? '']?.includes(op))
    );
  }
  let confirmation = captureSession();
  function confirm(op: string) {
    if (!ready(op)) return;
    confirmation = captureSession();
    pending.value = op;
    simulateFailure.value = false;
    targets.value = op.startsWith('batch') ? [...list.selected] : [list.single!];
    confirmOpen.value = true;
  }
  async function execute() {
    if (!ready(pending.value) || !isCurrentSession(confirmation) || busy.value) return;
    busy.value = true;
    try {
      await api.transition(kind, pending.value, targets.value, ['upload', 'retry'].includes(pending.value) ? simulateFailure.value : undefined);
      if (!isCurrentSession(confirmation)) return;
      if (simulateFailure.value) message.warning('已记录模拟失败，可重试或撤销');
      else message.success('操作成功');
      await refresh();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
      confirmOpen.value = false;
    }
  }
  async function history() {
    if (!list.single || busy.value) return;
    const session = captureSession();
    busy.value = true;
    try {
      const { data } = await api.history(kind, list.single.id);
      if (isCurrentSession(session)) {
        events.value = data;
        historyOpen.value = true;
      }
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      busy.value = false;
    }
  }
  function page(n: number, size: number) {
    query.pageNum = size === query.pageSize ? n : 1;
    query.pageSize = size;
    void refresh();
  }
  function search() {
    query.pageNum = 1;
    void refresh();
  }
  function filter(value?: string) {
    query.extensionFilter = value;
    search();
  }
  function defaults(values: Record<string, string>, value?: string) {
    query.status = view('status') ? values.status : undefined;
    query.keyword = view('number') ? values.keyword : undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    filter(value);
  }
  function reset() {
    defaults({});
  }
  let epoch = 0;
  function afterSave(id?: Entry['id']) {
    return list.refreshAfterSave(refresh, id);
  }
  async function refresh() {
    if (!can('query')) return;
    const session = captureSession(),
      token = ++epoch;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page(kind, { ...query });
      if (token !== epoch || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } catch (e) {
      if (token === epoch) {
        failed.value = true;
        rows.value = [];
        total.value = 0;
        errorReporter.captureError(e);
      }
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, columnKey],
    () => {
      epoch++;
      rows.value = [];
      total.value = 0;
      columns.value = fresh();
      historyOpen.value = false;
      confirmOpen.value = false;
      reset();
    },
    { immediate: true }
  );
</script>
<style scoped>
  .left {
    display: flex;
    justify-content: flex-start;
  }
</style>
