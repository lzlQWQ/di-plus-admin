<template>
  <a-card class="role-list" title="角色列表" size="small">
    <a-space wrap>
      <a-button v-privilege="'system:role:add'" type="primary" @click="showRoleFormModal()">新建</a-button>
      <a-button :disabled="!list.single || loading" @click="list.single && list.open(list.single)">详情</a-button>
      <a-button v-privilege="'system:role:delete'" :disabled="!list.single || loading" danger @click="list.single && deleteRole(list.single)"
        >删除</a-button
      >
    </a-space>
    <a-input v-model:value="keyword" class="role-query" allow-clear placeholder="搜索角色名称或编码">
      <template #prefix><SearchOutlined /></template>
    </a-input>
    <a-button v-if="failed" @click="queryAllRole">加载失败，重试</a-button>
    <RecordTable
      ref="roleTable"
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
  </a-card>
  <RoleFormModal ref="roleFormModal" :navigation="list.navigation" @refresh="list.refreshAfterSave(queryAllRole)" />
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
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
  const props = defineProps<{ beforeSwitch?: (name: string) => boolean | Promise<boolean>; resumeRoleId?: Id }>();
  const emit = defineEmits<{ unavailable: [] }>();
  const roleTable = ref<{ $el: HTMLElement }>();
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
    { title: '角色名称', dataIndex: 'roleName', width: 132, ellipsis: true },
    { title: '角色编码', dataIndex: 'roleCode', width: 118, ellipsis: true },
  ];
  const shown = shallowRef<Role[]>([]);
  const list = useRecordList(() => shown.value, {
    disabled: () => loading.value,
    isOpen: () => !!roleFormModal.value?.visible,
    open: showRoleFormModal,
    beforeLeave: async (role) => {
      if (roleFormModal.value?.visible && !(await roleFormModal.value.requestClose())) return false;
      return confirmSwitch(role);
    },
  });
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
  async function confirmSwitch(role: Role) {
    if (role.id === selectRoleId.value || !props.beforeSwitch) return true;
    const snapshot = captureSession(user.getToken);
    return (await props.beforeSwitch(role.roleName)) && isCurrentSession(snapshot, user.getToken);
  }
  let roleListRequestSeq = 0;
  onBeforeUnmount(() => { roleListRequestSeq++; });
  onMounted(queryAllRole);
  async function queryAllRole() {
    const request = ++roleListRequestSeq;
    if (!ROLE_LIST_PERMISSIONS.some((permission) => user.hasPermission(permission))) {
      roles.value = [];
      selectRoleId.value = null;
      emit('unavailable');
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
      if (!ROLE_LIST_PERMISSIONS.some((permission) => user.hasPermission(permission))) {
        roles.value = [];
        selectRoleId.value = null;
        emit('unavailable');
        return;
      }
      roles.value = Array.isArray(res.data) ? res.data : [];
      const target = props.resumeRoleId;
      if (target) {
        // 重新授权后的角色集合才是依据。目标消失时保持空选，不把操作对象切成第一条。
        if (roles.value.filter((role) => role.id === target).length !== 1) {
          selectRoleId.value = null;
          emit('unavailable');
          return;
        }
        selectRoleId.value = target;
        await nextTick();
        if (!current() || selectRoleId.value !== target) return;
        const body = roleTable.value?.$el?.querySelector?.<HTMLElement>('.ant-table-body');
        const row = body && Array.from(body.querySelectorAll<HTMLElement>('tr[data-row-key]')).find((tr) => tr.dataset.rowKey === target);
        if (body && row) {
          const bounds = body.getBoundingClientRect();
          const area = row.getBoundingClientRect();
          if (area.top < bounds.top || area.bottom > bounds.bottom) body.scrollTop += area.top - bounds.top;
        }
      } else if (!roles.value.some((role) => role.id === selectRoleId.value)) {
        selectRoleId.value = roles.value[0]?.id ?? null;
      }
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
    if (role ? ROLE_LIST_PERMISSIONS.some((permission) => user.hasPermission(permission)) : user.hasPermission('system:role:add'))
      roleFormModal.value?.showModal(role);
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
        if (loading.value || list.single !== role || !isCurrentSession(snapshot, user.getToken) || !user.hasPermission('system:role:delete')) return;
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
  defineExpose({ selectRoleId, roleName, roles });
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
