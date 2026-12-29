<!--  * 顶部菜单-递归菜单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-menu v-model:openKeys="openKeys" :selected-keys="selectedKeys" class="menu" mode="horizontal" :theme="theme">
    <template v-for="item in menuTree" :key="item.id">
      <template v-if="item.visibleFlag && !item.disabledFlag">
        <template v-if="$lodash.isEmpty(item.children)">
          <a-menu-item :key="item.id" @click="turnToPage(item)">
            <template #icon> <component :is="$antIcons[item.icon ?? '']" /> </template> {{ item.menuName }}
          </a-menu-item>
        </template>
        <template v-else> <SubMenu :menu-info="item" :key="item.id" @turnToPage="turnToPage" /> </template>
      </template>
    </template>
  </a-menu>
</template>
<script setup lang="ts">
  import type { MenuVo } from '/@/types/user';
  import { computed, ref } from 'vue';
  import SubMenu from './sub-menu.vue';
  import { router } from '/@/router/index';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useCurrentMenu, useNavigationTree } from '../side-menu/use-menu-entries';
  const theme = computed(() => useAppConfigStore().sideMenuTheme);
const menuTree = useNavigationTree(); //展开的菜单
  const active = useCurrentMenu();
  const selectedKeys = computed(() => [active.value.key]);
  const openKeys = ref<string[]>([]); // 页面跳转
  function turnToPage(menu: MenuVo) {
    useUserStore().deleteKeepAliveIncludes(menu.id);
    if (menu.path) router.push({ path: menu.path });
  }
</script>
<style lang="less" scoped>
  .menu {
    position: relative;
  }
</style>
