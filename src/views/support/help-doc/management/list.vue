<!--  * 帮助文档 管理  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div class="help-doc-workspace">
    <div class="help-doc-layout">
      <HelpDocCatalogTree ref="helpDocCatalogTreeRef" class="catalog" />
      <div class="help-doc-box">
        <HelpDocList :help-doc-catalog-id="selectedHelpDocCatalogId" />
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import _ from 'lodash';
  import { computed, ref } from 'vue';
  import HelpDocCatalogTree from './components/help-doc-catalog-tree.vue';
  import HelpDocList from './components/help-doc-list.vue';
  const helpDocCatalogTreeRef = ref(); // 当前选中的目录id
  const selectedHelpDocCatalogId = computed(() => {
    if (helpDocCatalogTreeRef.value) {
      let selectedKeys = helpDocCatalogTreeRef.value.selectedKeys;
      return _.isEmpty(selectedKeys) ? null : selectedKeys[0];
    }
    return null;
  });
</script>
<style scoped lang="less">
  .help-doc-workspace {
    container: help-doc / inline-size;
  }
  .help-doc-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 3fr);
    gap: 16px;
    > * { min-width: 0; }
  }
  .catalog :deep(.sort-flag-row) {
    margin-bottom: 0 !important;
  }
  @container help-doc (max-width: 767px) {
    .help-doc-layout {
      grid-template-columns: minmax(0, 1fr);
    }
    .catalog :deep(.tree) {
      height: auto;
      max-height: clamp(120px, 22dvh, 240px);
      overflow-y: auto;
    }
  }
</style>
