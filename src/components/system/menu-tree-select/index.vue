<!--  * 菜单 树形 下拉选择框  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-tree-select
    v-bind="{ ...treeScrollProps(treeData), ...$attrs }"
    :dropdown-match-select-width="TREE_SELECT_POPUP_WIDTH"
    :value="visibleIds"
    :tree-data="treeData"
    :field-names="{ label: 'menuName', key: 'id', value: 'id' }"
    :loading="loading"
    :disabled="disabled || loading || failed"
    show-search
    tree-checkable
    style="width: 100%"
    :dropdown-style="{ maxHeight: '400px', overflow: 'auto' }"
    :placeholder="loading ? '正在加载菜单…' : failed ? '菜单加载失败' : '请选择菜单'"
    allow-clear
    tree-default-expand-all
    @change="onSelectChange"
  />
  <a-button v-if="failed" type="link" @click="queryMenuTree">重新加载菜单</a-button>
  <span v-else-if="!loading && hiddenIds.length">部分原关联菜单不可用，保存时将保留。</span>
</template>
<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { TREE_SELECT_POPUP_WIDTH } from '/@/constants/common-const';
  import { computed, onMounted, shallowRef, ref } from 'vue';
  import _ from 'lodash';
  import { menuApi } from '/@/api/system/menu-api';
  import { buildMenuTableTree } from '/@/views/system/menu/menu-data-handler';
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { MenuVo } from '/@/types/user';
  import type { Id } from '/@/types/id';

  defineOptions({ inheritAttrs: false });
  const props = defineProps<{ value?: Id[]; multiple?: boolean; disabled?: boolean }>();
  const emit = defineEmits<{ 'update:value': [value: Id[]] }>();
  const menuList = shallowRef<MenuVo[]>([]);
  const treeData = computed(() => buildMenuTableTree(menuList.value.map((item) => ({ ...item }))));
  const menuIds = computed(() => new Set(menuList.value.map((item) => item.id)));
  // 只传入当前树已有的键，防止异步加载期间渲染主键或清空原关联。
  const visibleIds = computed(() => (props.value ?? []).filter((id) => menuIds.value.has(id)));
  const hiddenIds = computed(() => (props.value ?? []).filter((id) => !menuIds.value.has(id)));
  const loading = ref(true);
  const failed = ref(false);
  let generation = 0;
  onMounted(queryMenuTree);
  async function queryMenuTree() {
    const current = ++generation;
    loading.value = true;
    failed.value = false;
    menuList.value = [];
    try {
      const res = await menuApi.queryList();
      if (current !== generation) return;
      menuList.value = res.data
        .filter((item: MenuVo) => item.menuType === MENU_TYPE_ENUM.MENU.value || item.menuType === MENU_TYPE_ENUM.CATALOG.value)
        .map((item: MenuVo) => ({ ...item, disabled: item.menuType === MENU_TYPE_ENUM.CATALOG.value || item.disabled }));
    } catch (error) {
      if (current !== generation) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (current === generation) loading.value = false;
    }
  }
  function getMenuListByIdList(idList: Id[]) {
    return _.cloneDeep(menuList.value.filter((item) => idList.includes(item.id)));
  }
  function onSelectChange(value: Id[] | undefined) {
    if (loading.value || failed.value || props.disabled) return;
    const selected = (value ?? []).filter((id) => menuIds.value.has(id));
    emit('update:value', [...new Set([...selected, ...hiddenIds.value])]);
  }
  defineExpose({ queryMenuTree, getMenuListByIdList });
</script>
