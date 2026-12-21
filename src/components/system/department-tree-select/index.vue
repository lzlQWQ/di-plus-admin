<!--
  * 部门树形选择组件（支持单选与多选）
  *
  * @author lzl
  * @date 2026-12-18
-->
<template>
  <a-tree-select
    :value="selectValue"
    :tree-data="filteredTreeData"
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
  import { computed, onMounted, ref, watch } from 'vue';
  import { departmentApi, type DepartmentVO } from '/@/api/system/department-api';
  import { errorReporter } from '/@/lib/error-reporter';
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
  }

  const props = withDefaults(defineProps<DepartmentTreeSelectProps>(), {
    value: undefined,
    multiple: false,
    placeholder: '请选择部门',
    allowClear: true,
    disabled: false,
    width: '100%',
    excludeId: undefined,
  });

  const emit = defineEmits<{
    'update:value': [value: Id | Id[] | undefined];
    change: [value: Id | Id[] | undefined];
  }>();

  const loading = ref(false);
  const loadFailed = ref(false);
  const treeData = ref<DepartmentVO[]>([]);
  const selectValue = ref<Id | Id[] | undefined>(normalizeValue(props.value));

  watch([() => props.value, () => props.multiple], () => {
    selectValue.value = normalizeValue(props.value);
  });

  interface DepartmentTreeNode extends DepartmentVO {
    disabled?: boolean;
    children?: DepartmentTreeNode[];
  }

  function markExcludedSubtree(nodes: DepartmentVO[], excludeId?: Id, ancestorExcluded = false): DepartmentTreeNode[] {
    return nodes.map((item) => {
      const isExcluded = ancestorExcluded || (excludeId !== undefined && item.id === excludeId);
      return {
        ...item,
        disabled: isExcluded,
        children: item.children?.length ? markExcludedSubtree(item.children, excludeId, isExcluded) : undefined,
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
    loading.value = true;
    try {
      const res = await departmentApi.queryTree();
      treeData.value = res.data || [];
      loadFailed.value = false;
    } catch (error) {
      loadFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      loading.value = false;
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
