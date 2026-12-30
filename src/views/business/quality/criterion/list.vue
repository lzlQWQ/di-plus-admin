<template>
  <section v-if="can('query')" class="quality-criterion">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name')" class="query-form-item" label="检验参数名称"
          ><a-input v-model:value.trim="query.keyword" :maxlength="64" allow-clear placeholder="输入检验参数名称"
        /></a-form-item>
        <a-form-item v-if="view('kind')" class="query-form-item" label="检验参数类型"
          ><EnumSelect v-model:value="query.kind" :options="kindOptions" width="150px" placeholder="全部类型" :disabled="busy" @change="search"
        /></a-form-item>
        <a-form-item v-if="view('disabledFlag')" class="query-form-item" label="状态"
          ><BooleanSelect v-model:value="query.disabledFlag" true-label="停用" false-label="启用" placeholder="全部状态" @change="search"
        /></a-form-item>
        <a-form-item v-if="view('parentId') && query.parentId" class="query-form-item" label="上级">
          <a-tag closable @close="reset">{{ parentName }}</a-tag>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter :module="resource" :key="epoch" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-typography-paragraph v-if="view('kind')" type="secondary"
      >按项目类别维护检验项目和级别值域，按工艺节点维护检验内容和不良定义。选中记录后可查看下级。</a-typography-paragraph
    >
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="form?.showModal()"><PlusOutlined />新建</a-button>
          <a-button :disabled="busy || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button
            v-if="can('add') && view('kind')"
            :disabled="blocked || !list.single"
            @click="list.single && form?.showModal(list.single.id, true)"
            >复制新增</a-button
          >
          <a-button
            v-if="treeAllowed('CATEGORY') || treeAllowed('CRAFT')"
            :disabled="blocked || !treeAllowed(list.single?.kind) || list.single?.disabledFlag !== false"
            title="请选择一个启用的项目类别或工艺节点"
            @click="list.single && tree?.showModal(list.single)"
            >复制整树</a-button
          >
          <a-button v-if="view('parentId')" :disabled="blocked || !list.single?.kind || ['LEVEL', 'BAD'].includes(list.single.kind)" @click="children"
            >查看下级</a-button
          >
          <a-button
            v-if="can('status') && view('disabledFlag')"
            :disabled="blocked || !statusAllowed(list.single)"
            :loading="switching"
            @click="switchStatus"
          >
            {{ list.single?.disabledFlag ? '启用' : '停用' }}
          </a-button>
          <a-button
            v-if="can('export')"
            v-privilege="'quality:criterion:export'"
            :loading="exporting"
            :disabled="blocked || !applied"
            @click="download"
            >导出</a-button
          >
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
            :key="epoch"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.QUALITY_CRITERION"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="检验参数列表加载失败，请重新查询" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        @query-change="search"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
      >
        <template #bodyCell="{ record, column }">
          <a v-if="column.dataIndex === 'name' && record.name" @click.stop="list.open(record)" @dblclick.stop>{{ record.name }}</a>
          <a
            v-else-if="column.dataIndex === 'parentId' && view('parentId') && record.parentName && record.parentId"
            @click.stop="!blocked && form?.showModal(record.parentId)"
            @dblclick.stop
            >{{ record.parentName }}</a
          >
          <a-tag v-else-if="column.dataIndex === 'disabledFlag' && record.disabledFlag != null" :color="record.disabledFlag ? 'default' : 'green'">{{
            display(record, 'disabledFlag')
          }}</a-tag>
          <template v-else-if="fields.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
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
    <CriterionForm ref="form" :key="'form' + epoch" :navigation="list.navigation" @saved="saved" />
    <CriterionTreeCopy ref="tree" :key="'tree' + epoch" @saved="saved" @open-root="form?.showModal($event)" />
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, ref, reactive, shallowRef, nextTick, watch, onBeforeUnmount } from 'vue';
  import type { Id } from '/@/types/id';
  import { Modal, message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { qualityCriterionApi as api } from '/@/api/business/quality/criterion/criterion-api';
  import type { QualityCriterionVO, CriterionQuery, CriterionKind } from '/@/api/business/quality/criterion/criterion-model';
  import {
    resource,
    criterionAccess,
    kindOptions,
    fields,
    labels,
    display,
    uncertain,
  } from '/@/constants/business/quality/criterion/criterion-const';
  import CriterionForm from '/@/views/business/quality/criterion/form.vue';
  import CriterionTreeCopy from '/@/views/business/quality/criterion/components/criterion-tree-copy.vue';

  defineOptions({ name: 'QualityCriterionList' });
  const user = useUserStore(),
    { can, view, statusAllowed, treeAllowed } = criterionAccess(user);
  const query = reactive<CriterionQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = shallowRef<CriterionQuery>();
  const rows = ref<QualityCriterionVO[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0);
  const form = shallowRef<InstanceType<typeof CriterionForm>>();
  const tree = shallowRef<InstanceType<typeof CriterionTreeCopy>>();
  const company = shallowRef<InstanceType<typeof CompanyTools>>();
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    switching = ref(false),
    epoch = ref(0);
  const busy = computed(() => loading.value || exporting.value || switching.value || !!form.value?.busy || !!tree.value?.isOpen);
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const list = useRecordList<QualityCriterionVO>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.showModal(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  const keys = computed(() => fields.filter(view));
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => keys.value.some((key) => key === c.dataIndex));
  }
  const base = computed(() => {
    const result: Record<string, string> = {};
    if (view('name') && query.keyword) result.keyword = query.keyword.trim();
    if (view('kind') && query.kind) result.kind = query.kind;
    if (view('disabledFlag') && query.disabledFlag != null) result.disabledFlag = String(query.disabledFlag);
    return result;
  });
  let request = 0;
  function reload() {
    return fetchRows(false);
  }
  async function fetchRows(afterSave: boolean) {
    if (!can('query')) return;
    const token = ++request,
      session = captureSession();
    const params: CriterionQuery = {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keyword: base.value.keyword,
      kind: base.value.kind as CriterionKind | undefined,
      disabledFlag: view('disabledFlag') ? query.disabledFlag : undefined,
      parentId: view('parentId') ? query.parentId : undefined,
      extensionFilter: query.extensionFilter,
      headerSort: query.headerSort,
      headerFilters: query.headerFilters,
    };
    applied.value = undefined;
    if (!afterSave) {
      list.clear();
      list.locate(undefined);
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page(params);
      if (token !== request || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = params;
    } catch (error) {
      if (token !== request || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (token === request) loading.value = false;
    }
  }
  const saved = (id?: Id) => list.refreshAfterSave(() => nextTick(() => fetchRows(true)), id);
  async function page(pageNum: number, pageSize: number) {
    if (tree.value?.isOpen || switching.value || exporting.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const refresh = () => page(query.pageNum, query.pageSize);
  const search = () => page(1, query.pageSize);
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    parentName.value = '';
    Object.assign(query, { parentId: undefined, headerFilters: undefined, headerSort: undefined });
    query.keyword = view('name') ? values.keyword?.slice(0, 64) : undefined;
    query.kind = view('kind') && kindOptions.some((o) => o.value === values.kind) ? (values.kind as CriterionKind) : undefined;
    query.disabledFlag = view('disabledFlag') && ['true', 'false'].includes(values.disabledFlag) ? values.disabledFlag === 'true' : undefined;
    filter(extensionFilter);
  }
  function reset() {
    defaults({});
  }
  const parentName = ref('');
  function children() {
    const row = list.single;
    if (!row?.kind || !view('parentId') || blocked.value) return;
    parentName.value = row.name || '';
    Object.assign(query, {
      parentId: row.id,
      keyword: undefined,
      kind: undefined,
      disabledFlag: undefined,
      extensionFilter: undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
    void search();
  }
  async function download() {
    if (blocked.value || !applied.value || !can('export')) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1 });
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  function switchStatus() {
    const row = list.single;
    if (blocked.value || !row || !statusAllowed(row)) return;
    const session = captureSession(),
      revision = epoch.value;
    const valid = () => revision === epoch.value && isCurrentSession(session);
    switching.value = true;
    Modal.confirm({
      title: '确认' + (row.disabledFlag ? '启用' : '停用') + (view('name') && row.name ? '「' + row.name + '」' : '当前记录') + '？',
      content: row.disabledFlag ? '启用时将复核所属上级。' : '停用后不可新增引用，历史检验内容保留。',
      okText: '确认',
      cancelText: '取消',
      async onOk() {
        if (!valid() || !statusAllowed(row)) return;
        try {
          await api.status(row);
          if (valid()) message.success('状态已更新');
        } catch (error) {
          if (!valid()) return;
          errorReporter.captureError(error);
          if (uncertain(error)) message.warning('操作结果或版本已变化，请刷新核对');
        } finally {
          if (valid()) await reload();
        }
      },
      afterClose() {
        switching.value = false;
      },
    });
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, can('query'), keys.value.join(',')],
    () => {
      ++request;
      ++epoch.value;
      loading.value = false;
      applied.value = undefined;
      rows.value = [];
      parentName.value = '';
      total.value = 0;
      list.clear();
      columns.value = keys.value.map((dataIndex) => ({
        title: labels[dataIndex],
        key: dataIndex,
        dataIndex,
        ellipsis: true,
        width: dataIndex === 'remark' ? 310 : ['name', 'parentId'].includes(dataIndex) ? 205 : dataIndex.endsWith('Time') ? 185 : 135,
        headerQuery: [
          'name',
          'kind',
          'nameEn',
          'sortOrder',
          'accepted',
          'remark',
          'disabledFlag',
          'physicalType',
          'physicalMin',
          'physicalMax',
        ].includes(dataIndex)
          ? true
          : 'resize',
      }));
      Object.assign(query, {
        pageNum: 1,
        keyword: undefined,
        kind: undefined,
        parentId: undefined,
        disabledFlag: undefined,
        extensionFilter: undefined,
        headerSort: undefined,
        headerFilters: undefined,
      });
      void reload();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    ++request;
    ++epoch.value;
  });

  const displayedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    {
      source: 'qualityCriterion', label: '上级', slot: 'parentId',
      enabled: () => view('parentId') && includesColumn('parentId'), id: row => row.parentId,
    },
    {
      source: 'qualityCriterion', label: '其他上级', slot: 'extraParentIds',
      enabled: () => view('extraParentIds') && includesColumn('extraParentIds'), id: row => row.extraParentIds,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);
</script>
<style scoped>
  .quality-criterion {
    min-width: 0;
    container-type: inline-size;
  }
</style>
