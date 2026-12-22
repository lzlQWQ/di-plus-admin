<!--  * 菜单列表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div>
    <a-form v-if="canQueryMenu" class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input style="width: 300px" v-model:value="queryForm.keywords" placeholder="菜单名称/路由地址/组件路径/权限字符串" />
        </a-form-item>
        <a-form-item label="类型" class="query-form-item">
          <EnumSelect width="120px" v-model:value="queryForm.menuType" placeholder="请选择类型" enum-name="MENU_TYPE_ENUM" />
        </a-form-item>
        <a-form-item label="禁用" class="query-form-item">
          <EnumSelect width="120px" enum-name="FLAG_NUMBER_ENUM" v-model:value="queryForm.disabledFlag" />
        </a-form-item>
        <a-form-item class="query-form-item margin-left10">
          <a-button-group>
            <a-button type="primary" @click="query">
              <template #icon> <SearchOutlined /> </template> 查询
            </a-button>
            <a-button @click="resetQuery">
              <template #icon> <ReloadOutlined /> </template> 重置
            </a-button>
          </a-button-group>
          <a-button class="margin-left20" @click="moreQueryConditionFlag = !moreQueryConditionFlag">
            <template #icon> <MoreOutlined /> </template> {{ moreQueryConditionFlag ? '收起' : '展开' }}
          </a-button>
        </a-form-item>
      </a-row>
      <a-row class="query-form-row" v-show="moreQueryConditionFlag">
        <a-form-item label="外链" class="query-form-item">
          <EnumSelect width="120px" enum-name="FLAG_NUMBER_ENUM" v-model:value="queryForm.frameFlag" />
        </a-form-item>
        <a-form-item label="缓存" class="query-form-item">
          <EnumSelect width="120px" enum-name="FLAG_NUMBER_ENUM" v-model:value="queryForm.cacheFlag" />
        </a-form-item>
        <a-form-item label="显示" class="query-form-item">
          <EnumSelect width="120px" enum-name="FLAG_NUMBER_ENUM" v-model:value="queryForm.visibleFlag" />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false" :hoverable="true">
      <a-row class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-privilege="'system:menu:add'" type="primary" @click="showDrawer()">
            <template #icon> <PlusOutlined /> </template> 添加菜单
          </a-button>
          <a-button :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
          <a-button
            v-privilege="'system:menu:add'"
            :disabled="!list.single || list.single.menuType === MENU_TYPE_ENUM.POINTS.value || tableLoading"
            @click="list.single && showAddSub(list.single)"
            >添加下级</a-button
          >
          <a-button v-privilege="'system:menu:update'" :disabled="!canModify" @click="list.single && showDrawer(list.single)">编辑</a-button>
          <a-button v-privilege="'system:menu:update'" :disabled="!canModify" @click="list.single && confirmStatus(list.single)">
            {{ list.single?.disabledFlag ? '启用' : '禁用' }}
          </a-button>
          <a-button v-privilege="'system:menu:batchDelete'" danger :disabled="!canModify" @click="list.single && confirmBatchDelete([list.single])"
            >删除</a-button
          >
          <a-button
            v-privilege="'system:menu:batchDelete'"
            type="primary"
            danger
            :loading="batchDeleting"
            :disabled="!list.selected.length || batchDeleting || tableLoading"
            @click="confirmBatchDelete(list.selected)"
          >
            <template #icon> <DeleteOutlined /> </template> 批量删除
          </a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator v-if="canQueryMenu" v-model="columns" :tableId="TABLE_ID_CONST.SYSTEM.MENU" :refresh="query" />
        </div>
      </a-row>
      <RecordTable
        ref="tableRef"
        :local-value="menuValue"
        v-bind="list.table"
        @rows-change="displayRows = $event"
        size="small"
        :scroll="{ x: 1600, y: 800 }"
        :defaultExpandAllRows="true"
        :dataSource="tableData"
        bordered
        :columns="columns"
        :loading="tableLoading"
        :rowKey="$idRowKey"
        :pagination="false"
      >
        <template #bodyCell="{ text, record, column }">
          <template v-if="column.dataIndex === 'menuType'">
            <a-tag :color="menuTypeColorArray[text]">{{ $enumPlugin.getDescByValue('MENU_TYPE_ENUM', text) }}</a-tag>
          </template>
          <template v-if="column.dataIndex === 'component'">
            <span>{{ record.frameFlag ? record.frameUrl : record.component }}</span>
          </template>
          <template v-if="column.dataIndex === 'frameFlag'">
            <span>{{ $enumPlugin.getDescByValue('FLAG_NUMBER_ENUM', text) }}</span>
          </template>
          <template v-if="column.dataIndex === 'permsType'">
            <span>{{ $enumPlugin.getDescByValue('MENU_PERMS_TYPE_ENUM', text) }}</span>
          </template>
          <template v-if="column.dataIndex === 'cacheFlag'">
            <span>{{ $enumPlugin.getDescByValue('FLAG_NUMBER_ENUM', text) }}</span>
          </template>
          <template v-if="column.dataIndex === 'visibleFlag'">
            <span>{{ $enumPlugin.getDescByValue('FLAG_NUMBER_ENUM', text) }}</span>
          </template>
          <template v-if="column.dataIndex === 'disabledFlag'">
            <a-tag :color="record.disabledFlag ? 'error' : 'processing'">{{ record.disabledFlag ? '禁用' : '启用' }}</a-tag>
          </template>
          <template v-if="column.dataIndex === 'icon'"> <component :is="$antIcons[text]" /> </template>
          <template v-if="column.dataIndex === 'remark'">
            <TextEllipsis :key="record.remark" :text="record.remark || '-'" />
          </template>
        </template>
      </RecordTable>
      <RecordPreview :list="list" :columns="columns" title="菜单详情"
        ><template #value="{ column }">
          <span v-if="list.current && column.dataIndex">{{ menuValue(list.current, column.dataIndex) ?? '—' }}</span>
        </template></RecordPreview
      >
      <div class="query-table-page">
        <span class="record-count">共 {{ total }} 条，已选 {{ list.selected.length }} 条</span>
      </div>
    </a-card>
    <MenuOperateModal ref="menuOperateModal" @reloadList="query" />
  </div>
</template>
<script setup lang="ts">
  import { shallowRef } from 'vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { ExclamationCircleOutlined } from '@ant-design/icons-vue';
  import { message, Modal } from 'ant-design-vue';
  import { computed, createVNode, onMounted, reactive, ref } from 'vue';
  import MenuOperateModal from './components/menu-operate-modal.vue';
  import { buildMenuTableTree, filterMenuByQueryForm } from './menu-data-handler';
  import { columns } from './menu-list-table-columns';
  import { menuApi } from '/@/api/system/menu-api';
  import TextEllipsis from '/@/components/framework/text-ellipsis/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete, type SessionSnapshot } from '/@/lib/session-response';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const'; // ------------------------ 表格渲染 ------------------------
  import type { Id } from '/@/types/id';
  import { ENABLE_STATUS_ENUM } from '/@/constants/common-const';

  function menuValue(row: MenuRow, field: string) {
    if (field === 'component' && row.frameFlag) return row.frameUrl;
    if (field === 'menuType') return Object.values(MENU_TYPE_ENUM).find((item) => item.value === row.menuType)?.desc;
    if (field === 'disabledFlag') return row.disabledFlag ? '禁用' : '启用';
    return row[field];
  }

  const userStore = useUserStore();
  const canQueryMenu = computed(
    () =>
      userStore.hasPermission('system:menu:query') ||
      userStore.hasPermission('system:menu:add') ||
      userStore.hasPermission('system:menu:update') ||
      userStore.hasPermission('system:menu:batchDelete')
  );
  const statusSavingIds = reactive(new Set<Id>());
  const batchDeleting = ref(false);

  function confirmStatus(row: MenuRow) {
    if (!userStore.hasPermission('system:menu:update') || statusSavingIds.has(row.id)) return;
    const action = !row.disabledFlag ? '禁用' : '启用';
    Modal.confirm({
      title: action + '菜单',
      content: '确定' + action + '「' + row.menuName + '」吗？',
      okText: action,
      cancelText: '取消',
      onOk: () => changeStatus(row, action === '禁用' ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value),
      onCancel() {},
    });
  }
  async function changeStatus(record: { id: Id; disabledFlag: boolean }, status: number) {
    if (!userStore.hasPermission('system:menu:update') || statusSavingIds.has(record.id)) return;
    const snapshot = captureSession(userStore.getToken);
    statusSavingIds.add(record.id);
    try {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      await menuApi.updateStatus(record.id, status);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      record.disabledFlag = status === ENABLE_STATUS_ENUM.DISABLED.value;
      message.success(record.disabledFlag ? '禁用成功' : '启用成功');
      await query();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '菜单状态已更新，但部分账号权限缓存刷新未完成',
          mode: 'saved',
        });
        await query();
      } else if (failure.code === 30038) {
        await query();
      } else if (failure.code === 30004 || !failure.code) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        errorReporter.captureError(error);
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      statusSavingIds.delete(record.id);
    }
  }

  const menuTypeColorArray = ['red', 'blue', 'orange', 'green']; // ------------------------ 查询表单 ------------------------
  const queryFormState = {
    keywords: '',
    menuType: undefined,
    frameFlag: undefined,
    cacheFlag: undefined,
    visibleFlag: undefined,
    disabledFlag: undefined,
  };
  const queryForm = reactive({ ...queryFormState }); //展开更多查询参数
  const moreQueryConditionFlag = ref(true); // ------------------------ table表格数据和查询方法 ------------------------
  const tableLoading = ref(false);
  interface MenuRow {
    id: Id;
    disabledFlag: boolean;
    menuName: string;
    menuType: number;
    frameFlag?: boolean;
    frameUrl?: string;
    children?: MenuRow[];
    [key: string]: unknown;
  }
  const tableData = ref<MenuRow[]>([]);
  const tableRef = ref<{ reset: () => void }>();
  const total = computed(() => {
    function count(rows: typeof tableData.value): number {
      return rows.reduce((sum, row) => sum + 1 + count(row.children || []), 0);
    }
    return count(displayRows.value);
  });
  const displayRows = shallowRef<typeof tableData.value>([]);
  const list = useRecordList(() => displayRows.value, { disabled: () => tableLoading.value });
  function resetQuery() {
    tableRef.value?.reset();
    if (!canQueryMenu.value) return;
    Object.assign(queryForm, queryFormState);
    query();
  }
  onMounted(query);
  let requestSeq = 0;
  async function query() {
    const seq = ++requestSeq;
    if (!canQueryMenu.value) {
      tableData.value = [];
      return;
    }
    try {
      tableLoading.value = true;
      let responseModel = await menuApi.queryList();
      if (seq !== requestSeq) return; // 过滤搜索条件
      const filtedMenuList = filterMenuByQueryForm(responseModel.data, queryForm); // 递归构造树形结构，并付给 TableTree组件
      tableData.value = buildMenuTableTree(filtedMenuList);
    } catch (e) {
      if (seq !== requestSeq) return;
      tableData.value = [];
      errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  } // -------------- 多选操作 --------------
  const canModify = computed(() => !!list.single && !tableLoading.value && !statusSavingIds.has(list.single.id) && !batchDeleting.value);
  function confirmBatchDelete(menuArray: MenuRow[]) {
    if (batchDeleting.value || !menuArray.length) return;
    const menuNameArray = menuArray.map((e) => e.menuName);
    const idList = menuArray.map((e) => e.id);
    const confirmSnapshot = captureSession(userStore.getToken);
    Modal.confirm({
      title: '确定要删除如下菜单吗?',
      icon: createVNode(ExclamationCircleOutlined),
      content: menuNameArray.join('、'),
      okText: '删除',
      okType: 'danger',
      onOk() {
        return requestBatchDelete(idList, confirmSnapshot);
      },
      cancelText: '取消',
      onCancel() {},
    });
  }

  async function requestBatchDelete(idList: Id[], snapshot: SessionSnapshot = captureSession(userStore.getToken)) {
    if (!userStore.hasPermission('system:menu:batchDelete') || batchDeleting.value || !idList.length) return;
    if (!isCurrentSession(snapshot, userStore.getToken)) return;
    batchDeleting.value = true;
    Loading.show();
    try {
      await menuApi.batchDelete(idList);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      message.success('删除成功!');
      list.clear();
      await query();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '菜单已删除，但部分账号权限缓存刷新未完成',
          mode: 'saved',
        });
        list.clear();
        await query();
      } else if (failure.code === 30038) {
        list.clear();
        await query();
      } else if (failure.code === 30004 || !failure.code) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        errorReporter.captureError(error);
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      batchDeleting.value = false;
      Loading.hide();
    }
  } // -------------- 添加、修改 右侧抽屉 --------------
  const menuOperateModal = ref();
  function showDrawer(rowData?: MenuRow) {
    if (!userStore.hasPermission(rowData ? 'system:menu:update' : 'system:menu:add')) return;
    if (!rowData) {
      menuOperateModal.value.showDrawer();
      return;
    }
    const { children: _children, ...formData } = rowData;
    menuOperateModal.value.showDrawer(formData);
  }
  function showAddSub(rowData: MenuRow) {
    if (rowData.menuType === MENU_TYPE_ENUM.POINTS.value || !userStore.hasPermission('system:menu:add')) return;
    const subData = {
      parentId: rowData.id,
      menuType: rowData.menuType === MENU_TYPE_ENUM.CATALOG.value ? MENU_TYPE_ENUM.MENU.value : MENU_TYPE_ENUM.POINTS.value,
      contextMenuId: rowData.menuType === MENU_TYPE_ENUM.MENU.value ? rowData.id : undefined,
    };
    menuOperateModal.value.showDrawer(subData);
  }
</script>
