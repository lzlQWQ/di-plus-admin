<!--  * 顶部菜单-递归菜单  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-sub-menu :key="menuInfo.id">
    <template #icon> <component :is="$antIcons[menuInfo.icon ?? '']" /> </template> <template #title>{{ menuInfo.menuName }}</template>
    <template v-for="item in menuInfo.children" :key="item.id">
      <template v-if="item.visibleFlag && !item.disabledFlag">
        <template v-if="!item.children">
          <a-menu-item :key="item.id" @click="turnToPage(item)">
            <template #icon> <component :is="$antIcons[item.icon ?? '']" /> </template> {{ item.menuName }}
          </a-menu-item>
        </template>
        <template v-else> <SubMenu :menu-info="item" :key="item.id" @turnToPage="turnToPage" /> </template>
      </template>
    </template>
  </a-sub-menu>
</template>
<script setup lang="ts">
  import type { MenuVo } from '/@/types/user';
  defineProps<{ menuInfo: MenuVo }>();
const emits = defineEmits(['turnToPage']);
const turnToPage = (menu: MenuVo) => {
    emits('turnToPage', menu);
  };
</script>
