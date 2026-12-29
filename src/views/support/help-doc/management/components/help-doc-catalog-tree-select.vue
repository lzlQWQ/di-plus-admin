<!--  * 目录下拉框  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-tree-select
    :dropdown-match-select-width="TREE_SELECT_POPUP_WIDTH"
    :value="props.value"
    :treeData="treeData"
    v-bind="treeScrollProps(treeData)"
    :fieldNames="{ label: 'name', key: 'id', value: 'id' }"
    show-search
    style="width: 100%"
    :dropdown-style="{ maxHeight: '400px', overflow: 'auto' }"
    placeholder="请选择目录"
    allow-clear
    tree-default-expand-all
    :multiple="props.multiple"
    @change="treeSelectChange"
  />
</template>
<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import type { HelpCatalog } from '/@/api/support/help-doc-catalog-api';
  import { ROOT_ID } from '/@/types/id';
  import { TREE_SELECT_POPUP_WIDTH } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, ref } from 'vue';
  import _ from 'lodash';
  import { helpDocCatalogApi } from '/@/api/support/help-doc-catalog-api';
  const props = defineProps({
    // 绑定值
    value: [String, Array], // 单选多选
    multiple: { type: Boolean, default: false },
  });
  const emit = defineEmits(['update:value']);
  let treeData = ref<HelpCatalog[]>([]);
  onMounted(queryCatalogTree); // 外部调用初始化
  async function queryCatalogTree() {
    if (!useUserStore().hasPermission('support:helpDoc:query')) return;
    let res = await helpDocCatalogApi.queryAll();
    let children = buildHelpDocCatalogTree(res.data, ROOT_ID);
    treeData.value = children;
  } // 构建目录树
  function buildHelpDocCatalogTree(data: HelpCatalog[], parentId: string) {
    let children = data.filter((e) => e.parentId === parentId) || [];
    children = _.sortBy(children, (e) => e.sort);
    children.forEach((e) => {
      e.children = buildHelpDocCatalogTree(data, e.id);
    });
    updateHelpDocCatalogPreIdAndNextId(children);
    return children;
  } // 更新树的前置id和后置id
  function updateHelpDocCatalogPreIdAndNextId(data: HelpCatalog[]) {
    for (let index = 0; index < data.length; index++) {
      if (index === 0) {
        data[index].nextId = data.length > 1 ? data[1].id : undefined;
        continue;
      }
      if (index === data.length - 1) {
        data[index].preId = data[index - 1].id;
        data[index].nextId = undefined;
        continue;
      }
      data[index].preId = data[index - 1].id;
      data[index].nextId = data[index + 1].id;
    }
  }
  function treeSelectChange(e: string | string[] | undefined) {
    emit('update:value', e);
  } // ----------------------- 以下是暴露的方法内容 ------------------------
  defineExpose({ queryCatalogTree });
</script>
