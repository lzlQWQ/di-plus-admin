<!--  *  帮助文档 layout  *  * @author lzl  * @date 2026-08-19-->
<template>
  <!--      中间内容，一共三部分：      1、顶部      2、中间内容区域      3、底部（一般是公司版权信息）     -->
  <a-layout class="help-doc-layout" id="adminMain">
    <!-- 顶部头部信息 -->
    <a-layout-header class="layout-header">
      <a-row class="layout-header-title">
        <img class="logo-img" :src="logoImg" />
        <div class="title">{{ websiteName }}</div>
        <div class="title">帮助文档</div>
        <a-col class="avatar"> <HeaderAvatar /> </a-col>
      </a-row>
    </a-layout-header>
    <a-layout class="help-workspace">
      <!-- 侧边目录 side-menu -->
      <a-layout-sider class="side-menu" :collapsed="false" theme="light" :width="300">
        <div class="help-doc-tree">
          <!-- 目录内容 -->
          <div>
            <a-directory-tree
              v-model:expandedKeys="expandedKeys"
              v-model:selectedKeys="selectedKeys"
              :tree-data="helpDocTreeData"
              @select="selectHelpDoc"
            />
          </div>
        </div>
      </a-layout-sider>
      <!--中间内容-->
      <a-layout-content id="adminLayoutContent" class="help-doc-layout-content">
        <router-view v-slot="{ Component }">
          <div :key="route.fullPath"><component :is="Component" /></div>
        </router-view>
        <!-- footer 版权公司信息 -->
        <a-layout-footer class="layout-footer"> <AdminFooter /> </a-layout-footer>
      </a-layout-content>
    </a-layout>
    <a-back-top :target="backTopTarget" :visibilityHeight="80" />
  </a-layout>
</template>
<script setup lang="ts">
  import type { HelpCatalog } from '/@/api/support/help-doc-catalog-api';
  interface HelpNode {
    id: string;
    key: string;
    title: string;
    sort: number;
    parentId?: string;
    helpDocCatalogId?: string;
    isLeaf?: boolean;
    children?: HelpNode[];
  }
  import _ from 'lodash';
  import { computed, onMounted, ref } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { errorReporter } from '../lib/error-reporter';
  import { useAppConfigStore } from '../store/modules/system/app-config';
  import AdminFooter from './components/admin-footer/index.vue';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { helpDocCatalogApi } from '/@/api/support/help-doc-catalog-api';
  const logoImg = '/brand/mark-white.svg';
  import { Loading } from '/@/components/framework/loading';

  import watermark from '../lib/watermark';
  import { useUserStore } from '/@/store/modules/system/user';
  import HeaderAvatar from './components/header-user-space/header-avatar.vue';
  import { LAYOUT_ELEMENT_IDS } from '/@/layout/layout-const';
  import { ROOT_ID, toId } from '/@/types/id';
  const websiteName = computed(() => useAppConfigStore().websiteName);

  onMounted(() => {
    watermark.set(LAYOUT_ELEMENT_IDS.content, useUserStore().realName);
  });
const backTopTarget = () => {
    return document.getElementById(LAYOUT_ELEMENT_IDS.content);
  };
  const router = useRouter();
const route = useRoute();
 // ----------------------- 选中 节点 -----------------------------
const expandedKeys = ref<string[]>([]);
const selectedKeys = ref<string[]>([]);
function selectHelpDoc(selectedKeys: string[]) {
    let key = selectedKeys[0];
    if (!key || key.indexOf(TYPE_CATALOG_PREFIX) > -1) {
      return;
    }
let helpDocId = toId(key.substr(TYPE_HELP_DOC_PREFIX.length));
    router.push({ path: '/help-doc/detail', query: { id: helpDocId } });
  } // 更新展开节点
  function updateExpandedKeys(helpDocId: string | undefined, helpDocList: HelpNode[], catalogList: HelpNode[]) {
    expandedKeys.value = [TYPE_HELP_DOC_PREFIX + helpDocId];
    selectedKeys.value = [TYPE_HELP_DOC_PREFIX + helpDocId];
    let helpDoc = helpDocList.filter((e) => e.id === helpDocId);
    let catalogId: string | undefined;
    if (helpDoc.length > 0) {
      // 文档的目录字段是外键，文档自身主键为 id。
      catalogId = helpDoc[0].helpDocCatalogId;
    }
    if (catalogId) {
      expandedKeys.value.push(TYPE_CATALOG_PREFIX + catalogId);
    }
let parentId = catalogId;
    while (parentId !== ROOT_ID) {
      let catalog = catalogList.filter((e) => e.id === parentId);
      if (catalog.length > 0) {
        parentId = catalog[0].parentId;
        expandedKeys.value.push(TYPE_CATALOG_PREFIX + catalog[0].id);
      } else {
        parentId = ROOT_ID;
      }
    }
  } // ----------------------- 帮助文档 目录 树 -----------------------------
  onMounted(queryHelpDocTree);
const helpDocTreeData = ref<HelpNode[]>([]);
const TYPE_CATALOG_PREFIX = 'catalog_';
  const TYPE_HELP_DOC_PREFIX = 'help_doc_'; //目录默认id为0
  const HELP_DOC_CATALOG_PARENT_ID = ROOT_ID; //查询帮助文档树形结构
  async function queryHelpDocTree() {
    Loading.show();
    try {
      let { data: catalogList } = await helpDocCatalogApi.queryAll();
      let { data: helpDocList } = await helpDocApi.queryUserList();
      catalogList = catalogList.map(normalizeHelpDocCatalog);
      helpDocList = helpDocList.map(normalizeHelpDoc); //设置前缀
      for (const item of catalogList) {
        item.key = TYPE_CATALOG_PREFIX + item.id;
        item.title = item.name;
      } //转为map，供递归使用
      const helpDocMap = new Map<string, HelpNode[]>();
      for (const item of helpDocList) {
        item.key = TYPE_HELP_DOC_PREFIX + item.id;
        // helpDocCatalogId is the foreign key to the catalog; the document primary key is id.
        let list = helpDocMap.get(item.helpDocCatalogId);
        if (!list) {
          list = [];
          helpDocMap.set(item.helpDocCatalogId, list);
        }
        list.push(item);
      }
      helpDocTreeData.value = buildHelpDocCatalogTree(catalogList, HELP_DOC_CATALOG_PARENT_ID, helpDocMap);
      if (!route.query.id && firstHelpDocId) {
        selectHelpDoc([TYPE_HELP_DOC_PREFIX + firstHelpDocId]);
        return;
      } //更新展开节点
      updateExpandedKeys(typeof route.query.id === 'string' ? toId(route.query.id) : undefined, helpDocList, catalogList);
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  } // 记录第一个树
  let firstHelpDocId: string | null = null; // 构建目录树
  function buildHelpDocCatalogTree(data: HelpNode[], parentId: string, helpDocMap: Map<string, HelpNode[]>) {
    let children = data.filter((e) => e.parentId === parentId) || []; //排序
    children = _.sortBy(children, (e) => e.sort);
let helpDocList = helpDocMap.get(parentId);
    if (helpDocList) {
      //排序
      helpDocList = _.sortBy(helpDocList, (e) => e.sort);
      if (!firstHelpDocId) {
        firstHelpDocId = helpDocList[0].id;
      }
      children.push(...helpDocList);
    }
    for (const e of children) {
      if (e.key.indexOf(TYPE_HELP_DOC_PREFIX) > -1) {
        continue;
      }
      e.isLeaf = false;
      e.children = buildHelpDocCatalogTree(data, e.id, helpDocMap);
    }
    return children;
  }
  function normalizeHelpDocCatalog(catalog: HelpCatalog) {
    return { ...catalog, id: toId(catalog.id), parentId: toId(catalog.parentId) };
  }
  function normalizeHelpDoc(helpDoc: HelpNode) {
    return { ...helpDoc, id: toId(helpDoc.id), helpDocCatalogId: helpDoc.helpDocCatalogId == null ? ROOT_ID : toId(helpDoc.helpDocCatalogId) };
  }
</script>
<style lang="less" scoped>
  :deep(.ant-layout-header) {
    height: auto;
  }
  :deep(.layout-header) {
    height: auto;
  }
  :deep(.ant-tree-treenode) {
    margin: 2px 0;
  }
  .help-doc-layout {
    overflow-y: hidden;
    height: 100vh;
    overflow-x: hidden;
  }
  .layout-header {
    background: #6541c8;
    padding: 0;
    z-index: 999;
    color: white;
    height: @header-user-height;
    line-height: @header-user-height;
    display: flex;
    justify-content: flex-start;
    .layout-header-title {
      height: @header-user-height;
      line-height: @header-user-height;
      padding: 0px 15px 0px 15px;
      z-index: 9999;
      display: flex;
      cursor: pointer;
      justify-content: flex-start;
      margin-bottom: 10px;
      .logo-img {
        width: 40px;
        height: @header-user-height;
      }
      .title {
        font-size: 18px;
        font-weight: 600;
        margin-left: 10px;
        text-align: center;
        color: inherit;
      }
      .avatar {
        position: fixed;
        top: 0;
        right: 18px;
      }
    }
  }
  .layout-container {
    height: calc(100vh - @header-height);
    overflow-x: hidden;
    overflow-y: auto;
  }
  .side-menu {
    min-height: 0;
    overflow: auto;
    .help-doc-tree {
      color: var(--di-text);
      margin-top: 10px;
      font-size: 16px;
    }
  }
  .help-workspace { min-height: 0; }
  .help-doc-layout-content {
    min-width: 0;
    min-height: 0;
    position: relative;
    overflow: auto;
    padding: 8px;
  }
  .layout-footer {
    display: flex;
    padding: 14px;
    justify-content: center;
  }
  @media (max-width: 800px) {
    .layout-header .title:first-of-type { display: none; }
    .help-workspace {
      flex-direction: column;
      .help-doc-layout-content { width: 100%; }
      .side-menu {
        flex: none !important;
        width: 100% !important;
        min-width: 0 !important;
        max-width: 100% !important;
        max-height: 26dvh;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--di-line);
      }
    }
  }
</style>
