<!--  * 目录树  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-card class="tree-container" size="small">
    <a-row> <a-input v-model:value.trim="keywords" placeholder="请输入目录名称" /> </a-row>
    <a-space wrap class="sort-flag-row" v-if="props.showMenu">
      <a-checkbox v-model:checked="showSortFlag">显示排序值</a-checkbox>
      <a-button type="primary" @click="addTop" v-privilege="'support:helpDoc:add'">新建</a-button>
      <a-button v-privilege="'support:helpDoc:add'" :disabled="!currentCatalog" @click="addHelpDocCatalog(currentCatalog)">添加下级</a-button>
      <a-button v-privilege="'support:helpDoc:query'" :disabled="!currentCatalog" @click="showHelpDocCatalog(currentCatalog)">详情</a-button>
      <a-button
        danger
        v-privilege="'support:helpDoc:delete'"
        :disabled="!currentCatalog || currentCatalog.id === topHelpDocCatalogId"
        @click="deleteHelpDocCatalog(currentCatalog?.id)"
        >删除</a-button
      >
    </a-space>
    <a-tree
      v-if="!_.isEmpty(helpDocCatalogTreeData)"
      :selected-keys="selectedKeys"
      v-model:checkedKeys="checkedKeys"
      class="tree"
      :treeData="helpDocCatalogTreeData"
      :fieldNames="{ title: 'name', key: 'id', value: 'id' }"
      style="width: 100%; overflow-x: auto"
      :style="[!height ? '' : { height: `${height}px`, overflowY: 'auto' }]"
      :showLine="!props.checkable"
      :checkable="props.checkable"
      :checkStrictly="props.checkStrictly"
      :selectable="!props.checkable"
      :defaultExpandAll="true"
      @select="onTreeSelect"
    >
      <template #title="item">
        <span @dblclick.stop="showHelpDocCatalog(item)"
          >{{ item.name }} <span class="sort-span" v-if="showSortFlag">({{ item.sort }})</span></span
        >
      </template>
    </a-tree>
    <div class="no-data" v-else>暂无结果</div>
    <!-- 添加编辑目录弹窗 -->
    <HelpDocCatalogFormModal ref="helpDocCatalogFormModal" @refresh="refresh" />
  </a-card>
</template>
<script setup lang="ts">
  import type { HelpCatalog } from '/@/api/support/help-doc-catalog-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { ExclamationCircleOutlined } from '@ant-design/icons-vue';
  import { computed, ref } from 'vue';
  import { onUnmounted, watch } from 'vue';
  import { Modal } from 'ant-design-vue';
  import _ from 'lodash';
  import { createVNode, onMounted } from 'vue';
  import HelpDocCatalogFormModal from './help-doc-catalog-form-modal.vue';
  import { helpDocCatalogApi } from '/@/api/support/help-doc-catalog-api';
  import { Loading } from '/@/components/framework/loading';
  import helpDocCatalogEmitter from '../help-doc-mitt';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { ROOT_ID } from '/@/types/id';
  const HELP_DOC_CATALOG_PARENT_ID = ROOT_ID; // ----------------------- 组件参数 ---------------------
  const props = defineProps({
    // 是否可以选中
    checkable: { type: Boolean, default: false }, // 父子节点选中状态不再关联
    checkStrictly: { type: Boolean, default: false }, // 树高度 超出出滚动条
    height: Number, // 显示菜单
    showMenu: { type: Boolean, default: true },
  }); // ----------------------- 目录树的展示 ---------------------
  const topHelpDocCatalogId = ref(); // 所有目录列表
  const helpDocCatalogList = ref<HelpCatalog[]>([]); // 目录树形数据
  const helpDocCatalogTreeData = ref<HelpCatalog[]>([]); // 存放目录id和目录，用于查找
  const idInfoMap = ref(new Map<string, HelpCatalog>()); // 是否显示排序字段
  const showSortFlag = ref(false);
  onMounted(() => {
    queryHelpDocCatalogTree();
  }); // 刷新
  let querySequence = 0;
  async function refresh(_id?: string, catalogs?: HelpCatalog[]) {
    if (!catalogs) return queryHelpDocCatalogTree();
    if (!useUserStore().hasPermission('support:helpDoc:query')) return;
    querySequence++;
    applyCatalogs(catalogs);
  }
  async function queryHelpDocCatalogTree() {
    const user = useUserStore();
    if (!user.hasPermission('support:helpDoc:query')) return;
    const ticket = ++querySequence;
    const session = captureSession();
    const res = await helpDocCatalogApi.queryAll().catch((error: unknown) => {
      if (ticket === querySequence && isCurrentSession(session)) errorReporter.captureError(error);
      return undefined;
    });
    if (!res || ticket !== querySequence || !isCurrentSession(session) || !user.hasPermission('support:helpDoc:query')) return;
    applyCatalogs(res.data);
  }
  function applyCatalogs(catalogs: HelpCatalog[]) {
    const data = catalogs.map(normalizeHelpDocCatalog);
    const selected = selectedKeys.value[0];
    helpDocCatalogList.value = data;
    helpDocCatalogTreeData.value = buildHelpDocCatalogTree(data, HELP_DOC_CATALOG_PARENT_ID);
    idInfoMap.value = new Map(data.map((e) => [e.id, e]));
    topHelpDocCatalogId.value = helpDocCatalogTreeData.value[0]?.id;
    if (keywords.value) onSearch();
    const target = idInfoMap.value.has(selected) ? selected : topHelpDocCatalogId.value;
    if (target) selectTree(target);
    else {
      selectedKeys.value = [];
      treeSelectChange([]);
    }
  } // 构建目录树
  function buildHelpDocCatalogTree(data: HelpCatalog[], parentId: string) {
    let children = data.filter((e) => e.parentId === parentId) || [];
    children = _.sortBy(children, (e) => e.sort);
    children.forEach((e) => {
      e.children = buildHelpDocCatalogTree(data, e.id);
    });
    updateHelpDocCatalogPreIdAndNextId(children);
    return children;
  } // 更新树的前置id和后置id
  function updateHelpDocCatalogPreIdAndNextId(data: HelpCatalog[]) {
    for (let index = 0; index < data.length; index++) {
      if (index === 0) {
        data[index].nextId = data.length > 1 ? data[1].id : undefined;
        continue;
      }
      if (index === data.length - 1) {
        data[index].preId = data[index - 1].id;
        data[index].nextId = undefined;
        continue;
      }
      data[index].preId = data[index - 1].id;
      data[index].nextId = data[index + 1].id;
    }
  } // ----------------------- 树的选中 ---------------------
  const selectedKeys = ref<string[]>([]);
  const checkedKeys = ref([]);
  const breadcrumb = ref<string[]>([]);
  const selectedHelpDocCatalogChildren = ref<HelpCatalog[]>([]);
  helpDocCatalogEmitter.on('selectTree', selectTree);
  async function onTreeSelect(ids: string[]) {
    if (!ids.length || ids[0] === selectedKeys.value[0]) return;
    const opened = helpDocCatalogFormModal.value?.visible;
    if (opened && !(await helpDocCatalogFormModal.value.requestClose())) return;
    selectTree(ids[0]);
    if (opened) showHelpDocCatalog(idInfoMap.value.get(ids[0]));
  }
  function selectTree(id: string) {
    selectedKeys.value = [id];
    treeSelectChange(selectedKeys.value);
  }
  function treeSelectChange(idList: string[]) {
    if (_.isEmpty(idList)) {
      breadcrumb.value = [];
      selectedHelpDocCatalogChildren.value = [];
      return;
    }
    let id = idList[0];
    selectedHelpDocCatalogChildren.value = helpDocCatalogList.value.filter((e) => e.parentId === id);
    const filterHelpDocCatalogList: HelpCatalog[] = [];
    recursionFilterHelpDocCatalog(filterHelpDocCatalogList, id, true);
    breadcrumb.value = filterHelpDocCatalogList.map((e) => e.name);
  } // -----------------------  筛选 ---------------------
  const keywords = ref('');
  watch(
    () => keywords.value,
    () => {
      onSearch();
    }
  ); // 筛选
  function onSearch() {
    if (!keywords.value) {
      helpDocCatalogTreeData.value = buildHelpDocCatalogTree(helpDocCatalogList.value, HELP_DOC_CATALOG_PARENT_ID);
      return;
    }
    let originData = helpDocCatalogList.value.concat();
    if (!originData) {
      return;
    } // 筛选出名称符合的目录
    let filterDepartmenet = originData.filter((e) => e.name.indexOf(keywords.value) > -1);
    const filterHelpDocCatalogList: HelpCatalog[] = []; // 循环筛选出的目录 构建目录树
    filterDepartmenet.forEach((e) => {
      recursionFilterHelpDocCatalog(filterHelpDocCatalogList, e.id, false);
    });
    helpDocCatalogTreeData.value = buildHelpDocCatalogTree(filterHelpDocCatalogList, HELP_DOC_CATALOG_PARENT_ID);
  } // 根据ID递归筛选目录
  function recursionFilterHelpDocCatalog(resList: HelpCatalog[], id: string, unshift: boolean) {
    let info = idInfoMap.value.get(id);
    if (!info || resList.some((e) => e.id === id)) {
      return;
    }
    if (unshift) {
      resList.unshift(info);
    } else {
      resList.push(info);
    }
    if (info.parentId && info.parentId !== ROOT_ID) {
      recursionFilterHelpDocCatalog(resList, info.parentId, unshift);
    }
  } // ----------------------- 表单操作：添加目录/修改目录/删除目录/上下移动 ---------------------
  const helpDocCatalogFormModal = ref(); // 添加
  async function addHelpDocCatalog(e?: HelpCatalog) {
    if (!e) return;
    if (!useUserStore().hasPermission('support:helpDoc:add')) return;
    if (!(await helpDocCatalogFormModal.value.requestClose())) return;
    let data = { id: undefined, name: '', parentId: e.id };
    helpDocCatalogFormModal.value.showModal(data);
  } // 添加
  async function addTop() {
    if (!useUserStore().hasPermission('support:helpDoc:add')) return;
    if (!(await helpDocCatalogFormModal.value.requestClose())) return;
    let data = { id: undefined, name: '', parentId: ROOT_ID };
    helpDocCatalogFormModal.value.showModal(data);
  } // 编辑
  function showHelpDocCatalog(e?: HelpCatalog) {
    if (!props.showMenu || props.checkable || !e || e.id !== selectedKeys.value[0]) return;
    if (!useUserStore().hasPermission('support:helpDoc:query')) return;
    helpDocCatalogFormModal.value.showModal(e);
  } // 删除
  function deleteHelpDocCatalog(id?: string) {
    if (!id || id === topHelpDocCatalogId.value) return;
    if (!useUserStore().hasPermission('support:helpDoc:delete')) return;
    Modal.confirm({
      title: '提醒',
      icon: createVNode(ExclamationCircleOutlined),
      content: '确定要删除该目录吗?',
      okText: '删除',
      okType: 'danger',
      async onOk() {
        if (id === topHelpDocCatalogId.value || !useUserStore().hasPermission('support:helpDoc:delete')) return;
        Loading.show();
        try {
          // 若删除的是当前的目录 先找到上级目录
          let selectedKey = null;
          if (!_.isEmpty(selectedKeys.value)) {
            selectedKey = selectedKeys.value[0];
            if (selectedKey === id) {
              let selectInfo = helpDocCatalogList.value.find((e) => e.id === id);
              if (selectInfo && selectInfo.parentId) {
                selectedKey = selectInfo.parentId;
              }
            }
          }
          await helpDocCatalogApi.delete(id);
          await queryHelpDocCatalogTree(); // 刷新选中目录
          if (selectedKey) {
            selectTree(selectedKey);
          }
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          Loading.hide();
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  }
  function normalizeHelpDocCatalog(catalog: HelpCatalog) {
    return { ...catalog, parentId: catalog.parentId ?? ROOT_ID };
  }
  onUnmounted(() => {
    querySequence++;
    helpDocCatalogEmitter.all.clear();
  }); // ----------------------- 以下是暴露的方法内容 ----------------------------
  defineExpose({ queryHelpDocCatalogTree, selectedHelpDocCatalogChildren, breadcrumb, selectedKeys, checkedKeys, keywords });
  const currentCatalog = computed(() => idInfoMap.value.get(selectedKeys.value[0]));
</script>
<style scoped lang="less">
  .tree-container {
    height: 100%;
    .tree {
      height: 618px;
      margin-top: 10px;
      overflow-x: hidden;
    }
    .sort-flag-row {
      display: flex;
      justify-content: space-between;
      margin-top: 10px;
      margin-bottom: 10px;
    }
    .sort-span {
      margin-left: 5px;
    }
    .no-data {
      margin: 10px;
    }
  }
</style>
