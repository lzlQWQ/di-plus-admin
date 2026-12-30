<!--
  * 物料超数控制：多选启用物料分类树弹窗
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <a-modal
    :open="open"
    title="选择物料分类（仅启用态，支持多选）"
    :width="560"
    :mask-closable="false"
    @cancel="open = false"
  >
    <div v-if="canQueryCategory" class="category-picker-body">
      <a-input-search
        v-model:value.trim="keyword"
        placeholder="按分类编码或名称过滤"
        allow-clear
        style="margin-bottom: 12px"
      />
      <a-spin :spinning="loading">
        <div class="category-tree-scroll">
          <a-tree
            v-if="filteredTree.length"
            checkable
            check-strictly
            default-expand-all
            :checked-keys="checkedKeys"
            :tree-data="filteredTree"
            @check="handleCheck"
          >
            <template #title="{ dataRef }">
              <span>{{ dataRef.title }}</span>
              <span v-for="column in categoryFields.columns.value" :key="column.key" class="category-reference">
                {{ column.title }} · {{ column.companyDisplay(dataRef) }}
              </span>
            </template>
          </a-tree>
          <a-empty v-else description="暂无可选启用物料分类" />
        </div>
      </a-spin>
    </div>
    <a-result v-else status="403" title="缺少物料分类查询权限，无法选择分类" />

    <template #footer>
      <div class="modal-left-footer">
        <a-space>
          <a-button @click="open = false">取消</a-button>
          <a-button type="primary" :disabled="checkedKeys.length === 0" @click="handleConfirm">
            确定添加（{{ checkedKeys.length }}）
          </a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { materialCategoryApi } from '/@/api/business/material/category/category-api';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { MaterialCategoryVO } from '/@/api/business/material/category/category-model';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  export interface PickedMaterialCategory {
    id: Id;
    code?: string | null;
    name?: string | null;
    kindId?: Id | null;
  }

  interface CategoryTreeNode {
    key: Id;
    title: string;
    children?: CategoryTreeNode[];
  }

  const emit = defineEmits<{ confirm: [items: PickedMaterialCategory[]] }>();
  const userStore = useUserStore();

  const canViewCode = computed(() => userStore.canViewField('materialCategory', 'code'));
  const canViewName = computed(() => userStore.canViewField('materialCategory', 'name'));
  const canQueryCategory = computed(() => userStore.hasPermission('material:control:query') &&
    userStore.canViewField('materialControl', 'categoryId') && userStore.hasPermission('material:category:query') &&
    (canViewCode.value || canViewName.value));

  const open = ref(false);
  const loading = ref(false);
  const keyword = ref('');
  const flatCategories = ref<MaterialCategoryVO[]>([]);
  const checkedKeys = ref<Id[]>([]);
  let loadSeq = 0;

  function formatCategoryTitle(item: MaterialCategoryVO): string {
    const parts: string[] = [];
    if (canViewCode.value && item.code) parts.push(item.code);
    if (canViewName.value && item.name) parts.push(item.name);
    return parts.join(' · ') || '未命名分类';
  }

  function buildTree(list: MaterialCategoryVO[]): CategoryTreeNode[] {
    const nodeMap = new Map<Id, CategoryTreeNode>();
    for (const item of list) {
      nodeMap.set(item.id, { key: item.id, title: formatCategoryTitle(item), children: [] });
    }
    const roots: CategoryTreeNode[] = [];
    for (const item of list) {
      const node = nodeMap.get(item.id)!;
      const parentId = userStore.canViewField('materialCategory', 'parentId') ? item.parentId : undefined;
      if (parentId && parentId !== '0' && nodeMap.has(parentId)) {
        nodeMap.get(parentId)!.children!.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  function filterTree(nodes: CategoryTreeNode[], kw: string): CategoryTreeNode[] {
    if (!kw) return nodes;
    const lower = kw.toLowerCase();
    const result: CategoryTreeNode[] = [];
    for (const node of nodes) {
      const matchedChildren = node.children ? filterTree(node.children, kw) : [];
      if (node.title.toLowerCase().includes(lower) || matchedChildren.length > 0) {
        result.push({
          ...node,
          children: matchedChildren,
        });
      }
    }
    return result;
  }

  const filteredTree = computed(() => filterTree(buildTree(flatCategories.value), keyword.value.trim()));
  // 过滤后仍展示父节点。使用树节点的真实分类键批量读取，不把参考字段并入节点标题或回传值。
  const categoryFields = useReferenceFields<CategoryTreeNode>({
    source: 'materialCategory', slot: 'controlCategoryPicker', label: '当前分类', view: 'list',
    enabled: () => open.value && canQueryCategory.value,
    rows: () => {
      if (loading.value) return [];
      const visible = [...filteredTree.value];
      for (const node of visible) if (node.children) visible.push(...node.children);
      return visible;
    },
    id: (node) => node.key === '0' ? undefined : node.key,
  });

  function handleCheck(checked: (string | number)[] | { checked: (string | number)[]; halfChecked: (string | number)[] }) {
    const keys = Array.isArray(checked) ? checked : checked.checked;
    checkedKeys.value = keys.map(String);
  }

  async function loadCategories() {
    if (!canQueryCategory.value) return;
    const seq = ++loadSeq;
    const session = captureSession();
    loading.value = true;
    try {
      const res = await materialCategoryApi.queryList({ disabledFlag: false });
      if (seq !== loadSeq || !open.value || !canQueryCategory.value || !isCurrentSession(session)) return;
      flatCategories.value = (res.data || []).filter((c) => !c.disabledFlag);
    } catch (error) {
      if (seq === loadSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === loadSeq) loading.value = false;
    }
  }

  function openModal() {
    flatCategories.value = [];
    checkedKeys.value = [];
    keyword.value = '';
    open.value = true;
    void loadCategories();
  }

  function handleConfirm() {
    if (!open.value || !canQueryCategory.value || loading.value) return;
    const map = new Map(flatCategories.value.map((c) => [c.id, c]));
    const items: PickedMaterialCategory[] = checkedKeys.value
      .map((id) => map.get(id))
      .filter((item): item is MaterialCategoryVO => Boolean(item))
      .map((item) => ({
        id: item.id,
        code: canViewCode.value ? item.code ?? null : null,
        name: canViewName.value ? item.name ?? null : null,
        kindId: userStore.canViewField('materialCategory', 'kindId') ? item.kindId ?? null : null,
      }));
    if (!items.length) return;
    emit('confirm', items);
    open.value = false;
  }

  defineExpose({ openModal });
</script>

<style scoped lang="less">
  .category-picker-body {
    display: flex;
    flex-direction: column;
  }
  .category-tree-scroll {
    max-height: 360px;
    overflow: auto;
    padding: 4px 0;
  }
  .category-reference {
    display: block;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .modal-left-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
