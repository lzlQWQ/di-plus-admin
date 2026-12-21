<!--
  * 角色员工列表
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div>
    <div class="header">
      <div>
        关键字： <a-input style="width: 250px" v-model:value="queryForm.keywords" placeholder="姓名/手机号/登录账号" />
        <a-button class="button-style" v-if="selectRoleId" type="primary" @click="onSearch">搜索</a-button>
        <a-button class="button-style" v-if="selectRoleId" type="default" @click="resetQueryRoleUser">重置</a-button>
      </div>
      <div>
        <a-button class="button-style" v-if="selectRoleId" type="primary" @click="addRoleUser" v-privilege="'system:role:user:add'">添加员工</a-button>
        <a-button
          class="button-style"
          v-if="selectRoleId"
          type="primary"
          danger
          @click="batchDelete"
          v-privilege="'system:role:user:batch:delete'"
          >批量移除</a-button
        >
      </div>
    </div>
    <a-table
      :loading="tableLoading"
      :data-source="tableData"
      :columns="columns"
      :pagination="false"
      :scroll="{ y: 400 }"
      :row-key="idRowKey"
      :row-selection="{ selectedRowKeys: selectedRowKeyList, onChange: onSelectChange }"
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
            :confirm-message="`确定${record.disabledFlag ? '启用' : '禁用'}员工「${record.realName || record.username || record.id}」的账号吗？此操作影响整个账号，不限于当前角色。`"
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
  import { idRowKey, toIdList, type Id } from '/@/types/id';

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
      void queryRoleUser();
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
    void queryRoleUser();
  }

  function onSearch() {
    queryForm.pageNum = 1;
    void queryRoleUser();
  }

  async function queryRoleUser() {
    if (!selectRoleId.value) return;
    try {
      tableLoading.value = true;
      queryForm.roleId = selectRoleId.value;
      const res = await roleApi.queryUserPage(queryForm);
      tableData.value = res.data.list || [];
      total.value = res.data.total || 0;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  }

  function getGenderDesc(value?: number) {
    const entry = Object.values(GENDER_ENUM).find((item) => item.value === value);
    return entry?.desc || '-';
  }

  const columns = reactive([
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
    const res = await roleApi.queryUsers(selectRoleId.value);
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
  function onSelectChange(selectedRowKeys: (string | number)[]) {
    selectedRowKeyList.value = toIdList(selectedRowKeys);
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
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 20px 0;
  }
  .button-style {
    margin: 0 10px;
  }
</style>
