<!--
  * 员工表格弹窗选择框
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-modal v-model:open="visible" :width="960" title="选择人员" @cancel="closeModal" @ok="onSelectUser">
    <a-form class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input style="width: 180px" v-model:value="params.keyword" placeholder="姓名/手机号/登录账号" allow-clear @press-enter="onSearch" />
        </a-form-item>
        <a-form-item label="所属部门" class="query-form-item">
          <DepartmentTreeSelect v-model:value="params.departmentId" placeholder="全部部门" width="200px" />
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
    <a-table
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
          <a-tag :color="text ? 'error' : 'processing'">{{ text ? '禁用' : '启用' }}</a-tag>
        </template>
        <template v-else-if="column.dataIndex === 'realName' || column.dataIndex === 'phone' || column.dataIndex === 'departmentName'">
          <span>{{ text || '-' }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'gender'">
          <span>{{ getGenderDesc(text) }}</span>
        </template>
      </template>
    </a-table>
    <div class="query-table-page">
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
  </a-modal>
</template>
<script setup lang="ts">
  import { message } from 'ant-design-vue';
  import { computed, reactive, ref } from 'vue';
  import { userApi } from '/@/api/system/user-api';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { GENDER_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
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

  const props = withDefaults(defineProps<{ enabledOnly?: boolean; replaceSelection?: boolean }>(), {
    enabledOnly: false,
    replaceSelection: false,
  });

  const selectedNames = new Map<string, string>();
  const emits = defineEmits(['selectData']);
  defineExpose({ showModal });

  const visible = ref(false);
  async function showModal(selectUserId: string[] = [], names: string[] = []) {
    selectedNames.clear();
    (selectUserId || []).forEach((id, index) => selectedNames.set(id, names[index] || id));
    const selectedIds = toIdList(selectUserId || []);
    originalRowKeyList.value = selectedIds;
    selectedRowKeyList.value = selectedIds;
    visible.value = true;
    onSearch();
  }

  function closeModal() {
    Object.assign(params, createDefaultParams());
    selectedRowKeyList.value = [];
    visible.value = false;
  }

  const tableLoading = ref(false);
  const total = ref(0);
  function createDefaultParams() {
    return {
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
    Object.assign(params, createDefaultParams());
    void queryUser();
  }

  function onSearch() {
    params.pageNum = 1;
    void queryUser();
  }

  async function queryUser() {
    tableLoading.value = true;
    try {
      const queryPayload = {
        ...params,
        ...(props.enabledOnly ? { disabledFlag: false } : {}),
      };
      const res = await userApi.queryPage(queryPayload);
      tableData.value = res.data.list || [];
      total.value = res.data.total || 0;
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      tableLoading.value = false;
    }
  }

  const originalRowKeyList = ref<string[]>([]);
  const selectedRowKeyList = ref<string[]>([]);
  const hasSelected = computed(() => selectedRowKeyList.value.length !== originalRowKeyList.value.length);

  function formatDisplayName(row: UserTableRow): string {
    return row.realName || row.nickname || row.phone || row.id;
  }

  function onSelectChange(selectedRowKeys: (string | number)[], selectedRows: UserTableRow[]) {
    selectedRows.filter(Boolean).forEach((row) => selectedNames.set(row.id, formatDisplayName(row)));
    selectedRowKeyList.value = toIdList(selectedRowKeys);
  }

  function onSelectUser() {
    if (props.replaceSelection) {
      emits(
        'selectData',
        selectedRowKeyList.value,
        selectedRowKeyList.value.map((id) => selectedNames.get(id) || id)
      );
      closeModal();
      return;
    }
    if (!hasSelected.value) {
      message.warning('请选择角色人员');
      return;
    }
    const newUserIdList = selectedRowKeyList.value.filter((id) => !originalRowKeyList.value.includes(id));
    emits('selectData', newUserIdList);
    closeModal();
  }

  function getCheckboxProps(record: UserTableRow) {
    return {
      disabled: !props.replaceSelection && originalRowKeyList.value.includes(record.id),
    };
  }

  function getGenderDesc(value?: number) {
    const entry = Object.values(GENDER_ENUM).find((item) => item.value === value);
    return entry?.desc || '-';
  }

  const tableData = ref<UserTableRow[]>([]);
  const columns = [
    { title: '姓名', dataIndex: 'realName' },
    { title: '手机号', dataIndex: 'phone' },
    { title: '性别', dataIndex: 'gender', width: 70 },
    { title: '登录账号', dataIndex: 'username' },
    { title: '所属部门', dataIndex: 'departmentName', ellipsis: true },
    { title: '状态', dataIndex: 'disabledFlag', width: 80 },
  ];
</script>
