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
  import { useCurrentMenu } from '../side-menu/use-menu-entries';
  import RecursionMenu from './recursion-menu.vue';
  import TopMenu from './top-menu.vue';


  const topMenuRef = ref<InstanceType<typeof TopMenu>>();
  const recursionMenuRef = ref<InstanceType<typeof RecursionMenu>>();
  const active = useCurrentMenu();
  function updateSelectKeyAndOpenKey() {
    const { key, parents } = active.value;
    topMenuRef.value?.updateSelectKey(parents[0]?.name ?? key);
    if (parents.length) recursionMenuRef.value?.updateSelectKeyAndOpenKey(parents, key);
  }
  onMounted(updateSelectKeyAndOpenKey);
  watch(active, updateSelectKeyAndOpenKey);
</script>
<style scoped lang="less">
  .menu-container {
    display: flex;
    max-width: calc(100vw - 70px);
    height: calc(100dvh - 54px);
    overflow: hidden;
    .top-menu {
      width: 118px;
      scrollbar-width: thin;
      overflow-y: auto;
      flex-shrink: 0;
    }
    .recursion-menu {
      min-width: min(clamp(168px, 15vw, 224px), calc(100vw - 188px));
      flex: 1;
    }
  }
</style>
