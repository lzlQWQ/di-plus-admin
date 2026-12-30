<template>
  <div v-if="allowed" class="product-catalog material-catalog">
    <aside v-if="wide && canTree" class="archive-tree" aria-label="供货分类路径">
      <strong>供货分类</strong>
      <a-input v-model:value="locate" allow-clear placeholder="按分类名称定位" />
      <a-button :type="selected ? 'default' : 'primary'" :disabled="locked" @click="choose()">全部分类</a-button>
      <a-button v-if="treeError" type="link" @click="loadTree">加载失败，重新加载分类</a-button>
      <a-tree
        v-else-if="treeRows.length"
        :key="locate"
        block-node
        default-expand-all
        :tree-data="treeRows"
        :disabled="locked"
        :selected-keys="selected ? [selected] : []"
        @select="selectNode"
      >
        <template #title="node">
          {{ node.title }} <span v-if="directoryText(node.value)" class="reference">{{ directoryText(node.value) }}</span>
        </template>
      </a-tree>
      <a-empty v-else-if="!treeBusy" description="没有匹配的分类" />
    </aside>
    <a-form class="query-form" :model="query" :disabled="locked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="!wide && canTree" class="query-form-item" label="分类路径">
          <a-tree-select
            :value="selected"
            :tree-data="tree.nodes"
            v-bind="treeScrollProps(tree.nodes)"
            :loading="treeBusy"
            allow-clear
            show-search
            tree-node-filter-prop="title"
            style="width: 200px"
            placeholder="全部分类"
            tree-default-expand-all
            @dropdown-visible-change="treeExpanded = $event"
            @change="choose"
          >
            <template #title="node">
              {{ node.title }} <span v-if="directoryText(node.value)" class="reference">{{ directoryText(node.value) }}</span>
            </template>
          </a-tree-select>
          <span v-if="directoryText(selected)" class="reference">{{ directoryText(selected) }}</span>
          <a-button v-if="treeError" type="link" @click="loadTree">重新加载</a-button>
        </a-form-item>
        <a-form-item v-if="['code', 'name', 'firstName', 'mainName', 'remark'].some(view)" class="query-form-item" label="关键字">
          <a-input v-model:value.trim="query.keyword" allow-clear placeholder="编码、名称或备注" :maxlength="200" style="width: 180px" />
        </a-form-item>
        <a-form-item v-if="view('importance')" class="query-form-item" label="重要性">
          <a-select v-model:value="query.importance" allow-clear :options="importanceOptions" style="width: 100px" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="view('enabled')" class="query-form-item" label="状态">
          <BooleanSelect v-model:value="query.enabled" true-label="启用" false-label="停用" placeholder="全部" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit"
              ><template #icon><SearchOutlined /></template>查询</a-button
            >
            <a-button @click="reset"
              ><template #icon><ReloadOutlined /></template>重置</a-button
            >
          </a-space>
        </a-form-item>
        <a-form-item class="query-form-item">
          <QuickFilter module="srmDirectory" :value="query.extensionFilter" @apply="applyFilter" />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="locked" @click="form?.showModal(undefined, creationPath)">
            <template #icon><PlusOutlined /></template>新建
          </a-button>
          <a-button :disabled="locked || !list.single" :title="singleHint" @click="detail">详情</a-button>
          <template v-if="can('status') && user.canEditField('srmDirectory', 'enabled')">
            <a-button
              v-for="flag in [true, false]"
              :key="flag ? 'on' : 'off'"
              :danger="!flag"
              :disabled="locked || !targets(flag).length"
              :title="targets(flag).length ? undefined : '请选择状态符合的分类'"
              @click="toggle(flag)"
            >
              {{ flag ? '启用' : '停用' }}
            </a-button>
          </template>
          <a-button v-if="can('precheck') && can('add')" :disabled="locked" @click="checks?.showModal()">导入预检</a-button>
          <CompanyTools ref="tools" module="srmDirectory" :columns="visible" :rows="rows" :targets="list.targets" inline-values @changed="refresh" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :model-value="visible"
            :table-id="TABLE_ID_CONST.SRM.DIRECTORY_LIST"
            :refresh="refresh"
            @update:model-value="changeColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="供货分类加载失败，请刷新重试" type="error" show-icon />
      <RecordTable
        v-else
        :columns="tools?.arranged ?? visible"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'name' && text" href="#" @click.prevent.stop="list.open(record)">{{ text }}</a>
          <template v-else-if="column.dataIndex in countLabels">
            <a-button
              v-if="text > 0 && canInspect(record, column.dataIndex)"
              type="link"
              size="small"
              :title="'查看' + countLabels[column.dataIndex as CountKey] + '对应的供方名单'"
              :disabled="locked"
              @click.stop="partners?.showModal(record, column.dataIndex)"
              >{{ text }}</a-button
            >
            <span v-else>{{ text ?? '—' }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'enabled'">
            <a-tag v-if="text != null" :color="text ? 'success' : 'default'">{{ text ? '启用' : '停用' }}</a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'aliases'">{{ text?.join('、') || '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page" v-if="!failed">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          show-size-changer
          show-less-items
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          @change="pageChange"
        />
      </div>
    </a-card>
    <DirectoryForm ref="form" :navigation="list.navigation" @reload-list="saved" />
    <PartnerList v-if="can('partners')" ref="partners" />
    <ImportCheck v-if="can('precheck') && can('add')" ref="checks" />
  </div>
  <a-result v-else status="403" title="没有供货分类查看权限" />
</template>

<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, reactive, ref, shallowRef, watch } from 'vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { directoryApi } from '/@/api/business/srm/directory/directory-api';
  import { useIdReferences } from '/@/components/business/srm/references';
  import type { DirectoryPage, DirectoryVO } from '/@/api/business/srm/directory/directory-model';
  import {
    columns,
    countLabels,
    directoryTree,
    directoryLabel,
    importanceOptions,
    inspectAllowed,
    type CountKey,
  } from '/@/constants/business/srm/directory/directory-const';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { runRecordBatch, useRecordList } from '/@/components/framework/record-list';
  import '/@/components/business/product/catalog.less';
  import { useCategorySidebar } from '/@/components/business/product/category-tree-select/sidebar';
  import { filterCategories } from '/@/components/business/product/category-tree-select/tree';
  import DirectoryForm from '/@/views/business/srm/directory/form.vue';
  import PartnerList from '/@/views/business/srm/directory/components/partner-list.vue';
  import ImportCheck from '/@/views/business/srm/directory/components/import-check.vue';

  const user = useUserStore();
  const can = (action: string) => user.hasPermission('srm:directory:' + action);
  const view = (key: string) => user.canViewField('srmDirectory', key);
  const allowed = computed(() => user.permissionsReady && can('query'));
  const canTree = computed(() => ['mainName', 'firstName', 'name'].every(view));
  const wide = useCategorySidebar();
  const visible = shallowRef<TableColumn[]>([]);
  function changeColumns(value: TableColumn[]) {
    visible.value = permittedColumns(value, (col) => view(col.dataIndex));
  }
  function applyFilter(value?: string) {
    query.extensionFilter = value;
    return search();
  }
  function selectNode(keys: (string | number)[]) {
    return choose(typeof keys[0] === 'string' ? keys[0] : undefined);
  }
  const signature = computed(() =>
    columns
      .filter((column) => view(column.dataIndex))
      .map((column) => column.dataIndex)
      .join(',')
  );
  const tools = shallowRef<InstanceType<typeof CompanyTools>>();
  const form = ref<InstanceType<typeof DirectoryForm>>();
  const partners = ref<InstanceType<typeof PartnerList>>();
  const checks = ref<InstanceType<typeof ImportCheck>>();
  const rows = shallowRef<DirectoryVO[]>([]);
  const query = reactive<DirectoryPage>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const busy = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  const locked = computed(() => busy.value || loading.value || !!form.value?.busy);
  const list = useRecordList(() => rows.value, {
    disabled: () => locked.value,
    isOpen: () => !!form.value?.open,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.showModal(row.id);
      return tools.value ? tools.value.detail(row.id, show) : show();
    },
  });
  const singleHint = computed(() => (list.single ? undefined : '请选择一条分类'));
  function detail() {
    const target = list.single;
    if (!target || locked.value || !allowed.value) return;
    return list.open(target);
  }
  const tree = shallowRef(directoryTree([]));
  const locate = ref('');
  const selected = ref<Id>();
  const treeError = ref(false);
  const treeBusy = ref(false);
  const treeRows = computed(() => filterCategories(tree.value.nodes, locate.value));
  const treeExpanded = ref(false);
  const directoryText = useIdReferences({
    source: 'srmDirectory', slot: 'directory', label: '分类',
    enabled: () => allowed.value && canTree.value && !treeError.value && !treeBusy.value && (wide.value || treeExpanded.value || !!selected.value),
    ids: () => {
      const { paths } = tree.value;
      if (!wide.value) return treeExpanded.value ? [...paths.keys()] : selected.value && paths.has(selected.value) ? [selected.value] : [];
      const nodes = [...treeRows.value];
      const ids: Id[] = [];
      while (nodes.length) {
        const node = nodes.pop()!;
        if (paths.has(node.id)) ids.push(node.id);
        if (node.children) nodes.push(...node.children);
      }
      return ids;
    },
  });
  const scope = computed(() => (selected.value ? tree.value.parents.get(selected.value) ?? { id: selected.value } : {}));
  // 选中末级时列表按原记录过滤，新建只沿用上级路径。
  const creationPath = computed(() => (selected.value ? tree.value.paths.get(selected.value) ?? scope.value : undefined));
  let treeSeq = 0;
  async function loadTree() {
    const seq = ++treeSeq;
    if (!allowed.value || !canTree.value) return;
    const session = captureSession();
    treeBusy.value = true;
    try {
      const { data } = await directoryApi.queryList();
      if (seq !== treeSeq || !isCurrentSession(session)) return;
      tree.value = directoryTree(data);
      treeError.value = false;
      if (selected.value && !tree.value.parents.has(selected.value) && !data.some((row) => row.id === selected.value)) choose();
    } catch (error) {
      if (seq !== treeSeq || !isCurrentSession(session)) return;
      treeError.value = true;
      errorReporter.captureError(error);
    } finally {
      if (seq === treeSeq) treeBusy.value = false;
    }
  }
  function choose(key?: Id) {
    selected.value = key;
    if (!key) locate.value = '';
    return search();
  }
  let pageSeq = 0;
  async function load() {
    if (!allowed.value) return;
    const seq = ++pageSeq;
    const session = captureSession();
    loading.value = true;
    try {
      const { data } = await directoryApi.queryPage({ ...query, ...scope.value });
      if (seq !== pageSeq || !isCurrentSession(session)) return;
      failed.value = false;
      total.value = data.total;
      rows.value = data.list;
    } catch (error) {
      if (seq !== pageSeq || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (seq === pageSeq) loading.value = false;
    }
  }
  function pageChange(pageNum: number, pageSize: number) {
    query.pageNum = pageSize === query.pageSize ? pageNum : 1;
    query.pageSize = pageSize;
    return load();
  }
  const search = () => pageChange(1, query.pageSize);
  function reset() {
    Object.assign(query, {
      keyword: undefined,
      importance: undefined,
      enabled: undefined,
      extensionFilter: undefined,
      headerFilters: [],
      headerSort: undefined,
    });
    return choose();
  }
  function refresh() {
    return Promise.all([load(), loadTree()]);
  }
  function saved(id?: Id) {
    if (id && selected.value && tree.value.paths.has(selected.value) && id !== selected.value) {
      selected.value = id;
      query.pageNum = 1;
      locate.value = '';
    }
    void list.refreshAfterSave(load, id);
    void loadTree();
  }
  function canInspect(row: DirectoryVO, key: CountKey) {
    return inspectAllowed(user, row, key);
  }
  function targets(flag: boolean) {
    return list.targets.filter((row) => row.enabled === !flag);
  }
  async function toggle(flag: boolean) {
    if (locked.value || !allowed.value || !can('status') || !user.canEditField('srmDirectory', 'enabled')) return;
    await runRecordBatch({
      action: flag ? '启用' : '停用',
      busy,
      rows: targets(flag),
      label: (row) => directoryLabel(row) || '选中分类',
      execute: (row) => {
        if (!allowed.value || !can('status') || !user.canEditField('srmDirectory', 'enabled')) throw new Error('操作权限已变化');
        return directoryApi.status({ id: row.id, version: row.version, enabled: flag });
      },
      refresh,
    });
  }
  watch(
    [allowed, signature, () => user.loginStamp, () => user.permissionVersion],
    () => {
      ++treeSeq;
      ++pageSeq;
      rows.value = [];
      list.clear();
      list.locate(undefined);
      tree.value = directoryTree([]);
      visible.value = columns.filter((column) => view(column.dataIndex));
      loading.value = failed.value = treeBusy.value = treeError.value = false;
      void reset();
      void loadTree();
    },
    { immediate: true }
  );
</script>
<style scoped>
  .reference {
    display: block;
    font-size: 12px;
    color: var(--di-secondary);
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .archive-tree {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
    background: var(--di-surface);
  }
  .archive-tree .ant-tree {
    flex: 1;
    height: 0;
    overflow: auto;
    overflow-wrap: anywhere;
  }
</style>
