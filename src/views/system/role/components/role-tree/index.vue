<!--  * 角色 树形结构  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <div>
    <div class="tree-header">
      <p>设置角色对应的功能操作、后台管理权限</p>
      <a-button v-if="selectRoleId" type="primary" @click="saveChange" v-privilege="'system:role:menu:update'"> 保存 </a-button>
    </div>
    <!-- 功能权限勾选部分 -->
    <RoleTreeCheckbox :tree="tree" />
  </div>
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { inject, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import _ from 'lodash';
  import RoleTreeCheckbox from './role-tree-checkbox.vue';
  import { roleMenuApi } from '/@/api/system/role-menu-api';
  import { useRoleStore } from '/@/store/modules/system/role';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  let roleStore = useRoleStore();
let tree = ref();
let selectRoleId = inject('selectRoleId');
watch(selectRoleId, () => getRoleSelectedMenu(), { immediate: true });
async function getRoleSelectedMenu() {
    if (!selectRoleId.value) {
      return;
    }
let res = await roleMenuApi.querySelected(selectRoleId.value);
let data = res.data;
    if (_.isEmpty(roleStore.treeMap)) {
      roleStore.initTreeMap(data.menuTreeList || []);
    }
    roleStore.initCheckedData(data.selectedMenuId || []);
    tree.value = data.menuTreeList;
  }
async function saveChange() {
    if (!useUserStore().hasPermission('system:role:menu:update')) return;
    let checkedData = roleStore.checkedData;
    if (_.isEmpty(checkedData)) {
      message.error('还未选择任何权限');
      return;
    }
let params = { roleId: selectRoleId.value, menuIdList: checkedData };
    Loading.show();
    try {
      await roleMenuApi.update(params);
      message.success('保存成功');
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      Loading.hide();
    }
  }
</script>
<style scoped lang="less">
  @import 'index.less';
</style>
