<!--
  * 用户列表
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div>
    <a-form v-if="userStore.hasPermission('system:user:query')" class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="params.keyword" style="width: 200px" placeholder="姓名/手机号/登录账号" @press-enter="onSearch" />
        </a-form-item>
        <a-form-item label="所属部门" class="query-form-item">
          <DepartmentTreeSelect v-model:value="params.departmentId" placeholder="全部部门" width="200px" />
        </a-form-item>
        <a-form-item label="状态" class="query-form-item">
          <a-radio-group v-model:value="params.disabledFlag" @change="onSearch">
            <a-radio-button :value="undefined">全部</a-radio-button>
            <a-radio-button :value="false">启用</a-radio-button>
            <a-radio-button :value="true">禁用</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" @click="onSearch">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="reset">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>

    <a-card class="user-container" size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-privilege="'system:user:add'" type="primary" @click="showCreateDrawer">添加成员</a-button>
          <a-button v-privilege="'system:user:updateDepartment'" @click="updateUserDepartment">调整部门</a-button>
          <a-button v-privilege="'system:user:delete'" @click="batchDelete">批量删除</a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="userStore.hasPermission('system:user:query')"
            v-model="columns"
            :table-id="TABLE_ID_CONST.SYSTEM.USER"
            :refresh="queryUser"
          />
        </div>
      </div>
      <a-alert v-if="errorMessage" :message="errorMessage" type="error" show-icon />
      <a-table
        :row-selection="{ selectedRowKeys: selectedRowKeys, onChange: onSelectChange }"
        size="small"
        :columns="columns"
        :data-source="tableData"
        :pagination="false"
        :loading="tableLoading"
        :scroll="{ x: 1300 }"
        row-key="id"
        bordered
      >
        <template #bodyCell="{ text, record, column }">
          <template v-if="column.dataIndex === 'departmentName'">{{ text || '-' }}</template>
          <template v-else-if="column.dataIndex === 'administratorFlag'">
            <a-tag v-if="text" color="error">超管</a-tag>
          </template>
          <template v-else-if="column.dataIndex === 'disabledFlag'">
            <EnableSwitch
              :value="record.disabledFlag ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value"
              :disabled="!canChangeStatus(record)"
              :loading="statusSavingIds.has(record.id)"
              :aria-label="`${record.realName || record.username || record.id}账号启用状态`"
              :confirm-message="`确定${record.disabledFlag ? '启用' : '禁用'}员工「${record.realName || record.username || record.id}」的账号吗？`"
              @change="changeStatus(record)"
            />
          </template>
          <template v-else-if="column.dataIndex === 'gender'">
            <span>{{ getGenderDesc(text) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'roleNameList'">{{ (text || []).join('，') }}</template>
          <template v-else-if="column.dataIndex === 'operate'">
            <div class="table-operate">
              <a-button v-privilege="'system:user:update'" type="link" size="small" @click="showDrawer(record)">编辑</a-button>
              <a-button v-privilege="'system:user:password:reset'" type="link" size="small" @click="resetPassword(record.id, record.username)">
                重置密码
              </a-button>
            </div>
          </template>
        </template>
      </a-table>
      <div class="query-table-page">
        <a-pagination
          v-if="userStore.hasPermission('system:user:query')"
          show-size-changer
          show-quick-jumper
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :default-page-size="params.pageSize"
          v-model:current="params.pageNum"
          v-model:page-size="params.pageSize"
          :total="total"
          @change="queryUser"
          :show-total="showTableTotal"
        />
      </div>
      <UserFormModal ref="userFormModal" @refresh="queryUser" @show-account="showAccount" />
      <UserDepartmentFormModal ref="userDepartmentFormModal" @refresh="queryUser" />
      <UserPasswordDialog ref="userPasswordDialog" />
    </a-card>
  </div>
</template>

<script setup lang="ts">
  import { ExclamationCircleOutlined } from '@ant-design/icons-vue';
  import { message, Modal } from 'ant-design-vue';
  import { computed, createVNode, onMounted, reactive, ref } from 'vue';
  import { userApi, type UserQueryDTO, type UserVO } from '/@/api/system/user-api';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import { Loading } from '/@/components/framework/loading';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { ENABLE_STATUS_ENUM, GENDER_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import { toIdList, type Id } from '/@/types/id';
  import UserDepartmentFormModal from '/@/views/system/user/components/user-department-form-modal/index.vue';
  import UserFormModal from '/@/views/system/user/components/user-form-modal/index.vue';
  import UserPasswordDialog from '/@/views/system/user/components/user-password-dialog/index.vue';

  const userStore = useUserStore();

  const userPasswordDialog = ref<InstanceType<typeof UserPasswordDialog>>();
  function showAccount(accountName?: string, passWord?: string) {
    userPasswordDialog.value?.showModal(accountName, passWord);
  }

  const columns = ref([
    { title: '所属部门', dataIndex: 'departmentName', width: 160, ellipsis: true },
    { title: '姓名', dataIndex: 'realName', width: 90 },
    { title: '性别', dataIndex: 'gender', width: 70 },
    { title: '登录账号', dataIndex: 'username', width: 110 },
    { title: '手机号', dataIndex: 'phone', width: 120 },
    { title: '邮箱', dataIndex: 'email', width: 140, ellipsis: true },
    { title: '超管', dataIndex: 'administratorFlag', width: 60 },
    { title: '状态', dataIndex: 'disabledFlag', width: 96 },
    { title: '职务', dataIndex: 'positionName', width: 110, ellipsis: true },
    { title: '角色', dataIndex: 'roleNameList', width: 140, ellipsis: true },
    { title: '操作', dataIndex: 'operate', width: 150 },
  ]);

  const params = reactive<UserQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    keyword: undefined,
    departmentId: undefined,
    disabledFlag: false,
  });

  const tableData = ref<UserVO[]>([]);
  const total = ref(0);
  const tableLoading = ref(false);
  const errorMessage = ref('');
  const selectedRowKeys = ref<Id[]>([]);
  const selectedRows = ref<UserVO[]>([]);
  const statusSavingIds = ref(new Set<Id>());

  function getGenderDesc(value?: number) {
    const entry = Object.values(GENDER_ENUM).find((item) => item.value === value);
    return entry?.desc || '-';
  }

  function reset() {
    Object.assign(params, {
      pageNum: 1,
      pageSize: PAGE_SIZE,
      keyword: undefined,
      departmentId: undefined,
      disabledFlag: false,
    });
    void queryUser();
  }

  async function queryUser() {
    if (!userStore.hasPermission('system:user:query')) return;
    tableLoading.value = true;
    errorMessage.value = '';
    try {
      const res = await userApi.queryPage(params);
      tableData.value = res.data?.list || [];
      total.value = res.data?.total || 0;
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : '加载失败';
      errorReporter.captureError(error);
    } finally {
      tableLoading.value = false;
    }
  }

  function onSearch() {
    params.pageNum = 1;
    void queryUser();
  }

  onMounted(() => {
    void queryUser();
  });

  const hasSelected = computed(() => selectedRowKeys.value.length > 0);
  function onSelectChange(keyArray: (string | number)[], selectRows: UserVO[]) {
    selectedRowKeys.value = toIdList(keyArray);
    selectedRows.value = selectRows;
  }

  function canChangeStatus(record: UserVO) {
    return userStore.hasPermission('system:user:disabled') && !record.administratorFlag;
  }

  async function changeStatus(record: UserVO) {
    if (!canChangeStatus(record) || statusSavingIds.value.has(record.id)) return;
    statusSavingIds.value.add(record.id);
    try {
      await userApi.updateStatus(record.id);
      message.success(record.disabledFlag ? '启用成功' : '禁用成功');
      await queryUser();
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      statusSavingIds.value.delete(record.id);
    }
  }

  function batchDelete() {
    if (!userStore.hasPermission('system:user:delete')) return;
    if (!hasSelected.value) {
      message.warning('请选择要删除的员工');
      return;
    }
    const realNameArray = selectedRows.value.map((e) => e.realName || e.username || e.id);
    const userIdArray = selectedRows.value.map((e) => e.id);
    Modal.confirm({
      title: '确定要删除如下员工吗?',
      icon: createVNode(ExclamationCircleOutlined),
      content: realNameArray.join(','),
      okText: '删除',
      okType: 'danger',
      async onOk() {
        Loading.show();
        try {
          await userApi.batchDelete(userIdArray);
          message.success('删除成功');
          await queryUser();
          selectedRowKeys.value = [];
          selectedRows.value = [];
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          Loading.hide();
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  }

  const userDepartmentFormModal = ref<InstanceType<typeof UserDepartmentFormModal>>();
  function updateUserDepartment() {
    if (!userStore.hasPermission('system:user:updateDepartment')) return;
    if (!hasSelected.value) {
      message.warning('请选择要调整部门的员工');
      return;
    }
    const userIdArray = selectedRows.value.map((e) => e.id);
    userDepartmentFormModal.value?.showModal(userIdArray);
  }

  const userFormModal = ref<InstanceType<typeof UserFormModal>>();
  function showCreateDrawer() {
    if (!userStore.hasPermission('system:user:add')) return;
    userFormModal.value?.showDrawer();
  }

  function showDrawer(rowData: UserVO) {
    if (!userStore.hasPermission('system:user:update')) return;
    userFormModal.value?.showDrawer(rowData);
  }

  function resetPassword(id: Id, name?: string) {
    if (!userStore.hasPermission('system:user:password:reset')) return;
    Modal.confirm({
      title: '提醒',
      icon: createVNode(ExclamationCircleOutlined),
      content: '确定要重置密码吗?',
      okText: '确定',
      okType: 'danger',
      async onOk() {
        Loading.show();
        try {
          const { data: passWord } = await userApi.resetPassword(id);
          message.success('重置成功');
          userPasswordDialog.value?.showModal(name, passWord);
          await queryUser();
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          Loading.hide();
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  }
</script>
