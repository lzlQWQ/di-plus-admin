<template>
  <a-card class="role-list" title="角色列表" size="small">
    <template #extra><a-button v-privilege="'system:role:add'" type="primary" @click="showRoleFormModal()">新建</a-button></template>
    <a-input v-model:value="keyword" allow-clear placeholder="搜索角色名称或编码">
      <template #prefix><SearchOutlined /></template>
    </a-input>
    <a-spin :spinning="loading">
      <div class="choices">
        <div v-for="item in filtered" :key="item.id" class="choice" :class="{ active: selectRoleId === item.id }">
          <button
            type="button"
            :aria-pressed="selectRoleId === item.id"
            :title="item.roleName + ' ' + (item.roleCode || '')"
            @click="select(item.id)"
          >
            <strong>{{ item.roleName }}</strong>
            <small v-if="item.roleCode">{{ item.roleCode }}</small>
          </button>
          <a-popover v-if="user.hasPermission('system:role:delete') || user.hasPermission('system:role:update')" placement="right" trigger="click">
            <template #content>
              <a-button v-privilege="'system:role:update'" type="text" @click="showRoleFormModal(item)">编辑</a-button>
              <a-button v-privilege="'system:role:delete'" danger type="text" @click="deleteRole(item)">删除</a-button>
            </template>
            <a-button type="text" aria-label="角色操作"><MoreOutlined /></a-button>
          </a-popover>
        </div>
        <a-button v-if="failed" @click="queryAllRole">加载失败，重试</a-button>
        <a-empty v-else-if="!loading && !filtered.length" description="没有匹配的角色" />
      </div>
    </a-spin>
  </a-card>
  <RoleFormModal ref="roleFormModal" @refresh="queryAllRole" />
</template>
<script setup lang="ts">
  import { computed, onMounted, ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { roleApi } from '/@/api/system/role-api';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RoleFormModal from '/@/views/system/role/components/role-form-modal/index.vue';

  import { captureSession, isCurrentSession } from '/@/lib/session-response';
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

  interface Role {
    id: Id;
    roleName: string;
    roleCode?: string;
    remark?: string;
  }
  const props = defineProps<{ dirty?: boolean }>();
  const user = useUserStore();
  const roles = ref<Role[]>([]);
  const keyword = ref('');
  const selectRoleId = ref<Id | null>(null);
  const roleName = computed(() => roles.value.find((role) => role.id === selectRoleId.value)?.roleName);
  const filtered = computed(() =>
    roles.value.filter((role) => [role.roleName, role.roleCode, role.remark].join(' ').toLowerCase().includes(keyword.value.trim().toLowerCase()))
  );
  const loading = ref(false);
  const failed = ref(false);
  const roleFormModal = ref<InstanceType<typeof RoleFormModal>>();

  function select(id: Id) {
    if (id === selectRoleId.value) return;
    if (!props.dirty) {
      selectRoleId.value = id;
      return;
    }
    const snapshot = captureSession(user.getToken);
    Modal.confirm({
      title: '放弃「' + roleName.value + '」的未保存更改？',
      content: '切换角色会丢弃功能权限、数据范围和字段权限的未保存更改。',
      okText: '放弃并切换',
      cancelText: '留在当前角色',
      onOk() {
        if (isCurrentSession(snapshot, user.getToken)) selectRoleId.value = id;
      },
    });
  }
  let roleListRequestSeq = 0;
  onMounted(queryAllRole);
  async function queryAllRole() {
    const request = ++roleListRequestSeq;
    if (!ROLE_LIST_PERMISSIONS.some((permission) => user.hasPermission(permission))) {
      roles.value = [];
      selectRoleId.value = null;
      loading.value = false;
      return;
    }
    const snapshot = captureSession(user.getToken);
    const current = () => request === roleListRequestSeq && isCurrentSession(snapshot, user.getToken);
    loading.value = true;
    failed.value = false;
    try {
      const res = await roleApi.queryAll();
      if (!current()) return;
      roles.value = Array.isArray(res.data) ? res.data : [];
      if (!roles.value.some((role) => role.id === selectRoleId.value)) selectRoleId.value = roles.value[0]?.id ?? null;
    } catch (error) {
      if (!current()) return;
      roles.value = [];
      selectRoleId.value = null;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (request === roleListRequestSeq) loading.value = false;
    }
  }
  function showRoleFormModal(role?: Role) {
    if (user.hasPermission(role ? 'system:role:update' : 'system:role:add')) roleFormModal.value?.showModal(role);
  }
  function deleteRole(role: Role) {
    if (!user.hasPermission('system:role:delete')) return;
    const snapshot = captureSession(user.getToken);
    Modal.confirm({
      title: '确定删除「' + role.roleName + '」？',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      async onOk() {
        if (!isCurrentSession(snapshot, user.getToken) || !user.hasPermission('system:role:delete')) return;
        Loading.show();
        try {
          await roleApi.delete(role.id);
          if (!isCurrentSession(snapshot, user.getToken)) return;
          message.success('删除成功');
          await queryAllRole();
        } catch (error) {
          if (isCurrentSession(snapshot, user.getToken)) errorReporter.captureError(error);
        } finally {
          Loading.hide();
        }
      },
    });
  }
  defineExpose({ selectRoleId, roleName });
</script>
<style scoped lang="less">
  .role-list {
    min-width: 0;
  }
  .choices {
    margin-top: 10px;
    max-height: max(280px, calc(100dvh - 260px));
    overflow: auto;
  }
  .choice {
    display: flex;
    align-items: center;
    border-radius: 5px;
    margin-bottom: 3px;
  }
  .choice:hover {
    background: #f5f7fa;
  }
  .choice.active {
    background: #eaf3ff;
    color: #165fbd;
  }
  .choice > button:first-child {
    padding: 9px 10px;
    text-align: left;
    background: transparent;
    color: inherit;
    cursor: pointer;
    border: none;
    flex: 1;
    min-width: 0;
  }
  .choice strong,
  .choice small {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .choice strong {
    font-weight: 500;
  }
  .choice small {
    color: #65758c;
    font-size: 12px;
  }
  @media (max-width: 800px) {
    .choices {
      max-height: 118px;
    }
  }
</style>
