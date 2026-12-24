<!--  * 展开菜单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div class="menu-container">
    <!-- 第一列：一级导航 -->
    <TopMenu ref="topMenuRef" class="top-menu" />
    <!-- 第二列：二级导航 -->
    <RecursionMenu ref="recursionMenuRef" class="recursion-menu" />
  </div>
  <MenuSearch :collapsed="collapsed" />
</template>
<script setup lang="ts">
  import MenuSearch from '../side-menu/menu-search.vue';
  defineProps<{ collapsed?: boolean }>();
  import { onMounted, ref, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import RecursionMenu from './recursion-menu.vue';
  import TopMenu from './top-menu.vue';
  import { useUserStore } from '/@/store/modules/system/user';

  const topMenuRef = ref(); // 二级菜单引用
  const recursionMenuRef = ref();
  const currentRoute = useRoute(); // 根据路由更新菜单展开和选中状态
  function updateSelectKeyAndOpenKey() {
    // 第一步，根据路由 更新选中 顶级菜单
    if (typeof currentRoute.name !== 'string') return;
    const parentList = useUserStore().menuParentIdListMap.get(currentRoute.name) || [];
    if (parentList.length === 0) {
      topMenuRef.value.updateSelectKey(currentRoute.name);
      return;
    }
    topMenuRef.value.updateSelectKey(parentList[0].name); //第二步，根据路由 更新 二级菜单的selectKey和openKey
    recursionMenuRef.value.updateSelectKeyAndOpenKey(parentList, currentRoute.name);
  }
  onMounted(updateSelectKeyAndOpenKey); //监听路由的变化，进行更新菜单展开项目
  watch(currentRoute, () => {
    updateSelectKeyAndOpenKey();
  });
</script>
<style scoped lang="less">
  .menu-container {
    display: flex;
    height: calc(100dvh - 54px);
    overflow: hidden;
    .top-menu {
      width: 112px;
      overflow-y: auto;
      flex-shrink: 0;
    }
    .recursion-menu {
      min-width: clamp(168px, 15vw, 224px);
      flex: 1;
    }
  }
</style>
