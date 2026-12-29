<!--
  往来单位分类独立菜单列表页（加工厂分类 / 供应商分类按固定路由共用，不做分类导入）

  @author lzl
  @since 2026-12-23
-->
<template>
  <div v-if="can('query')" class="partner-category-page">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="handleSearch">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 220px" placeholder="分类编码 / 名称" />
        </a-form-item>

        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="handleReset">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      <a-form-item class="query-form-item"><QuickFilter :module="resourceCode" :value="extensionFilter" @apply="value => { extensionFilter = value; handleSearch(); }" /></a-form-item>
        </a-row>
    </a-form>

    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('create')" type="primary" :disabled="locked" @click="openCreate()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.single" @click="openDetail">详情</a-button>
          <a-button
            v-if="can('create') && edit('parentId')"
            :disabled="locked || !list.single"
            @click="openCreate(list.single?.id)"
          >
            新增下级
          </a-button>
          <a-button
            v-if="can('move') && edit('parentId')"
            :disabled="locked || !canMoveSingle"
            @click="openMoveModal"
          >
            移动
          </a-button>
          <a-button
            v-if="can('up') && edit('sortOrder')"
            :disabled="locked || !canOrderDirection('up')"
            @click="handleChangeOrder('up')"
          >
            上移
          </a-button>
          <a-button
            v-if="can('down') && edit('sortOrder')"
            :disabled="locked || !canOrderDirection('down')"
            @click="handleChangeOrder('down')"
          >
            下移
          </a-button>
          <a-button v-if="view('parentId')" @click="toggleExpandAll">{{ expandedAll ? '全部收起' : '全部展开' }}</a-button>
          <a-button v-if="can('delete')" danger :disabled="locked || !deletableRows.length" @click="handleBatchDelete">
            删除
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" :module="resourceCode" :columns="columns" :rows="displayRows" />
        </div>

        <div class="table-setting-block">
          <TableOperator
            v-if="userStore.permissionsReady"
            :key="columnSignature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="requestRefresh"
            @update:model-value="handleColumnsChange"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="分类数据加载失败，请刷新重试" />
      <RecordTable
        v-else
        :columns="companyTools?.arranged ?? columns"
        :data-source="displayRows"
        :expanded-row-keys="manualExpandedKeys ?? defaultExpandedKeys"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        :scroll="{ x: 'max-content' }"
        @expanded-rows-change="manualExpandedKeys = $event"
        @query-change="handleSearch"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'customized'">{{ record.customized == null ? '—' : record.customized ? '是' : '否' }}</template>
          <template v-if="column.dataIndex === 'sourceTenantId'">
            <a-tag v-if="isExternalCategory(record)" color="orange">外部下发</a-tag>
            <span v-else>{{ record.sourceTenantId || '—' }}</span>
          </template>
        </template>
      </RecordTable>

      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <span>共 {{ totalCount }} 条</span>
      </div>
    </a-card>

    <CategoryForm
      ref="formRef"
      :archive-type="archiveType"
      :categories="rows"
      :use-intl="configuration.useIntl"
      :navigation="list.navigation"
      @reload-list="handleSaved"
    />

    <a-modal
      v-model:open="moveModalOpen"
      :title="'移动' + pageTitle"
      :mask-closable="false"
      :closable="!moveSubmitting"
      @cancel="closeMoveModal"
    >
      <a-form layout="vertical">
        <a-form-item label="当前分类">
          <a-input :value="moveTarget ? formatNodeLabel(moveTarget) : ''" disabled />
        </a-form-item>
        <a-form-item label="目标上级分类">
          <a-tree-select
            v-model:value="moveParentId"
            :tree-data="moveParentTree"
            v-bind="treeScrollProps(moveParentTree)"
            :disabled="moveSubmitting"
            allow-clear
            show-search
            tree-node-filter-prop="title"
            tree-default-expand-all
            placeholder="留空表示移动到一级分类"
            style="width: 100%"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-space style="display: flex; justify-content: flex-start">
          <a-button :disabled="moveSubmitting" @click="closeMoveModal">取消</a-button>
          <a-button type="primary" :loading="moveSubmitting" @click="confirmMove">确定</a-button>
        </a-space>
      </template>
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  import {filterTree} from '/@/components/business/design/tree-filter';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import { message } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { runRecordBatch, useRecordList } from '/@/components/framework/record-list';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';
  import { categoryApi } from '/@/api/business/partner/category/category-api';
  import {
    buildCategoryTree,
    formatCategoryLabel,
    getCategoryPermissionPrefix,
    getCategoryResourceCode,
    isExternalCategory,
    type PartnerArchiveType,
    type PartnerCategoryTreeNode,
    type PartnerCategoryVO,
    type PartnerConfigurationVO,
  } from '/@/api/business/partner/category/category-model';
  import CategoryForm from './form.vue';

  interface TableColumnSpec {
    title: string;
    dataIndex: keyof PartnerCategoryVO;
    width: number;
    ellipsis?: boolean;
  }

  const props = defineProps<{ archiveType?: PartnerArchiveType }>();
  const route = useRoute();
  const userStore = useUserStore();

  // 由固定菜单路由决定身份（供应商分类 / 加工厂分类），禁止由查询参数切换
  const archiveType = computed<PartnerArchiveType>(() => {
    if (props.archiveType) return props.archiveType;
    return route.path.includes('/supplier-category') ? 'supplier' : 'factory';
  });

  const resourceCode = computed(() => getCategoryResourceCode(archiveType.value));
  const permissionPrefix = computed(() => getCategoryPermissionPrefix(archiveType.value));
  const pageTitle = computed(() => (archiveType.value === 'factory' ? '加工厂分类' : '供应商分类'));
  const tableId = computed(() =>
    archiveType.value === 'factory'
      ? TABLE_ID_CONST.BUSINESS.PARTNER_FACTORY_CATEGORY
      : TABLE_ID_CONST.BUSINESS.PARTNER_SUPPLIER_CATEGORY
  );

  const can = (action: string) => userStore.hasPermission(`${permissionPrefix.value}:${action}`);
  const view = (field: keyof PartnerCategoryVO) => userStore.canViewField(resourceCode.value, field.replace(/ByName$/, 'By'));
  const edit = (field: keyof PartnerCategoryVO) => userStore.canEditField(resourceCode.value, field);

  const query = reactive<HeaderQuery & { keyword?: string }>({
    keyword: undefined,
    headerFilters: [],
    headerSort: undefined,
  });
  const applied = reactive<HeaderQuery & { keyword?: string }>({
    keyword: undefined,
    headerFilters: [],
    headerSort: undefined,
  });

  const configuration = ref<PartnerConfigurationVO>({
    autoCodeEnabled: false,
    allowDuplicateName: false,
    useIntl: false,
    certificateEnabled: false,
    importEnabled: false,
    translationImportEnabled: false,
    importColumns: [],
    importRequiredColumns: [],
    translationColumns: [],
    translationRequiredColumns: [],
  });

  const rows = shallowRef<PartnerCategoryVO[]>([]);
  const loading = ref(false);
  const failed = ref(false);
  const busy = ref(false);
  const asking = ref(false);
  const expandedAll = ref(true);
  const manualExpandedKeys = ref<string[]>();

  const formRef = shallowRef<{
    open: boolean;
    saving: boolean;
    requestClose: () => Promise<boolean>;
    showModal: (row?: PartnerCategoryVO, seed?: Partial<PartnerCategoryVO>, detailOnly?: boolean) => Promise<void>;
  }>();

  let session = captureSession();
  let mounted = true;
  let loadSequence = 0;
  let pendingRefresh: Promise<void> | undefined;

  onBeforeUnmount(() => {
    mounted = false;
  });

  const isSessionAlive = () => mounted && isCurrentSession(session) && can('query');

  const allowedColumns = computed<TableColumnSpec[]>(() => {
    const all: TableColumnSpec[] = [
      { title: '分类名称', dataIndex: 'name', width: 240 },
      { title: '分类编码', dataIndex: 'code', width: 210, ellipsis: true },
      { title: '同级排序号', dataIndex: 'sortOrder', width: 110 },
      { title: '是否定制', dataIndex: 'customized', width: 110 },
      { title: '行业编码', dataIndex: 'industryCode', width: 150, ellipsis: true },
      { title: '备注', dataIndex: 'remark', width: 210, ellipsis: true },
      { title: 'ERP 分类标识', dataIndex: 'erpMappingId', width: 150, ellipsis: true },
    ];
    if (configuration.value.useIntl) {
      all.push(
        { title: '繁体中文名', dataIndex: 'nameTw', width: 150, ellipsis: true },
        { title: '英文名', dataIndex: 'nameEn', width: 150, ellipsis: true },
        { title: '越南语名', dataIndex: 'nameVi', width: 150, ellipsis: true },
        { title: '日文名', dataIndex: 'nameJa', width: 150, ellipsis: true }
      );
    }
    all.push(
      { title: '来源企业标识', dataIndex: 'sourceTenantId', width: 150, ellipsis: true },
      { title: '创建人', dataIndex: 'createByName', width: 195 },
      { title: '创建时间', dataIndex: 'createTime', width: 175 },
      { title: '更新人', dataIndex: 'updateByName', width: 195 },
      { title: '更新时间', dataIndex: 'updateTime', width: 175 }
    );
    const visible = all.filter((col) => view(col.dataIndex));
    if (!visible.length) {
      visible.push({ title: 'ID', dataIndex: 'id', width: 210 });
    }
    return visible;
  });

  const columns = ref<TableColumnSpec[]>([]);
  const columnSignature = computed(() => `${tableId.value}:${allowedColumns.value.map((c) => c.dataIndex).join(',')}`);

  function handleColumnsChange(nextColumns: TableColumnSpec[]) {
    // 严格按当前可见列白名单过滤个人列设置，防止撤权后恢复受限列
    const allowedSet = new Set(allowedColumns.value.map((item) => item.dataIndex));
    columns.value = permittedColumns(nextColumns, (item) => allowedSet.has(item.dataIndex));
  }

  function formatNodeLabel(row: PartnerCategoryVO): string {
    return formatCategoryLabel(row, view('code'), view('name'));
  }

  function filterTreeByKeyword(nodes: PartnerCategoryTreeNode[], keyword: string): PartnerCategoryTreeNode[] {
    const term = keyword.toLowerCase();
    const matched: PartnerCategoryTreeNode[] = [];
    for (const node of nodes) {
      const filteredChildren = node.children?.length ? filterTreeByKeyword(node.children, keyword) : [];
      const selfHit =
        (view('name') && (node.name || '').toLowerCase().includes(term)) ||
        (view('code') && (node.code || '').toLowerCase().includes(term)) ||
        node.id.toLowerCase().includes(term);
      if (selfHit || filteredChildren.length) {
        matched.push({
          ...node,
          children: filteredChildren.length ? filteredChildren : undefined,
        });
      }
    }
    return matched;
  }

  const headerActive = computed(() => Boolean(applied.headerSort || applied.headerFilters?.length || query.headerSort || query.headerFilters?.length));

  const displayRows = computed<PartnerCategoryTreeNode[]>(() => {
    const built = buildCategoryTree(rows.value, formatNodeLabel, view('parentId'));
    const keywordFiltered = applied.keyword ? filterTreeByKeyword(built, applied.keyword) : built;
    return queryLocal(keywordFiltered, applied) as PartnerCategoryTreeNode[];
  });

  const defaultExpandedKeys = computed(() => (expandedAll.value ? rows.value.map((item) => item.id) : []));

  const totalCount = computed(() => {
    const countNodes = (nodes: readonly PartnerCategoryTreeNode[]): number =>
      nodes.reduce((sum, node) => sum + 1 + countNodes(node.children ?? []), 0);
    return countNodes(displayRows.value);
  });

  const locked = computed(
    () => !isSessionAlive() || loading.value || busy.value || asking.value || Boolean(formRef.value?.saving) || moveSubmitting.value
  );

  const list = useRecordList<PartnerCategoryTreeNode>(() => displayRows.value, {
    disabled: () => locked.value,
    open: (row) => formRef.value?.showModal(row),
    isOpen: () => Boolean(formRef.value?.open),
    beforeLeave: (row) => {
      if (formRef.value?.open && list.current?.id === row.id) return false;
      return leaveEditor();
    },
  });

  watch(
    columnSignature,
    () => {
      columns.value = [...allowedColumns.value];
      list.clear();
    },
    { immediate: true }
  );

  async function leaveEditor(): Promise<boolean> {
    if (locked.value) return false;
    if (!formRef.value?.open) return true;
    asking.value = true;
    try {
      if (!(await formRef.value.requestClose())) return false;
      await pendingRefresh;
      return isSessionAlive() && !loading.value && !busy.value;
    } finally {
      asking.value = false;
    }
  }

  function findAdjacentSibling(target: PartnerCategoryVO, direction: 'up' | 'down'): PartnerCategoryVO | undefined {
    const siblings = rows.value.filter((item) => (item.parentId ?? null) === (target.parentId ?? null));
    const idx = siblings.findIndex((item) => item.id === target.id);
    if (idx < 0) return undefined;
    return direction === 'up' ? siblings[idx - 1] : siblings[idx + 1];
  }

  const canMoveSingle = computed(() => Boolean(list.single && !isExternalCategory(list.single)));

  function canOrderDirection(direction: 'up' | 'down'): boolean {
    if (!list.single || isExternalCategory(list.single) || extensionFilter.value || applied.keyword || query.keyword || headerActive.value) {
      return false;
    }
    const adjacent = findAdjacentSibling(list.single, direction);
    return Boolean(adjacent && !isExternalCategory(adjacent));
  }

  const deletableRows = computed(() => {
    const targets = list.targets;
    if (!targets.length || targets.some((item) => isExternalCategory(item))) return [];
    // 先子后父删除，避免父节点因存在未删子节点报错
    return [...targets].reverse();
  });

  async function loadAll() {
    if (!can('query')) return;
    session = captureSession();
    const seq = ++loadSequence;
    loading.value = true;
    failed.value = false;
    try {
      const [configRes, treeRes] = await Promise.all([
        categoryApi.queryConfiguration(archiveType.value),
        categoryApi.queryTree(archiveType.value),
      ]);
      const matching=await filterTree(resourceCode.value,treeRes.data ?? [],extensionFilter.value);
      if (seq !== loadSequence || !isSessionAlive()) return;
      if (configRes?.data) {
        configuration.value = configRes.data;
      }
      rows.value = matching;
    } catch (error) {
      if (seq === loadSequence && isSessionAlive() && !isStaleSessionError(error)) {
        failed.value = true;
        rows.value = [];
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === loadSequence) {
        loading.value = false;
      }
    }
  }

  async function requestRefresh() {
    if (await leaveEditor()) {
      await loadAll();
    }
  }

  async function handleSearch() {
    if (!(await leaveEditor())) {
      query.keyword = applied.keyword;
      query.headerFilters = [...(applied.headerFilters ?? [])];
      query.headerSort = applied.headerSort ? { ...applied.headerSort } : undefined;
      return;
    }
    await loadAll();
    applied.keyword = query.keyword;
    applied.headerFilters = [...(query.headerFilters ?? [])];
    applied.headerSort = query.headerSort ? { ...query.headerSort } : undefined;
  }

  async function handleReset() {
    extensionFilter.value = undefined;
    if (!(await leaveEditor())) return;
    query.keyword = undefined;
    query.headerFilters = [];
    query.headerSort = undefined;
    await loadAll();
    applied.keyword = undefined;
    applied.headerFilters = [];
    applied.headerSort = undefined;
    await loadAll();
  }

  function handleSaved(savedId?: Id) {
    pendingRefresh = loadAll().then(() => {
      if (!asking.value && savedId && isSessionAlive() && rows.value.some((item) => item.id === savedId)) {
        list.locate(savedId);
      }
    });
    return pendingRefresh;
  }

  function openDetail() {
    const target = list.single;
    if (locked.value || !target) return;
    const open = () => list.open(target);
    return companyTools.value ? companyTools.value.detail(target.id, open) : open();
  }

  async function openCreate(parentId?: Id) {
    if (!can('create') || !(await leaveEditor())) return;
    list.locate(undefined);
    await formRef.value?.showModal(undefined, parentId ? { parentId } : {});
  }

  function toggleExpandAll() {
    manualExpandedKeys.value = undefined;
    expandedAll.value = !expandedAll.value;
  }

  // ----------------- 移动上级分类弹窗 -------------------
  const moveModalOpen = ref(false);
  const moveSubmitting = ref(false);
  const moveTarget = shallowRef<PartnerCategoryVO>();
  const moveParentId = ref<Id | undefined>();

  const moveParentTree = computed(() =>
    buildCategoryTree(rows.value, formatNodeLabel, view('parentId'), moveTarget.value?.id)
  );

  async function openMoveModal() {
    if (!can('move') || !edit('parentId') || !canMoveSingle.value || !(await leaveEditor())) return;
    const target = list.single;
    if (!target) return;
    moveTarget.value = target;
    moveParentId.value = target.parentId ?? undefined;
    moveModalOpen.value = true;
  }

  function closeMoveModal() {
    if (moveSubmitting.value) return;
    moveModalOpen.value = false;
    moveTarget.value = undefined;
    moveParentId.value = undefined;
  }

  async function confirmMove() {
    if (moveSubmitting.value || !moveTarget.value || !isSessionAlive()) return;
    const currentSnapshot = captureSession();
    const target = moveTarget.value;
    moveSubmitting.value = true;
    try {
      await categoryApi.move(archiveType.value, {
        id: target.id,
        version: target.version,
        parentId: moveParentId.value ?? null,
      });
      if (!isCurrentSession(currentSnapshot)) return;
      message.success('移动成功');
      moveModalOpen.value = false;
      moveTarget.value = undefined;
      await loadAll();
      list.locate(target.id);
    } catch (error) {
      if (!isCurrentSession(currentSnapshot) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) {
        message.error('请求结果未知，请刷新核对后再操作');
        moveModalOpen.value = false;
        await loadAll();
      }
    } finally {
      moveSubmitting.value = false;
    }
  }

  // ----------------- 同级上移 / 下移 -------------------
  async function handleChangeOrder(direction: 'up' | 'down') {
    const target = list.single;
    if (!target || !can(direction) || !edit('sortOrder') || !canOrderDirection(direction) || !(await leaveEditor()) || busy.value) {
      return;
    }
    const adjacent = findAdjacentSibling(target, direction);
    if (!adjacent) return;
    const currentSnapshot = captureSession();
    busy.value = true;
    try {
      await categoryApi.changeOrder(archiveType.value, {
        id: target.id,
        version: target.version,
        adjacentId: adjacent.id,
        adjacentVersion: adjacent.version,
        direction,
      });
      if (isCurrentSession(currentSnapshot)) {
        message.success(direction === 'up' ? '上移成功' : '下移成功');
      }
    } catch (error) {
      if (isCurrentSession(currentSnapshot) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      try {
        if (isCurrentSession(currentSnapshot)) {
          await loadAll();
          list.locate(target.id);
        }
      } finally {
        busy.value = false;
      }
    }
  }

  // ----------------- 删除分类 -------------------
  async function handleBatchDelete() {
    const targets = deletableRows.value;
    if (!targets.length || !can('delete') || !(await leaveEditor())) return;
    await runRecordBatch({
      action: '删除',
      rows: targets,
      label: formatNodeLabel,
      execute: (row) => categoryApi.delete(archiveType.value, { id: row.id, version: row.version }),
      refresh: loadAll,
      busy,
    });
  }

  // 路由在加工厂分类与供应商分类之间切换时重置选择并重查本身份树
  watch(archiveType, () => {
    list.clear();
    list.locate(undefined);
    rows.value = [];
    manualExpandedKeys.value = undefined;
    void loadAll();
  });

  onMounted(loadAll);
  defineExpose({ locked, refresh: loadAll });
</script>

<style scoped lang="less">
  .partner-category-page {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
</style>
