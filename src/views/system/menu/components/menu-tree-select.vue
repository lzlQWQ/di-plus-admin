<!--  * 菜单 表单 树形下拉框  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-tree-select
    :dropdown-match-select-width="TREE_SELECT_POPUP_WIDTH"
    :value="props.value"
    :treeData="treeData"
    v-bind="treeScrollProps(treeData)"
    :fieldNames="{ label: 'menuName', key: 'id', value: 'id' }"
    show-search
    style="width: 100%"
    :dropdown-style="{ maxHeight: '400px', overflow: 'auto' }"
    placeholder="请选择菜单"
    allow-clear
    tree-default-expand-all
    treeNodeFilterProp="menuName"
    @change="treeSelectChange"
  />
</template>
<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { TREE_SELECT_POPUP_WIDTH } from '/@/constants/common-const';
  import { onMounted, ref } from 'vue';
  import { menuApi } from '/@/api/system/menu-api';
  const props = defineProps<{ value?: string | null }>();
  let treeData = ref([]);
  async function queryMenuTree() {
    let res = await menuApi.queryTree(true);
    treeData.value = res.data;
  }
  onMounted(queryMenuTree);
  const emit = defineEmits(['update:value']);
  function treeSelectChange(e?: string) {
    emit('update:value', e);
  }
  defineExpose({ queryMenuTree });
</script>
