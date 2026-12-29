<!--
 * 面包屑
 *
 * @author lzl
 * @date 2026-08-19
-->
<template>
  <a-breadcrumb separator=">" class="breadcrumb" aria-label="当前位置" :title="pathTitle" v-if="breadCrumbFlag">
    <a-breadcrumb-item v-for="(item, index) in active.parents" :key="index">
      {{ item.title }}
    </a-breadcrumb-item>
    <a-breadcrumb-item>{{ active.title }}</a-breadcrumb-item>
  </a-breadcrumb>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useCurrentMenu } from '../side-menu/use-menu-entries';

  const breadCrumbFlag = computed(() => useAppConfigStore().$state.breadCrumbFlag);
  const active = useCurrentMenu();
  const pathTitle = computed(() => [...active.value.parents.map((item) => item.title), active.value.title].join(' / '));
</script>

<style scoped lang="less">
  .breadcrumb {
    container-type: inline-size;
    min-width: 0;
    line-height: @page-tag-height;
    :deep(ol) {
      flex-wrap: nowrap;
      overflow: hidden;
    }
    :deep(li) {
      display: flex;
      min-width: 0;
      white-space: nowrap;
    }
    :deep(li:last-child) {
      flex-shrink: 0;
      max-width: 100%;
    }
    @container (max-width: 265px) {
      :deep(li:not(:last-child)) {
        display: none;
      }
    }
    :deep(.ant-breadcrumb-link) {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
</style>
