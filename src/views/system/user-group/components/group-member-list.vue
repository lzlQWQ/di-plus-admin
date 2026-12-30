<!--
  * 系统管理 - 用户分组成员列表
  *
  * @author lzl
  * @date 2026-12-09
-->
<template>
  <div class="group-members">
    <a-form class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value="queryForm.keywords" style="width: 240px" placeholder="昵称、真实姓名或手机号" allow-clear @press-enter="onSearch" />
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

    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button
          v-if="userStore.hasPermission('system:userGroup:member')"
          v-privilege="'system:userGroup:member'"
          type="primary"
          :loading="adding"
          @click="openUserSelectModal"
        >
          <template #icon><UserAddOutlined /></template>
          添加成员
        </a-button>
        <a-button :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-popconfirm
          v-if="userStore.hasPermission('system:userGroup:member')"
          :open="!!removal"
          :title="removal ? buildRemoveConfirmTitle(removal.record) : list.single ? buildRemoveConfirmTitle(list.single) : ''"
          :disabled="!canRemove"
          @open-change="trackRemoval"
          @confirm="removeMember"
        >
          <a-button v-privilege="'system:userGroup:member'" danger :disabled="!canRemove"
            >移出</a-button
          >
        </a-popconfirm>
      </div>
      <div class="table-setting-block">
        <TableOperator
          :key="tableOperatorKey"
          :model-value="columns"
          :table-id="TABLE_ID_CONST.SYSTEM.USER_GROUP_MEMBER"
          :refresh="queryMembers"
          @update:model-value="handleColumnsChange"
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
      :scroll="{ x: 820 }"
      bordered
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'nickName'">{{ record.nickName || '—' }}</template>
        <template v-else-if="column.dataIndex === 'actualName'">{{ record.actualName || '—' }}</template>
        <template v-else-if="column.dataIndex === 'phone'">{{ record.phone || '—' }}</template>
        <template v-else-if="column.dataIndex === 'status'">
          <EnumTag v-if="typeof record.status === 'number'" enum-name="USER_GROUP_STATUS_ENUM" :value="record.status" />
          <span v-else>—</span>
        </template>
        <template v-else-if="column.dataIndex === 'createTime'">{{ record.createTime || '—' }}</template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="分组成员详情"
      ><template #value="{ column, value }">
        <EnumTag v-if="column.dataIndex === 'status' && typeof value === 'number'" enum-name="USER_GROUP_STATUS_ENUM" :value="value" />
        <span v-else>{{ value ?? '—' }}</span>
      </template></RecordPreview
    >

    <div class="query-table-page">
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
        @change="queryMembers"
      />
    </div>

    <UserTableSelectModal ref="userSelectModalRef" :enabled-only="true" :replace-selection="true" :commit-selection="handleSelectUsers" />
  </div>
</template>

<script setup lang="ts">
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, reactive, ref, shallowRef, watch, onMounted, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { ReloadOutlined, SearchOutlined, UserAddOutlined } from '@ant-design/icons-vue';
  import { userGroupApi } from '/@/api/system/user-group/user-group-api';
  import type { UserGroupMemberQueryDTO, UserGroupMemberVO, UserGroupVO } from '/@/api/system/user-group/user-group-model';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import UserTableSelectModal from '/@/components/system/user-table-select-modal/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface MemberColumn {
    title: string;
    dataIndex: string;
    width?: number;
    fixed?: 'right';
    fieldCode?: string;
  }

  const SYSTEM_USER_RESOURCE = 'systemUser';
  const BASE_COLUMNS: MemberColumn[] = [
    { title: '昵称', dataIndex: 'nickName', width: 150, fieldCode: 'nickname' },
    { title: '真实姓名', dataIndex: 'actualName', width: 130, fieldCode: 'realName' },
    { title: '手机号', dataIndex: 'phone', width: 150, fieldCode: 'phone' },
    { title: '账号状态', dataIndex: 'status', width: 100, fieldCode: 'disabledFlag' },
    { title: '入组时间', dataIndex: 'createTime', width: 180 },
  ];

  const userStore = useUserStore();
  const emit = defineEmits<{ reloadList: [] }>();

  const props = defineProps<{ group: UserGroupVO; locked?: boolean }>();
  const tableLoading = ref(false);
  const adding = ref(false);
  const removingUserIds = ref(new Set<Id>());
  const tableData = ref<UserGroupMemberVO[]>([]);
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
  const total = ref(0);
  const userSelectModalRef = ref<InstanceType<typeof UserTableSelectModal>>();
  let querySeq = 0;

  const queryFormState: UserGroupMemberQueryDTO = {
    keywords: undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
  };
  const queryForm = reactive<UserGroupMemberQueryDTO>({ ...queryFormState });

  function canViewField(fieldCode: string): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canViewField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function buildVisibleBaseColumns(): MemberColumn[] {
    return BASE_COLUMNS.filter((column) => {
      if (column.fieldCode) return canViewField(column.fieldCode);
      return true;
    }).map(({ fieldCode: _fieldCode, ...column }) => ({ ...column }));
  }

  const allowedColumnKeys = computed(() => new Set(buildVisibleBaseColumns().map((column) => column.dataIndex)));
  const visibleColumnSignature = computed(
    () => `${userStore.getToken}|${userStore.permissionsReady ? '1' : '0'}|${[...allowedColumnKeys.value].join(',')}`
  );
  const columns = ref<MemberColumn[]>(buildVisibleBaseColumns());
  const tableOperatorKey = ref(0);

  watch(visibleColumnSignature, () => {
    columns.value = buildVisibleBaseColumns();
    tableOperatorKey.value += 1;
    list.clear();
    list.closePreview();
    Object.assign(queryForm, { headerFilters: undefined, headerSort: undefined });
  });

  function handleColumnsChange(nextColumns: MemberColumn[]) {
    columns.value = (nextColumns || []).filter((column) => allowedColumnKeys.value.has(column.dataIndex));
  }

  function getVisibleMemberLabel(record: UserGroupMemberVO): string {
    if (canViewField('realName') && record.actualName) return record.actualName;
    if (canViewField('nickname') && record.nickName) return record.nickName;
    if (canViewField('phone') && record.phone) return record.phone;
    return '—';
  }

  function buildRemoveConfirmTitle(record: UserGroupMemberVO): string {
    return `确定将成员「${getVisibleMemberLabel(record)}」移出分组？`;
  }

  const busy = computed(() => adding.value || !!removingUserIds.value.size || !!userSelectModalRef.value?.visible || list.previewOpen);
  let active = true;
  onMounted(queryMembers);
  onBeforeUnmount(() => {
    active = false;
    ++querySeq;
  });

  function onSearch() {
    queryForm.pageNum = 1;
    void queryMembers();
  }

  function resetQuery() {
    const pageSize = queryForm.pageSize;
    Object.assign(queryForm, { headerFilters: undefined, headerSort: undefined }, queryFormState, { pageSize });
    void queryMembers();
  }

  async function queryMembers() {
    const groupId = props.group.id;
    if (!active || !groupId || !userStore.hasPermission('system:userGroup:member')) return;
    const seq = ++querySeq;
    const snapshot = captureSession(userStore.getToken);
    tableLoading.value = true;
    try {
      const res = await userGroupApi.queryMembersPage(groupId, {
        ...queryForm,
        keywords: queryForm.keywords?.trim() || undefined,
      });
      if (seq !== querySeq || groupId !== props.group.id || !isCurrentSession(snapshot, userStore.getToken)) return;
      total.value = res.data.total;
      const lastPage = Math.max(1, Math.ceil(total.value / queryForm.pageSize));
      if (queryForm.pageNum > lastPage) {
        queryForm.pageNum = lastPage;
        await queryMembers();
        return;
      }
      tableData.value = res.data.list || [];
    } catch (error) {
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      tableData.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (seq === querySeq) {
        tableLoading.value = false;
      }
    }
  }

  function openUserSelectModal() {
    if (!active || props.locked || !userStore.hasPermission('system:userGroup:member')) return;
    userSelectModalRef.value?.showModal([], []);
  }

  async function handleSelectUsers(selectedUserIds: Id[]) {
    const groupId = props.group.id;
    if (!active || props.locked || !groupId || !userStore.hasPermission('system:userGroup:member')) return;
    if (!selectedUserIds.length) {
      message.warning('请至少选择一名用户');
      return;
    }
    if (adding.value) return;
    const snapshot = captureSession(userStore.getToken);
    adding.value = true;
    try {
      await userGroupApi.addMembers(groupId, { userIds: selectedUserIds });
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      message.success('添加成员成功');
      await queryMembers();
      emit('reloadList');
      return true;
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30004 || failure.code === undefined) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
      }
      errorReporter.captureError(error);
    } finally {
      adding.value = false;
    }
  }

  const canRemove = computed(() =>
    !!list.single && !props.locked && !tableLoading.value && !adding.value && !removingUserIds.value.size &&
    userStore.hasPermission('system:userGroup:member')
  );
  const removal = shallowRef<{ record: UserGroupMemberVO; groupId: Id; snapshot: ReturnType<typeof captureSession> }>();
  function trackRemoval(open: boolean) {
    removal.value = open && canRemove.value && list.single
      ? { record: list.single, groupId: props.group.id, snapshot: captureSession(userStore.getToken) }
      : undefined;
  }
  // 移出确认属于原分组和原成员，切换、刷新和撤权后不能移除新选中的人。
  watch([() => props.group.id, () => list.single, canRemove, () => userStore.getToken], () => trackRemoval(false));
  async function removeMember() {
    const target = removal.value;
    trackRemoval(false);
    if (!active || !target || !canRemove.value || target.record !== list.single || target.groupId !== props.group.id) return;
    const { record, groupId, snapshot } = target;
    if (!groupId || !isCurrentSession(snapshot, userStore.getToken)) return;
    removingUserIds.value.add(record.userId);
    try {
      await userGroupApi.removeMember(groupId, record.userId);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      message.success('已移出成员');
      await queryMembers();
      emit('reloadList');
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30004 || failure.code === undefined) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
      }
      errorReporter.captureError(error);
    } finally {
      removingUserIds.value.delete(record.userId);
    }
  }

  defineExpose({ busy });
</script>
