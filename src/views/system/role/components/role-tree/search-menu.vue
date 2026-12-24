<template>
  <template v-for="entry in tree" :key="entry.id">
    <div class="permission-row" :class="{ catalog: entry.menuType === MENU_TYPE_ENUM.CATALOG.value }">
      <div class="menu-name" :style="{ paddingInlineStart: Math.min(depth, 5) * 14 + 'px' }">
        <SearchCheckbox :node="entry" v-bind="controls" />
      </div>
      <div class="actions">
        <SearchCheckbox v-for="point in entry.children?.filter(isPoint)" :key="point.id" :node="point" v-bind="controls" />
      </div>
    </div>
    <SearchMenu v-if="entry.children?.length" :tree="entry.children.filter((child) => !isPoint(child))" :depth="depth + 1" :controls="controls" />
  </template>
</template>
<script setup lang="ts">
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
  import type { Id } from '/@/types/id';
  import type { RoleMenuNode } from '/@/store/modules/system/role';
  import SearchCheckbox from '/@/views/system/role/components/role-tree/search-checkbox.vue';

  withDefaults(
    defineProps<{
      tree: RoleMenuNode[];
      depth?: number;
      controls?: { matches?: Set<Id>; codes: Map<Id, string>; showCode: boolean; disabled: boolean };
    }>(),
    { depth: 0 }
  );
  const isPoint = (item: RoleMenuNode) => item.menuType === MENU_TYPE_ENUM.POINTS.value;
</script>
<style scoped lang="less">
  .permission-row {
    display: grid;
    grid-template-columns: minmax(180px, 23%) 1fr;
    align-items: center;
    padding: 12px 16px;
    gap: 8px;
    border-bottom: 1px solid var(--di-line);
    overflow-wrap: anywhere;
  }
  .permission-row:hover {
    background: var(--di-selected);
  }
  .catalog {
    background: var(--di-muted);
    font-weight: 600;
  }
  .menu-name {
    min-width: 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 22px;
    font-weight: 400;
    min-width: 0;
  }
  .actions :deep(.ant-checkbox-wrapper) {
    margin: 0;
  }
  @container role-workspace (max-width: 650px) {
    .permission-row {
      grid-template-columns: 1fr;
    }
    .actions {
      padding-inline-start: 24px;
    }
    .actions:empty {
      display: none;
    }
  }
</style>
