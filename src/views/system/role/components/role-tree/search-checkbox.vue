<template>
  <a-checkbox
    :value="node.id"
    :checked="selected && !partial"
    :indeterminate="partial"
    :disabled="disabled || context"
    :title="context ? '仅显示所属路径，不在查询结果内' : code"
    @change="toggle"
  >
    {{ groupLabel || node.menuName }} <span v-if="counts.total" class="summary">{{ counts.granted }}/{{ counts.total }}</span>
    <small v-if="changed" :class="selected ? 'added' : 'removed'">{{ selected ? '新增' : '移除' }}</small>
    <span v-if="showCode && code" class="code">{{ code }}</span>
  </a-checkbox>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { message } from 'ant-design-vue';
  import { useRoleStore, type RoleMenuNode } from '/@/store/modules/system/role';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    node: RoleMenuNode;
    groupLabel?: string;
    matches?: Set<Id>;
    codes?: Map<Id, string>;
    showCode?: boolean;
    disabled?: boolean;
  }>();
  const store = useRoleStore();
  const context = computed(() => props.matches && !props.matches.has(props.node.id));
  const selected = computed(() => store.checked.has(props.node.id));
  const changed = computed(() => selected.value !== store.original.has(props.node.id));
  const code = computed(() => props.codes?.get(props.node.id));

  // 目录的授权与下级授权独立，按完整匹配集计算，避免跨页时误判为全部已选。
  const counts = computed(() => {
    if (!props.matches) return { granted: 0, total: 0 };
    const checked = store.checked;
    const matches = props.matches;
    let total = 0;
    let granted = 0;
    function count(node: RoleMenuNode) {
      if (matches.has(node.id)) {
        total++;
        if (checked.has(node.id)) granted++;
      }
      node.children?.forEach(count);
    }
    store.treeMap.get(props.node.id)?.children?.forEach(count);
    return { granted, total };
  });
  const partial = computed(() => {
    const { total, granted } = counts.value;
    return total > 0 && (selected.value ? granted < total : granted > 0);
  });

  function toggle() {
    if (props.disabled || context.value) return;
    if (!store.toggle(props.node.id, props.matches)) message.info('仍有已授权项目依赖此菜单，请先取消关联权限');
  }
</script>
<style scoped lang="less">
  .summary {
    font-size: 12px;
    margin-left: 5px;
    font-weight: 400;
    color: var(--di-secondary);
    font-variant-numeric: tabular-nums;
  }
  .code {
    color: var(--di-secondary);
    display: block;
    font-size: 12px;
    overflow-wrap: anywhere;
    font-weight: 400;
  }
  small {
    margin-left: 4px;
    font-weight: 400;
  }
  .added {
    color: var(--di-success);
  }
  .removed {
    color: var(--di-danger);
  }
</style>
