<!--  * 顶部菜单-递归菜单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-menu v-model:openKeys="openKeys" v-model:selectedKeys="selectedKeys" class="menu" mode="horizontal" :theme="theme">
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
  import { computed, ref, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import SubMenu from './sub-menu.vue';
  import { router } from '/@/router/index';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useUserStore } from '/@/store/modules/system/user';
  import { toId } from '/@/types/id';
  const theme = computed(() => useAppConfigStore().sideMenuTheme);
const menuTree = computed(() => useUserStore().getMenuTree || []); //展开的菜单
  let currentRoute = useRoute();
const selectedKeys = ref<string[]>([]);
const openKeys = ref<string[]>([]); // 页面跳转
  function turnToPage(menu: MenuVo) {
    useUserStore().deleteKeepAliveIncludes(toId(menu.id));
    if (menu.path) router.push({ path: menu.path });
  }
  /**   * DiPlus管理平台中 router的name 就是 后端存储menu的id   * 所以此处可以直接监听路由，根据路由更新菜单的选中和展开   */ function updateSelectKeys() {
    // 更新选中
    selectedKeys.value = typeof currentRoute.name === 'string' ? [toId(currentRoute.name)] : [];
  }
watch(
    currentRoute,
    () => {
      updateSelectKeys();
    },
    { immediate: true }
  );
defineExpose({ updateSelectKeys });
</script>
<style lang="less" scoped>
  .menu {
    position: relative;
  }
</style>
