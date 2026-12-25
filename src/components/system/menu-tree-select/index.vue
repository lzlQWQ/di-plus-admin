<!--  * 菜单 树形 下拉选择框  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-tree-select
    :dropdown-match-select-width="TREE_SELECT_POPUP_WIDTH"
    :value="props.value"
    :treeData="treeData"
    :fieldNames="{ label: 'menuName', key: 'id', value: 'id' }"
    show-search
    tree-checkable
    style="width: 100%"
    :dropdown-style="{ maxHeight: '400px', overflow: 'auto' }"
    placeholder="请选择菜单"
    allow-clear
    tree-default-expand-all
    @change="onSelectChange"
  />
</template>
<script setup lang="ts">
  import { TREE_SELECT_POPUP_WIDTH } from '/@/constants/common-const';
  import { onMounted, ref } from 'vue';
  import _ from 'lodash';
  import { menuApi } from '/@/api/system/menu-api';
  import { buildMenuTableTree } from '/@/views/system/menu/menu-data-handler';
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
  const props = defineProps({
    // 绑定值
    value: Array, // 单选多选
    multiple: { type: Boolean, default: false },
  });
const emit = defineEmits(['update:value']);
type MenuVo = import('/@/types/user').MenuVo;
  const treeData = ref<MenuVo[]>([]);
onMounted(queryMenuTree); // 外部调用初始化
  let menuList: MenuVo[] = [];
  async function queryMenuTree() {
    let res = await menuApi.queryList();
    menuList = res.data.filter((e: MenuVo) => e.menuType === MENU_TYPE_ENUM.MENU.value || e.menuType === MENU_TYPE_ENUM.CATALOG.value);
    for (const item of menuList) {
      if (item.menuType === MENU_TYPE_ENUM.CATALOG.value) {
        item.disabled = true;
      }
    }
    treeData.value = buildMenuTableTree(menuList);
  }
  /**   * 根据id集合，获取菜单集合   */ function getMenuListByIdList(idList: string[]) {
    return _.cloneDeep(menuList.filter((e) => idList.indexOf(e.id) > -1));
  }
function onSelectChange(e: string | string[] | undefined) {
    emit('update:value', e);
  } // ----------------------- 以下是暴露的方法内容 ------------------------
defineExpose({ queryMenuTree, getMenuListByIdList });
</script>
