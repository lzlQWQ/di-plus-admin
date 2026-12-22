<!--
  * 角色 列表
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-card title="角色列表" class="role-container" style="padding: 0">
    <template #extra>
      <a-button v-privilege="'system:role:add'" type="primary" @click="showRoleFormModal()">添加</a-button>
    </template>
    <a-menu v-model:selectedKeys="selectedKeys" mode="vertical">
      <a-menu-item v-for="item in roleList" :key="item.id">
        <a-popover placement="right">
          <template #content>
            <div style="display: flex; flex-direction: column">
              <a-button v-privilege="'system:role:delete'" type="text" @click="deleteRole(item.id)">删除</a-button>
              <a-button v-privilege="'system:role:update'" type="text" @click="showRoleFormModal(item)">编辑</a-button>
            </div>
          </template>
          {{ item.roleName }}
        </a-popover>
      </a-menu-item>
    </a-menu>
  </a-card>
  <RoleFormModal ref="roleFormModal" @refresh="queryAllRole" />
</template>
<script setup lang="ts">
  import { message, Modal } from 'ant-design-vue';
  import { computed, onMounted, ref } from 'vue';
  import { roleApi } from '/@/api/system/role-api';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RoleFormModal from '../role-form-modal/index.vue';

  interface RoleListItem {
    id: Id;
    roleName: string;
    roleCode: string;
  }

  const ROLE_LIST_PERMISSIONS = [
    'system:role:query',
    'system:role:add',
    'system:role:update',
    'system:role:delete',
    'system:role:menu:update',
    'system:role:dataScope:update',
    'system:role:field:update',
    'system:role:user:add',
    'system:role:user:delete',
    'system:role:user:batch:delete',
  ] as const;

  const userStore = useUserStore();
  const roleList = ref<RoleListItem[]>([]);
  const selectedKeys = ref<Id[]>([]);
  let roleListRequestSeq = 0;

  const canQueryRoleList = computed(() => ROLE_LIST_PERMISSIONS.some((permission) => userStore.hasPermission(permission)));

  onMounted(() => {
    void queryAllRole();
  });

  async function queryAllRole() {
    const requestId = ++roleListRequestSeq;
    if (!canQueryRoleList.value) {
      roleList.value = [];
      selectedKeys.value = [];
      return;
    }
    const snapshot = captureSession(userStore.getToken);
    try {
      const res = await roleApi.queryAll();
      if (requestId !== roleListRequestSeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      const list: RoleListItem[] = Array.isArray(res.data) ? res.data : [];
      roleList.value = list;
      if (!list.length) {
        selectedKeys.value = [];
        return;
      }
      const currentSelectedId = selectedKeys.value[0];
      if (currentSelectedId && list.some((item) => item.id === currentSelectedId)) {
        selectedKeys.value = [currentSelectedId];
      } else {
        selectedKeys.value = [list[0].id];
      }
    } catch (error) {
      if (requestId !== roleListRequestSeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      roleList.value = [];
      selectedKeys.value = [];
      errorReporter.captureError(error);
    }
  }

  const selectRoleId = computed<Id | null>(() => {
    if (!selectedKeys.value.length) {
      return null;
    }
    return selectedKeys.value[0];
  });

  // ----------------------- 添加、修改、删除 ---------------------------------
  const roleFormModal = ref();
  function showRoleFormModal(role?: RoleListItem) {
    roleFormModal.value?.showModal(role);
  }

  function deleteRole(roleId: Id) {
    if (!userStore.hasPermission('system:role:delete') || !roleId) return;
    const snapshot = captureSession(userStore.getToken);
    Modal.confirm({
      title: '提示',
      content: '确定要删除该角色么？',
      okText: '确定',
      okType: 'danger',
      async onOk() {
        if (!isCurrentSession(snapshot, userStore.getToken)) return;
        Loading.show();
        try {
          await roleApi.delete(roleId);
          if (!isCurrentSession(snapshot, userStore.getToken)) return;
          message.info('删除成功');
          await queryAllRole();
        } catch (error) {
          if (isCurrentSession(snapshot, userStore.getToken)) {
            errorReporter.captureError(error);
          }
        } finally {
          Loading.hide();
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  }

  defineExpose({ selectRoleId });
</script>
<style scoped lang="less">
  .role-container {
    height: 100%;
    overflow-y: auto;
    :deep(.ant-card-body) {
      padding: 5px;
    }
  }
  .ant-menu-inline,
  .ant-menu-vertical,
  .ant-menu-vertical-left {
    border-right: none;
  }
</style>
