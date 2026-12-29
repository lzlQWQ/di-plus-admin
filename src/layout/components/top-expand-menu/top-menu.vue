<!--  * 第一列菜单  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div class="top-menu-container">
    <!-- 一级菜单展示 -->
    <a-menu :selectedKeys="selectedKeys" mode="horizontal" :theme="config.sideMenuTheme">
      <template v-for="item in menuTree" :key="item.id">
        <template v-if="item.visibleFlag">
          <a-menu-item :key="item.id" @click="onSelectMenu(item)">
            <template #icon> <component :is="$antIcons[item.icon ?? '']" /> </template> {{ item.menuName }}
          </a-menu-item>
        </template>
      </template>
    </a-menu>
  </div>
</template>
<script setup lang="ts">
  import type { MenuVo } from '/@/types/user';
  import _ from 'lodash';
  import { ref } from 'vue';
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
  import { router } from '/@/router';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useNavigationTree } from '../side-menu/use-menu-entries';
  import menuEmitter from './top-expand-menu-mitt';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  const config = useAppConfigStore();
  const menuTree = useNavigationTree();
  const selectedKeys = ref<string[]>([]); // 选中菜单，页面跳转
  function onSelectMenu(menuItem: MenuVo) {
    selectedKeys.value = [menuItem.id];
    if (Number(menuItem.menuType) === MENU_TYPE_ENUM.MENU.value && (_.isEmpty(menuItem.children) || menuItem.children?.every((e) => !e.visibleFlag))) {
      useUserStore().deleteKeepAliveIncludes(menuItem.id);
      router.push({ name: menuItem.id });
    }
    menuEmitter.emit('selectTopMenu', menuItem);
  } // 更新选中的菜单
  function updateSelectKey(key: string) {
    selectedKeys.value = [key];
    let selectMenu = _.find(menuTree.value, (menu) => menu.id === key);
    menuEmitter.emit('selectTopMenu', selectMenu);
  }
  defineExpose({ updateSelectKey });
</script>
<style scoped lang="less">
  .top-menu-container {
    position: absolute;
    top: 0;
    left: 100%;
    width: calc(100vw - 100%);
    height: 46px;
    z-index: 20;
  }
</style>
