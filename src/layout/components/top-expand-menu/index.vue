<!--  * 展开菜单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div class="menu-container">
    <!-- 顶部导航：取自菜单管理中第一级菜单，建议一级菜单都设为目录 -->
    <TopMenu ref="topMenuRef" />
    <!-- 左侧导航：通过在一级菜单下建立页面或目录实现菜单分组 -->
    <RecursionMenu :collapsed="collapsed" ref="recursionMenuRef" class="recursion-menu" />
  </div>
</template>
<script setup lang="ts">
  import { onMounted, ref, watch } from 'vue';
  import { useCurrentMenu } from '../side-menu/use-menu-entries';
  import RecursionMenu from './recursion-menu.vue';
  import TopMenu from './top-menu.vue';
  defineProps({ placeholder: { type: String, default: '请选择' }, collapsed: { type: Boolean, required: false, default: false } }); // 选中的顶级菜单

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
    height: 100%;
    position: relative;
  }
</style>
