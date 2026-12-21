<!--
  * 系统管理 - 用户分组成员管理抽屉
  *
  * @author lzl
  * @date 2026-12-09
-->
<template>
  <a-drawer
    :title="drawerTitle"
    width="80%"
    :open="visible"
    :mask-closable="false"
    :destroy-on-close="true"
    @close="onClose"
  >
    <a-form class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input
            v-model:value="queryForm.keywords"
            style="width: 240px"
            placeholder="昵称、真实姓名或手机号"
            allow-clear
            @press-enter="onSearch"
          />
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

    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'system:userGroup:member'" type="primary" :loading="adding" @click="openUserSelectModal">
          <template #icon><UserAddOutlined /></template>
          添加成员
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :table-id="null" :refresh="queryMembers" />
      </div>
    </a-row>

    <a-table
      size="small"
      :columns="columns"
      :data-source="tableData"
      row-key="id"
      :loading="tableLoading"
      :pagination="false"
      :scroll="{ x: 820 }"
      bordered
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'nickName'">{{ record.nickName || '—' }}</template>
        <template v-else-if="column.dataIndex === 'actualName'">{{ record.actualName || '—' }}</template>
        <template v-else-if="column.dataIndex === 'phone'">{{ record.phone || '—' }}</template>
        <template v-else-if="column.dataIndex === 'status'">
          <EnumTag enum-name="USER_GROUP_STATUS_ENUM" :value="record.status" />
        </template>
        <template v-else-if="column.dataIndex === 'createTime'">{{ record.createTime || '—' }}</template>
        <template v-else-if="column.dataIndex === 'action'">
          <a-popconfirm title="确定将该成员移出分组？" @confirm="removeMember(record)">
            <a-button v-privilege="'system:userGroup:member'" type="link" size="small" danger>移出</a-button>
          </a-popconfirm>
        </template>
      </template>
    </a-table>

    <div class="query-table-page">
      <a-pagination
        v-model:current="queryForm.pageNum"
        v-model:page-size="queryForm.pageSize"
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        :total="total"
        :show-total="showTableTotal"
        @change="queryMembers"
      />
    </div>

    <template #footer>
      <a-space>
        <a-button @click="onClose">关闭</a-button>
      </a-space>
    </template>

    <UserTableSelectModal
      ref="userSelectModalRef"
      :enabled-only="true"
      :replace-selection="true"
      @select-data="handleSelectUsers"
    />
  </a-drawer>
</template>

<script setup lang="ts">
  import { computed, reactive, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { ReloadOutlined, SearchOutlined, UserAddOutlined } from '@ant-design/icons-vue';
  import { userGroupApi } from '/@/api/system/user-group/user-group-api';
  import type { UserGroupMemberQueryDTO, UserGroupMemberVO, UserGroupVO } from '/@/api/system/user-group/user-group-model';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import UserTableSelectModal from '/@/components/system/user-table-select-modal/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const userStore = useUserStore();
  const emit = defineEmits<{ reloadList: [] }>();

  const visible = ref(false);
  const currentGroup = ref<UserGroupVO>();
  const tableLoading = ref(false);
  const adding = ref(false);
  const tableData = ref<UserGroupMemberVO[]>([]);
  const total = ref(0);
  const userSelectModalRef = ref<InstanceType<typeof UserTableSelectModal>>();

  const queryFormState: UserGroupMemberQueryDTO = {
    keywords: undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
  };
  const queryForm = reactive<UserGroupMemberQueryDTO>({ ...queryFormState });

  const columns = ref([
    { title: '昵称', dataIndex: 'nickName', width: 150 },
    { title: '真实姓名', dataIndex: 'actualName', width: 130 },
    { title: '手机号', dataIndex: 'phone', width: 150 },
    { title: '账号状态', dataIndex: 'status', width: 100 },
    { title: '入组时间', dataIndex: 'createTime', width: 180 },
    { title: '操作', dataIndex: 'action', fixed: 'right' as const, width: 100 },
  ]);

  const drawerTitle = computed(() =>
    currentGroup.value ? `分组成员管理 - ${currentGroup.value.groupName}` : '分组成员管理'
  );

  function showModal(group: UserGroupVO) {
    currentGroup.value = group;
    Object.assign(queryForm, queryFormState);
    visible.value = true;
    void queryMembers();
  }

  function onClose() {
    visible.value = false;
  }

  function onSearch() {
    queryForm.pageNum = 1;
    void queryMembers();
  }

  function resetQuery() {
    const pageSize = queryForm.pageSize;
    Object.assign(queryForm, queryFormState, { pageSize });
    void queryMembers();
  }

  async function queryMembers() {
    if (!currentGroup.value) return;
    tableLoading.value = true;
    try {
      const res = await userGroupApi.queryMembersPage(currentGroup.value.id, {
        ...queryForm,
        keywords: queryForm.keywords?.trim() || undefined,
      });
      total.value = res.data.total;
      const lastPage = Math.max(1, Math.ceil(total.value / queryForm.pageSize));
      if (queryForm.pageNum > lastPage) {
        queryForm.pageNum = lastPage;
        await queryMembers();
        return;
      }
      tableData.value = res.data.list || [];
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      tableLoading.value = false;
    }
  }

  function openUserSelectModal() {
    userSelectModalRef.value?.showModal([], []);
  }

  async function handleSelectUsers(selectedUserIds: Id[]) {
    if (!currentGroup.value || !userStore.hasPermission('system:userGroup:member')) return;
    if (!selectedUserIds.length) {
      message.warning('请至少选择一名用户');
      return;
    }
    if (adding.value) return;
    adding.value = true;
    try {
      await userGroupApi.addMembers(currentGroup.value.id, { userIds: selectedUserIds });
      message.success('添加成员成功');
      await queryMembers();
      emit('reloadList');
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      adding.value = false;
    }
  }

  async function removeMember(record: UserGroupMemberVO) {
    if (!currentGroup.value || !userStore.hasPermission('system:userGroup:member')) return;
    try {
      await userGroupApi.removeMember(currentGroup.value.id, record.userId);
      message.success('已移出成员');
      await queryMembers();
      emit('reloadList');
    } catch (error) {
      errorReporter.captureError(error);
    }
  }

  defineExpose({ showModal });
</script>
