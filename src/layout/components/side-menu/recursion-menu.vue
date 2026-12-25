<!--  * 传统菜单-递归菜单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-menu :open-keys="openKeys" v-model:selectedKeys="selectedKeys" class="menu di-navigation" mode="inline" :inline-indent="12" :theme="theme" @openChange="onOpenChange">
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
  import _ from 'lodash';
  import { computed, ref, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import SubMenu from './sub-menu.vue';
  import { router } from '/@/router/index';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useUserStore } from '/@/store/modules/system/user';
  import { toId } from '/@/types/id';
  const theme = computed(() => useAppConfigStore().sideMenuTheme);
const menuSingleExpandFlag = computed(() => useAppConfigStore().$state.menuSingleExpandFlag);
const props = defineProps({ collapsed: { type: Boolean, default: false } });
const menuTree = computed(() => useUserStore().getMenuTree || []);
const rootSubmenuKeys = computed(() => menuTree.value.map((item) => toId(item.id))); //展开的菜单
  let currentRoute = useRoute();
const selectedKeys = ref<string[]>([]);
const openKeys = ref<string[]>([]); // 页面跳转
  function turnToPage(menu: MenuVo) {
    useUserStore().deleteKeepAliveIncludes(toId(menu.id));
    if (menu.path) router.push({ path: menu.path });
  }
  /**   * DiPlus管理平台中 router的name 就是 后端存储menu的id   * 所以此处可以直接监听路由，根据路由更新菜单的选中和展开   */ function updateOpenKeysAndSelectKeys() {
    // 更新选中
    selectedKeys.value = typeof currentRoute.name === 'string' ? [toId(currentRoute.name)] : []; /**     * 更新展开（1、获取新展开的menu key集合；2、保留原有的openkeys，然后把新展开的与之合并）     */ //获取需要展开的menu key集合
    let menuParentIdListMap = useUserStore().getMenuParentIdListMap;
    let parentList = menuParentIdListMap.get(typeof currentRoute.name === 'string' ? currentRoute.name : '') || []; // 如果是折叠菜单的话，则不需要设置openkey
    if (props.collapsed) {
      openKeys.value = [];
      return;
    }
let needOpenKeys = _.map(parentList, 'name').map(toId);
    if (menuSingleExpandFlag.value) {
      openKeys.value = [...needOpenKeys];
    } else {
      // 使用lodash的union函数，进行 去重合并两个数组
      openKeys.value = _.union(openKeys.value, needOpenKeys);
    }
  }
watch(
    currentRoute,
    () => {
      updateOpenKeysAndSelectKeys();
    },
    { immediate: true }
  );
function onOpenChange(openKeysParams: string[]) {
    if (props.collapsed || !menuSingleExpandFlag.value) {
      openKeys.value = openKeysParams;
      return;
    }
const latestOpenKey = openKeysParams.find((key) => openKeys.value.indexOf(key) === -1);
    if (!latestOpenKey || rootSubmenuKeys.value.indexOf(latestOpenKey) === -1) {
      openKeys.value = openKeysParams;
    } else {
      openKeys.value = latestOpenKey ? [latestOpenKey] : [];
    }
  }
watch(() => props.collapsed, value=>{if(value) openKeys.value=[];});
defineExpose({ updateOpenKeysAndSelectKeys });
</script>
<style lang="less" scoped>
  .menu {
    position: relative;
  }
</style>
