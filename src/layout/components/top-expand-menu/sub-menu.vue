<!--  * 第二列菜单区域  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-sub-menu :key="props.menuInfo.id.toString()">
    <template #icon> <component :is="$antIcons[props.menuInfo.icon ?? '']" /> </template> <template #title>{{ props.menuInfo.menuName }}</template>
    <template v-for="item in props.menuInfo.children" :key="item.id">
      <template v-if="item.visibleFlag">
        <template v-if="!item.children">
          <a-menu-item :key="item.id.toString()" @click="turnToPage(item)">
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
  const props = defineProps<{ menuInfo: MenuVo }>();
const emits = defineEmits(['turnToPage']);
const turnToPage = (route: MenuVo) => {
    emits('turnToPage', route);
  };
</script>
<style scoped lang="less">
  :deep(.ant-menu-item-selected) {
    border-right: 3px !important;
  }
</style>
