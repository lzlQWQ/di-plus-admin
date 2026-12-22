<!--  * 帮助文档 管理  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div class="height100">
    <a-row :gutter="16" class="height100">
      <a-col :xs="24" :lg="6"> <HelpDocCatalogTree ref="helpDocCatalogTreeRef" /> </a-col>
      <a-col :xs="24" :lg="18" class="height100">
        <div class="help-doc-box height100"><HelpDocList :helpDocCatalogId="selectedHelpDocCatalogId" /></div>
      </a-col>
    </a-row>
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
  .height100 {
    height: 100%;
  }
  .help-doc-box {
    display: flex;
    flex-direction: column;
    .user {
      flex-grow: 2;
      margin-top: 10px;
    }
  }
</style>
