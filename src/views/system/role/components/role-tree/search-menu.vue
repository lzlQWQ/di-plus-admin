<template>
  <section v-for="entry in tree" :key="entry.id" class="permission-group" :class="{ catalog: isCatalog(entry) }">
    <div class="group-heading" :data-menu-key="entry.id">
      <button v-if="entry.children?.length" type="button" class="disclosure" :aria-expanded="expanded(entry)" @click="toggle(entry)">
        <span aria-hidden="true">{{ expanded(entry) ? '▾' : '▸' }}</span
        >{{ entry.menuName }}
      </button>
      <SearchCheckbox :node="entry" v-bind="controls" :group-label="entry.children?.length ? (isCatalog(entry) ? '全选目录' : '全选本组') : ''" />
    </div>
    <div v-if="entry.children?.length && expanded(entry)" class="group-body">
      <div v-if="entry.children.some(isPoint)" class="actions">
        <SearchCheckbox v-for="point in entry.children.filter(isPoint)" :key="point.id" :node="point" v-bind="controls" />
      </div>
      <SearchMenu
        v-if="entry.children.some((child) => !isPoint(child))"
        :tree="entry.children.filter((child) => !isPoint(child))"
        :depth="depth + 1"
        :controls="controls"
        :disclosures="disclosures"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
  import { ref } from 'vue';

  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
  import type { Id } from '/@/types/id';
  import type { RoleMenuNode } from '/@/store/modules/system/role';
  import SearchCheckbox from '/@/views/system/role/components/role-tree/search-checkbox.vue';

  const props = withDefaults(
    defineProps<{
      tree: RoleMenuNode[];
      depth?: number;
      disclosures?: ReadonlyMap<Id, boolean>;
      controls?: { matches?: Set<Id>; expand: boolean; filtered: boolean; codes: Map<Id, string>; showCode: boolean; disabled: boolean };
    }>(),
    { depth: 0 }
  );
  const isPoint = (item: RoleMenuNode) => item.menuType === MENU_TYPE_ENUM.POINTS.value;

  const isCatalog = (node: RoleMenuNode) => node.menuType === MENU_TYPE_ENUM.CATALOG.value;
  const overrides = ref(new Map<Id, boolean>());
  function expanded(node: RoleMenuNode) {
    return overrides.value.get(node.id) ?? props.disclosures?.get(node.id) ??
      (!props.controls || props.controls.filtered || props.controls.expand || isCatalog(node));
  }
  function toggle(node: RoleMenuNode) {
    overrides.value.set(node.id, !expanded(node));
  }
</script>
<style scoped lang="less">
  .group-heading,
  .actions {
    display: flex;
    gap: 8px 16px;
    align-items: center;
    padding: 10px 14px;
    flex-wrap: wrap;
    border-bottom: 1px solid var(--di-line);
  }
  .group-heading {
    justify-content: space-between;
  }
  .catalog > .group-heading {
    background: var(--di-muted);
    font-weight: 600;
  }
  .group-heading:hover {
    background: var(--di-selected);
  }
  .disclosure {
    background: none;
    border: none;
    padding: 2px 0;
    color: inherit;
    font: inherit;
    text-align: left;
    flex: 1 1 130px;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .disclosure span {
    display: inline-block;
    width: 20px;
    color: var(--di-link);
  }
  .actions {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(172px, 100%), 1fr));
    padding: 14px 20px;
  }
  .actions :deep(.ant-checkbox-wrapper) {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .group-body {
    margin-inline-start: 12px;
    border-inline-start: 1px solid var(--di-line);
  }
</style>
