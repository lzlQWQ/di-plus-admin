<!--
  * 尺寸部位分类左侧树维护与筛选组件（无虚拟根多级树，支持定位、刷新、新建、编辑、删除、同级上下移与跨级防环移动）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" data-button-area class="size-part-category-tree">
    <div class="size-part-category-tree__header">
      <a-input
        v-model:value.trim="keyword"
        allow-clear
        :disabled="disabled || loading"
        placeholder="定位尺寸部位分类"
      />
      <div class="size-part-category-tree__actions">
        <a-button v-if="canCreate" type="primary" :disabled="disabled || busy || loading" @click="openCreate(false)">
          <template #icon><PlusOutlined /></template>
          新建
        </a-button>
        <a-button :disabled="disabled || busy || loading" @click="loadTree()">
          <template #icon><ReloadOutlined /></template>
          刷新
        </a-button>
        <CompanyTools ref="hookTools" compact module="productSizePartCategory" :columns="[]" :rows="treeNodes" :targets="hookTargets" :unsaved="disabled || busy || loading" />
        <div data-ignore-buttons style="display: contents">
          <QuickFilter module="productSizePartCategory" :value="extensionFilter" @apply="doFilter" />
        </div>
        <a-button v-if="selectedId" :disabled="disabled || busy" @click="handleSelectAll">全部</a-button>
      </div>
    </div>

    <div v-if="selectedNode" class="size-part-category-tree__node-actions">
      <a-button v-if="canCreate && canEdit('parentId')" :disabled="disabled || busy" @click="openCreate(true)">加下级</a-button>
      <a-button :disabled="disabled || busy || loading" @click="openDetail(selectedId)">{{ canUpdate ? '编辑' : '详情' }}</a-button>
      <a-button
        v-if="canSort"
        :disabled="disabled || busy || !canMoveOrder('UP')"
        :title="keyword || extensionFilter ? '过滤态不支持上移/下移' : ''"
        @click="handleMoveOrder('UP')"
      >
        上移
      </a-button>
      <a-button
        v-if="canSort"
        :disabled="disabled || busy || !canMoveOrder('DOWN')"
        :title="keyword || extensionFilter ? '过滤态不支持上移/下移' : ''"
        @click="handleMoveOrder('DOWN')"
      >
        下移
      </a-button>
      <a-button v-if="canMove" :disabled="disabled || busy || loading || failed" @click="openMoveModal">移动</a-button>
      <a-button v-if="canDelete" danger :disabled="disabled || busy" @click="handleDelete">删除</a-button>
    </div>

    <div class="size-part-category-tree__body">
      <a-alert v-if="failed" type="error" show-icon message="尺寸部位分类加载失败，请刷新重试" />
      <a-spin v-else :spinning="loading">
        <a-tree
          v-if="filteredTreeData.length"
          :key="keyword + (extensionFilter || '')"
          block-node
          default-expand-all
          :disabled="disabled || busy"
          :tree-data="filteredTreeData"
          :checkable="hookTools?.selectionEnabled" check-strictly
          :checked-keys="hookIds" @check="checkHooks"
          :selected-keys="selectedId ? [selectedId] : []"
          @select="handleTreeSelect"
          @dblclick="handleDoubleClick"
        >
          <template #title="{ title, value }">{{ title }}<ReferenceLabel :detail="visibleFields(value)" /></template>
        </a-tree>
        <a-empty v-else-if="!loading" description="暂无尺寸部位分类" />
      </a-spin>
    </div>

    <SizePartCategoryForm ref="categoryFormRef" :tree-nodes="treeNodes" @reload-tree="handleCategorySaved" />

    <a-modal
      :open="moveModalOpen"
      title="移动尺寸部位分类"
      :mask-closable="false"
      :closable="!moving"
      :keyboard="!moving"
      @cancel="!moving && (moveModalOpen = false)"
    >
      <a-alert v-if="moveIssue" type="warning" :message="moveIssue" />
      <a-form v-else layout="vertical">
        <a-form-item label="目标上级分类">
          <a-tree-select
            v-model:value="moveTargetParentId"
            :disabled="moving"
            :tree-data="moveTargetTreeOptions"
            @dropdown-visible-change="referenceOpen = $event"
            v-bind="treeScrollProps(moveTargetTreeOptions)"
            tree-default-expand-all
            show-search
            tree-node-filter-prop="title"
            placeholder="请选择目标上级分类"
            style="width: 100%"
          >
            <template #title="{ title, value }">{{ title }}<ReferenceLabel :detail="moveFields(value)" /></template>
          </a-tree-select>
          <ReferenceValues v-if="moveTargetParentId && moveTargetParentId !== '0'" source="productSizePartCategory" label="目标上级分类"
            :id="moveTargetParentId" :enabled="moveModalOpen && canMove && canQuery && !moveIssue" inline />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-space style="display: flex; justify-content: flex-start">
          <a-button :disabled="moving" @click="moveModalOpen = false">{{ moveSaved || moveIssue ? '关闭' : '取消' }}</a-button>
          <a-button v-if="!moveIssue" type="primary" :loading="moving" :disabled="!canSaveMove" @click="handleConfirmMove">确定</a-button>
        </a-space>
      </template>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { useCategoryMove } from '../../use-category-move';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { watch as watchHook } from 'vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { filterTree } from '/@/components/business/design/tree-filter';
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { productSizePartCategoryApi } from '/@/api/business/product/size-part/size-part-api';
  import type { ProductArchiveOrderDirection } from '/@/api/business/product/craft/craft-model';
  import type { ProductSizePartCategoryVO } from '/@/api/business/product/size-part/size-part-model';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import SizePartCategoryForm from './category-form.vue';

  defineOptions({ name: 'ProductSizePartCategoryTree' });

  const props = defineProps<{
    selectedId?: Id;
    disabled?: boolean;
  }>();

  const emit = defineEmits<{
    select: [categoryId?: Id];
    treeChange: [nodes: ProductSizePartCategoryVO[]];
    categoryUpdated: [];
  }>();

  interface AntTreeNode {
    key: Id;
    value: Id;
    title: string;
    disabled?: boolean;
    children?: AntTreeNode[];
  }

  const RESOURCE = 'productSizePartCategory';
  const userStore = useUserStore();

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('product:sizePartCategory:query'));
  const canCreate = computed(() => userStore.hasPermission('product:sizePartCategory:create'));
  const canUpdate = computed(() => userStore.hasPermission('product:sizePartCategory:update'));
  const canDelete = computed(() => userStore.hasPermission('product:sizePartCategory:delete'));
  const canSort = computed(() => userStore.hasPermission('product:sizePartCategory:sort') && canEdit('sortOrder'));
  const canMove = computed(() => userStore.hasPermission('product:sizePartCategory:move') && canView('parentId') && canEdit('parentId'));

  const keyword = ref('');
  const extensionFilter = ref<string>();
  const visibleNodes = shallowRef<ProductSizePartCategoryVO[]>([]);
  function doFilter(value?: string) {
    if (extensionFilter.value === value) return;
    extensionFilter.value = value;
    void loadTree();
  }
  const loading = ref(false);
  const failed = ref(false);
  const busy = ref(false);
  const treeNodes = shallowRef<ProductSizePartCategoryVO[]>([]);
  const categoryFormRef = ref<InstanceType<typeof SizePartCategoryForm>>();

  let mounted = true;
  let loadSeq = 0;

  function formatNodeLabel(node: ProductSizePartCategoryVO): string {
    const parts: string[] = [];
    if (canView('code') && node.code) parts.push(node.code);
    if (canView('name') && node.name) parts.push(node.name);
    return parts.length ? parts.join(' · ') : '未命名分类';
  }

  function findNodeAndSiblings(
    nodes: ProductSizePartCategoryVO[],
    targetId: Id
  ): { node: ProductSizePartCategoryVO; siblings: ProductSizePartCategoryVO[]; index: number } | null {
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].id === targetId) return { node: nodes[i], siblings: nodes, index: i };
      if (nodes[i].children?.length) {
        const found = findNodeAndSiblings(nodes[i].children!, targetId);
        if (found) return found;
      }
    }
    return null;
  }

  function collectDescendantIds(node: ProductSizePartCategoryVO, acc: Set<Id>) {
    acc.add(node.id);
    if (node.children?.length) {
      for (const child of node.children) collectDescendantIds(child, acc);
    }
  }

  const selectedMeta = computed(() => (props.selectedId ? findNodeAndSiblings(treeNodes.value, props.selectedId) : null));
  const selectedNode = computed(() => selectedMeta.value?.node ?? null);

  function toAntTree(nodes: ProductSizePartCategoryVO[], excludeSet?: Set<Id>): AntTreeNode[] {
    return nodes.map((item) => ({
      key: item.id,
      value: item.id,
      title: formatNodeLabel(item),
      disabled: Boolean(excludeSet?.has(item.id)),
      children: item.children?.length ? toAntTree(item.children, excludeSet) : undefined,
    }));
  }

  function filterAntTree(nodes: AntTreeNode[], kw: string): AntTreeNode[] {
    const q = kw.trim().toLowerCase();
    if (!q) return nodes;
    const result: AntTreeNode[] = [];
    for (const node of nodes) {
      const matched = node.title.toLowerCase().includes(q);
      const children = node.children?.length ? filterAntTree(node.children, q) : [];
      if (matched || children.length) {
        result.push({ ...node, children: children.length ? children : undefined });
      }
    }
    return result;
  }

  const hookTools = ref<InstanceType<typeof CompanyTools>>();
  const hookIds = ref<string[]>([]);
  const hookTargets = computed(() => hookTools.value?.selectionEnabled && hookIds.value.length
    ? hookIds.value.map((id) => ({ id }))
    : selectedNode.value ? [selectedNode.value] : []);
  function checkHooks(keys: (string | number)[] | { checked: (string | number)[] }) {
    hookIds.value = (Array.isArray(keys) ? keys : keys.checked).filter((key): key is string => typeof key === 'string');
  }
  const filteredTreeData = computed(() => filterAntTree(toAntTree(visibleNodes.value), keyword.value));

  watchHook([filteredTreeData, () => hookTools.value?.selectionEnabled], () => { hookIds.value = []; }, { flush: 'sync' });
  const moveTargetTreeOptions = computed<AntTreeNode[]>(() => {
    const excludeSet = new Set<Id>();
    if (selectedNode.value) collectDescendantIds(selectedNode.value, excludeSet);
    return [{ key: '0', value: '0', title: '设为顶级分类' }, ...toAntTree(treeNodes.value, excludeSet)];
  });

  function canMoveOrder(direction: ProductArchiveOrderDirection): boolean {
    if (keyword.value.trim() || extensionFilter.value || !selectedMeta.value) return false;
    const { siblings, index } = selectedMeta.value;
    return direction === 'UP' ? index > 0 : index < siblings.length - 1;
  }

  async function loadTree(saved?: ProductSizePartCategoryVO[]) {
    if (!canQuery.value) return;
    const seq = ++loadSeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const data = saved ?? (await productSizePartCategoryApi.queryTree()).data;
      if (!mounted || seq !== loadSeq || !isCurrentSession(session) || !canQuery.value) return;
      const nodes = Array.isArray(data) ? data : [];
      const visible = extensionFilter.value ? await filterTree('productSizePartCategory', nodes, extensionFilter.value) : nodes;
      if (!mounted || seq !== loadSeq || !isCurrentSession(session) || !canQuery.value) return;
      // 仅裁剪左侧展示树，移动及上级选择仍使用完整授权树，避免漏判循环关系。
      const checked = (saved || moving.value) && hookTools.value?.selectionEnabled ? hookIds.value : [];
      treeNodes.value = nodes;
      visibleNodes.value = visible;
      if (checked.length) hookIds.value = checked.filter((id) => findNodeAndSiblings(visible, id));
      emit('treeChange', treeNodes.value);
      if (props.selectedId && !findNodeAndSiblings(visible, props.selectedId)) {
        emit('select', undefined);
      }
    } catch (error) {
      if (!mounted || seq !== loadSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === loadSeq) loading.value = false;
    }
  }

  function handleSelectAll() {
    emit('select', undefined);
  }

  function handleTreeSelect(keys: Array<string | number>) {
    if (!keys.length) return;
    emit('select', String(keys[0]) as Id);
  }

  async function openCreate(asChild: boolean) {
    if (!canCreate.value || busy.value) return;
    const parentId = asChild && selectedNode.value ? selectedNode.value.id : '0';
    await categoryFormRef.value?.showCreate(parentId);
  }

  function openDetail(id?: Id) {
    const node = selectedNode.value;
    if (!node || node.id !== id || !canQuery.value || props.disabled || busy.value || loading.value) return;
    const open = () => categoryFormRef.value?.showEdit(node);
    return hookTools.value ? hookTools.value.detail(node.id, open) : open();
  }

  // 首次单击会触发右表加载，加载完成后只打开仍然选中的同一节点。
  let pendingOpen: Id | undefined;
  function handleDoubleClick(_event: MouseEvent, node: { key: string | number }) {
    if (!props.selectedId || node.key !== props.selectedId || busy.value || loading.value) return;
    if (props.disabled) pendingOpen = props.selectedId;
    else void openDetail(props.selectedId);
  }
  watchHook([() => props.disabled, () => props.selectedId], ([disabled, id]) => {
    if (!pendingOpen) return;
    if (id !== pendingOpen) pendingOpen = undefined;
    else if (!disabled) {
      pendingOpen = undefined;
      void openDetail(id);
    }
  });

  async function handleCategorySaved(nodes?: ProductSizePartCategoryVO[]) {
    await loadTree(nodes);
    emit('categoryUpdated');
  }

  async function handleMoveOrder(direction: ProductArchiveOrderDirection) {
    if (!canSort.value || busy.value || !selectedNode.value || !canMoveOrder(direction)) return;
    const target = selectedNode.value;
    const session = captureSession();
    busy.value = true;
    try {
      await productSizePartCategoryApi.sort({ id: target.id, version: target.version, direction });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(direction === 'UP' ? '分类已上移' : '分类已下移');
      await loadTree();
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) busy.value = false;
    }
  }

  const { moveModalOpen, moving, moveTargetParentId, moveSaved, moveIssue, canSaveMove, openMoveModal, handleConfirmMove } =
    useCategoryMove({
      selected: () => selectedNode.value,
      allowed: () => canQuery.value && canMove.value && !failed.value,
      blocked: () => !!props.disabled || busy.value || loading.value,
      move: (input) => productSizePartCategoryApi.move(input),
      reload: loadTree,
      success: '尺寸部位分类已移动',
    });

  function handleDelete() {
    if (!canDelete.value || busy.value || !selectedNode.value) return;
    const target = selectedNode.value;
    Modal.confirm({
      title: `确认删除尺寸部位分类「${formatNodeLabel(target)}」？`,
      content: '存在子分类或已归属尺寸部位时将拒绝删除。',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        const session = captureSession();
        busy.value = true;
        try {
          await productSizePartCategoryApi.remove({ id: target.id, version: target.version });
          if (!mounted || !isCurrentSession(session)) return;
          message.success('尺寸部位分类已删除');
          emit('select', undefined);
          await loadTree();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) busy.value = false;
        }
      },
    });
  }

  onMounted(() => {
    if (canQuery.value) {
      void loadTree();
    }
  });

  onBeforeUnmount(() => {
    mounted = false;
    loadSeq += 1;
  });

  defineExpose({ loadTree, treeNodes, handleMoveOrder, handleDelete });

  const visibleFields = useReferenceOptions({
    source: 'productSizePartCategory', label: '尺寸部位分类',
    rows: () => filteredTreeData.value, enabled: () => canQuery.value && !failed.value && !loading.value,
  });
  const referenceOpen = ref(false);
  const moveFields = useReferenceOptions({
    source: 'productSizePartCategory', label: '上级分类',
    rows: () => moveTargetTreeOptions.value,
    enabled: () => referenceOpen.value && moveModalOpen.value && !moveIssue.value && canMove.value && canQuery.value && !loading.value,
  });
</script>

<style scoped lang="less">
  .size-part-category-tree {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .size-part-category-tree__header {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .size-part-category-tree__actions,
  .size-part-category-tree__node-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .size-part-category-tree__body {
    max-height: calc(100vh - 280px);
    overflow: auto;
  }
</style>
