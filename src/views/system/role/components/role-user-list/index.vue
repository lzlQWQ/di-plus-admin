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
        <a-button v-privilege="'system:role:user:add'" type="primary" @click="addRoleUser">添加员工</a-button>
        <a-button v-privilege="'system:role:user:batch:delete'" danger :disabled="!hasSelected || tableLoading" @click="batchDelete"
          >批量移除</a-button
        >
      </div>
      <div class="table-setting-block">
        <!-- 角色内嵌列表仅本次调整列显示，不与系统用户列表共享列配置。 -->
        <TableOperator v-model="columns" :refresh="queryRoleUser" :table-id="null" />
      </div>
    </div>
    <a-table
      :loading="tableLoading"
      :data-source="tableData"
      :columns="columns"
      :pagination="false"
      :scroll="{ x: 790, y: 400 }"
      row-key="id"
      :row-selection="
        userStore.hasPermission('system:role:user:batch:delete') ? { selectedRowKeys: selectedRowKeyList, onChange: onSelectChange } : undefined
      "
      size="small"
      bordered
    >
      <template #bodyCell="{ text, record, column }">
        <template v-if="column.dataIndex === 'disabledFlag'">
          <EnableSwitch
            :value="record.disabledFlag ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value"
            :disabled="!canChangeStatus(record)"
            :loading="statusSavingIds.has(record.id)"
            :aria-label="`${record.realName || record.username || record.id}账号启用状态`"
            :confirm-message="`确定${record.disabledFlag ? '启用' : '禁用'}员工「${
              record.realName || record.username || record.id
            }」的账号吗？此操作影响整个账号，不限于当前角色。`"
            @change="changeStatus(record)"
          />
        </template>
        <template v-else-if="column.dataIndex === 'gender'">
          <span>{{ getGenderDesc(text) }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'departmentName'">
          <span>{{ text || '-' }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'operate'">
          <a @click="deleteUserRole(record.id)" v-privilege="'system:role:user:delete'">移除</a>
        </template>
      </template>
    </a-table>
    <div class="query-table-page">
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
    <UserTableSelectModal ref="selectUserModal" @select-data="selectData" />
  </div>
</template>
<script setup lang="ts">
  import { message, Modal } from 'ant-design-vue';
  import { computed, inject, onMounted, reactive, ref, watch, type Ref } from 'vue';
  import { roleApi } from '/@/api/system/role-api';
  import { userApi } from '/@/api/system/user-api';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import { Loading } from '/@/components/framework/loading';
  import UserTableSelectModal from '/@/components/system/user-table-select-modal/index.vue';
  import { ENABLE_STATUS_ENUM, GENDER_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { type Id } from '/@/types/id';

  interface RoleUserRow {
    id: Id;
    realName?: string;
    phone?: string;
    username?: string;
    departmentName?: string;
    administratorFlag?: boolean;
    disabledFlag: boolean;
  }

  const userStore = useUserStore();
  const selectRoleId = inject<Ref<Id | undefined>>('selectRoleId', ref(undefined));
  watch(
    () => selectRoleId.value,
    () => {
      tableData.value = [];
      total.value = 0;
      resetQueryRoleUser();
    }
  );
  onMounted(queryRoleUser);

  const defaultQueryForm = {
    pageNum: 1,
    pageSize: PAGE_SIZE,
    roleId: undefined as Id | undefined,
    keywords: undefined as string | undefined,
  };
  const queryForm = reactive({ ...defaultQueryForm });
  const total = ref(0);
  const tableData = ref<RoleUserRow[]>([]);
  const tableLoading = ref(false);
  const statusSavingIds = ref(new Set<Id>());

  function canChangeStatus(record: RoleUserRow) {
    return userStore.hasPermission('system:user:disabled') && !record.administratorFlag;
  }

  async function changeStatus(record: RoleUserRow) {
    if (!canChangeStatus(record) || statusSavingIds.value.has(record.id)) return;
    statusSavingIds.value.add(record.id);
    try {
      await userApi.updateStatus(record.id);
      message.success(record.disabledFlag ? '启用成功' : '禁用成功');
      await queryRoleUser();
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      statusSavingIds.value.delete(record.id);
    }
  }

  function resetQueryRoleUser() {
    queryForm.keywords = '';
    onSearch();
  }

  function onSearch() {
    queryForm.pageNum = 1;
    void queryRoleUser();
  }

  let requestId = 0;
  async function queryRoleUser() {
    const current = ++requestId;
    selectedRowKeyList.value = [];
    if (!selectRoleId.value) {
      tableLoading.value = false;
      return;
    }
    try {
      tableLoading.value = true;
      queryForm.roleId = selectRoleId.value;
      const res = await roleApi.queryUserPage({ ...queryForm, keywords: queryForm.keywords?.trim() || undefined });
      if (current !== requestId) return;
      tableData.value = res.data.list || [];
      total.value = res.data.total || 0;
    } catch (e) {
      if (current === requestId) errorReporter.captureError(e);
    } finally {
      if (current === requestId) tableLoading.value = false;
    }
  }

  function getGenderDesc(value?: number) {
    const entry = Object.values(GENDER_ENUM).find((item) => item.value === value);
    return entry?.desc || '-';
  }

  const columns = ref([
    { title: '姓名', dataIndex: 'realName' },
    { title: '手机号', dataIndex: 'phone' },
    { title: '登录账号', dataIndex: 'username' },
    { title: '所属部门', dataIndex: 'departmentName', ellipsis: true },
    { title: '账号状态', dataIndex: 'disabledFlag', width: 96 },
    { title: '操作', dataIndex: 'operate', width: 60 },
  ]);

  const selectUserModal = ref<InstanceType<typeof UserTableSelectModal>>();
  async function addRoleUser() {
    if (!userStore.hasPermission('system:role:user:add') || !selectRoleId.value) return;
    const current = selectRoleId.value;
    const res = await roleApi.queryUsers(current);
    if (current !== selectRoleId.value) return;
    const selectedIdList = (res.data || []).map((e: { id: Id }) => e.id);
    selectUserModal.value?.showModal(selectedIdList);
  }

  async function selectData(list: Id[]) {
    if (!userStore.hasPermission('system:role:user:add') || !selectRoleId.value) return;
    if (!list.length) {
      message.warning('请选择角色人员');
      return;
    }
    Loading.show();
    try {
      const params = { userIdList: list, roleId: selectRoleId.value };
      await roleApi.batchAddUsers(params);
      message.success('添加成功');
      await queryRoleUser();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }

  async function deleteUserRole(userId: Id) {
    if (!userStore.hasPermission('system:role:user:delete') || !selectRoleId.value) return;
    Modal.confirm({
      title: '提示',
      content: '确定要删除该角色成员么？',
      okText: '确定',
      okType: 'danger',
      async onOk() {
        Loading.show();
        try {
          await roleApi.removeUser(userId, selectRoleId.value!);
          message.success('移除成功');
          await queryRoleUser();
        } catch (e) {
          errorReporter.captureError(e);
        } finally {
          Loading.hide();
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  }

  const selectedRowKeyList = ref<Id[]>([]);
  const hasSelected = computed(() => selectedRowKeyList.value.length > 0);
  function onSelectChange(selectedRowKeys: Id[]) {
    selectedRowKeyList.value = selectedRowKeys;
  }

  function batchDelete() {
    if (!userStore.hasPermission('system:role:user:batch:delete') || !selectRoleId.value) return;
    if (!hasSelected.value) {
      message.warning('请选择要删除的角色成员');
      return;
    }
    Modal.confirm({
      title: '提示',
      content: '确定移除这些角色成员吗？',
      okText: '确定',
      okType: 'danger',
      async onOk() {
        Loading.show();
        try {
          const params = { userIdList: selectedRowKeyList.value, roleId: selectRoleId.value! };
          await roleApi.batchRemoveUsers(params);
          message.success('移除成功');
          selectedRowKeyList.value = [];
          await queryRoleUser();
        } catch (e) {
          errorReporter.captureError(e);
        } finally {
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
  .query-table-page {
    overflow: auto;
  }
</style>
