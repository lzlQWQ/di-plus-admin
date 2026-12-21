<!--  * 角色 菜单  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <li v-for="module in props.tree" :key="module.id">
    <div class="menu" :style="{ marginLeft: `${props.index * 4}%` }">
      <a-checkbox @change="selectCheckbox(module)" class="checked-box-label" :value="module.id">{{ module.menuName }} </a-checkbox>
      <div v-if="module.children && module.children.some((e) => e.menuType === MENU_TYPE_ENUM.POINTS.value)">
        <RoleTreePoint :tree="module.children.filter((child) => child.menuType === MENU_TYPE_ENUM.POINTS.value)" @selectCheckbox="selectCheckbox" />
      </div>
    </div>
    <template v-if="module.children">
      <RoleTreeMenu :tree="module.children.filter((child) => child.menuType !== MENU_TYPE_ENUM.POINTS.value)" :index="props.index + 1" />
    </template>
  </li>
</template>
<script setup lang="ts">
  import type { Id } from '/@/types/id';
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
  import { useRoleStore } from '/@/store/modules/system/role';
  import RoleTreePoint from './role-tree-point.vue';
  import RoleTreeMenu from './role-tree-menu.vue';
  interface RoleMenuNode {
    id: Id;
    menuName: string;
    menuType: number;
    contextMenuId?: Id;
    children?: RoleMenuNode[];
  }
  const props = withDefaults(defineProps<{ tree?: RoleMenuNode[]; index?: number }>(), { tree: () => [], index: 0 });
  defineEmits(['update:value']);
  let roleStore = useRoleStore();
  function selectCheckbox(module: RoleMenuNode) {
    if (!module.id) {
      return;
    } // 是否勾选
    let checkedData = roleStore.checkedData as Id[];
    let findIndex = checkedData.indexOf(module.id); // 选中
    if (findIndex === -1) {
      // 选中本级以及子级
      roleStore.addCheckedDataAndChildren(module); // 选中上级
      roleStore.selectUpperLevel(module); // 是否有关联菜单 有则选中
      if (module.contextMenuId) {
        roleStore.addCheckedData(module.contextMenuId);
      }
    } else {
      // 取消选中本级以及子级
      roleStore.deleteCheckedDataAndChildren(module);
    }
  }
</script>
