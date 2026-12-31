<template>
  <section v-if="can('query')" class="mps-samples">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('kind')" class="query-form-item">
          <EnumSelect v-model:value="query.kind" enum-name="MPS_SAMPLE_KIND_ENUM" aria-label="借还类型" placeholder="全部借还类型" width="144px" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item">
          <EnumSelect v-model:value="query.status" enum-name="MPS_SAMPLE_STATUS_ENUM" aria-label="状态" placeholder="全部状态" width="122px" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" aria-label="样衣单号" placeholder="搜索样衣单号" allow-clear :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="view('date')" class="query-form-item" label="业务日期">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="changeDates" />
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button html-type="submit" type="primary" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="design.searchable.value.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              动态筛选{{ design.activeCount.value ? '（' + design.activeCount.value + '）' : '' }}
              <UpOutlined v-if="expanded" /><DownOutlined v-else />
            </a-button>
            <FilterSettings :base="baseFilters" @apply="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked || !!newIssue()" :title="newIssue()" @click="startLoan">
            <PlusOutlined />新建借用
          </a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="can('return') && can('add')" :disabled="!!issue('return')" :title="issue('return')" @click="startReturn">
            归还样衣
          </a-button>
          <a-button v-for="op in operations" :key="op" :disabled="!!issue(op)" :title="issue(op)" :danger="op === 'delete'"
            :loading="pending === op" @click="transition(op)">{{ actions[op] }}</a-button>
          <CompanyTools ref="company" :module="resource" :columns="columns" :rows="rows" :targets="list.targets"
            :unsaved="editing || blocked" inline-values @changed="refresh" />
        </div>
        <div class="table-setting-block">
          <TableOperator :key="columnKey" :table-id="TABLE_ID_CONST.BUSINESS.MPS_SAMPLE" :model-value="columns"
            :refresh="refresh" @update:model-value="setColumns" @columns-state="referenceSettingsChanged" />
        </div>
      </div>
      <a-alert v-if="can('add') && newIssue()" type="warning" show-icon :message="newIssue()" />
      <a-alert v-if="failed" message="样衣账加载失败，请刷新重试" type="error" show-icon />
      <RecordTable v-else v-bind="list.table" row-key="id" :query="query" :columns="personalColumns" :data-source="rows"
        :loading="loading" :pagination="false" size="small" bordered :scroll="{ x: 'max-content' }" @query-change="search">
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'number' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'status' && text" :color="text === 'APPROVED' ? 'success' : undefined">
            {{ displayValue('status', text) }}
          </a-tag>
          <template v-else-if="baseKeys.has(column.dataIndex)">{{ displayValue(column.dataIndex, text) }}</template>
        </template>
        <template #emptyText>暂无符合条件的制单样衣单</template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination :current="query.pageNum" :page-size="query.pageSize" :total="total" :disabled="blocked"
          show-less-items show-size-changer show-quick-jumper :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal" @change="page" />
      </div>
    </a-card>
    <SampleForm ref="editor" :navigation="list.navigation" :pending="!!pending"
      @reload-list="list.refreshAfterSave(refresh, $event)" @transition="transition" />
  </section>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, PlusOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { mpsSampleApi as api } from '/@/api/business/mps/sample/sample-api';
  import type { Action, Operation, SampleRecord, Query } from '/@/api/business/mps/sample/sample-model';
  import { actions, headers, displayValue, labelKey, sortable, titles } from '/@/constants/business/mps/sample/sample-const';
  import { resource, useSampleAccess, uncertain } from './access';
  import { useSampleColumns } from './references';
  import SampleForm from './form.vue';

  const user = useUserStore();
  const { can, view, newIssue, actionIssue } = useSampleAccess();
  const design = provideDesign(resource, true);
  const expanded = ref(false);
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const dates = ref<[string, string] | null>();
  const rows = ref<SampleRecord[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const editor = ref<InstanceType<typeof SampleForm>>();
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editing = computed(() => !!editor.value?.visible);
  const pending = ref<Action>();
  const blocked = computed(() => loading.value || !!pending.value || !!editor.value?.busy || !can('query'));
  const operations = computed(() => (['approve', 'revoke', 'delete'] as Action[]).filter(can));
  const rawColumns = computed(() => headers.filter(key => view(key) && (key !== 'sourceId' || view('number'))).map((key) => ({
    title: titles[key], dataIndex: labelKey(key), ellipsis: true,
    width: key === 'number' || key === 'remark' ? 216 : key.endsWith('Id') || key.endsWith('Time') ? 184 : 126,
    align: key.toLowerCase().endsWith('quantity') ? 'right' : 'left',
    headerQuery: sortable.has(key) ? true : 'resize' as const,
  })));
  const baseKeys = computed(() => new Set(rawColumns.value.map(column => column.dataIndex)));
  const columnKey = computed(() => [...baseKeys.value].join(','));
  const columns = ref([...rawColumns.value]);
  const { columns: personalColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => displayColumns.value
  );
  const references = useSampleColumns('list', () => rows.value, view,
    key => !loading.value && !failed.value && referenceVisible(key));
  const displayColumns = computed(() => [...(company.value?.arranged ?? columns.value), ...references.value]);
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, column => baseKeys.value.has(column.dataIndex));
  }
  const list = useRecordList<SampleRecord>(() => rows.value, {
    disabled: () => blocked.value,
    open: row => company.value ? company.value.detail(row.id, () => editor.value?.showModal(row.id)) : editor.value?.showModal(row.id),
    isOpen: () => editing.value,
    beforeLeave: () => !editing.value || !!editor.value && editor.value.requestClose(),
  });
  let generation = 0;
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const baseFilters = computed(() => {
    const values: Record<string, string> = {};
    if (view('date') && dates.value) [values.startDate, values.endDate] = dates.value;
    if (view('kind') && query.kind) values.kind = query.kind;
    if (view('status') && query.status) values.status = query.status;
    if (view('number') && query.keyword) values.keyword = query.keyword;
    return values;
  });
  function changeDates(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  function applyDefaults(base: Record<string, string>) {
    query.status = view('status') && ['DRAFT', 'APPROVED'].includes(base.status) ? base.status : undefined;
    query.kind = view('kind') && ['LOAN', 'RETURN'].includes(base.kind) ? base.kind : undefined;
    dates.value = view('date') && base.startDate && base.endDate ? [base.startDate, base.endDate] : null;
    query.keyword = view('number') ? base.keyword : undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    search();
  }
  function reset() {
    design.filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    applyDefaults({});
  }
  const applied = ref<Partial<Query>>();
  function search() {
    query.pageNum = 1;
    list.clear();
    list.locate(undefined);
    const allowed = (field: string) => sortable.has(field) && view(field);
    applied.value = {
      ...baseFilters.value,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.filter(({ field }) => allowed(field)).map(({ field, value }) => ({ field, value })),
      headerSort: query.headerSort && allowed(query.headerSort.field) ? { ...query.headerSort } : undefined,
    };
    void refresh();
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    list.clear();
    list.locate(undefined);
    void refresh();
  }
  async function refresh(): Promise<boolean> {
    const token = ++generation;
    const session = captureSession();
    if (!can('query')) return false;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page({ ...applied.value, pageNum: query.pageNum, pageSize: query.pageSize });
      if (token !== generation || !isCurrentSession(session) || !can('query')) return false;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > last) {
        query.pageNum = last;
        return await refresh();
      }
      rows.value = data.list;
      return true;
    } catch {
      if (token === generation && isCurrentSession(session)) {
        rows.value = [];
        failed.value = true;
        total.value = 0;
      }
      return false;
    } finally {
      if (token === generation) loading.value = false;
    }
  }

  function issue(op: Operation) {
    if (editing.value) return '请先关闭详情，或在当前单据办理';
    return blocked.value ? '正在处理，请稍候' : actionIssue(op, list.targets);
  }
  async function startLoan() {
    if (blocked.value || newIssue()) return;
    await editor.value?.showModal();
  }
  async function startReturn() {
    if (issue('return')) return;
    await editor.value?.showModal(undefined, list.targets);
  }
  function transition(op: Action, detail?: SampleRecord) {
    const selected = detail ? [detail] : [...list.targets];
    if (blocked.value || confirm || (!detail && editing.value) || actionIssue(op, selected)) return;
    const session = captureSession();
    const token = generation;
    const hint = op === 'approve' ? '借用将生成并过账其他出库单，归还将生成并过账其他入库单。' :
      op === 'revoke' ? '将冲销对应出入库单。借出单须先解除相关归还记录。' : '删除草稿后无法恢复。';
    const before = selected.map(row => ({ id: row.id, version: row.version }));
    const same = () => {
      const current = detail ? (editor.value?.matches(detail) ? [detail] : []) : list.targets;
      return current.length === before.length && before.every(({ id, version }, index) =>
        current[index]?.id === id && current[index]?.version === version);
    };
    confirm = Modal.confirm({
      title: '确认' + actions[op] + ' ' + selected.length + ' 张样衣单？',
      content: [view('number') ? selected.map(row => row.number).filter(Boolean).join('、') : '', hint].filter(Boolean).join('　'),
      okType: op === 'delete' ? 'danger' : 'primary', okText: actions[op], cancelText: '取消',
      onOk: async () => {
        if (blocked.value || token !== generation || !isCurrentSession(session) || !same() || actionIssue(op, selected)) return;
        pending.value = op;
        try {
          const { data } = await api.transition(op, before);
          if (!isCurrentSession(session) || pending.value !== op) return;
          const verified = Array.isArray(data) && data.length === before.length && before.every(row => data.includes(row.id));
          if (verified) message.success('已' + actions[op] + ' ' + before.length + ' 张样衣单');
          else message.warning('操作已提交，请刷新核对结果，勿重复操作');
          if (detail) await editor.value?.afterTransition(op, detail);
          await list.refreshAfterSave(refresh, detail?.id);
        } catch (error) {
          if (!isCurrentSession(session) || pending.value !== op || !uncertain(error)) return;
          message.warning('操作结果或版本待核对，请刷新后再操作');
          if (detail) editor.value?.invalidate();
          await refresh();
        } finally {
          if (isCurrentSession(session)) pending.value = undefined;
        }
      },
      afterClose: () => { confirm = undefined; },
    });
  }
  function discard() {
    generation++;
    confirm?.destroy();
    confirm = undefined;
    pending.value = undefined;
    loading.value = false;
    applied.value = undefined;
    columns.value = [...rawColumns.value];
    rows.value = [];
    total.value = 0;
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap,
    () => can('query'), columnKey], () => {
    discard();
    reset();
  }, { immediate: true });
  watch(() => design.schema.value?.revision, (current, previous) => {
    if (previous != null && current !== previous) search();
  });
  onBeforeUnmount(discard);
</script>
<style scoped>
  .mps-samples { container-type: inline-size; }
  .query-form-item :deep(.ant-picker-range) { width: 258px; max-width: 100%; min-width: 0; }
  .record-count { font-variant-numeric: tabular-nums; }
</style>
