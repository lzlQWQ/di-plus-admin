<template>
  <section v-if="can('query')">
    <a-form :model="query" class="query-form" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="keywords.length" class="query-form-item" label="关键词">
          <a-input v-model:value.trim="query.keyword" allow-clear :maxlength="100" :placeholder="keywordHint" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="启用状态">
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
      <div v-if="parent && relation()" class="parent-title">
        <a-button :disabled="blocked" @click="back">返回设备组</a-button>
        <strong>{{ parent.name }}</strong>
        <span>设备组状态 · {{ display(parent, 'status') }}</span>
      </div>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked || !canCreate" data-design-button="新建" @click="form?.open()">
            <PlusOutlined />{{ parent ? '新增机台' : '新建设备组' }}
          </a-button>
          <a-button :disabled="blocked || !list.single" data-design-button="详情" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="can('update')" :disabled="blocked || !permitted('update', list.single)" data-design-button="编辑"
            @click="list.single && list.open(list.single)">编辑</a-button>
          <a-button v-if="!parent && relation()" :disabled="blocked || !list.single" data-design-button="明细" @click="children">查看机台</a-button>
          <a-button v-if="can('delete')" danger :disabled="blocked || !permitted('delete', list.single)" data-design-button="删除" @click="confirmAction">删除</a-button>
          <a-button v-if="can('export')" v-privilege="'workstation:equipment:export'" data-design-button="导出" :loading="exporting"
            :disabled="blocked || !applied" @click="download">导出</a-button>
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
          <a v-if="column.dataIndex === primary && record[primary]" @click.stop="list.open(record)" @dblclick.stop>{{ record[primary] }}</a>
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
    <EquipmentForm
      :key="'form' + epoch"
      ref="form"
      :parent="parent"
      :navigation="form?.recordId === list.current?.id ? list.navigation : undefined"
      @saved="saved"
    />
  </section>
  <a-alert v-else-if="user.permissionsReady" type="warning" show-icon message="无权查询设备组与机台" />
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
  import type { Equipment, EquipmentParent, EquipmentQuery } from '/@/api/business/workstation/equipment/equipment-model';
  import type { Id } from '/@/types/id';
  import { equipmentApi as api } from '/@/api/business/workstation/equipment/equipment-api';
  import { isStatus, statusOptions } from '/@/constants/business/workstation/equipment/equipment-const';
  import { access, display, labels, fields, parentOf, resource, title, searchable } from './rules';
  import EquipmentForm from './form.vue';

  const user = useUserStore();
  const { view, can, add, relation, permitted } = access(user);
  const parent = shallowRef<EquipmentParent>();
  const primary = 'code';
  const tableId = computed(() => parent.value ? TABLE_ID_CONST.BUSINESS.WORKSTATION_EQUIPMENT_DETAIL : TABLE_ID_CONST.BUSINESS.WORKSTATION_EQUIPMENT);
  const query = reactive<EquipmentQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = shallowRef<EquipmentQuery>();
  const rows = ref<Equipment[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0),
    epoch = ref(0);
  const company = shallowRef<InstanceType<typeof CompanyTools>>(),
    form = shallowRef<InstanceType<typeof EquipmentForm>>();
  const loading = ref(false),
    exporting = ref(false),
    switching = ref(false),
    failed = ref(false);
  const busy = computed(() => loading.value || exporting.value || switching.value || !!form.value?.busy);
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const canCreate = computed(() => add(parent.value));
  const keys = computed(() => fields.filter((key) => view(key) && (key !== 'parentId' || (!!parent.value && relation()))));
  const keywords = computed(() => searchable.filter(view));
  const keywordHint = computed(() => keywords.value.map((key) => labels[key]).join(' / '));
  const list = useRecordList<Equipment>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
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
    return values;
  });
  let sequence = 0;
  async function reload(retain = false): Promise<boolean> {
    if (!can('query')) return false;
    const token = ++sequence,
      session = captureSession();
    const current = () => token === sequence && isCurrentSession(session) && can('query');
    const params: EquipmentQuery = retain && applied.value ? { ...applied.value, pageNum: query.pageNum } : {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keyword: base.value.keyword,
      status: view('status') && isStatus(query.status) ? query.status : undefined,
      parentId: parent.value?.id,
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
      // 旧层级或错层记录不能显示在新列表，也不能进入本次选择和导出。
      if (data.list.some((row) => (row.parentId ?? undefined) !== params.parentId || (params.status && row.status !== params.status))) {
        throw new Error('设备档案归属已变化');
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
  async function children() {
    const selected = list.single;
    if (blocked.value || parent.value || !relation() || !selected) return;
    const session = captureSession(), revision = epoch.value;
    switching.value = true;
    try {
      const loaded = (await api.queryDetail(selected.id)).data;
      if (!isCurrentSession(session) || epoch.value !== revision || !relation() || selected.id !== list.single?.id) return;
      const source = parentOf(selected, loaded);
      if (!source) {
        message.warning('设备组已变化，请刷新后重新选择');
        return;
      }
      parent.value = source;
    } catch (error) {
      if (isCurrentSession(session) && epoch.value === revision) errorReporter.captureError(error);
    } finally {
      switching.value = false;
    }
  }
  function back() {
    if (!blocked.value) parent.value = undefined;
  }
  function confirmAction() {
    const row = list.single;
    if (blocked.value || !row || !permitted('delete', row)) return;
    const session = captureSession(),
      revision = epoch.value;
    const current = () => revision === epoch.value && isCurrentSession(session);
    const input = { id: row.id, version: row.version };
    switching.value = true;
    Modal.confirm({
      title: '确认删除' + (view(primary) && row[primary] ? '「' + row[primary] + '」' : '当前' + title) + '？',
      okText: '删除',
      cancelText: '取消',
      okType: 'danger',
      async onOk() {
        if (!current() || !permitted('delete', row) || row.id !== input.id || row.version !== input.version) return;
        try {
          await api.remove(input);
          if (current()) message.success('已删除');
        } catch (error) {
          if (current()) {
            if (!readSaveFailure(error).code) message.warning('删除结果未知，请刷新核对，不要重复提交');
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
  watch([() => user.sessionGeneration, () => user.permissionVersion, relation], () => {
    // 权限代次变化后不可保留上级名称、主键与旧选择。
    parent.value = undefined;
  });
  watch(
    [
      () => parent.value?.id,
      () => user.sessionGeneration,
      () => user.permissionVersion,
      () => can('query'),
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
        width: dataIndex.endsWith('Time') ? 185 : ['specification', 'stationNo', 'remark', 'parentId'].includes(dataIndex) ? 205 : 155,
        headerQuery: ['createBy', 'updateBy', 'parentId', 'status'].includes(dataIndex) ? 'resize' : true,
      }));
      Object.assign(query, {
        pageNum: 1,
        keyword: undefined,
        status: undefined,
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
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...parentFields.value],
  );
  const { columns: parentFields } = useReferenceFields<Equipment>({
    source: resource, label: '所属设备组', slot: 'parent', rows: () => rows.value, id: (row) => row.parentId,
    enabled: () => !!parent.value && relation() && referenceVisible('parentId') && !loading.value && !failed.value,
  });
</script>

<style scoped>
  .parent-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 12px;
    overflow-wrap: anywhere;
  }
</style>
