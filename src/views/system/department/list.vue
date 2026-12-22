<!--
  * 部门管理列表
  *
  * @author lzl
  * @date 2026-12-18
-->
<template>
  <a-form v-if="userStore.hasPermission('system:department:query')" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="部门名称" class="query-form-item">
        <a-input style="width: 220px" v-model:value.trim="queryForm.keywords" placeholder="请输入部门名称" @press-enter="queryData" />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-button type="primary" @click="queryData">
          <template #icon> <SearchOutlined /> </template> 查询
        </a-button>
        <a-button @click="resetQuery" class="margin-left10">
          <template #icon> <ReloadOutlined /> </template> 重置
        </a-button>
      </a-form-item>
    </a-row>
  </a-form>

  <a-card size="small" :bordered="false" :hoverable="true">
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-if="userStore.hasPermission('system:department:add')" v-privilege="'system:department:add'" @click="showForm()" type="primary">
          <template #icon> <PlusOutlined /> </template> 新建
        </a-button>
        <a-button :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
        <a-button
          v-if="userStore.hasPermission('system:department:add')"
          v-privilege="'system:department:add'"
          :disabled="!list.single || tableLoading"
          @click="list.single && showAddChild(list.single)"
          >新增子部门</a-button
        >
        <a-button
          v-if="userStore.hasPermission('system:department:update')"
          v-privilege="'system:department:update'"
          :disabled="!list.single || tableLoading"
          @click="list.single && showForm(list.single)"
          >编辑</a-button
        >
        <a-button
          v-if="userStore.hasPermission('system:department:delete')"
          v-privilege="'system:department:delete'"
          danger
          :disabled="!list.single || tableLoading || deleting"
          @click="list.single && onDelete(list.single)"
          >删除</a-button
        >
        <a-button @click="toggleExpandAll">
          {{ expandedRowKeys.length > 0 ? '全部折叠' : '全部展开' }}
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="userStore.hasPermission('system:department:query') && userStore.permissionsReady"
          :key="tableOperatorKey"
          :model-value="columns"
          :table-id="TABLE_ID_CONST.SYSTEM.DEPARTMENT"
          :refresh="queryData"
          @update:model-value="handleColumnsChange"
        />
      </div>
    </a-row>

    <RecordTable
      ref="tableRef"
      v-bind="list.table"
      @rows-change="displayRows = $event"
      size="small"
      :data-source="tableData"
      :columns="columns"
      row-key="id"
      bordered
      :loading="tableLoading"
      :pagination="false"
      v-model:expanded-row-keys="expandedRowKeys"
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'managerName'">
          <span>{{ record.managerName || '-' }}</span>
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="部门详情" />
    <div class="query-table-page">
      <span class="record-count">共 {{ total }} 条，已选 {{ list.selected.length }} 条</span>
    </div>

    <DepartmentForm ref="formRef" @reload-list="queryData" />
  </a-card>
</template>

<script setup lang="ts">
  import { shallowRef } from 'vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, onMounted, reactive, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { departmentApi, type DepartmentQuery, type DepartmentVO } from '/@/api/system/department-api';
  import { Loading } from '/@/components/framework/loading';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import DepartmentForm from '/@/views/system/department/form.vue';

  interface DepartmentColumn {
    title: string;
    dataIndex: string;
    width?: number;
    ellipsis?: boolean;
    fixed?: 'right';
    requiresManagerName?: boolean;
  }

  const BASE_COLUMNS: DepartmentColumn[] = [
    { title: '部门名称', dataIndex: 'departmentName', ellipsis: true },
    { title: '负责人', dataIndex: 'managerName', width: 140, ellipsis: true, requiresManagerName: true },
    { title: '排序', dataIndex: 'sort', width: 90 },
    { title: '备注', dataIndex: 'remark', ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime', width: 170, ellipsis: true },
  ];

  const userStore = useUserStore();
  const formRef = ref<InstanceType<typeof DepartmentForm>>();

  function canViewManagerName(): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canViewField('systemUser', 'realName');
  }

  function buildVisibleBaseColumns(): DepartmentColumn[] {
    return BASE_COLUMNS.filter((column) => {
      if (column.requiresManagerName) return canViewManagerName();
      return true;
    }).map(({ requiresManagerName: _requiresManagerName, ...column }) => ({ ...column }));
  }

  const allowedColumnKeys = computed(() => new Set(buildVisibleBaseColumns().map((column) => column.dataIndex)));
  const visibleColumnSignature = computed(
    () => `${userStore.getToken}|${userStore.permissionsReady ? '1' : '0'}|${[...allowedColumnKeys.value].join(',')}`
  );
  const columns = ref<DepartmentColumn[]>(buildVisibleBaseColumns());
  const tableOperatorKey = ref(0);

  watch(visibleColumnSignature, () => {
    columns.value = buildVisibleBaseColumns();
    tableOperatorKey.value += 1;
    list.clear();
    list.closePreview();
    formRef.value?.onClose?.();
  });

  function handleColumnsChange(nextColumns: DepartmentColumn[]) {
    columns.value = (nextColumns || []).filter((column) => allowedColumnKeys.value.has(column.dataIndex));
  }

  const queryFormState: DepartmentQuery = {
    keywords: undefined,
  };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);
  const tableData = ref<DepartmentVO[]>([]);
  const tableRef = ref<{ reset: () => void }>();
  const total = computed(() => {
    function count(rows: typeof tableData.value): number {
      return rows.reduce((sum, row) => sum + 1 + count(row.children || []), 0);
    }
    return count(displayRows.value);
  });
  const displayRows = shallowRef<typeof tableData.value>([]);
  const list = useRecordList(() => displayRows.value, { disabled: () => tableLoading.value });
  const expandedRowKeys = ref<Id[]>([]);
  const deleting = ref(false);
  let querySeq = 0;

  function collectAllIds(nodes: DepartmentVO[]): Id[] {
    const ids: Id[] = [];
    for (const node of nodes) {
      if (node.children && node.children.length > 0) {
        ids.push(node.id, ...collectAllIds(node.children));
      }
    }
    return ids;
  }

  function resetQuery() {
    tableRef.value?.reset();
    Object.assign(queryForm, queryFormState);
    void queryData();
  }

  async function queryData() {
    if (!userStore.hasPermission('system:department:query')) return;
    const seq = ++querySeq;
    const snapshot = captureSession(userStore.getToken);
    tableLoading.value = true;
    try {
      const res = await departmentApi.queryTree(queryForm.keywords ? { keywords: queryForm.keywords } : undefined);
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      tableData.value = res.data || [];
      expandedRowKeys.value = collectAllIds(tableData.value);
    } catch (e) {
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      errorReporter.captureError(e);
    } finally {
      if (seq === querySeq) {
        tableLoading.value = false;
      }
    }
  }

  function toggleExpandAll() {
    if (expandedRowKeys.value.length > 0) {
      expandedRowKeys.value = [];
    } else {
      expandedRowKeys.value = collectAllIds(tableData.value);
    }
  }

  onMounted(() => {
    void queryData();
  });

  function showForm(data?: DepartmentVO) {
    if (!userStore.hasPermission(data?.id ? 'system:department:update' : 'system:department:add')) return;
    formRef.value?.show(data);
  }

  function showAddChild(parent: DepartmentVO) {
    if (!userStore.hasPermission('system:department:add')) return;
    formRef.value?.show(undefined, parent.id);
  }

  function onDelete(data: DepartmentVO) {
    if (!userStore.hasPermission('system:department:delete') || deleting.value) return;
    const snapshot = captureSession(userStore.getToken);
    Modal.confirm({
      title: '提示',
      content: `确定删除部门“${data.departmentName}”吗？`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk() {
        return requestDelete(data, snapshot);
      },
    });
  }

  async function requestDelete(data: DepartmentVO, snapshot = captureSession(userStore.getToken)) {
    if (deleting.value || !isCurrentSession(snapshot, userStore.getToken) || !userStore.hasPermission('system:department:delete')) return;
    deleting.value = true;
    Loading.show();
    try {
      await departmentApi.delete(data.id);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      message.success('删除成功');
      void queryData();
    } catch (e) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(e);
      if (failure.code === 30004 || failure.code === undefined) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        void queryData();
      }
      errorReporter.captureError(e);
    } finally {
      deleting.value = false;
      Loading.hide();
    }
  }
</script>
