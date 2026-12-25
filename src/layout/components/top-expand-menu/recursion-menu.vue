<!--  * 递归菜单  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div class="recursion-container" v-show="topMenu.children && topMenu.children.length > 0">
    <!-- 顶部logo区域 -->
    <div class="logo" @click="onGoHome" :style="{ width: sideMenuWidth + 'px' }" v-if="!collapsed">
      <img class="logo-img" :src="config.menuLogo" alt="" />
      <div class="title">{{ websiteName }}</div>
    </div>
    <div class="min-logo" @click="onGoHome" v-if="collapsed"><img class="logo-img" :src="config.menuLogo" alt="" /></div>
    <!-- 次级菜单展示 -->
    <a-menu :selectedKeys="selectedKeys" :theme="theme" :openKeys="openKeys" class="di-navigation" mode="inline" :inline-indent="12" @open-change="openKeys = $event">
      <template v-for="item in topMenu.children" :key="item.id">
        <template v-if="item.visibleFlag">
          <template v-if="$lodash.isEmpty(item.children)">
            <a-menu-item :key="item.id.toString()" @click="turnToPage(item)">
              <template #icon v-if="item.icon"> <component :is="$antIcons[item.icon ?? '']" /> </template> {{ item.menuName }}
            </a-menu-item>
          </template>
          <template v-else> <SubMenu :menu-info="item" :key="item.id" @turnToPage="turnToPage" /> </template>
        </template>
      </template>
    </a-menu>
  </div>
</template>
<script setup lang="ts">
  import type { MenuVo } from '/@/types/user';
  import '../side-menu/navigation.less';
  import { ref, computed, watch } from 'vue';
  import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
  import SubMenu from './sub-menu.vue';
  import { router } from '/@/router';
  import { useRoute } from 'vue-router';
  import _ from 'lodash';
  import menuEmitter from './top-expand-menu-mitt';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useUserStore } from '/@/store/modules/system/user';
  const config = useAppConfigStore();
  const websiteName = computed(() => useAppConfigStore().websiteName);
const theme = computed(() => useAppConfigStore().sideMenuTheme);
defineProps({ collapsed: { type: Boolean, default: false } }); //菜单宽度
  const sideMenuWidth = computed(() => useAppConfigStore().$state.sideMenuWidth); // 选中的顶级菜单
  const topMenu = ref<Partial<MenuVo>>({});
  menuEmitter.on('selectTopMenu', onSelectTopMenu); //动态通知顶部菜单栏侧边栏状态
  watch(
    topMenu,
    (value) => {
      let hasSideMenu = value.children && value.children.length > 0;
      menuEmitter.emit('sideMenuChange', hasSideMenu);
    },
    { immediate: true, deep: true }
  ); // 监听选中顶级菜单事件
  function onSelectTopMenu(selectedTopMenu: MenuVo) {
    topMenu.value = selectedTopMenu;
    if (selectedTopMenu.children && selectedTopMenu.children.length > 0) {
      openKeys.value = _.map(selectedTopMenu.children, 'id').map((e) => e.toString());
    } else {
      openKeys.value = [];
    }
    selectedKeys.value = [];
  } //展开的菜单
  let currentRoute = useRoute();
const selectedKeys = ref<string[]>([]);
const openKeys = ref<string[]>([]);
function updateSelectKeyAndOpenKey(parentList: { name: string }[], currentSelectKey: string) {
    if (!parentList) {
      return;
    } //获取需要展开的menu key集合
    openKeys.value = _.map(parentList, 'name');
    selectedKeys.value = [currentSelectKey];
  }
watch(
    currentRoute,
    (value) => {
      selectedKeys.value = typeof value.name === 'string' ? [value.name] : [];
    },
    { immediate: true }
  ); // 页面跳转
  function turnToPage(route: MenuVo) {
    useUserStore().deleteKeepAliveIncludes(route.id.toString());
    router.push({ name: route.id.toString() });
  }
function onGoHome() {
    router.push({ name: HOME_PAGE_NAME });
  }
defineExpose({ updateSelectKeyAndOpenKey });
const logoHeight = computed(() => {
    if (useAppConfigStore().$state.compactFlag) {
      return '40px';
    } else {
      return '46px';
    }
  });
</script>
<style scoped lang="less">
  .recursion-container {
    height: 100%;
  }
  .min-logo {
    height: v-bind(logoHeight);
    line-height: v-bind(logoHeight);
    padding: 0px 15px 0px 15px;
    width: 80px;
    z-index: 21;
    display: flex;
    justify-content: center;
    align-items: center;
    .logo-img {
        object-fit: contain;
      width: 30px;
      height: 30px;
    }
  }
  .top-menu {
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    height: v-bind(logoHeight);
    font-size: 16px;
    color: var(--di-secondary);
    border-bottom: 1px solid var(--di-line);
    border-right: 1px solid var(--di-line);
  }
  .logo {
    height: v-bind(logoHeight);
    line-height: v-bind(logoHeight);
    padding: 0px 15px 0px 15px;
    width: 100%;
    z-index: 100;
    display: flex;
    justify-content: space-between;
    align-items: center;
    cursor: pointer;
    background-color: var(--di-menu-bg);
    .logo-img {
        object-fit: contain;
      width: 30px;
      height: 30px;
    }
    .title {
      font-size: 16px;
      font-weight: 600;
      overflow: hidden;
      word-wrap: break-word;
      white-space: nowrap;
      color: var(--di-menu-text);
    }
  }
</style>
