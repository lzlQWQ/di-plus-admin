<!--
  * 员工表格弹窗选择框
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :draft="{ selectedRowKeyList }"
    :change-labels="{ selectedRowKeyList: '选择人员' }"
    :save-changes="onSelectUser"
    :busy="saving"
    title="选择人员"
    :dirty="hasSelected"
    :show-ok="true"
    :confirm-loading="tableLoading"
    @cancel="closeModal"
    @ok="onSelectUser"
  >
    <a-form class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input style="width: 180px" v-model:value="params.keyword" placeholder="姓名/手机号/登录账号" allow-clear @press-enter="onSearch" />
        </a-form-item>
        <a-form-item label="所属部门" class="query-form-item">
          <DepartmentTreeSelect v-model:value="params.departmentId" source="options" placeholder="全部部门" width="200px" />
        </a-form-item>
        <a-form-item v-if="!enabledOnly" label="状态" class="query-form-item">
          <a-select style="width: 120px" v-model:value="params.disabledFlag" placeholder="请选择状态" allow-clear>
            <a-select-option :value="true">禁用</a-select-option>
            <a-select-option :value="false">启用</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item class="query-form-item margin-left10">
          <a-button type="primary" @click="onSearch">
            <template #icon><SearchOutlined /></template>
            查询
          </a-button>
          <a-button @click="reset" class="margin-left10">
            <template #icon><ReloadOutlined /></template>
            重置
          </a-button>
        </a-form-item>
      </a-row>
    </a-form>
    <div class="table-btn-block">
      <div class="table-operate-block"><a-button :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button></div>
    </div>
    <RecordTable
      :custom-row="list.customRow"
      :query="params"
      @query-change="onSearch"
      :row-selection="{
        selectedRowKeys: selectedRowKeyList,
        onChange: onSelectChange,
        getCheckboxProps: getCheckboxProps,
        preserveSelectedRowKeys: true,
      }"
      :loading="tableLoading"
      size="small"
      :columns="columns"
      :data-source="tableData"
      :pagination="false"
      bordered
      :row-key="idRowKey"
      :scroll="{ y: 300 }"
    >
      <template #bodyCell="{ text, column }">
        <template v-if="column.dataIndex === 'disabledFlag'">
          <a-tag v-if="typeof text === 'boolean'" :color="text ? 'error' : 'processing'">{{ text ? '禁用' : '启用' }}</a-tag>
          <span v-else>-</span>
        </template>
        <template v-else-if="column.dataIndex === 'realName' || column.dataIndex === 'phone' || column.dataIndex === 'departmentName'">
          <span>{{ text || '-' }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'gender'">
          <span>{{ getGenderDesc(text) }}</span>
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="用户详情"
      ><template #value="{ column, value }">
        <span v-if="column.dataIndex === 'disabledFlag'">{{ typeof value === 'boolean' ? (value ? '禁用' : '启用') : '—' }}</span>
        <span v-else-if="column.dataIndex === 'gender'">{{ getGenderDesc(typeof value === 'number' ? value : undefined) }}</span>
        <span v-else-if="column.dataIndex === 'roleNameList'">{{ Array.isArray(value) ? value.join('，') : '—' }}</span>
        <span v-else>{{ typeof value === 'boolean' ? (value ? '是' : '否') : value ?? '—' }}</span>
      </template></RecordPreview
    >
    <div class="query-table-page">
      <span class="record-count" data-change-field="selectedRowKeyList">跨页已选 {{ selectedRowKeyList.length }} 条</span>
      <a-pagination
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        :default-page-size="params.pageSize"
        v-model:current="params.pageNum"
        v-model:page-size="params.pageSize"
        :total="total"
        @change="queryUser"
        :show-total="(totalCount: number) => `共${totalCount}条`"
      />
    </div>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { message } from 'ant-design-vue';
  import { computed, reactive, ref, watch } from 'vue';
  import { userApi } from '/@/api/system/user-api';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { GENDER_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { idRowKey, toIdList, type Id } from '/@/types/id';

  interface UserTableRow {
    id: Id;
    nickname?: string;
    realName?: string;
    phone?: string;
    gender?: number;
    username?: string;
    departmentName?: string;
    disabledFlag?: boolean;
  }

  interface SelectTableColumn {
    title: string;
    dataIndex: string;
    width?: number;
    ellipsis?: boolean;
    fieldCode?: string;
  }

  const SYSTEM_USER_RESOURCE = 'systemUser';
  const BASE_COLUMNS: SelectTableColumn[] = [
    { title: '姓名', dataIndex: 'realName', fieldCode: 'realName' },
    { title: '手机号', dataIndex: 'phone', fieldCode: 'phone' },
    { title: '性别', dataIndex: 'gender', width: 70, fieldCode: 'gender' },
    { title: '登录账号', dataIndex: 'username', fieldCode: 'username' },
    { title: '所属部门', dataIndex: 'departmentName', ellipsis: true, fieldCode: 'departmentId' },
    { title: '状态', dataIndex: 'disabledFlag', width: 80, fieldCode: 'disabledFlag' },
  ];

  const props = withDefaults(
    defineProps<{ enabledOnly?: boolean; replaceSelection?: boolean; commitSelection?: (ids: Id[]) => Promise<boolean | undefined> }>(),
    {
      enabledOnly: false,
      replaceSelection: false,
    }
  );

  const userStore = useUserStore();
  const selectedNames = new Map<string, string>();
  const emits = defineEmits(['selectData']);

  function canViewField(fieldCode: string): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canViewField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function hasAnyDisplayNamePermission(): boolean {
    return canViewField('realName') || canViewField('nickname') || canViewField('username') || canViewField('phone');
  }

  const columns = computed(() => {
    const visibleColumns = BASE_COLUMNS.filter((column) => !column.fieldCode || canViewField(column.fieldCode)).map(
      ({ fieldCode: _fieldCode, ...column }) => ({ ...column })
    );
    return visibleColumns.length > 0 ? visibleColumns : [{ title: '员工', dataIndex: 'hiddenPerson', customRender: () => '—' }];
  });

  const visible = ref(false);
  const panel = ref<{ requestClose(): Promise<boolean> }>();
  const saving = ref(false);
  async function requestClose() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  defineExpose({ showModal, closeModal, visible, requestClose });
  let querySeq = 0;

  async function showModal(selectUserId: string[] = [], names: string[] = []) {
    if (visible.value && !(await requestClose())) return;
    selectedNames.clear();
    const allowProvidedNames = hasAnyDisplayNamePermission();
    const selectedIds = toIdList(selectUserId || []);
    selectedIds.forEach((id, index) => {
      const provided = allowProvidedNames ? names[index] : undefined;
      selectedNames.set(id, provided && provided !== id ? provided : '—');
    });
    originalRowKeyList.value = selectedIds;
    selectedRowKeyList.value = selectedIds;
    visible.value = true;
    onSearch();
  }

  function closeModal() {
    querySeq += 1;
    tableLoading.value = false;
    Object.assign(params, { headerFilters: undefined, headerSort: undefined }, createDefaultParams());
    selectedRowKeyList.value = [];
    selectedNames.clear();
    tableData.value = [];
    list.closePreview();
    visible.value = false;
  }

  const tableLoading = ref(false);
  const total = ref(0);
  function createDefaultParams() {
    return {
      headerFilters: undefined,
      headerSort: undefined,
      departmentId: undefined as Id | undefined,
      disabledFlag: undefined as boolean | undefined,
      idList: undefined as Id[] | undefined,
      keyword: undefined as string | undefined,
      searchCount: undefined as boolean | undefined,
      pageNum: 1,
      pageSize: PAGE_SIZE,
      sortItemList: undefined as unknown,
    };
  }
  const params = reactive(createDefaultParams());

  function reset() {
    Object.assign(params, { headerFilters: undefined, headerSort: undefined });
    const pageSize = params.pageSize;
    Object.assign(params, createDefaultParams(), { pageSize });
    void queryUser();
  }

  function onSearch() {
    params.pageNum = 1;
    void queryUser();
  }

  const tableData = ref<UserTableRow[]>([]);
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });

  async function queryUser() {
    const seq = ++querySeq;
    const snapshot = captureSession(userStore.getToken);
    tableLoading.value = true;
    try {
      const queryPayload = {
        ...params,
        ...(props.enabledOnly ? { disabledFlag: false } : {}),
      };
      const res = await userApi.queryPage(queryPayload);
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      const list: UserTableRow[] = res.data?.list || [];
      tableData.value = list;
      total.value = res.data?.total || 0;
      const selectedSet = new Set(selectedRowKeyList.value);
      list.forEach((row) => {
        if (selectedSet.has(row.id)) {
          selectedNames.set(row.id, formatDisplayName(row));
        }
      });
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

  const originalRowKeyList = ref<string[]>([]);
  const selectedRowKeyList = ref<string[]>([]);
  const hasSelected = computed(() => {
    const original = new Set(originalRowKeyList.value);
    return selectedRowKeyList.value.length !== original.size || selectedRowKeyList.value.some((id) => !original.has(id));
  });

  watch(
    () => `${userStore.getToken}|${columns.value.map((col) => col.dataIndex).join(',')}`,
    () => {
      selectedNames.clear();
      list.closePreview();
      Object.assign(params, { headerFilters: undefined, headerSort: undefined });
      selectedRowKeyList.value = [];
      originalRowKeyList.value = [];
    }
  );

  function formatDisplayName(row: UserTableRow): string {
    if (canViewField('realName') && row.realName) return row.realName;
    if (canViewField('nickname') && row.nickname) return row.nickname;
    if (canViewField('username') && row.username) return row.username;
    if (canViewField('phone') && row.phone) return row.phone;
    return '—';
  }

  function onSelectChange(selectedRowKeys: (string | number)[], selectedRows: UserTableRow[]) {
    if (saving.value) return;
    const keys = toIdList(selectedRowKeys);
    const nextIds = props.replaceSelection ? keys : [...new Set([...originalRowKeyList.value, ...keys])];
    selectedRows.filter(Boolean).forEach((row) => selectedNames.set(row.id, formatDisplayName(row)));
    nextIds.forEach((id) => {
      if (!selectedNames.has(id)) {
        const matched = tableData.value.find((row) => row.id === id);
        selectedNames.set(id, matched ? formatDisplayName(matched) : '—');
      }
    });
    selectedRowKeyList.value = nextIds;
  }

  async function onSelectUser() {
    if (saving.value || tableLoading.value) return;
    if (!props.replaceSelection && !hasSelected.value) {
      message.warning('请选择角色人员');
      return;
    }
    const ids = props.replaceSelection
      ? [...selectedRowKeyList.value]
      : selectedRowKeyList.value.filter((id) => !originalRowKeyList.value.includes(id));
    if (props.commitSelection) {
      saving.value = true;
      try {
        if (!(await props.commitSelection(ids))) return;
      } finally {
        saving.value = false;
      }
    } else if (props.replaceSelection) {
      emits(
        'selectData',
        ids,
        ids.map((id) => (hasAnyDisplayNamePermission() ? selectedNames.get(id) || '—' : '—'))
      );
    } else {
      emits('selectData', ids);
    }
    closeModal();
  }

  function getCheckboxProps(record: UserTableRow) {
    return {
      disabled: saving.value || (!props.replaceSelection && originalRowKeyList.value.includes(record.id)),
    };
  }

  function getGenderDesc(value?: number) {
    const entry = Object.values(GENDER_ENUM).find((item) => item.value === value);
    return entry?.desc || '-';
  }
</script>
