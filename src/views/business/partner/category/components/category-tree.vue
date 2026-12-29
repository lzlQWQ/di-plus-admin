<!--
  往来单位分类树左侧组件（T5 加工厂只读浏览筛选 / T6 供应商可维护分类树）

  @author lzl
  @since 2026-12-23
-->
<template>
  <div v-if="can('query')" class="partner-category-tree">
    <div class="partner-category-tree__header">
      <a-input
        v-model:value.trim="keyword"
        allow-clear
        :disabled="disabled || loading"
        placeholder="定位分类编码 / 名称"
      />
      <div class="partner-category-tree__actions">
        <a-button
          v-if="editable && can('create')"
          type="primary"
          :disabled="disabled || busy || loading"
          @click="openCreate"
        >
          <template #icon><PlusOutlined /></template>
          新建
        </a-button>
        <a-button :disabled="disabled || busy || loading" @click="refresh">
          <template #icon><ReloadOutlined /></template>
          刷新
        </a-button>
        <a-button v-if="currentSelectedId" :disabled="disabled || busy" @click="clearSelection">全部</a-button>
      </div>
    </div>

    <div v-if="hasNodeActions" class="partner-category-tree__node-actions">
      <a-button
        v-if="can('update')"
        :disabled="disabled || busy || externalSelected"
        @click="openEdit"
      >
        编辑
      </a-button>
      <a-button
        v-if="can('up') && edit('sortOrder')"
        :disabled="disabled || busy || !canOrder('up')"
        @click="handleOrder('up')"
      >
        上移
      </a-button>
      <a-button
        v-if="can('down') && edit('sortOrder')"
        :disabled="disabled || busy || !canOrder('down')"
        @click="handleOrder('down')"
      >
        下移
      </a-button>
      <a-button
        v-if="can('move') && edit('parentId')"
        :disabled="disabled || busy || externalSelected"
        @click="openMove"
      >
        移动
      </a-button>
      <a-button
        v-if="can('delete')"
        danger
        :disabled="disabled || busy || externalSelected"
        @click="handleDelete"
      >
        删除
      </a-button>
    </div>

    <div class="partner-category-tree__body">
      <a-alert v-if="failed" type="error" show-icon message="分类加载失败，请刷新重试" />
      <a-spin v-else :spinning="loading">
        <a-tree
          v-if="treeData.length"
          block-node
          default-expand-all
          :tree-data="treeData"
          :selected-keys="currentSelectedId ? [currentSelectedId] : []"
          :disabled="disabled || busy"
          @select="handleTreeSelect"
        />
        <a-empty v-else description="暂无分类" />
      </a-spin>
    </div>

    <CategoryForm
      v-if="editable"
      ref="formRef"
      :archive-type="archiveType"
      :categories="rows"
      :use-intl="configuration.useIntl"
      @reload-list="handleFormReload"
    />

    <a-modal
      v-if="editable"
      v-model:open="moveModalOpen"
      title="移动分类"
      :mask-closable="false"
      :closable="!moveSubmitting"
      @cancel="closeMoveModal"
    >
      <a-form layout="vertical">
        <a-form-item label="当前分类">
          <a-input :value="selectedNode ? formatNodeLabel(selectedNode) : ''" disabled />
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
  <a-empty v-else description="无分类查询权限" />
</template>

<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { categoryApi } from '/@/api/business/partner/category/category-api';
  import {
    buildCategoryTree,
    collectCategorySubtreeIds,
    formatCategoryLabel,
    getCategoryPermissionPrefix,
    getCategoryResourceCode,
    isExternalCategory,
    type PartnerArchiveType,
    type PartnerCategoryTreeNode,
    type PartnerCategoryVO,
    type PartnerConfigurationVO,
  } from '/@/api/business/partner/category/category-model';
  import CategoryForm from '../form.vue';

  const props = withDefaults(
    defineProps<{
      archiveType: PartnerArchiveType;
      editable?: boolean;
      selectedId?: Id | null;
      disabled?: boolean;
    }>(),
    {
      editable: false,
      selectedId: null,
      disabled: false,
    }
  );

  const emit = defineEmits<{
    'update:selectedId': [id: Id | null];
    select: [payload: { id: Id | null; node: PartnerCategoryVO | null; descendantIds: Id[] }];
    refresh: [rows: PartnerCategoryVO[]];
  }>();

  const userStore = useUserStore();
  const rows = shallowRef<PartnerCategoryVO[]>([]);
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

  const keyword = ref('');
  const loading = ref(false);
  const failed = ref(false);
  const busy = ref(false);
  const internalSelectedId = ref<Id | null>(props.selectedId ?? null);

  const formRef = shallowRef<{
    open: boolean;
    saving: boolean;
    requestClose: () => Promise<boolean>;
    showModal: (row?: PartnerCategoryVO, seed?: Partial<PartnerCategoryVO>, detailOnly?: boolean) => Promise<void>;
  }>();

  let session = captureSession();
  let mounted = true;
  let loadSeq = 0;

  onBeforeUnmount(() => {
    mounted = false;
  });

  watch(
    () => props.selectedId,
    (nextVal) => {
      internalSelectedId.value = nextVal ?? null;
    }
  );

  const currentSelectedId = computed(() => internalSelectedId.value);
  const resourceCode = computed(() => getCategoryResourceCode(props.archiveType));
  const permissionPrefix = computed(() => getCategoryPermissionPrefix(props.archiveType));

  const can = (action: string) => userStore.hasPermission(`${permissionPrefix.value}:${action}`);
  const view = (field: keyof PartnerCategoryVO) => userStore.canViewField(resourceCode.value, field);
  const edit = (field: keyof PartnerCategoryVO) => userStore.canEditField(resourceCode.value, field);

  const selectedNode = computed(() => rows.value.find((item) => item.id === currentSelectedId.value) ?? null);
  const externalSelected = computed(() => isExternalCategory(selectedNode.value));
  const hasNodeActions = computed(() =>
    Boolean(
      props.editable &&
        selectedNode.value &&
        (can('update') ||
          (can('up') && edit('sortOrder')) ||
          (can('down') && edit('sortOrder')) ||
          (can('move') && edit('parentId')) ||
          can('delete'))
    )
  );

  function formatNodeLabel(row: PartnerCategoryVO): string {
    return formatCategoryLabel(row, view('code'), view('name'));
  }

  function filterNodes(nodes: PartnerCategoryTreeNode[], term: string): PartnerCategoryTreeNode[] {
    const lower = term.toLowerCase();
    const matched: PartnerCategoryTreeNode[] = [];
    for (const node of nodes) {
      const children = node.children?.length ? filterNodes(node.children, term) : [];
      const selfHit =
        (view('name') && (node.name || '').toLowerCase().includes(lower)) ||
        (view('code') && (node.code || '').toLowerCase().includes(lower)) ||
        node.id.toLowerCase().includes(lower);
      if (selfHit || children.length) {
        matched.push({
          ...node,
          children: children.length ? children : undefined,
        });
      }
    }
    return matched;
  }

  const treeData = computed(() => {
    const full = buildCategoryTree(rows.value, formatNodeLabel, view('parentId'));
    return keyword.value ? filterNodes(full, keyword.value) : full;
  });

  function emitSelection(id: Id | null) {
    internalSelectedId.value = id;
    const node = id ? rows.value.find((item) => item.id === id) ?? null : null;
    const descendantIds = node ? collectCategorySubtreeIds(rows.value, node.id) : [];
    emit('update:selectedId', node ? node.id : null);
    emit('select', { id: node ? node.id : null, node, descendantIds });
  }

  function clearSelection() {
    emitSelection(null);
  }

  function handleTreeSelect(selectedKeys: (string | number)[]) {
    if (props.disabled || busy.value) return;
    const first = selectedKeys.length ? String(selectedKeys[0]) : null;
    emitSelection(first);
  }

  function findAdjacentSibling(target: PartnerCategoryVO, direction: 'up' | 'down'): PartnerCategoryVO | undefined {
    const siblings = rows.value.filter((item) => (item.parentId ?? null) === (target.parentId ?? null));
    const idx = siblings.findIndex((item) => item.id === target.id);
    if (idx < 0) return undefined;
    return direction === 'up' ? siblings[idx - 1] : siblings[idx + 1];
  }

  function canOrder(direction: 'up' | 'down'): boolean {
    if (!selectedNode.value || externalSelected.value || keyword.value) return false;
    const adjacent = findAdjacentSibling(selectedNode.value, direction);
    return Boolean(adjacent && !isExternalCategory(adjacent));
  }

  async function refresh(): Promise<void> {
    if (!can('query')) return;
    session = captureSession();
    const seq = ++loadSeq;
    loading.value = true;
    failed.value = false;
    try {
      const [configRes, treeRes] = await Promise.all([
        props.editable ? categoryApi.queryConfiguration(props.archiveType) : Promise.resolve(null),
        categoryApi.queryTree(props.archiveType),
      ]);
      if (!mounted || seq !== loadSeq || !isCurrentSession(session)) return;
      if (configRes?.data) {
        configuration.value = configRes.data;
      }
      const nextRows = Array.isArray(treeRes?.data) ? treeRes.data : [];
      rows.value = nextRows;
      // 原选中节点已不存在时清空选择并同步通知父页面
      if (currentSelectedId.value && !nextRows.some((item) => item.id === currentSelectedId.value)) {
        emitSelection(null);
      }
      emit('refresh', nextRows);
    } catch (error) {
      if (mounted && seq === loadSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        failed.value = true;
        rows.value = [];
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === loadSeq) {
        loading.value = false;
      }
    }
  }

  async function openCreate() {
    if (!props.editable || !can('create') || props.disabled || busy.value) return;
    const seedParent = selectedNode.value && edit('parentId') ? selectedNode.value.id : undefined;
    await formRef.value?.showModal(undefined, seedParent ? { parentId: seedParent } : {});
  }

  async function openEdit() {
    if (!props.editable || !can('update') || !selectedNode.value || externalSelected.value || props.disabled || busy.value) return;
    await formRef.value?.showModal(selectedNode.value);
  }

  async function handleFormReload(savedId?: Id) {
    await refresh();
    if (savedId && rows.value.some((item) => item.id === savedId)) {
      emitSelection(savedId);
    }
  }

  // ----------------- 移动分类（仅移动分类树节点，不修改档案归属） -------------------
  const moveModalOpen = ref(false);
  const moveSubmitting = ref(false);
  const moveParentId = ref<Id | undefined>();

  const moveParentTree = computed(() =>
    buildCategoryTree(rows.value, formatNodeLabel, view('parentId'), selectedNode.value?.id)
  );

  function openMove() {
    if (!props.editable || !can('move') || !edit('parentId') || !selectedNode.value || externalSelected.value || props.disabled || busy.value) {
      return;
    }
    moveParentId.value = selectedNode.value.parentId ?? undefined;
    moveModalOpen.value = true;
  }

  function closeMoveModal() {
    if (moveSubmitting.value) return;
    moveModalOpen.value = false;
    moveParentId.value = undefined;
  }

  async function confirmMove() {
    const target = selectedNode.value;
    if (!target || moveSubmitting.value) return;
    const snapshot = captureSession();
    moveSubmitting.value = true;
    try {
      await categoryApi.move(props.archiveType, {
        id: target.id,
        version: target.version,
        parentId: moveParentId.value ?? null,
      });
      if (!isCurrentSession(snapshot)) return;
      message.success('移动成功');
      moveModalOpen.value = false;
      await refresh();
      emitSelection(target.id);
    } catch (error) {
      if (!isCurrentSession(snapshot) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) {
        message.error('请求结果未知，请刷新核对后再操作');
        moveModalOpen.value = false;
        await refresh();
      }
    } finally {
      moveSubmitting.value = false;
    }
  }

  // ----------------- 同级上移 / 下移 -------------------
  async function handleOrder(direction: 'up' | 'down') {
    const target = selectedNode.value;
    if (!props.editable || !target || !can(direction) || !edit('sortOrder') || !canOrder(direction) || busy.value) return;
    const adjacent = findAdjacentSibling(target, direction);
    if (!adjacent) return;
    const snapshot = captureSession();
    busy.value = true;
    try {
      await categoryApi.changeOrder(props.archiveType, {
        id: target.id,
        version: target.version,
        adjacentId: adjacent.id,
        adjacentVersion: adjacent.version,
        direction,
      });
      if (isCurrentSession(snapshot)) {
        message.success(direction === 'up' ? '上移成功' : '下移成功');
      }
    } catch (error) {
      if (isCurrentSession(snapshot) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      try {
        if (isCurrentSession(snapshot)) {
          await refresh();
          emitSelection(target.id);
        }
      } finally {
        busy.value = false;
      }
    }
  }

  // ----------------- 删除分类节点 -------------------
  function handleDelete() {
    const target = selectedNode.value;
    if (!props.editable || !target || !can('delete') || externalSelected.value || busy.value) return;
    const snapshot = captureSession();
    Modal.confirm({
      title: '确认删除当前分类？',
      content: formatNodeLabel(target),
      okText: '删除',
      cancelText: '取消',
      okType: 'danger',
      onOk: async () => {
        if (!isCurrentSession(snapshot)) return;
        busy.value = true;
        try {
          await categoryApi.delete(props.archiveType, { id: target.id, version: target.version });
          if (isCurrentSession(snapshot)) {
            message.success('删除成功');
            clearSelection();
            await refresh();
          }
        } catch (error) {
          if (isCurrentSession(snapshot) && !isStaleSessionError(error)) {
            errorReporter.captureError(error);
          }
        } finally {
          busy.value = false;
        }
      },
    });
  }

  function getRows(): PartnerCategoryVO[] {
    return rows.value;
  }

  function getDescendantIds(id: Id): Id[] {
    return collectCategorySubtreeIds(rows.value, id);
  }

  watch(
    () => props.archiveType,
    () => {
      rows.value = [];
      clearSelection();
      void refresh();
    }
  );

  onMounted(refresh);

  defineExpose({ refresh, clearSelection, getRows, getDescendantIds });
</script>

<style scoped lang="less">
  .partner-category-tree {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .partner-category-tree__header {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .partner-category-tree__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .partner-category-tree__node-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px dashed var(--ant-color-border-secondary, #f0f0f0);
  }

  .partner-category-tree__body {
    flex: 1;
    min-height: 120px;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--ant-color-border-secondary, #f0f0f0);
    overflow: auto;
  }
</style>
