<template>
  <a-card class="role-list" title="角色列表" size="small">
    <a-space wrap>
      <a-button v-privilege="'system:role:add'" type="primary" @click="showRoleFormModal()">新建</a-button>
      <a-button :disabled="!list.current || loading" @click="list.open()">详情</a-button>
      <a-button v-privilege="'system:role:update'" :disabled="!list.single || loading" @click="list.single && showRoleFormModal(list.single)"
        >编辑</a-button
      >
      <a-button v-privilege="'system:role:delete'" :disabled="!list.single || loading" danger @click="list.single && deleteRole(list.single)"
        >删除</a-button
      >
    </a-space>
    <a-input v-model:value="keyword" class="role-query" allow-clear placeholder="搜索角色名称或编码">
      <template #prefix><SearchOutlined /></template>
    </a-input>
    <a-button v-if="failed" @click="queryAllRole">加载失败，重试</a-button>
    <RecordTable
      v-bind="list.table"
      size="small"
      :loading="loading"
      row-key="id"
      :columns="columns"
      :data-source="filtered"
      :scroll="{ y: 'max(180px, calc(100dvh - 366px))' }"
      :pagination="false"
      bordered
      @rows-change="shown = $event"
    />
    <div class="query-table-page">
      <span class="record-count">共 {{ shown.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
    <RecordPreview :list="list" :columns="details" title="角色详情" />
  </a-card>
  <RoleFormModal ref="roleFormModal" @refresh="queryAllRole" />
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { computed, onMounted, ref, shallowRef, watch } from 'vue';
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

  const columns = [
    { title: '角色名称', dataIndex: 'roleName', width: 150, ellipsis: true },
    { title: '角色编码', dataIndex: 'roleCode', width: 140, ellipsis: true },
  ];
  const details = [...columns, { title: '备注', dataIndex: 'remark' }];
  const shown = shallowRef<Role[]>([]);
  const list = useRecordList(() => shown.value, { disabled: () => loading.value, beforeLeave: confirmSwitch });
  // 筛掉当前角色时保留右侧权限草稿，只有主动切换才触发放弃确认。
  watch(
    () => list.current,
    (role) => {
      if (role) selectRoleId.value = role.id;
    }
  );
  watch([shown, selectRoleId], () => {
    list.locate(shown.value.find((role) => role.id === selectRoleId.value)?.id);
  });
  function confirmSwitch(role: Role) {
    if (role.id === selectRoleId.value || !props.dirty) return true;
    const snapshot = captureSession(user.getToken);
    return new Promise<boolean>((resolve) => {
      Modal.confirm({
        title: '放弃「' + roleName.value + '」的未保存更改？',
        content: '切换角色会丢弃功能权限、数据范围和字段权限的未保存更改。',
        okText: '放弃并切换',
        cancelText: '留在当前角色',
        onOk() {
          resolve(isCurrentSession(snapshot, user.getToken));
        },
        onCancel() {
          resolve(false);
        },
        afterClose() {
          resolve(false);
        },
      });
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
  .role-query {
    margin: 10px 0;
  }
  .role-list :deep(.ant-card-body) {
    padding: 12px;
  }
</style>
