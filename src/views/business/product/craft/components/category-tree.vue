<!--
  * 工艺说明分类左侧树维护与筛选组件（无虚拟根多级树，支持定位、刷新、新建、编辑、删除、同级上下移与跨级防环移动）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" data-button-area class="craft-category-tree">
    <div class="craft-category-tree__header">
      <a-input
        v-model:value.trim="keyword"
        allow-clear
        :disabled="disabled || loading"
        placeholder="定位工艺说明分类"
      />
      <div class="craft-category-tree__actions">
        <a-button v-if="canCreate" type="primary" :disabled="disabled || busy || loading" @click="openCreate(false)">
          <template #icon><PlusOutlined /></template>
          新建
        </a-button>
        <a-button :disabled="disabled || busy || loading" @click="loadTree">
          <template #icon><ReloadOutlined /></template>
          刷新
        </a-button>
        <CompanyTools ref="hookTools" compact module="productCraftCategory" :columns="[]" :rows="treeNodes" :targets="hookTargets" :unsaved="disabled || busy || loading" />
        <div data-ignore-buttons style="display: contents">
          <QuickFilter module="productCraftCategory" :value="extensionFilter" @apply="doFilter" />
        </div>
        <a-button v-if="selectedId" :disabled="disabled || busy" @click="handleSelectAll">全部</a-button>
      </div>
    </div>

    <div v-if="selectedNode" class="craft-category-tree__node-actions">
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
      <a-button v-if="canMove" :disabled="disabled || busy" @click="openMoveModal">移动</a-button>
      <a-button v-if="canDelete" danger :disabled="disabled || busy" @click="handleDelete">删除</a-button>
    </div>

    <div class="craft-category-tree__body">
      <a-alert v-if="failed" type="error" show-icon message="工艺说明分类加载失败，请刷新重试" />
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
        />
        <a-empty v-else-if="!loading" description="暂无工艺说明分类" />
      </a-spin>
    </div>

    <CraftCategoryForm ref="categoryFormRef" :tree-nodes="treeNodes" @reload-tree="loadTree" />

    <a-modal
      v-model:open="moveModalOpen"
      title="移动工艺说明分类"
      :mask-closable="false"
      :closable="!moving"
      @cancel="moveModalOpen = false"
    >
      <a-form layout="vertical">
        <a-form-item label="目标上级分类">
          <a-tree-select
            v-model:value="moveTargetParentId"
            :tree-data="moveTargetTreeOptions"
            v-bind="treeScrollProps(moveTargetTreeOptions)"
            tree-default-expand-all
            show-search
            tree-node-filter-prop="title"
            placeholder="请选择目标上级分类"
            style="width: 100%"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-space style="display: flex; justify-content: flex-start">
          <a-button :disabled="moving" @click="moveModalOpen = false">取消</a-button>
          <a-button type="primary" :loading="moving" :disabled="moveTargetParentId === undefined" @click="handleConfirmMove">确定</a-button>
        </a-space>
      </template>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { watch as watchHook } from 'vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { filterTree } from '/@/components/business/design/tree-filter';
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { productCraftCategoryApi } from '/@/api/business/product/craft/craft-api';
  import type { ProductArchiveOrderDirection, ProductCraftCategoryVO } from '/@/api/business/product/craft/craft-model';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import CraftCategoryForm from './category-form.vue';

  defineOptions({ name: 'ProductCraftCategoryTree' });

  const props = defineProps<{
    selectedId?: Id;
    disabled?: boolean;
  }>();

  const emit = defineEmits<{
    select: [categoryId?: Id];
    treeChange: [nodes: ProductCraftCategoryVO[]];
  }>();

  interface AntTreeNode {
    key: Id;
    value: Id;
    title: string;
    disabled?: boolean;
    children?: AntTreeNode[];
  }

  const RESOURCE = 'productCraftCategory';
  const userStore = useUserStore();

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('product:craftCategory:query'));
  const canCreate = computed(() => userStore.hasPermission('product:craftCategory:create'));
  const canUpdate = computed(() => userStore.hasPermission('product:craftCategory:update'));
  const canDelete = computed(() => userStore.hasPermission('product:craftCategory:delete'));
  const canSort = computed(() => userStore.hasPermission('product:craftCategory:sort') && canEdit('sortOrder'));
  const canMove = computed(() => userStore.hasPermission('product:craftCategory:move') && canEdit('parentId'));

  const keyword = ref('');
  const extensionFilter = ref<string>();
  const visibleNodes = shallowRef<ProductCraftCategoryVO[]>([]);
  function doFilter(value?: string) {
    if (extensionFilter.value === value) return;
    extensionFilter.value = value;
    void loadTree();
  }
  const loading = ref(false);
  const failed = ref(false);
  const busy = ref(false);
  const treeNodes = shallowRef<ProductCraftCategoryVO[]>([]);
  const categoryFormRef = ref<InstanceType<typeof CraftCategoryForm>>();

  const moveModalOpen = ref(false);
  const moving = ref(false);
  const moveTargetParentId = ref<Id | undefined>(undefined);

  let mounted = true;
  let loadSeq = 0;

  function formatNodeLabel(node: ProductCraftCategoryVO): string {
    const parts: string[] = [];
    if (canView('code') && node.code) parts.push(node.code);
    if (canView('name') && node.name) parts.push(node.name);
    return parts.length ? parts.join(' · ') : '未命名分类';
  }

  function findNodeAndSiblings(
    nodes: ProductCraftCategoryVO[],
    targetId: Id
  ): { node: ProductCraftCategoryVO; siblings: ProductCraftCategoryVO[]; index: number } | null {
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].id === targetId) return { node: nodes[i], siblings: nodes, index: i };
      if (nodes[i].children?.length) {
        const found = findNodeAndSiblings(nodes[i].children!, targetId);
        if (found) return found;
      }
    }
    return null;
  }

  function collectDescendantIds(node: ProductCraftCategoryVO, acc: Set<Id>) {
    acc.add(node.id);
    if (node.children?.length) {
      for (const child of node.children) collectDescendantIds(child, acc);
    }
  }

  const selectedMeta = computed(() => (props.selectedId ? findNodeAndSiblings(treeNodes.value, props.selectedId) : null));
  const selectedNode = computed(() => selectedMeta.value?.node ?? null);

  function toAntTree(nodes: ProductCraftCategoryVO[], excludeSet?: Set<Id>): AntTreeNode[] {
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

  watchHook([filteredTreeData, () => hookTools.value?.selectionEnabled], () => { hookIds.value = []; });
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

  async function loadTree() {
    if (!canQuery.value) return;
    const seq = ++loadSeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await productCraftCategoryApi.queryTree();
      if (!mounted || seq !== loadSeq || !isCurrentSession(session)) return;
      const nodes = Array.isArray(res.data) ? res.data : [];
      const visible = extensionFilter.value ? await filterTree('productCraftCategory', nodes, extensionFilter.value) : nodes;
      if (!mounted || seq !== loadSeq || !isCurrentSession(session)) return;
      // 仅裁剪左侧展示树，移动及上级选择仍使用完整授权树，避免漏判循环关系。
      treeNodes.value = nodes;
      visibleNodes.value = visible;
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

  async function handleMoveOrder(direction: ProductArchiveOrderDirection) {
    if (!canSort.value || busy.value || !selectedNode.value || !canMoveOrder(direction)) return;
    const target = selectedNode.value;
    const session = captureSession();
    busy.value = true;
    try {
      await productCraftCategoryApi.sort({ id: target.id, version: target.version, direction });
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

  function openMoveModal() {
    if (!canMove.value || busy.value || !selectedNode.value) return;
    moveTargetParentId.value = selectedNode.value.parentId || '0';
    moveModalOpen.value = true;
  }

  async function handleConfirmMove() {
    if (!selectedNode.value || moveTargetParentId.value === undefined || moving.value) return;
    const target = selectedNode.value;
    if ((target.parentId || '0') === moveTargetParentId.value) {
      message.warning('目标上级分类未发生变化');
      return;
    }
    const session = captureSession();
    moving.value = true;
    try {
      await productCraftCategoryApi.move({
        id: target.id,
        version: target.version,
        targetParentId: moveTargetParentId.value,
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success('工艺说明分类已移动');
      moveModalOpen.value = false;
      await loadTree();
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) moving.value = false;
    }
  }

  function handleDelete() {
    if (!canDelete.value || busy.value || !selectedNode.value) return;
    const target = selectedNode.value;
    Modal.confirm({
      title: `确认删除工艺说明分类「${formatNodeLabel(target)}」？`,
      content: '存在子分类或已归属工艺说明时将拒绝删除。',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        const session = captureSession();
        busy.value = true;
        try {
          await productCraftCategoryApi.remove({ id: target.id, version: target.version });
          if (!mounted || !isCurrentSession(session)) return;
          message.success('工艺说明分类已删除');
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
</script>

<style scoped lang="less">
  .craft-category-tree {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .craft-category-tree__header {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .craft-category-tree__actions,
  .craft-category-tree__node-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .craft-category-tree__body {
    max-height: calc(100vh - 280px);
    overflow: auto;
  }
</style>
