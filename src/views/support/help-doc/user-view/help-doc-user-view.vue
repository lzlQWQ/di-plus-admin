<!--  * 帮助文档详情  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-card size="small" :bordered="false">
    <div v-if="helpDocDetail">
      <div class="content-header">
        <!--startprint-->
        <div class="content-header-title">{{ helpDocDetail.title }}</div>
        <div class="content-header-info">
          <span>阅读量：{{ helpDocDetail.pageViewCount }}</span> <span v-show="helpDocDetail.author">作者：{{ helpDocDetail.author }}</span>
          <span>发布于：{{ helpDocDetail.createTime }}</span> <span v-if="helpDocDetail.updateTime">修改于：{{ helpDocDetail.updateTime }}</span>
          <span @click="print">【打印本页】</span>
        </div>
      </div>
      <div class="content-html" v-html="helpDocDetail.contentHtml"></div>
      <!--endprint-->
    </div>
    <a-divider v-if="helpDocDetail.attachment && helpDocDetail.attachment.length > 0" />
    <div v-if="helpDocDetail.attachment && helpDocDetail.attachment.length > 0">附件：<FilePreview :fileList="helpDocDetail.attachment" /></div>
  </a-card>
  <a-card title="阅读记录" size="small" class="margin-top10" :bordered="false">
    <HelpDocViewRecordList ref="helpDocViewRecordListRef" :helpDocId="docId" />
  </a-card>
  <!-- 预览附件 -->
  <FilePreview ref="filePreviewRef" />
</template>
<script setup lang="ts">
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, ref } from 'vue';
  import { useRoute } from 'vue-router';
  import HelpDocViewRecordList from './components/help-doc-view-record-list.vue';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { Loading } from '/@/components/framework/loading';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  const route = useRoute();

  const docId = typeof route.query.id === 'string' ? route.query.id : undefined;
  const helpDocDetail = ref<{
    title?: string;
    author?: string;
    contentHtml?: string;
    pageViewCount?: number;
    createTime?: string;
    updateTime?: string;
    attachment?: UploadPreviewFile[];
  }>({});
  const helpDocViewRecordListRef = ref<InstanceType<typeof HelpDocViewRecordList>>();
  onMounted(async () => {
    if (!docId || !useUserStore().hasPermission('support:helpDoc:query')) return;
    try {
      Loading.show();
      const result = await helpDocApi.queryUserDetail(docId);
      helpDocDetail.value = result.data ?? {};
      helpDocViewRecordListRef.value?.onSearch();
    } catch (err) {
      errorReporter.captureError(err);
    } finally {
      Loading.hide();
    }
  });
  const filePreviewRef = ref();
  // 打印
  function print() {
    let bdhtml = window.document.body.innerHTML;
    let sprnstr = '<!--startprint-->'; //必须在页面添加<!--startprint-->和<!--endprint-->而且需要打印的内容必须在它们之间
    let eprnstr = '<!--endprint-->';
    let prnhtml = bdhtml.substr(bdhtml.indexOf(sprnstr));
    prnhtml = prnhtml.substring(0, prnhtml.indexOf(eprnstr));
    const newWin = window.open('');
    if (!newWin) {
      message.warning('浏览器阻止了打印窗口，请允许弹窗后重试');
      return;
    }
    newWin.document.body.innerHTML = prnhtml;
    newWin.document.close(); //在IE浏览器中使用必须添加这一句
    newWin.focus(); //在IE浏览器中使用必须添加这一句
    newWin.print(); //打印
    newWin.close(); //关闭窗口
  }
</script>
<style lang="less" scoped>
  :deep(.ant-descriptions-item-content) {
    flex: 1;
    overflow: hidden;
  }
  .file-list {
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    .file-item {
      display: block;
      margin-right: 10px;
    }
  }
  .visible-list {
    display: flex;
    flex-wrap: wrap;
    .visible-item {
      margin-right: 10px;
      color: var(--di-secondary);
    }
  }
  .content-header {
    .content-header-title {
      margin: 10px 0px;
      overflow-wrap: anywhere;
      font-size: 20px;
      font-weight: bold;
      text-align: center;
    }
    .content-header-info {
      margin: 10px 0px;
      font-size: 14px;
      color: var(--di-subtle);
      text-align: center;
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 6px 16px;
      span {
        cursor: pointer;
      }
    }
  } /*样式深入*/
  :deep(.content-html) {
    overflow-x: auto;
    overflow-wrap: anywhere;
    margin-top: 24px;
    padding: 0 8px;
    line-height: 28px;
    font-size: 16px;
    border: #1e1e1e;
    img {
      max-width: 100%;
    }
    body {
      margin: 0 auto;
      color: #ccd1d8;
      line-height: 1.5;
      padding: 16px;
      background-color: #333842;
      font-size: 16px;
    }
    h1,
    h2,
    h3,
    h4,
    h5,
    h6 {
      color: var(--di-secondary);
      font-weight: bold;
      margin-top: 20px;
      margin-bottom: 10px;
      padding: 0;
    }
    p {
      padding: 0;
      margin-bottom: 16px;
    }
    h1 {
      font-size: 26px;
    }
    h2 {
      font-size: 24px;
    }
    h3 {
      font-size: 22px;
    }
    h4 {
      font-size: 20px;
    }
    h5 {
      font-size: 19px;
    }
    h6 {
      font-size: 18px;
    }
    a {
      color: #61afef;
      margin: 0;
      padding: 0;
      vertical-align: baseline;
      text-decoration: none;
      word-break: break-word;
    }
    a:hover {
      text-decoration: underline;
    }
    a:visited {
      color: #ba68c8;
    }
    ul,
    ol {
      padding: 0;
      padding-left: 24px;
    }
    li {
      line-height: 24px;
    }
    li ul,
    li ol {
      margin-left: 16px;
    }
    p,
    ul,
    ol {
      font-size: 16px;
      line-height: 24px;
    }
    mark {
      color: #000000;
      background-color: #c4c400;
    }
    pre {
      display: block;
      overflow-y: hidden;
      overflow-x: auto;
      -moz-tab-size: 4;
      tab-size: 4;
    }
    code {
      color: #98c379;
      word-break: break-word;
    }
    pre code {
      display: block;
      padding-left: 0.5em;
      padding-right: 0.5em;
      color: #98c379;
      background-color: #2d323b;
      line-height: 1.5;
      white-space: pre;
      -moz-tab-size: 4;
      tab-size: 4;
    }
    aside {
      display: block;
      float: right;
      width: 390px;
    }
    blockquote {
      color: #abb2bf;
      border-left: 0.5em solid #abb2bf;
      padding: 0 1em;
      margin-left: 0;
    }
    blockquote p {
      color: #abb2bf;
    }
    hr {
      display: block;
      text-align: left;
      margin: 1em 0;
      border: none;
      height: 2px;
      background-color: var(--di-secondary);
    }
    table {
      padding: 0;
      margin: 1rem 0.5rem;
      border-collapse: collapse;
    }
    table tr {
      border-top: 1px solid var(--di-secondary);
      margin: 0;
      padding: 0;
    }
    table tr:hover {
      background-color: var(--di-muted);
    }
    table tr th {
      font-weight: bold;
      background-color: var(--di-muted);
      border: 1px solid var(--di-secondary);
      margin: 0;
      padding: 6px 13px;
    }
    table tr td {
      border: 1px solid var(--di-secondary);
      margin: 0;
      padding: 6px 13px;
    }
    table tr th :first-child,
    table tr td :first-child {
      margin-top: 0;
    }
    table tr th :last-child,
    table tr td :last-child {
      margin-bottom: 0;
    }
  }
</style>
