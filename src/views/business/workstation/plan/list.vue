<template>
  <section v-if="can('query')">
    <a-form :model="query" class="query-form" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="keywords.length" class="query-form-item" label="关键词">
          <a-input v-model:value.trim="query.keyword" allow-clear :maxlength="100" :placeholder="keywordHint" />
        </a-form-item>
        <a-form-item v-if="view('mode')" class="query-form-item" label="方案类型">
          <EnumSelect v-model:value="query.mode" :options="availableModes" width="130px" placeholder="全部类型" :disabled="busy" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('mpsId')" class="query-form-item" label="生产制单">
          <CommonSelect v-model:value="query.mpsId" type="workstationSource" :params="{ workstationSource: 'ORDER' }"
            style="width: 200px" remote-search allow-clear placeholder="输入制单号" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="statusOptions" width="150px" placeholder="全部状态" :disabled="busy" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="defaults({})"><ReloadOutlined />重置</a-button>
            <QuickFilter :key="epoch" :module="resource" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked || !canCreate" data-design-button="新建" @click="form?.open()">
            <PlusOutlined />新建工位方案
          </a-button>
          <a-button :disabled="blocked || !detail(list.single)" data-design-button="详情" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="can('update')" :disabled="blocked || !permitted('update', list.single)" data-design-button="编辑"
            @click="list.single && list.open(list.single)">编辑</a-button>
          <a-button v-if="can('copy') && (can('add') || can('update'))" :disabled="blocked || !permitted('copy', list.single)" data-design-button="复制"
            @click="list.single && form?.open(undefined, list.single)">复制</a-button>
          <template v-for="action in actions" :key="action">
            <a-button v-if="can(action)" :danger="action === 'void'" :disabled="blocked || !permitted(action, list.single)"
              :data-design-button="pending[action]" @click="confirmAction(action)">{{ pending[action] }}</a-button>
          </template>
          <a-button v-if="can('export')" v-privilege="'workstation:plan:export'" data-design-button="导出" :loading="exporting"
            :disabled="blocked || !applied" @click="download">导出</a-button>
          <a-button v-if="can('export') && view('lines') && view('stepId')" data-design-button="导出明细" :disabled="blocked || !detail(list.single)"
            @click="downloadLines">导出明细</a-button>
          <CompanyTools
            ref="company"
            :key="epoch"
            :module="resource"
            :columns="columns"
            :rows="rows"
            inline-values
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch + '-' + tableId"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon :message="title + '加载失败，请重新查询'" />
      <RecordTable
        v-else
        v-bind="list.table"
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
        <template #bodyCell="{ column, record }">
          <a v-if="column.dataIndex === primary && record[primary] && detail(record)" @click.stop="list.open(record)" @dblclick.stop>{{ record[primary] }}</a>
          <template v-else-if="keys.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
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
    <PlanForm
      :key="'form' + epoch"
      ref="form"
      :navigation="form?.recordId === list.current?.id ? list.navigation : undefined"
      @saved="saved"
    />
  </section>
  <a-alert v-else-if="user.permissionsReady" type="warning" show-icon message="无权查询工位方案" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { Plan, PlanQuery, Transition } from '/@/api/business/workstation/plan/plan-model';
  import type { Id } from '/@/types/id';
  import { planApi as api } from '/@/api/business/workstation/plan/plan-api';
  import { isStatus, isMode, statusOptions, modeOptions } from '/@/constants/business/workstation/plan/plan-const';
  import { access, display, labels, fields, pending, resource, title, searchable } from './rules';
  import PlanForm from './form.vue';

  const user = useUserStore();
  const { view, can, add, permitted, readable, detail } = access(user);
  const availableModes = computed(() => modeOptions.filter(({ value }) => readable(value)));
  const primary = 'number';
  const actions: Transition[] = ['approve', 'unapprove', 'void'];
  const tableId = TABLE_ID_CONST.BUSINESS.WORKSTATION_PLAN;
  const query = reactive<PlanQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = shallowRef<PlanQuery>();
  const rows = ref<Plan[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0),
    epoch = ref(0);
  const company = shallowRef<InstanceType<typeof CompanyTools>>(),
    form = shallowRef<InstanceType<typeof PlanForm>>();
  const loading = ref(false),
    exporting = ref(false),
    switching = ref(false),
    failed = ref(false);
  const busy = computed(() => loading.value || exporting.value || switching.value || !!form.value?.busy);
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const canCreate = computed(() => add('PERSON') || add('MACHINE'));
  const keys = computed(() => fields.filter(view));
  const keywords = computed(() => searchable.filter(view));
  const keywordHint = computed(() => keywords.value.map((key) => labels[key]).join(' / '));
  const list = useRecordList<Plan>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      if (!detail(row)) return;
      const show = () => form.value?.open(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => keys.value.some((key) => key === col.dataIndex));
  }
  const base = computed(() => {
    const values: Record<string, string> = {};
    if (keywords.value.length && query.keyword) values.keyword = query.keyword.trim();
    if (view('status') && isStatus(query.status)) values.status = query.status;
    if (isMode(query.mode) && readable(query.mode)) values.mode = query.mode;
    return values;
  });
  let sequence = 0;
  async function reload(retain = false): Promise<boolean> {
    if (!can('query')) return false;
    const token = ++sequence,
      session = captureSession();
    const current = () => token === sequence && isCurrentSession(session) && can('query');
    const params: PlanQuery = retain && applied.value ? { ...applied.value, pageNum: query.pageNum } : {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keyword: base.value.keyword,
      status: view('status') && isStatus(query.status) ? query.status : undefined,
      mode: isMode(query.mode) && readable(query.mode) ? query.mode : undefined,
      mpsId: view('mpsId') ? query.mpsId : undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map((filter) => ({ ...filter })),
      headerSort: query.headerSort ? { ...query.headerSort } : undefined,
    };
    if (!retain) {
      list.clear();
      list.locate(undefined);
    }
    if (!retain) applied.value = undefined;
    failed.value = false;
    loading.value = true;
    try {
      const { data } = await api.queryPage(params);
      if (!current()) return false;
      // 返回行必须仍符合用户确认的筛选条件。
      if (data.list.some((row) => (params.mode && row.mode !== params.mode) || (params.mpsId && row.mpsId !== params.mpsId) || (params.status && row.status !== params.status))) {
        throw new Error('工位方案归属已变化');
      }
      total.value = Number(data.total);
      if (!data.list.length && query.pageNum > 1 && total.value <= (query.pageNum - 1) * query.pageSize) {
        query.pageNum = Math.max(1, Math.ceil(total.value / query.pageSize));
        return await reload(retain);
      }
      rows.value = data.list;
      applied.value = params;
      return true;
    } catch (error) {
      if (!current()) return false;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function page(pageNum: number, pageSize: number) {
    if (switching.value || exporting.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const search = () => page(1, query.pageSize);
  const refresh = () => page(query.pageNum, query.pageSize);
  const saved = (id?: Id) => {
    void list.refreshAfterSave(() => reload(true), id);
  };
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.keyword = keywords.value.length ? values.keyword?.slice(0, 100) : undefined;
    query.status = view('status') && isStatus(values.status) ? values.status : undefined;
    query.mode = isMode(values.mode) && readable(values.mode) ? values.mode : undefined;
    query.mpsId = undefined;
    filter(extensionFilter);
  }
  async function download() {
    if (blocked.value || !can('export') || !applied.value) return;
    exporting.value = true;
    const session = captureSession();
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1 });
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  async function downloadLines() {
    const id = list.single?.id;
    if (!id || blocked.value || !can('export') || !detail(list.single) || !view('lines') || !view('stepId')) return;
    exporting.value = true;
    const session = captureSession();
    try {
      await api.exportLines(id);
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  function confirmAction(action: Transition) {
    const name = pending[action];
    const row = list.single;
    if (blocked.value || !row || !permitted(action, row)) return;
    const session = captureSession(),
      revision = epoch.value;
    const current = () => revision === epoch.value && isCurrentSession(session);
    const input = { id: row.id, version: row.version };
    switching.value = true;
    Modal.confirm({
      title: '确认' + name + (view(primary) && row[primary] ? '「' + row[primary] + '」' : '当前' + title) + '？',
      okText: name,
      cancelText: '取消',
      okType: action === 'void' ? 'danger' : 'primary',
      async onOk() {
        if (!current() || !permitted(action, row) || row.id !== input.id || row.version !== input.version) return;
        try {
          await api.transition(action, input);
          if (current()) message.success('已' + name);
        } catch (error) {
          if (current()) {
            if (!readSaveFailure(error).code) message.warning(name + '结果未知，请刷新核对，不要重复提交');
            errorReporter.captureError(error);
          }
        } finally {
          if (current()) await reload();
        }
      },
      afterClose() {
        switching.value = false;
      },
    });
  }
  watch(
    [
      () => user.sessionGeneration,
      () => user.permissionVersion,
      () => can('query'),
      () => availableModes.value.map((entry) => entry.value).join(','),
      () => keys.value.join(','),
      () => fields.filter((key) => user.canEditField(resource, key)).join(','),
      () => fields.filter((key) => user.canEditField(resource + 'Create', key)).join(','),
    ],
    () => {
      sequence++;
      epoch.value++;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      list.clear();
      applied.value = undefined;
      columns.value = keys.value.map((dataIndex) => ({
        dataIndex,
        key: dataIndex,
        title: labels[dataIndex],
        ellipsis: true,
        width: dataIndex.endsWith('Time') ? 185 : ['mpsId', 'teamId', 'groupId', 'remark'].includes(dataIndex) ? 205 : 155,
        headerQuery: ['mpsId', 'teamId', 'groupId', 'mode', 'status'].includes(dataIndex) ? 'resize' : true,
      }));
      Object.assign(query, {
        pageNum: 1,
        keyword: undefined,
        status: undefined,
        mode: undefined,
        mpsId: undefined,
        headerFilters: undefined,
        headerSort: undefined,
        extensionFilter: undefined,
      });
      void reload();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    sequence++;
    epoch.value++;
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...orderColumns.value, ...teamColumns.value, ...groupColumns.value],
  );
  const linked = (key: 'teamId' | 'groupId' | 'mpsId') => view(key) && referenceVisible(key) && !loading.value && !failed.value;
  const { columns: orderColumns } = useReferenceFields<Plan>({
    source: 'mpsOrder', label: '生产制单', slot: 'mpsId', rows: () => rows.value, id: (row) => row.mpsId,
    enabled: () => linked('mpsId'),
  });
  const { columns: teamColumns } = useReferenceFields<Plan>({
    source: 'personnelTeam', label: '生产班组', slot: 'teamId', rows: () => rows.value, id: (row) => row.teamId,
    enabled: () => linked('teamId'),
  });
  const { columns: groupColumns } = useReferenceFields<Plan>({
    source: 'workstationEquipment', label: '设备组', slot: 'groupId', rows: () => rows.value, id: (row) => row.groupId,
    enabled: () => linked('groupId'),
  });
</script>
