<template>
  <section v-if="can('query')" class="development-list">
    <a-form class="query-form" :model="query" :disabled="blocked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name')" class="query-form-item" label="开发面料">
          <a-input v-model:value="query.name" :maxlength="120" allow-clear placeholder="输入开发面料名称" />
        </a-form-item>
        <a-form-item v-if="view('materialId')" class="query-form-item" label="关联面料">
          <div class="picker">
            <a-button class="browse" :title="chosen || '选择关联面料'" :disabled="blocked" @click="browsing = true"
              ><span class="browse-label">{{ chosen || '选择关联面料' }}</span
              ><SearchOutlined
            /></a-button>
            <a-button v-if="query.materialId" type="text" aria-label="清空面料" @click="pick()"><CloseOutlined /></a-button>
          </div>
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="options" width="128px" placeholder="全部状态" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset()"><ReloadOutlined />重置</a-button>
            <QuickFilter :key="epoch" :module="resource" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="reset" />
          </a-space>
        </a-form-item>
      </a-row>
      <ReferenceValues
        v-if="query.materialId && view('materialId')"
        source="materialItem"
        label="已选面料现值"
        :id="query.materialId"
        :enabled="view('materialId')"
        view="list"
        inline
      />
    </a-form>
    <a-card :bordered="false" size="small">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="form?.open()"><PlusOutlined />新增</a-button>
          <a-button v-if="canChooseTemporary()" :disabled="blocked" @click="form?.open(undefined, true)">待开发面料</a-button>
          <a-button v-if="canCreateTemporary()" :disabled="blocked" @click="creating = true">新增临时面料</a-button>
          <a-button v-if="canManageTemporary()" :disabled="blocked" @click="managing = true">临时面料档案</a-button>
          <a-button :disabled="busy || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-for="op in visibleActions" :key="op" :disabled="blocked || !allow(op, list.single)" @click="transition(op)">{{
            actions[op]
          }}</a-button>
          <a-button v-if="can('history')" :disabled="blocked || !list.single" @click="showHistory">变更记录</a-button>
          <a-button
            v-if="can('export')"
            v-privilege="'material:development:export'"
            :disabled="blocked || !applied"
            :loading="exporting"
            @click="download"
            >导出</a-button
          >
          <CompanyTools
            ref="company"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="form?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_DEVELOPMENT"
            :refresh="refresh"
            @columns-state="referenceSettingsChanged"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-alert v-if="cannotRevoke" type="info" show-icon message="此开发单有已入档明细，审核后不能撤审。" />
      <a-alert v-if="failed" type="error" show-icon message="开发单加载失败，请刷新重试" />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        size="small"
        bordered
        :columns="personalListColumns"
        :data-source="rows"
        :pagination="false"
        :query="query"
        :loading="loading || running"
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'number'" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'status' && text" :color="text === 'DRAFT' ? 'gold' : text === 'APPROVED' ? 'green' : undefined">{{
            stateName(record)
          }}</a-tag>
          <template v-else-if="column.dataIndex === 'materialId'">
            <a v-if="record.materialId && view('materialId')" @click.stop="showMaterial(record)" @dblclick.stop>{{ materialLabel(record) }}</a>
            <span v-else>—</span>
          </template>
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
    <MaterialReference v-if="source && view('materialId')" :key="source.key" :material-id="source.id" />
    <DevelopmentForm ref="form" :key="epoch" :navigation="list.navigation" @reload-list="saved" />
    <FabricBrowser v-if="browsing && view('materialId')" :value="query.materialId" @close="browsing = false" @pick="pick" />
    <TemporaryForm v-if="creating && canCreateTemporary()" @close="creating = false" />
    <TemporaryBrowser v-if="managing && canManageTemporary()" manage @close="managing = false" />
    <a-modal v-model:open="historyVisible" title="开发单变更记录" :footer="null">
      <a-empty v-if="!history.length" description="暂无变更记录" />
      <a-list v-else :data-source="history" size="small">
        <template #renderItem="{ item }"
          ><a-list-item>{{ item.occurTime }} {{ item.operation }}</a-list-item></template
        >
      </a-list>
    </a-modal>
  </section>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef, reactive, watch, onBeforeUnmount, defineAsyncComponent } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined, CloseOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, getSessionGeneration, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import FabricBrowser from '/@/views/business/material/development/components/fabric-browser.vue';
  import TemporaryBrowser from '/@/views/business/material/development/components/temporary-browser.vue';
  import { developmentApi as api } from '/@/api/business/material/development/development-api';
  import type { DevelopmentVO, DevelopmentQuery, DevelopmentHistory } from '/@/api/business/material/development/development-model';
  import {
    resource,
    title,
    developmentAccess,
    materialLabel,
    states,
    actions,
    type Action,
  } from '/@/constants/business/material/development/development-const';
  import DevelopmentForm from '/@/views/business/material/development/form.vue';
  import TemporaryForm from '/@/views/business/material/development/components/temporary-form.vue';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'MaterialDevelopmentList' });
  const MaterialReference = defineAsyncComponent(() => import('/@/views/business/material/development/components/material-reference.vue'));
  const user = useUserStore();
  const { can, view, allow, canCreateTemporary, canChooseTemporary, canManageTemporary, canLines } = developmentAccess(user);
  const options = Object.entries(states).map(([value, desc]) => ({ value, desc }));
  const stateName = (row: DevelopmentVO) => row.status && states[row.status];
  const rows = ref<DevelopmentVO[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0);
  const company = shallowRef<InstanceType<typeof CompanyTools>>(),
    form = shallowRef<InstanceType<typeof DevelopmentForm>>();
  const query = reactive<DevelopmentQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const chosen = ref('');
  const base = computed<Record<string, string>>(() => {
    const values: Record<string, string> = {};
    if (view('status') && query.status) values.status = query.status;
    if (view('name') && query.name) values.name = query.name;
    return values;
  });
  const applied = shallowRef<DevelopmentQuery>();
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    running = ref(false),
    epoch = ref(0);
  const historyVisible = ref(false),
    history = ref<DevelopmentHistory[]>([]);
  const arranged = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => displayColumns.value,
  );
  const materialFields = useReferenceFields<DevelopmentVO>({
    source: 'materialItem',
    label: '关联面料现值',
    slot: 'developmentMaterial',
    rows: () => rows.value,
    id: (row) => row.materialId,
    enabled: () => !failed.value && view('materialId') && referenceVisible('materialId'),
  });
  const displayColumns = computed(() => [
    ...arranged.value,
    ...materialFields.columns.value.map((column) => ({ ...column, headerQuery: 'resize' as const })),
  ]);
  const creating = ref(false),
    managing = ref(false),
    browsing = ref(false);
  const busy = computed(
    () => loading.value || running.value || exporting.value || creating.value || managing.value || browsing.value || !!form.value?.busy
  );
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const list = useRecordList<DevelopmentVO>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.open(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  const visibleActions = computed(() => (view('status') ? (Object.keys(actions) as Action[]).filter(can) : []));
  const cannotRevoke = computed(() => view('status') && can('revoke') && list.single?.status === 'APPROVED' && list.single.revokeAllowed === false);
  function transition(op: Action) {
    const row = list.single;
    if (!row || blocked.value || !allow(op, row)) return;
    const session = captureSession(),
      revision = epoch.value;
    Modal.confirm({
      title: '确认' + actions[op] + '所选开发单？',
      content: [
        view('number') ? row.number : undefined,
        op === 'approve' && canLines() ? '如需正式入档，请先办完所有需入档的明细。已有入档明细的开发单审核后不能撤审。' : undefined,
      ]
        .filter(Boolean)
        .join(' · '),
      async onOk() {
        if (
          blocked.value ||
          !isCurrentSession(session) ||
          revision !== epoch.value ||
          list.single?.id !== row.id ||
          list.single.version !== row.version ||
          !allow(op, list.single)
        )
          return;
        running.value = true;
        try {
          await api[op]({ id: row.id, version: row.version });
          if (isCurrentSession(session) && revision === epoch.value) {
            message.success(actions[op] + '成功');
            await saved(row.id);
          }
        } catch (error) {
          if (isCurrentSession(session)) errorReporter.captureError(error);
        } finally {
          running.value = false;
        }
      },
    });
  }
  const source = shallowRef<{ id: Id; key: number }>();
  let sourceKey = 0;
  async function showMaterial(row: DevelopmentVO) {
    if (blocked.value || !view('materialId') || !row.materialId) return;
    const session = captureSession(),
      revision = epoch.value;
    running.value = true;
    try {
      const { data } = await api.queryDetail(row.id);
      if (revision !== epoch.value || !isCurrentSession(session) || !view('materialId')) return;
      if (data.version !== row.version || data.materialId !== row.materialId) {
        message.warning('开发单已变化，请刷新后重试');
        return;
      }
      source.value = { id: row.materialId, key: ++sourceKey };
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      running.value = false;
    }
  }
  async function showHistory() {
    const row = list.single;
    if (!row || blocked.value || !can('history')) return;
    const session = captureSession(),
      revision = epoch.value;
    running.value = true;
    try {
      const result = await api.history(row.id);
      if (!isCurrentSession(session) || revision !== epoch.value) return;
      history.value = result.data;
      historyVisible.value = true;
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      running.value = false;
    }
  }
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (column) => view(column.dataIndex));
  }
  let request = 0;
  const saved = (id?: Id) => list.refreshAfterSave(() => reload(true), id);
  async function reload(afterSave = false) {
    if (!can('query')) return false;
    const seq = ++request,
      session = captureSession();
    const params = { ...(afterSave && applied.value ? applied.value : query) };
    loading.value = true;
    failed.value = false;
    if (!afterSave) {
      applied.value = undefined;
      list.clear();
      list.locate(undefined);
    }
    try {
      const { data } = await api.queryPage(params);
      if (seq !== request || !isCurrentSession(session)) return false;
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = params;
    } catch (error) {
      if (seq !== request || !isCurrentSession(session)) return false;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
      return false;
    } finally {
      if (seq === request) loading.value = false;
    }
  }
  async function page(pageNum: number, pageSize: number) {
    if (exporting.value || running.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum: pageSize === query.pageSize ? pageNum : 1, pageSize });
    await reload();
  }
  const refresh = () => page(query.pageNum, query.pageSize);
  function search() {
    void page(1, query.pageSize);
  }
  function pick(id?: Id, code?: string, name?: string) {
    if (blocked.value || !view('materialId')) return;
    query.materialId = id;
    chosen.value = [code, name].filter(Boolean).join(' · ');
    search();
  }
  function filter(value?: string) {
    query.extensionFilter = value;
    search();
  }
  function clear() {
    chosen.value = '';
    Object.assign(query, {
      pageNum: 1,
      name: undefined,
      materialId: undefined,
      status: undefined,
      extensionFilter: undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
  }
  function reset(values: Record<string, string> = {}, ext?: string) {
    clear();
    query.name = view('name') ? values.name : undefined;
    query.status = view('status') && options.some((o) => o.value === values.status) ? (values.status as DevelopmentQuery['status']) : undefined;
    filter(ext);
  }
  async function download() {
    if (blocked.value || !can('export') || !applied.value) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1, pageSize: PAGE_SIZE });
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, can('query'), getSessionGeneration()],
    () => {
      ++epoch.value;
      ++request;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      applied.value = undefined;
      source.value = undefined;
      creating.value = false;
      managing.value = browsing.value = false;
      historyVisible.value = false;
      history.value = [];
      clear();
      list.clear();
      columns.value = Object.entries(title)
        .filter(([key]) => view(key))
        .map(([dataIndex, label]) => ({
          dataIndex,
          title: label,
          width: ['materialId', 'number', 'name', 'technique', 'demand', 'remark', 'createTime', 'updateTime'].includes(dataIndex) ? 210 : 135,
          ellipsis: true,
          headerQuery: ['materialId', 'status', 'createByName', 'updateByName'].includes(dataIndex) ? 'resize' : true,
        }));
      void reload();
    },
    { immediate: true }
  );
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) void page(1, PAGE_SIZE);
    }
  );
  onBeforeUnmount(() => {
    ++request;
    ++epoch.value;
  });
</script>
<style scoped>
  .development-list {
    min-width: 0;
    container-type: inline-size;
  }
  .picker {
    display: flex;
    min-width: 0;
    width: 220px;
    max-width: 100%;
  }
  .picker > :first-child {
    flex: 1;
    min-width: 0;
  }
  .browse {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .browse-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
