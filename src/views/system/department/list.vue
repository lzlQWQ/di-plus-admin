<!--
  * 部门管理列表
  *
  * @author lzl
  * @date 2026-12-18
-->
<template>
  <a-form v-if="useUserStore().hasPermission('system:department:query')" class="query-form">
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
        <a-button v-privilege="'system:department:add'" @click="showForm()" type="primary">
          <template #icon> <PlusOutlined /> </template> 新建
        </a-button>
        <a-button @click="toggleExpandAll">
          {{ expandedRowKeys.length > 0 ? '全部折叠' : '全部展开' }}
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-model="columns"
          :table-id="TABLE_ID_CONST.SYSTEM.DEPARTMENT"
          :refresh="queryData"
          v-if="useUserStore().hasPermission('system:department:query')"
        />
      </div>
    </a-row>

    <a-table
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
        <template v-else-if="column.dataIndex === 'action'">
          <div class="table-operate">
            <a-button v-privilege="'system:department:add'" @click="showAddChild(record)" type="link">新增子部门</a-button>
            <a-button v-privilege="'system:department:update'" @click="showForm(record)" type="link">编辑</a-button>
            <a-button v-privilege="'system:department:delete'" @click="onDelete(record)" danger type="link">删除</a-button>
          </div>
        </template>
      </template>
    </a-table>

    <DepartmentForm ref="formRef" @reload-list="queryData" />
  </a-card>
</template>

<script setup lang="ts">
  import { onMounted, reactive, ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { departmentApi, type DepartmentQuery, type DepartmentVO } from '/@/api/system/department-api';
  import { Loading } from '/@/components/framework/loading';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import DepartmentForm from '/@/views/system/department/form.vue';

  const columns = ref([
    { title: '部门名称', dataIndex: 'departmentName', ellipsis: true },
    { title: '负责人', dataIndex: 'managerName', width: 140, ellipsis: true },
    { title: '排序', dataIndex: 'sort', width: 90 },
    { title: '备注', dataIndex: 'remark', ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime', width: 170, ellipsis: true },
    { title: '操作', dataIndex: 'action', fixed: 'right', width: 220 },
  ]);

  const queryFormState: DepartmentQuery = {
    keywords: undefined,
  };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);
  const tableData = ref<DepartmentVO[]>([]);
  const expandedRowKeys = ref<Id[]>([]);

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
    Object.assign(queryForm, queryFormState);
    void queryData();
  }

  async function queryData() {
    if (!useUserStore().hasPermission('system:department:query')) return;
    tableLoading.value = true;
    try {
      const res = await departmentApi.queryTree(queryForm.keywords ? { keywords: queryForm.keywords } : undefined);
      tableData.value = res.data || [];
      expandedRowKeys.value = collectAllIds(tableData.value);
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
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

  const formRef = ref();
  function showForm(data?: DepartmentVO) {
    if (!useUserStore().hasPermission(data?.id ? 'system:department:update' : 'system:department:add')) return;
    formRef.value.show(data);
  }

  function showAddChild(parent: DepartmentVO) {
    if (!useUserStore().hasPermission('system:department:add')) return;
    formRef.value.show(undefined, parent.id);
  }

  function onDelete(data: DepartmentVO) {
    if (!useUserStore().hasPermission('system:department:delete')) return;
    Modal.confirm({
      title: '提示',
      content: `确定删除部门“${data.departmentName}”吗？`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk() {
        return requestDelete(data);
      },
    });
  }

  async function requestDelete(data: DepartmentVO) {
    if (!useUserStore().hasPermission('system:department:delete')) return;
    Loading.show();
    try {
      await departmentApi.delete(data.id);
      message.success('删除成功');
      void queryData();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
</script>
