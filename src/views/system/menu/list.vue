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
          <a-button v-privilege="'system:menu:add'" type="primary" @click="showDrawer">
            <template #icon> <PlusOutlined /> </template> 添加菜单
          </a-button>
          <a-button v-privilege="'system:menu:batchDelete'" type="primary" danger :loading="batchDeleting" :disabled="!hasSelected || batchDeleting" @click="batchDelete">
            <template #icon> <DeleteOutlined /> </template> 批量删除
          </a-button>
        </div>
        <div class="table-setting-block"><TableOperator v-if="canQueryMenu" v-model="columns" :tableId="TABLE_ID_CONST.SYSTEM.MENU" :refresh="query" /></div>
      </a-row>
      <a-table
        :row-selection="{ selectedRowKeys: selectedRowKeys, onChange: onSelectChange }"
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
            <EnableSwitch
              :value="record.disabledFlag ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value"
              :disabled="!userStore.hasPermission('system:menu:update')"
              :loading="statusSavingIds.has(record.id)"
              :aria-label="`${record.menuName}启用状态`"
              :confirm-message="`确定${record.disabledFlag ? '启用' : '禁用'}「${record.menuName}」吗？`"
              @change="changeStatus(record, $event)"
            />
          </template>
          <template v-if="column.dataIndex === 'icon'"> <component :is="$antIcons[text]" /> </template>
          <template v-if="column.dataIndex === 'remark'">
            <TextEllipsis :key="record.remark" :text="record.remark || '-'" />
          </template>
          <template v-if="column.dataIndex === 'operate'">
            <div class="table-operate">
              <a-button
                v-if="record.menuType !== MENU_TYPE_ENUM.POINTS.value"
                v-privilege="'system:menu:add'"
                type="link"
                size="small"
                @click="showAddSub(record)"
              >
                添加下级
              </a-button>
              <a-button v-privilege="'system:menu:update'" type="link" size="small" :disabled="statusSavingIds.has(record.id) || batchDeleting" @click="showDrawer(record)">编辑</a-button>
              <a-button v-privilege="'system:menu:batchDelete'" danger type="link" :disabled="batchDeleting" @click="singleDelete(record)">删除</a-button>
            </div>
          </template>
        </template>
      </a-table>
    </a-card>
    <MenuOperateModal ref="menuOperateModal" @reloadList="query" />
  </div>
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { ExclamationCircleOutlined } from '@ant-design/icons-vue';
  import { message, Modal } from 'ant-design-vue';
  import _ from 'lodash';
  import { computed, createVNode, onMounted, reactive, ref } from 'vue';
  import MenuOperateModal from './components/menu-operate-modal.vue';
  import { buildMenuTableTree, filterMenuByQueryForm } from './menu-data-handler';
  import { columns } from './menu-list-table-columns';
  import { menuApi } from '/@/api/system/menu-api';
  import TextEllipsis from '/@/components/framework/text-ellipsis/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  import {
    captureSession,
    isCurrentSession,
    readSaveFailure,
    reportSessionCleanupIncomplete,
    type SessionSnapshot,
  } from '/@/lib/session-response';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const'; // ------------------------ 表格渲染 ------------------------
  import { toIdList, type Id } from '/@/types/id';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import { ENABLE_STATUS_ENUM } from '/@/constants/common-const';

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
          summary: '菜单状态已更新，但部分受影响账号下线或缓存清理未完成',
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
const tableData = ref([]);
function resetQuery() {
    if (!canQueryMenu.value) return;
    Object.assign(queryForm, queryFormState);
    query();
  }
onMounted(query);
async function query() {
    if (!canQueryMenu.value) {
      tableData.value = [];
      return;
    }
    try {
      tableLoading.value = true;
      let responseModel = await menuApi.queryList(); // 过滤搜索条件
      const filtedMenuList = filterMenuByQueryForm(responseModel.data, queryForm); // 递归构造树形结构，并付给 TableTree组件
      tableData.value = buildMenuTableTree(filtedMenuList);
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  } // -------------- 多选操作 --------------
const selectedRowKeys = ref([]);
let selectedRows = [];
  const hasSelected = computed(() => selectedRowKeys.value.length > 0);
function onSelectChange(keyArray, selectRows) {
    selectedRowKeys.value = toIdList(keyArray);
    selectedRows = selectRows;
  }
function singleDelete(record) {
    confirmBatchDelete([record]);
  }
function batchDelete() {
    confirmBatchDelete(selectedRows);
  }
  function confirmBatchDelete(menuArray) {
    if (batchDeleting.value || !menuArray.length) return;
    const menuNameArray = menuArray.map((e) => e.menuName);
    const idList = menuArray.map((e) => e.id);
    const confirmSnapshot = captureSession(userStore.getToken);
    Modal.confirm({
      title: '确定要删除如下菜单吗?',
      icon: createVNode(ExclamationCircleOutlined),
      content: _.join(menuNameArray, '、'),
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
      selectedRowKeys.value = [];
      selectedRows = [];
      await query();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '菜单已删除，但部分受影响账号下线或缓存清理未完成',
          mode: 'saved',
        });
        selectedRowKeys.value = [];
        selectedRows = [];
        await query();
      } else if (failure.code === 30038) {
        selectedRowKeys.value = [];
        selectedRows = [];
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
function showDrawer(rowData) {
    menuOperateModal.value.showDrawer(rowData);
  }
function showAddSub(rowData) {
    const subData = {
      parentId: rowData.id,
      menuType: rowData.menuType === MENU_TYPE_ENUM.CATALOG.value ? MENU_TYPE_ENUM.MENU.value : MENU_TYPE_ENUM.POINTS.value,
      contextMenuId: rowData.menuType === MENU_TYPE_ENUM.MENU.value ? rowData.id : undefined,
    };
    menuOperateModal.value.showDrawer(subData);
  }
</script>
