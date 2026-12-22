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
          <DepartmentTreeSelect v-model:value="params.departmentId" source="options" placeholder="全部部门" width="200px" />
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
          <a-button v-if="userStore.hasPermission('system:user:add')" v-privilege="'system:user:add'" type="primary" @click="showCreateDrawer">
            添加成员
          </a-button>
          <a-button v-if="canBatchUpdateDepartment" v-privilege="'system:user:updateDepartment'" @click="updateUserDepartment">
            调整部门
          </a-button>
          <a-button v-if="userStore.hasPermission('system:user:delete')" v-privilege="'system:user:delete'" @click="batchDelete">
            批量删除
          </a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="userStore.hasPermission('system:user:query') && userStore.permissionsReady"
            :key="tableOperatorKey"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.SYSTEM.USER"
            :refresh="queryUser"
            @update:model-value="handleColumnsChange"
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
            <a-tag v-if="text === true" color="error">超管</a-tag>
          </template>
          <template v-else-if="column.dataIndex === 'disabledFlag'">
            <EnableSwitch
              v-if="typeof record.disabledFlag === 'boolean'"
              :value="record.disabledFlag ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value"
              :disabled="!canChangeStatus(record)"
              :loading="statusSavingIds.has(record.id)"
              :aria-label="`${getVisibleUserLabel(record)}账号启用状态`"
              :confirm-message="`确定${record.disabledFlag ? '启用' : '禁用'}员工「${getVisibleUserLabel(record)}」的账号吗？`"
              @change="changeStatus(record)"
            />
            <span v-else>-</span>
          </template>
          <template v-else-if="column.dataIndex === 'gender'">
            <span>{{ getGenderDesc(text) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'roleNameList'">{{ (text || []).join('，') }}</template>
          <template v-else-if="column.dataIndex === 'operate'">
            <div class="table-operate">
              <a-button
                v-if="userStore.hasPermission('system:user:update')"
                v-privilege="'system:user:update'"
                type="link"
                size="small"
                @click="showDrawer(record)"
              >
                编辑
              </a-button>
              <a-button
                v-if="userStore.hasPermission('system:user:permission:update')"
                v-privilege="'system:user:permission:update'"
                type="link"
                size="small"
                @click="openDirectPermissions(record.id)"
              >
                个人授权
              </a-button>
              <a-button
                v-if="userStore.hasPermission('system:user:password:reset')"
                v-privilege="'system:user:password:reset'"
                type="link"
                size="small"
                @click="resetPassword(record.id, record.username)"
              >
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
  import { computed, createVNode, onMounted, reactive, ref, watch } from 'vue';
  import { userApi, type UserQueryDTO, type UserVO } from '/@/api/system/user-api';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import { Loading } from '/@/components/framework/loading';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { ENABLE_STATUS_ENUM, GENDER_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { toIdList, type Id } from '/@/types/id';
  import UserDepartmentFormModal from '/@/views/system/user/components/user-department-form-modal/index.vue';
  import UserFormModal from '/@/views/system/user/components/user-form-modal/index.vue';
  import UserPasswordDialog from '/@/views/system/user/components/user-password-dialog/index.vue';

  interface UserTableColumn {
    title: string;
    dataIndex: string;
    width?: number;
    ellipsis?: boolean;
    fieldCode?: string;
    [key: string]: unknown;
  }

  const SYSTEM_USER_RESOURCE = 'systemUser';
  const REQUIRED_CREATE_FIELDS = [
    { fieldCode: 'realName', label: '姓名' },
    { fieldCode: 'phone', label: '手机号' },
    { fieldCode: 'departmentId', label: '所属部门' },
    { fieldCode: 'username', label: '登录账号' },
    { fieldCode: 'disabledFlag', label: '状态' },
  ] as const;

  const BASE_COLUMNS: UserTableColumn[] = [
    { title: '所属部门', dataIndex: 'departmentName', width: 160, ellipsis: true, fieldCode: 'departmentId' },
    { title: '姓名', dataIndex: 'realName', width: 90, fieldCode: 'realName' },
    { title: '性别', dataIndex: 'gender', width: 70, fieldCode: 'gender' },
    { title: '登录账号', dataIndex: 'username', width: 110, fieldCode: 'username' },
    { title: '手机号', dataIndex: 'phone', width: 120, fieldCode: 'phone' },
    { title: '邮箱', dataIndex: 'email', width: 140, ellipsis: true, fieldCode: 'email' },
    { title: '超管', dataIndex: 'administratorFlag', width: 60, fieldCode: 'administratorFlag' },
    { title: '状态', dataIndex: 'disabledFlag', width: 96, fieldCode: 'disabledFlag' },
    { title: '职务', dataIndex: 'positionName', width: 110, ellipsis: true, fieldCode: 'positionId' },
    { title: '角色', dataIndex: 'roleNameList', width: 140, ellipsis: true, fieldCode: 'roleIdList' },
    { title: '操作', dataIndex: 'operate', width: 210 },
  ];

  const emit = defineEmits<{
    openDirectPermissions: [userId: Id];
  }>();

  const userStore = useUserStore();

  function canViewField(fieldCode: string): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canViewField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function canEditField(fieldCode: string): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canEditField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function hasRowOperationPermission(): boolean {
    return (
      userStore.hasPermission('system:user:update') ||
      userStore.hasPermission('system:user:permission:update') ||
      userStore.hasPermission('system:user:password:reset')
    );
  }

  function buildVisibleBaseColumns(): UserTableColumn[] {
    return BASE_COLUMNS.filter((column) => {
      if (column.fieldCode) return canViewField(column.fieldCode);
      if (column.dataIndex === 'operate') return hasRowOperationPermission();
      return true;
    }).map(({ fieldCode: _fieldCode, ...column }) => ({ ...column }));
  }

  const allowedColumnKeys = computed(() => new Set(buildVisibleBaseColumns().map((column) => column.dataIndex)));
  const visibleColumnSignature = computed(() =>
    `${userStore.getToken}|${userStore.permissionsReady ? '1' : '0'}|${[...allowedColumnKeys.value].join(',')}`
  );
  const columns = ref<UserTableColumn[]>(buildVisibleBaseColumns());
  const tableOperatorKey = ref(0);

  const canBatchUpdateDepartment = computed(
    () => userStore.hasPermission('system:user:updateDepartment') && canEditField('departmentId')
  );

  const userFormModal = ref<InstanceType<typeof UserFormModal>>();
  const userDepartmentFormModal = ref<InstanceType<typeof UserDepartmentFormModal>>();
  const userPasswordDialog = ref<InstanceType<typeof UserPasswordDialog>>();

  function handleColumnsChange(nextColumns: UserTableColumn[]) {
    columns.value = (nextColumns || []).filter((column) => allowedColumnKeys.value.has(column.dataIndex));
  }

  function showAccount(accountName?: string, passWord?: string) {
    const visibleUsername = canViewField('username') ? accountName : undefined;
    userPasswordDialog.value?.showModal(visibleUsername, passWord);
  }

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
  const deleting = ref(false);
  const resettingIds = ref(new Set<Id>());
  let querySeq = 0;

  watch(visibleColumnSignature, () => {
    columns.value = buildVisibleBaseColumns();
    tableOperatorKey.value += 1;
    selectedRowKeys.value = [];
    selectedRows.value = [];
    userFormModal.value?.onClose?.();
    userDepartmentFormModal.value?.closeModal?.();
    userPasswordDialog.value?.closeModal?.();
  });

  function getGenderDesc(value?: number) {
    const entry = Object.values(GENDER_ENUM).find((item) => item.value === value);
    return entry?.desc || '-';
  }

  function getVisibleUserLabel(record: UserVO): string {
    if (canViewField('realName') && record.realName) return record.realName;
    if (canViewField('username') && record.username) return record.username;
    return record.id;
  }

  function reset() {
    params.pageNum = 1;
    params.keyword = undefined;
    params.departmentId = undefined;
    params.disabledFlag = false;
    void queryUser();
  }

  async function queryUser() {
    if (!userStore.hasPermission('system:user:query')) return;
    const seq = ++querySeq;
    const snapshot = captureSession(userStore.getToken);
    tableLoading.value = true;
    errorMessage.value = '';
    try {
      const res = await userApi.queryPage(params);
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      tableData.value = res.data?.list || [];
      total.value = res.data?.total || 0;
    } catch (error) {
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      errorMessage.value = error instanceof Error ? error.message : '加载失败';
      errorReporter.captureError(error);
    } finally {
      if (seq === querySeq) {
        tableLoading.value = false;
      }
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
    return (
      userStore.hasPermission('system:user:disabled') &&
      canEditField('disabledFlag') &&
      typeof record.disabledFlag === 'boolean' &&
      record.administratorFlag !== true
    );
  }

  async function changeStatus(record: UserVO) {
    if (!canChangeStatus(record) || statusSavingIds.value.has(record.id)) return;
    const snapshot = captureSession(userStore.getToken);
    statusSavingIds.value.add(record.id);
    try {
      await userApi.updateStatus(record.id);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      message.success(record.disabledFlag ? '启用成功' : '禁用成功');
      await queryUser();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '账号状态已更新，但部分会话注销或缓存清理未完成',
          mode: 'saved',
        });
        await queryUser();
      } else if (failure.code === 30038) {
        errorReporter.captureError(error);
        await queryUser();
      } else if (failure.code === 30004 || failure.code === undefined) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        errorReporter.captureError(error);
        await queryUser();
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      statusSavingIds.value.delete(record.id);
    }
  }

  function batchDelete() {
    if (!userStore.hasPermission('system:user:delete') || deleting.value) return;
    if (!hasSelected.value) {
      message.warning('请选择要删除的员工');
      return;
    }
    const snapshot = captureSession(userStore.getToken);
    const labelArray = selectedRows.value.map((row) => getVisibleUserLabel(row));
    const userIdArray = [...selectedRowKeys.value];
    Modal.confirm({
      title: '确定要删除如下员工吗?',
      icon: createVNode(ExclamationCircleOutlined),
      content: labelArray.join(','),
      okText: '删除',
      okType: 'danger',
      async onOk() {
        if (deleting.value || !isCurrentSession(snapshot, userStore.getToken) || !userStore.hasPermission('system:user:delete')) {
          return;
        }
        deleting.value = true;
        Loading.show();
        try {
          await userApi.batchDelete(userIdArray);
          if (!isCurrentSession(snapshot, userStore.getToken)) return;
          message.success('删除成功');
          selectedRowKeys.value = [];
          selectedRows.value = [];
          await queryUser();
        } catch (error) {
          if (!isCurrentSession(snapshot, userStore.getToken)) return;
          const failure = readSaveFailure(error);
          if (failure.code === 30039) {
            reportSessionCleanupIncomplete(failure.failedUserIds, {
              summary: '所选员工已删除，但部分会话注销或缓存清理未完成',
              mode: 'saved',
            });
            selectedRowKeys.value = [];
            selectedRows.value = [];
            await queryUser();
          } else if (failure.code === 30038) {
            errorReporter.captureError(error);
            await queryUser();
          } else if (failure.code === 30004 || failure.code === undefined) {
            message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
            errorReporter.captureError(error);
            await queryUser();
          } else {
            errorReporter.captureError(error);
          }
        } finally {
          deleting.value = false;
          Loading.hide();
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  }

  function updateUserDepartment() {
    if (!canBatchUpdateDepartment.value) return;
    if (!hasSelected.value) {
      message.warning('请选择要调整部门的员工');
      return;
    }
    userDepartmentFormModal.value?.showModal([...selectedRowKeys.value]);
  }

  function showCreateDrawer() {
    if (!userStore.hasPermission('system:user:add')) return;
    const missingFields = REQUIRED_CREATE_FIELDS.filter((item) => !canEditField(item.fieldCode)).map((item) => item.label);
    if (missingFields.length > 0) {
      message.warning(`缺少新增员工必填字段的修改权限：${missingFields.join('、')}`);
      return;
    }
    userFormModal.value?.showDrawer();
  }

  function showDrawer(rowData: UserVO) {
    if (!userStore.hasPermission('system:user:update')) return;
    userFormModal.value?.showDrawer(rowData);
  }

  function openDirectPermissions(userId: Id) {
    if (!userStore.hasPermission('system:user:permission:update')) return;
    emit('openDirectPermissions', userId);
  }

  function resetPassword(id: Id, name?: string) {
    if (!userStore.hasPermission('system:user:password:reset') || resettingIds.value.has(id)) return;
    const snapshot = captureSession(userStore.getToken);
    Modal.confirm({
      title: '提醒',
      icon: createVNode(ExclamationCircleOutlined),
      content: '确定要重置密码吗?',
      okText: '确定',
      okType: 'danger',
      async onOk() {
        if (
          resettingIds.value.has(id) ||
          !isCurrentSession(snapshot, userStore.getToken) ||
          !userStore.hasPermission('system:user:password:reset')
        ) {
          return;
        }
        resettingIds.value.add(id);
        Loading.show();
        try {
          const { data: passWord } = await userApi.resetPassword(id);
          if (!isCurrentSession(snapshot, userStore.getToken)) return;
          message.success('重置成功');
          showAccount(name, passWord);
          await queryUser();
        } catch (error) {
          if (!isCurrentSession(snapshot, userStore.getToken)) return;
          const failure = readSaveFailure(error);
          if (failure.code === 30039) {
            reportSessionCleanupIncomplete(failure.failedUserIds, {
              summary: '密码重置已生效，但部分会话注销或缓存清理未完成，本次生成的密码无法取回；请先完成清理，仍需交付密码时请由有权人员另行重置',
              passwordUnavailable: true,
              mode: 'saved',
            });
            await queryUser();
          } else if (failure.code === 30038) {
            errorReporter.captureError(error);
            await queryUser();
          } else if (failure.code === 30004 || failure.code === undefined) {
            message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
            errorReporter.captureError(error);
            await queryUser();
          } else {
            errorReporter.captureError(error);
          }
        } finally {
          resettingIds.value.delete(id);
          Loading.hide();
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  }
</script>
