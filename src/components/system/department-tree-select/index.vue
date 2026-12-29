<!--
  * 部门树形选择组件（支持单选与多选）
  *
  * @author lzl
  * @date 2026-12-18
-->
<template>
  <a-tree-select
    :dropdown-match-select-width="TREE_SELECT_POPUP_WIDTH"
    :value="selectValue"
    :tree-data="filteredTreeData"
    v-bind="treeScrollProps(filteredTreeData)"
    :field-names="{ label: 'departmentName', value: 'id', children: 'children' }"
    :multiple="multiple"
    :allow-clear="allowClear"
    :disabled="disabled"
    :loading="loading"
    :placeholder="placeholder"
    :style="{ width }"
    :dropdown-style="{ maxHeight: '400px', overflow: 'auto' }"
    show-search
    tree-default-expand-all
    tree-node-filter-prop="departmentName"
    @change="handleChange"
    @dropdown-visible-change="handleDropdownVisibleChange"
  />
</template>

<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { TREE_SELECT_POPUP_WIDTH } from '/@/constants/common-const';
  import { computed, onMounted, ref, watch } from 'vue';
  import { departmentApi, type DepartmentOptionVO, type DepartmentVO } from '/@/api/system/department-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'DepartmentTreeSelect' });

  interface DepartmentTreeSelectProps {
    value?: Id | Id[] | null;
    multiple?: boolean;
    placeholder?: string;
    allowClear?: boolean;
    disabled?: boolean;
    width?: string;
    excludeId?: Id;
    source?: 'manage' | 'options';
  }

  const props = withDefaults(defineProps<DepartmentTreeSelectProps>(), {
    value: undefined,
    multiple: false,
    placeholder: '请选择部门',
    allowClear: true,
    disabled: false,
    width: '100%',
    excludeId: undefined,
    source: 'manage',
  });

  const emit = defineEmits<{
    'update:value': [value: Id | Id[] | undefined];
    change: [value: Id | Id[] | undefined];
  }>();

  type DepartmentTreeItem = DepartmentVO | DepartmentOptionVO;

  const loading = ref(false);
  const loadFailed = ref(false);
  const treeData = ref<DepartmentTreeItem[]>([]);
  const selectValue = ref<Id | Id[] | undefined>(normalizeValue(props.value));
  let latestRequestSeq = 0;

  watch([() => props.value, () => props.multiple], () => {
    selectValue.value = normalizeValue(props.value);
  });

  watch(
    () => props.source,
    () => {
      void queryDepartmentTree();
    }
  );

  interface DepartmentTreeNode {
    id: Id;
    departmentName: string;
    disabled?: boolean;
    children?: DepartmentTreeNode[];
  }

  function markExcludedSubtree(nodes: DepartmentTreeItem[], excludeId?: Id, ancestorExcluded = false): DepartmentTreeNode[] {
    return nodes.map((item) => {
      const isExcluded = ancestorExcluded || (excludeId !== undefined && item.id === excludeId);
      return {
        ...item,
        disabled: isExcluded,
        children: item.children?.length ? markExcludedSubtree(item.children, excludeId, isExcluded) : [],
      };
    });
  }

  const filteredTreeData = computed<DepartmentTreeNode[]>(() => {
    if (!props.excludeId) {
      return treeData.value;
    }
    return markExcludedSubtree(treeData.value, props.excludeId);
  });

  async function queryDepartmentTree(): Promise<void> {
    const requestSeq = ++latestRequestSeq;
    const snapshot = captureSession();
    loading.value = true;
    try {
      const res = props.source === 'options' ? await departmentApi.queryTreeOptions() : await departmentApi.queryTree();
      if (requestSeq !== latestRequestSeq || !isCurrentSession(snapshot)) {
        return;
      }
      treeData.value = res.data || [];
      loadFailed.value = false;
    } catch (error) {
      if (requestSeq !== latestRequestSeq || !isCurrentSession(snapshot) || isStaleSessionError(error)) {
        return;
      }
      loadFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (requestSeq === latestRequestSeq) {
        loading.value = false;
      }
    }
  }

  onMounted(() => {
    void queryDepartmentTree();
  });

  function handleDropdownVisibleChange(open: boolean): void {
    if (open && loadFailed.value) {
      void queryDepartmentTree();
    }
  }

  function normalizeValue(value: Id | Id[] | null | undefined): Id | Id[] | undefined {
    if (props.multiple) {
      return Array.isArray(value) ? value : [];
    }
    return value === null || value === undefined || Array.isArray(value) ? undefined : value;
  }

  function handleChange(value: Id | Id[] | undefined): void {
    const nextValue = normalizeValue(value);
    selectValue.value = nextValue;
    emit('update:value', nextValue);
    emit('change', nextValue);
  }

  defineExpose({ queryDepartmentTree });
</script>
