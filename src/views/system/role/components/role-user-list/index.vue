<!--
  * 角色员工列表
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div>
    <div class="role-query">
      <a-input v-model:value="queryForm.keywords" class="keyword" allow-clear placeholder="姓名 / 手机号 / 登录账号" @press-enter="onSearch" />
      <a-button type="primary" @click="onSearch">查询</a-button>
      <a-button @click="resetQueryRoleUser">重置</a-button>
    </div>
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-button :loading="memberSubmitting" v-privilege="'system:role:user:add'" type="primary" @click="addRoleUser">添加员工</a-button>
        <a-button :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button
          v-if="userStore.hasPermission('system:user:disabled') && canViewField('disabledFlag')"
          v-privilege="'system:user:disabled'"
          :disabled="!list.single || !canChangeStatus(list.single) || tableLoading || statusSavingIds.has(list.single.id)"
          :loading="!!list.single && statusSavingIds.has(list.single.id)"
          @click="list.single && confirmStatus(list.single)"
        >
          {{ list.single?.disabledFlag ? '启用' : '禁用' }}
        </a-button>
        <a-button
          v-if="userStore.hasPermission('system:role:user:delete')"
          v-privilege="'system:role:user:delete'"
          danger
          :disabled="!list.single || tableLoading || memberSubmitting"
          @click="list.single && deleteUserRole(list.single.id)"
          >移除</a-button
        >
        <a-button
          :loading="memberSubmitting"
          v-privilege="'system:role:user:batch:delete'"
          danger
          :disabled="!hasSelected || tableLoading"
          @click="batchDelete"
          >批量移除</a-button
        >
      </div>
      <div class="table-setting-block">
        <!-- 角色内嵌列表仅本次调整列显示，不与系统用户列表共享列配置。 -->
        <TableOperator :key="columnKey" :model-value="columns" @update:model-value="handleColumnsChange" :refresh="queryRoleUser" :table-id="TABLE_ID_CONST.SYSTEM.ROLE_USER" />
      </div>
    </div>
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      :loading="tableLoading"
      :data-source="tableData"
      :columns="columns"
      :pagination="false"
      :scroll="{ x: 790, y: 400 }"
      row-key="id"
      size="small"
      bordered
    >
      <template #bodyCell="{ text, record, column }">
        <template v-if="column.dataIndex === 'disabledFlag'">
          <a-tag v-if="typeof record.disabledFlag === 'boolean'" :color="record.disabledFlag ? 'error' : 'processing'">{{
            record.disabledFlag ? '禁用' : '启用'
          }}</a-tag>
          <span v-else>-</span>
        </template>
        <template v-else-if="column.dataIndex === 'gender'">
          <span>{{ getGenderDesc(text) }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'departmentName'">
          <span>{{ text || '-' }}</span>
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="角色成员详情"
      ><template #value="{ column, value }">
        <span v-if="column.dataIndex === 'disabledFlag'">{{ typeof value === 'boolean' ? (value ? '禁用' : '启用') : '—' }}</span>
        <span v-else-if="column.dataIndex === 'gender'">{{ getGenderDesc(typeof value === 'number' ? value : undefined) }}</span>
        <span v-else-if="column.dataIndex === 'roleNameList'">{{ Array.isArray(value) ? value.join('，') : '—' }}</span>
        <span v-else>{{ typeof value === 'boolean' ? (value ? '是' : '否') : value ?? '—' }}</span>
      </template></RecordPreview
    >
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        :default-page-size="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:page-size="queryForm.pageSize"
        :total="total"
        @change="queryRoleUser"
        :show-total="showTableTotal"
      />
    </div>
    <UserTableSelectModal ref="selectUserModal" :commit-selection="selectData" />
  </div>
</template>
<script setup lang="ts">
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { message, Modal } from 'ant-design-vue';
  import { computed, inject, onMounted, reactive, ref, watch, type Ref } from 'vue';
  import { roleApi } from '/@/api/system/role-api';
  import { userApi } from '/@/api/system/user-api';
  import { Loading } from '/@/components/framework/loading';
  import UserTableSelectModal from '/@/components/system/user-table-select-modal/index.vue';
  import { GENDER_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { type Id } from '/@/types/id';

  interface RoleUserRow {
    id: Id;
    realName?: string;
    phone?: string;
    username?: string;
    departmentName?: string;
    administratorFlag?: boolean;
    disabledFlag?: boolean;
  }

  interface RoleUserColumn {
    title: string;
    dataIndex: string;
    width?: number;
    ellipsis?: boolean;
    fieldCode?: string;
  }

  const SYSTEM_USER_RESOURCE = 'systemUser';
  const BASE_COLUMNS: RoleUserColumn[] = [
    { title: '姓名', dataIndex: 'realName', fieldCode: 'realName' },
    { title: '手机号', dataIndex: 'phone', fieldCode: 'phone' },
    { title: '登录账号', dataIndex: 'username', fieldCode: 'username' },
    { title: '所属部门', dataIndex: 'departmentName', ellipsis: true, fieldCode: 'departmentId' },
    { title: '账号状态', dataIndex: 'disabledFlag', width: 96, fieldCode: 'disabledFlag' },
  ];

  const userStore = useUserStore();
  const selectRoleId = inject<Ref<Id | undefined>>('selectRoleId', ref(undefined));

  function canViewField(fieldCode: string): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canViewField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function canEditField(fieldCode: string): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canEditField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function getVisibleUserLabel(record: RoleUserRow): string {
    if (canViewField('realName') && record.realName) return record.realName;
    if (canViewField('username') && record.username) return record.username;
    return '—';
  }

  const visibleColumns = computed(() =>
    BASE_COLUMNS.filter((column) => {
      if (column.fieldCode) return canViewField(column.fieldCode);
      return true;
    }).map(({ fieldCode: _fieldCode, ...column }) => ({ ...column }))
  );

  const columnKey = computed(() => visibleColumns.value.map((column) => column.dataIndex).join(','));
  const columns = ref<RoleUserColumn[]>([]);
  watch(
    visibleColumns,
    (allowed) => {
      columns.value = allowed;
    },
    { immediate: true }
  );
  function handleColumnsChange(next: RoleUserColumn[]) {
    const allowed = new Set(visibleColumns.value.map((column) => column.dataIndex));
    columns.value = next.filter((column) => allowed.has(column.dataIndex));
  }

  const defaultQueryForm = {
    pageNum: 1,
    pageSize: PAGE_SIZE,
    roleId: undefined as Id | undefined,
    keywords: undefined as string | undefined,
  };
  const queryForm = reactive({ ...defaultQueryForm });
  const total = ref(0);
  const tableData = ref<RoleUserRow[]>([]);
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
  const tableLoading = ref(false);
  const statusSavingIds = ref(new Set<Id>());
  const memberSubmitting = ref(false);
  let querySeq = 0;

  watch(
    () => selectRoleId.value,
    () => {
      selectUserModal.value?.closeModal();
      tableData.value = [];
      total.value = 0;
      resetQueryRoleUser();
    }
  );
  watch(
    () => `${userStore.getToken}|${columns.value.map((col) => col.dataIndex).join(',')}`,
    () => {
      list.clear();
      list.closePreview();
      Object.assign(queryForm, { headerFilters: undefined, headerSort: undefined });
    }
  );
  onMounted(queryRoleUser);

  function canChangeStatus(record: RoleUserRow) {
    return (
      userStore.hasPermission('system:user:disabled') &&
      canViewField('disabledFlag') &&
      canEditField('disabledFlag') &&
      typeof record.disabledFlag === 'boolean' &&
      record.administratorFlag !== true
    );
  }

  function confirmStatus(record: RoleUserRow) {
    if (!canChangeStatus(record) || statusSavingIds.value.has(record.id)) return;
    const snapshot = captureSession(userStore.getToken);
    const action = record.disabledFlag ? '启用' : '禁用';
    Modal.confirm({
      title: action + '账号',
      content: '确定' + action + '员工「' + getVisibleUserLabel(record) + '」的账号吗？此操作影响整个账号，不限于当前角色。',
      okText: action,
      cancelText: '取消',
      onOk: () => {
        if (!tableLoading.value && list.single === record && isCurrentSession(snapshot, userStore.getToken)) return changeStatus(record);
      },
    });
  }

  async function changeStatus(record: RoleUserRow) {
    if (!canChangeStatus(record) || statusSavingIds.value.has(record.id)) return;
    const snapshot = captureSession(userStore.getToken);
    statusSavingIds.value.add(record.id);
    try {
      await userApi.updateStatus(record.id);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      message.success(record.disabledFlag ? '启用成功' : '禁用成功');
      await queryRoleUser();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '账号状态已更新，但部分会话注销或缓存清理未完成',
          mode: 'saved',
        });
        await queryRoleUser();
        return true;
      } else if (failure.code === 30038) {
        errorReporter.captureError(error);
        await queryRoleUser();
      } else if (failure.code === 30004 || failure.code === undefined) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        errorReporter.captureError(error);
        await queryRoleUser();
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      statusSavingIds.value.delete(record.id);
    }
  }

  function resetQueryRoleUser() {
    Object.assign(queryForm, { headerFilters: undefined, headerSort: undefined });
    queryForm.pageNum = 1;
    queryForm.keywords = '';
    void queryRoleUser();
  }

  function onSearch() {
    queryForm.pageNum = 1;
    void queryRoleUser();
  }

  async function queryRoleUser() {
    list.clear();
    const roleId = selectRoleId.value;
    if (!roleId) {
      tableData.value = [];
      total.value = 0;
      return;
    }
    const seq = ++querySeq;
    const snapshot = captureSession(userStore.getToken);
    try {
      tableLoading.value = true;
      queryForm.roleId = roleId;
      const res = await roleApi.queryUserPage({ ...queryForm, keywords: queryForm.keywords?.trim() || undefined });
      if (seq !== querySeq || roleId !== selectRoleId.value || !isCurrentSession(snapshot, userStore.getToken)) return;
      tableData.value = res.data?.list || [];
      total.value = res.data?.total || 0;
    } catch (e) {
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      tableData.value = [];
      total.value = 0;
      errorReporter.captureError(e);
    } finally {
      if (seq === querySeq) {
        tableLoading.value = false;
      }
    }
  }

  function getGenderDesc(value?: number) {
    const entry = Object.values(GENDER_ENUM).find((item) => item.value === value);
    return entry?.desc || '-';
  }

  const selectUserModal = ref<InstanceType<typeof UserTableSelectModal>>();
  async function requestLeave() {
    if (memberSubmitting.value) return false;
    return selectUserModal.value?.requestClose() ?? true;
  }
  defineExpose({ requestLeave });
  async function addRoleUser() {
    const roleId = selectRoleId.value;
    if (!userStore.hasPermission('system:role:user:add') || !roleId) return;
    const snapshot = captureSession(userStore.getToken);
    try {
      const res = await roleApi.queryUsers(roleId);
      if (roleId !== selectRoleId.value || !isCurrentSession(snapshot, userStore.getToken)) return;
      const selectedIdList = (res.data || []).map((e: { id: Id }) => e.id);
      selectUserModal.value?.showModal(selectedIdList);
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      errorReporter.captureError(error);
    }
  }

  async function selectData(list: Id[]) {
    const roleId = selectRoleId.value;
    if (memberSubmitting.value || !userStore.hasPermission('system:role:user:add') || !roleId) return;
    if (!list.length) {
      message.warning('请选择角色人员');
      return;
    }
    const snapshot = captureSession(userStore.getToken);
    memberSubmitting.value = true;
    Loading.show();
    try {
      await roleApi.batchAddUsers({ userIdList: list, roleId });
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      message.success('添加成功');
      await queryRoleUser();
      return true;
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '角色成员已添加，但部分账号权限缓存刷新未完成',
          mode: 'saved',
        });
        await queryRoleUser();
      } else if (failure.code === 30038) {
        errorReporter.captureError(error);
        await queryRoleUser();
      } else if (failure.code === 30004 || failure.code === undefined) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        errorReporter.captureError(error);
        await queryRoleUser();
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      memberSubmitting.value = false;
      Loading.hide();
    }
  }

  async function deleteUserRole(userId: Id) {
    const roleId = selectRoleId.value;
    if (memberSubmitting.value || !userStore.hasPermission('system:role:user:delete') || !roleId) return;
    const snapshot = captureSession(userStore.getToken);
    const targetRow = tableData.value.find((row) => row.id === userId);
    if (!targetRow) return;
    const targetLabel = getVisibleUserLabel(targetRow);
    Modal.confirm({
      title: '提示',
      content: `确定要移除角色成员「${targetLabel}」吗？`,
      okText: '确定',
      okType: 'danger',
      async onOk() {
        if (
          memberSubmitting.value ||
          roleId !== selectRoleId.value ||
          !isCurrentSession(snapshot, userStore.getToken) ||
          tableLoading.value ||
          list.single !== targetRow ||
          !userStore.hasPermission('system:role:user:delete')
        ) {
          return;
        }
        memberSubmitting.value = true;
        Loading.show();
        try {
          await roleApi.removeUser(userId, roleId);
          if (!isCurrentSession(snapshot, userStore.getToken)) return;
          message.success('移除成功');
          await queryRoleUser();
        } catch (error) {
          if (!isCurrentSession(snapshot, userStore.getToken)) return;
          const failure = readSaveFailure(error);
          if (failure.code === 30039) {
            reportSessionCleanupIncomplete(failure.failedUserIds, {
              summary: '角色成员已移除，但部分账号权限缓存刷新未完成',
              mode: 'saved',
            });
            await queryRoleUser();
          } else if (failure.code === 30038) {
            errorReporter.captureError(error);
            await queryRoleUser();
          } else if (failure.code === 30004 || failure.code === undefined) {
            message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
            errorReporter.captureError(error);
            await queryRoleUser();
          } else {
            errorReporter.captureError(error);
          }
        } finally {
          memberSubmitting.value = false;
          Loading.hide();
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  }

  const hasSelected = computed(() => list.selected.length > 0);

  function batchDelete() {
    const roleId = selectRoleId.value;
    if (memberSubmitting.value || !userStore.hasPermission('system:role:user:batch:delete') || !roleId) return;
    if (!hasSelected.value) {
      message.warning('请选择要删除的角色成员');
      return;
    }
    const snapshot = captureSession(userStore.getToken);
    const selected = list.selected;
    const targetIds = selected.map((row) => row.id);
    Modal.confirm({
      title: '提示',
      content: '确定移除所选的 ' + targetIds.length + ' 位角色成员吗？',
      okText: '确定',
      okType: 'danger',
      async onOk() {
        if (
          memberSubmitting.value ||
          roleId !== selectRoleId.value ||
          !isCurrentSession(snapshot, userStore.getToken) ||
          tableLoading.value ||
          list.selected !== selected ||
          !userStore.hasPermission('system:role:user:batch:delete')
        ) {
          return;
        }
        memberSubmitting.value = true;
        Loading.show();
        try {
          await roleApi.batchRemoveUsers({ userIdList: targetIds, roleId });
          if (!isCurrentSession(snapshot, userStore.getToken)) return;
          message.success('移除成功');
          list.clear();
          await queryRoleUser();
        } catch (error) {
          if (!isCurrentSession(snapshot, userStore.getToken)) return;
          const failure = readSaveFailure(error);
          if (failure.code === 30039) {
            reportSessionCleanupIncomplete(failure.failedUserIds, {
              summary: '所选角色成员已移除，但部分账号权限缓存刷新未完成',
              mode: 'saved',
            });
            list.clear();
            await queryRoleUser();
          } else if (failure.code === 30038) {
            errorReporter.captureError(error);
            await queryRoleUser();
          } else if (failure.code === 30004 || failure.code === undefined) {
            message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
            errorReporter.captureError(error);
            await queryRoleUser();
          } else {
            errorReporter.captureError(error);
          }
        } finally {
          memberSubmitting.value = false;
          Loading.hide();
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  }
</script>
<style scoped lang="less">
  @import '../role-tree/index.less';
</style>
