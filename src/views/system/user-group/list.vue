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
        <a-input
          v-model:value="queryForm.groupName"
          style="width: 220px"
          placeholder="请输入分组名称"
          allow-clear
          @press-enter="onSearch"
        />
      </a-form-item>
      <a-form-item label="状态" class="query-form-item">
        <EnumSelect v-model:value="queryForm.status" enum-name="USER_GROUP_STATUS_ENUM" placeholder="全部状态" width="140px" />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-button type="primary" @click="onSearch">
          <template #icon><SearchOutlined /></template>
          查询
        </a-button>
        <a-button class="margin-left10" @click="resetQuery">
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

    <a-table
      size="small"
      :columns="visibleColumns"
      :data-source="tableData"
      row-key="id"
      :loading="tableLoading"
      :pagination="false"
      :scroll="{ x: 960 }"
      bordered
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'status'">
          <EnableSwitch
            :value="record.status"
            :disabled="!userStore.hasPermission('system:userGroup:update')"
            :loading="statusSavingIds.has(record.id)"
            :aria-label="`${record.groupName}启用状态`"
            :confirm-message="`确定${record.status === ENABLE_STATUS_ENUM.ENABLED.value ? '禁用' : '启用'}用户分组「${record.groupName}」吗？`"
            @change="changeStatus(record, $event)"
          />
        </template>
        <template v-else-if="column.dataIndex === 'remark'">{{ record.remark || '—' }}</template>
        <template v-else-if="column.dataIndex === 'createTime'">{{ record.createTime || '—' }}</template>
        <template v-else-if="column.dataIndex === 'action'">
          <div class="table-operate">
            <a-button v-privilege="'system:userGroup:update'" type="link" size="small" :disabled="statusSavingIds.has(record.id)" @click="openForm(record)">编辑</a-button>
            <a-button v-privilege="'system:userGroup:member'" type="link" size="small" @click="openMembers(record)">成员管理</a-button>
            <a-tooltip v-if="Number(record.memberCount) > 0" title="分组下仍有成员，请先移出全部成员后再删除">
              <a-button v-privilege="'system:userGroup:delete'" type="link" size="small" danger :disabled="true">删除</a-button>
            </a-tooltip>
            <a-popconfirm v-else title="确定删除该用户分组？" @confirm="deleteGroup(record)">
              <a-button v-privilege="'system:userGroup:delete'" type="link" size="small" danger>删除</a-button>
            </a-popconfirm>
          </div>
        </template>
      </template>
    </a-table>

    <div v-if="userStore.hasPermission('system:userGroup:query')" class="query-table-page">
      <a-pagination
        v-model:current="queryForm.pageNum"
        v-model:page-size="queryForm.pageSize"
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        :total="total"
        :show-total="showTableTotal"
        @change="queryData"
      />
    </div>

    <UserGroupForm ref="formRef" @reload-list="queryData" />
    <GroupMemberDrawer ref="memberDrawerRef" @reload-list="queryData" />
  </a-card>
</template>

<script setup lang="ts">
  import { computed, onMounted, reactive, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { userGroupApi } from '/@/api/system/user-group/user-group-api';
  import type { UserGroupQueryDTO, UserGroupVO } from '/@/api/system/user-group/user-group-model';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import type { Id } from '/@/types/id';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { ENABLE_STATUS_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import UserGroupForm from './form.vue';
  import GroupMemberDrawer from './components/group-member-drawer.vue';

  const userStore = useUserStore();

  const columns = ref([
    { title: '分组名称', dataIndex: 'groupName', width: 200 },
    { title: '状态', dataIndex: 'status', width: 100 },
    { title: '成员数', dataIndex: 'memberCount', width: 100 },
    { title: '排序', dataIndex: 'sortOrder', width: 90 },
    { title: '备注', dataIndex: 'remark', ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime', width: 180 },
    { title: '操作', dataIndex: 'action', fixed: 'right' as const, width: 220 },
  ]);

  const hasRowActionPermission = computed(
    () =>
      userStore.hasPermission('system:userGroup:update') ||
      userStore.hasPermission('system:userGroup:member') ||
      userStore.hasPermission('system:userGroup:delete')
  );

  const visibleColumns = computed(() =>
    hasRowActionPermission.value ? columns.value : columns.value.filter((col) => col.dataIndex !== 'action')
  );

  const tableLoading = ref(false);
  const tableData = ref<UserGroupVO[]>([]);
  const total = ref(0);
  const queryFormState: UserGroupQueryDTO = {
    groupName: undefined,
    status: undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
  };
  const queryForm = reactive<UserGroupQueryDTO>({ ...queryFormState });
  const formRef = ref<InstanceType<typeof UserGroupForm>>();
  const memberDrawerRef = ref<InstanceType<typeof GroupMemberDrawer>>();

  function onSearch() {
    queryForm.pageNum = 1;
    void queryData();
  }

  function resetQuery() {
    const pageSize = queryForm.pageSize;
    Object.assign(queryForm, queryFormState, { pageSize });
    void queryData();
  }

  function openForm(row?: UserGroupVO) {
    formRef.value?.showModal(row);
  }

  function openMembers(row: UserGroupVO) {
    memberDrawerRef.value?.showModal(row);
  }

  async function queryData() {
    if (!userStore.hasPermission('system:userGroup:query')) return;
    tableLoading.value = true;
    try {
      const res = await userGroupApi.queryPage({
        ...queryForm,
        groupName: queryForm.groupName?.trim() || undefined,
      });
      total.value = res.data.total;
      const lastPage = Math.max(1, Math.ceil(total.value / queryForm.pageSize));
      if (queryForm.pageNum > lastPage) {
        queryForm.pageNum = lastPage;
        await queryData();
        return;
      }
      tableData.value = res.data.list || [];
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      tableLoading.value = false;
    }
  }

  const statusSavingIds = reactive(new Set<Id>());

  async function changeStatus(row: UserGroupVO, status: number) {
    if (!userStore.hasPermission('system:userGroup:update') || statusSavingIds.has(row.id)) return;
    statusSavingIds.add(row.id);
    try {
      await userGroupApi.updateStatus(row.id, status);
      row.status = status;
      message.success(status === ENABLE_STATUS_ENUM.ENABLED.value ? '启用成功' : '禁用成功');
      await queryData();
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      statusSavingIds.delete(row.id);
    }
  }

  async function deleteGroup(row: UserGroupVO) {
    if (!userStore.hasPermission('system:userGroup:delete')) return;
    if (Number(row.memberCount) > 0) {
      message.warning('分组下仍有成员，请先移出全部成员后再删除');
      return;
    }
    try {
      await userGroupApi.delete(row.id);
      message.success('删除成功');
      await queryData();
    } catch (error) {
      errorReporter.captureError(error);
    }
  }

  onMounted(queryData);
</script>
