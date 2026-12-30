<!--
  * 系统管理 - 用户分组列表页
  *
  * @author lzl
  * @date 2026-12-09
-->
<template>
  <a-form v-if="userStore.hasPermission('system:userGroup:query')" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="分组名称" class="query-form-item">
        <a-input v-model:value="queryForm.groupName" style="width: 220px" placeholder="请输入分组名称" allow-clear @press-enter="onSearch" />
      </a-form-item>
      <a-form-item label="状态" class="query-form-item">
        <EnumSelect v-model:value="queryForm.status" enum-name="USER_GROUP_STATUS_ENUM" placeholder="全部状态" width="140px" />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-button type="primary" @click="onSearch">
          <template #icon><SearchOutlined /></template>
          查询
        </a-button>
        <a-button @click="resetQuery">
          <template #icon><ReloadOutlined /></template>
          重置
        </a-button>
      </a-form-item>
    </a-row>
  </a-form>

  <a-card size="small" :bordered="false" :hoverable="true">
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'system:userGroup:add'" type="primary" @click="openForm()">
          <template #icon><PlusOutlined /></template>
          新建
        </a-button>
        <a-button :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button v-privilege="'system:userGroup:update'" :disabled="!canModify" @click="list.single && confirmStatus(list.single)">
          {{ list.single?.status === ENABLE_STATUS_ENUM.DISABLED.value ? '启用' : '禁用' }}
        </a-button>
        <a-tooltip :title="hasMembers ? '分组下仍有成员，请先移出全部成员后再删除' : undefined">
          <a-button
            v-privilege="'system:userGroup:delete'"
            danger
            :disabled="!canModify || hasMembers"
            @click="list.single && confirmDelete(list.single)"
            >删除</a-button
          >
        </a-tooltip>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="userStore.hasPermission('system:userGroup:query')"
          v-model="columns"
          :table-id="TABLE_ID_CONST.SYSTEM.USER_GROUP"
          :refresh="queryData"
        />
      </div>
    </a-row>

    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      size="small"
      :columns="columns"
      :data-source="tableData"
      row-key="id"
      :loading="tableLoading"
      :pagination="false"
      :scroll="{ x: 960 }"
      bordered
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'status'">
          <EnumTag enum-name="USER_GROUP_STATUS_ENUM" :value="record.status" />
        </template>
        <template v-else-if="column.dataIndex === 'remark'">{{ record.remark || '—' }}</template>
        <template v-else-if="column.dataIndex === 'createTime'">{{ record.createTime || '—' }}</template>
      </template>
    </RecordTable>

    <div v-if="userStore.hasPermission('system:userGroup:query')" class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-model:current="queryForm.pageNum"
        v-model:page-size="queryForm.pageSize"
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        :total="total"
        :show-total="showTableTotal"
        @change="queryData()"
      />
    </div>

    <UserGroupForm ref="formRef" :navigation="list.navigation" @reload-list="list.refreshAfterSave(() => queryData(true))" />
  </a-card>
</template>

<script setup lang="ts">
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, onMounted, reactive, ref } from 'vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { message, Modal } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { userGroupApi } from '/@/api/system/user-group/user-group-api';
  import type { UserGroupQueryDTO, UserGroupVO } from '/@/api/system/user-group/user-group-model';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { Id } from '/@/types/id';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { ENABLE_STATUS_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import UserGroupForm from './form.vue';

  const userStore = useUserStore();

  const columns = ref([
    { title: '分组名称', dataIndex: 'groupName', width: 200 },
    { title: '状态', dataIndex: 'status', width: 100 },
    { title: '成员数', dataIndex: 'memberCount', width: 100 },
    { title: '排序', dataIndex: 'sortOrder', width: 90 },
    { title: '备注', dataIndex: 'remark', ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime', width: 180 },
  ]);

  const tableLoading = ref(false);
  const tableData = ref<UserGroupVO[]>([]);
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value || !!formRef.value?.memberBusy,
    isOpen: () => !!formRef.value?.visible,
    open: openForm,
    beforeLeave: () => (formRef.value?.visible ? formRef.value.requestClose() : true),
  });
  const total = ref(0);
  const queryFormState: UserGroupQueryDTO = {
    groupName: undefined,
    status: undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
  };
  const queryForm = reactive<UserGroupQueryDTO>({ ...queryFormState });
  const formRef = ref<InstanceType<typeof UserGroupForm>>();

  function onSearch() {
    queryForm.pageNum = 1;
    void queryData();
  }

  function resetQuery() {
    const pageSize = queryForm.pageSize;
    Object.assign(queryForm, { headerFilters: undefined, headerSort: undefined }, queryFormState, { pageSize });
    void queryData();
  }

  function openForm(row?: UserGroupVO) {
    if (!userStore.hasPermission(row ? 'system:userGroup:query' : 'system:userGroup:add')) return;
    formRef.value?.showModal(row);
  }

  let requestSeq = 0;
  async function queryData(afterSave = false) {
    const seq = ++requestSeq;
    if (!userStore.hasPermission('system:userGroup:query')) return;
    const session = captureSession(userStore.getToken);
    if (!afterSave) list.clear();
    tableLoading.value = true;
    try {
      const res = await userGroupApi.queryPage({
        ...queryForm,
        groupName: queryForm.groupName?.trim() || undefined,
      });
      if (seq !== requestSeq || !isCurrentSession(session, userStore.getToken)) return;
      total.value = res.data.total;
      const lastPage = Math.max(1, Math.ceil(total.value / queryForm.pageSize));
      if (queryForm.pageNum > lastPage) {
        queryForm.pageNum = lastPage;
        await queryData();
        return;
      }
      tableData.value = res.data.list || [];
    } catch (error) {
      if (seq !== requestSeq || !isCurrentSession(session, userStore.getToken)) return;
      tableData.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }

  const statusSavingIds = reactive(new Set<Id>());

  const canModify = computed(() => !!list.single && !tableLoading.value && !statusSavingIds.has(list.single.id));
  const hasMembers = computed(() => Number(list.single?.memberCount) > 0);

  function confirmDelete(row: UserGroupVO) {
    if (!userStore.hasPermission('system:userGroup:delete') || Number(row.memberCount) > 0) return;
    const session = captureSession(userStore.getToken);
    Modal.confirm({
      title: '确定删除分组「' + row.groupName + '」？',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk() {
        if (list.single !== row || !canModify.value || !isCurrentSession(session, userStore.getToken)) return;
        return deleteGroup(row, session);
      },
    });
  }

  function confirmStatus(row: UserGroupVO) {
    if (!userStore.hasPermission('system:userGroup:update') || statusSavingIds.has(row.id)) return;
    const session = captureSession(userStore.getToken);
    const before = row.status;
    const action = before === ENABLE_STATUS_ENUM.ENABLED.value ? '禁用' : '启用';
    Modal.confirm({
      title: action + '用户分组',
      content: '确定' + action + '「' + row.groupName + '」吗？',
      okText: action,
      cancelText: '取消',
      onOk() {
        if (list.single !== row || row.status !== before || !canModify.value || !isCurrentSession(session, userStore.getToken)) return;
        return changeStatus(row, action === '禁用' ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value, session);
      },
      onCancel() {},
    });
  }
  async function changeStatus(row: UserGroupVO, status: number, session: ReturnType<typeof captureSession>) {
    if (!userStore.hasPermission('system:userGroup:update') || statusSavingIds.has(row.id)) return;
    statusSavingIds.add(row.id);
    try {
      await userGroupApi.updateStatus(row.id, status);
      if (!isCurrentSession(session, userStore.getToken)) return;
      row.status = status;
      message.success(status === ENABLE_STATUS_ENUM.ENABLED.value ? '启用成功' : '禁用成功');
      await queryData();
    } catch (error) {
      if (isCurrentSession(session, userStore.getToken)) errorReporter.captureError(error);
    } finally {
      statusSavingIds.delete(row.id);
    }
  }

  async function deleteGroup(row: UserGroupVO, session: ReturnType<typeof captureSession>) {
    if (!userStore.hasPermission('system:userGroup:delete')) return;
    if (Number(row.memberCount) > 0) {
      message.warning('分组下仍有成员，请先移出全部成员后再删除');
      return;
    }
    try {
      await userGroupApi.delete(row.id);
      if (!isCurrentSession(session, userStore.getToken)) return;
      message.success('删除成功');
      await queryData();
    } catch (error) {
      if (isCurrentSession(session, userStore.getToken)) errorReporter.captureError(error);
    }
  }

  onMounted(queryData);
</script>
