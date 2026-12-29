<!--  * 递归菜单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div class="recursion-container" v-show="topMenu.children && topMenu.children.length > 0">
    <!-- 顶部顶级菜单名称 -->
    <div class="top-menu">
      <span :title="topMenu.menuName">{{ topMenu.menuName }}</span>
    </div>
    <!-- 次级菜单展示 -->
    <div class="bottom-menu">
      <a-menu :theme="config.sideMenuTheme" :selectedKeys="selectedKeys" :openKeys="openKeys" class="di-navigation" mode="inline" :inline-indent="12" @open-change="openKeys = $event">
        <template v-for="item in topMenu.children" :key="item.id">
          <template v-if="item.visibleFlag">
            <template v-if="$lodash.isEmpty(item.children)">
              <a-menu-item :key="item.id" @click="turnToPage(item)">
                <template #icon v-if="item.icon"> <component :is="$antIcons[item.icon ?? '']" /> </template> {{ item.menuName }}
              </a-menu-item>
            </template>
            <template v-else> <SubMenu :menu-info="item" :key="item.id" @turnToPage="turnToPage" /> </template>
          </template>
        </template>
      </a-menu>
    </div>
  </div>
</template>
<script setup lang="ts">
  import type { MenuVo } from '/@/types/user';
  import '../side-menu/navigation.less';
  import { ref, onBeforeUnmount } from 'vue';
  import SubMenu from './sub-menu.vue';
  import { router } from '/@/router';
  import menuEmitter from './side-expand-menu-mitt';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { theme } from 'ant-design-vue';
  const config = useAppConfigStore(); // 选中的顶级菜单
  const topMenu = ref<Partial<MenuVo>>({});
  menuEmitter.on('selectTopMenu', onSelectTopMenu);
  onBeforeUnmount(() => menuEmitter.off('selectTopMenu', onSelectTopMenu)); // 监听选中顶级菜单事件
  function onSelectTopMenu(selectedTopMenu?: MenuVo) {
    topMenu.value = selectedTopMenu ?? {};
    if (selectedTopMenu?.children?.length) {
      openKeys.value = selectedTopMenu.children.filter((item) => item.children?.length).map((item) => item.id);
    } else {
      openKeys.value = [];
    }
    selectedKeys.value = [];
  } //展开的菜单
  const selectedKeys = ref<string[]>([]);
const openKeys = ref<string[]>([]);
function updateSelectKeyAndOpenKey(parentList: { name: string }[], currentSelectKey: string) {
    if (!parentList) {
      return;
    } //获取需要展开的menu key集合
    openKeys.value = parentList.slice(1).map((parent) => parent.name);
    selectedKeys.value = [currentSelectKey];
  } // 页面跳转
  function turnToPage(route: MenuVo) {
    useUserStore().deleteKeepAliveIncludes(route.id);
    router.push({ name: route.id });
  }
defineExpose({ updateSelectKeyAndOpenKey });
const { useToken } = theme;
  const { token } = useToken();
</script>
<style scoped lang="less">
  @color-bg-container: var(--di-menu-bg);
  @color-border-secondary: v-bind('token.colorBorderSecondary');
  .recursion-container {
    height: 100%;
    width: 0;
    background-color: @color-bg-container;
  }

  .bottom-menu {
    scrollbar-width: thin;
    overflow: auto;
    display: flex;
    height: calc(100% - @header-user-height);
    color: var(--di-menu-text);
  }
  .top-menu {
    overflow: hidden;
    color: var(--di-menu-text);
    span {
      padding-inline: 8px;
      white-space: nowrap;
      text-overflow: ellipsis;
      overflow: hidden;
    }
    display: flex;
    align-items: center;
    justify-content: center;
    height: @header-user-height;
    font-size: 16px;
    border-bottom: 1px solid @color-border-secondary;
    border-right: 1px solid @color-border-secondary;
  }
</style>
