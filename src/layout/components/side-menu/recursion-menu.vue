<!--  * 传统菜单-递归菜单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-menu :open-keys="openKeys" :selected-keys="selectedKeys" class="menu di-navigation" mode="inline" :inline-indent="12" :theme="theme" @open-change="onOpenChange">
    <template v-for="item in menuTree" :key="item.id">
      <template v-if="item.visibleFlag && !item.disabledFlag">
        <template v-if="$lodash.isEmpty(item.children)">
          <a-menu-item :key="item.id" :title="item.menuName" :aria-label="item.menuName" @click="turnToPage(item)">
            <template #icon> <component :is="$antIcons[item.icon ?? ''] || railItem(item.menuName).icon" /> </template> {{ collapsed ? railItem(item.menuName).label : item.menuName }}
          </a-menu-item>
        </template>
        <template v-else> <SubMenu :compact="collapsed" :menu-info="item" :key="item.id" @turnToPage="turnToPage" /> </template>
      </template>
    </template>
  </a-menu>
</template>
<script setup lang="ts">
  import type { MenuVo } from '/@/types/user';
  import './navigation.less';
  import { railItem } from './rail';
  import { computed, ref, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import SubMenu from './sub-menu.vue';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useCurrentMenu, useNavigationTree } from './use-menu-entries';

  const props = defineProps({ collapsed: { type: Boolean, default: false } });
  const config = useAppConfigStore();
  const user = useUserStore();
  const theme = computed(() => config.sideMenuTheme);
  const menuTree = useNavigationTree();
  const router = useRouter();
  const active = useCurrentMenu();
  const selectedKeys = computed(() => [active.value.key]);
  const openKeys = ref<string[]>([]);

  // 路由跳转完成后才切换高亮。权限刷新、改分组和展开侧栏时重新定位。
  watch(
    [active, () => user.getMenuParentIdListMap, () => props.collapsed, () => config.menuSingleExpandFlag],
    ([selected, parents, collapsed, single], [, previousParents]) => {
      const ancestors = selected.parents.map((item) => item.name);
      if (collapsed) openKeys.value = [];
      else if (single || parents !== previousParents) openKeys.value = ancestors;
      else openKeys.value = [...new Set([...openKeys.value, ...ancestors])];
    },
    { immediate: true }
  );

  function turnToPage(menu: MenuVo) {
    if (!menu.path) return;
    user.deleteKeepAliveIncludes(menu.id);
    void router.push({ path: menu.path });
  }

  function onOpenChange(values: (string | number)[]) {
    const keys = values.filter((value): value is string => typeof value === 'string');
    const opened = keys.find((key) => !openKeys.value.includes(key));
    if (!props.collapsed && config.menuSingleExpandFlag && opened && menuTree.value.some((item) => item.id === opened)) {
      openKeys.value = [opened];
    } else {
      openKeys.value = keys;
    }
  }
</script>
<style lang="less" scoped>
  .menu {
    position: relative;
  }
</style>
