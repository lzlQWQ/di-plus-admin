<!--  *  layout 多种模式  *  * @author lzl  * @date 2026-08-19-->
<template>
  <component :is="activeLayout" />
  <RegularChangePasswordModal />
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { LAYOUT_ENUM } from '/@/constants/layout-const';
  import SideExpandLayout from './side-expand-layout.vue';
  import TopExpandLayout from './top-expand-layout.vue';
  import SideLayout from './side-layout.vue';
  import TopLayout from './top-layout.vue';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import RegularChangePasswordModal from './components/change-password/regular-change-password-modal.vue';
  // 只在布局改变时切换组件，亮暗切换保留当前路由、面板和草稿。
  const config = useAppConfigStore();
  const layouts = {
    [LAYOUT_ENUM.SIDE.value]: SideLayout,
    [LAYOUT_ENUM.SIDE_EXPAND.value]: SideExpandLayout,
    [LAYOUT_ENUM.TOP.value]: TopLayout,
    [LAYOUT_ENUM.TOP_EXPAND.value]: TopExpandLayout,
  };
  const activeLayout = computed(() => layouts[config.layout] ?? SideLayout);
</script>
