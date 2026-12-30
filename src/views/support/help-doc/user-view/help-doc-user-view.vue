<!--  * 帮助文档详情  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-card v-if="helpDocDetail && canRead()" size="small" :bordered="false">
    <article class="help-doc-paper">
      <div class="content-header">
        <div class="content-header-title">{{ helpDocDetail.title }}</div>
        <div class="content-header-info">
          <span>阅读量：{{ helpDocDetail.pageViewCount }}</span> <span v-if="helpDocDetail.author">作者：{{ helpDocDetail.author }}</span>
          <span>发布于：{{ helpDocDetail.createTime }}</span> <span v-if="helpDocDetail.updateTime">修改于：{{ helpDocDetail.updateTime }}</span>
          <a-button type="link" size="small" class="help-doc-print" @click="print">打印本页</a-button>
        </div>
      </div>
      <div class="content-html" v-html="helpDocDetail.contentHtml"></div>
    </article>
    <a-divider v-if="helpDocDetail.attachment && helpDocDetail.attachment.length > 0" />
    <div v-if="helpDocDetail.attachment && helpDocDetail.attachment.length > 0">附件：<FilePreview :fileList="helpDocDetail.attachment" /></div>
  </a-card>
  <a-card v-if="helpDocDetail && canRead()" title="阅读记录" size="small" class="margin-top10" :bordered="false">
    <HelpDocViewRecordList ref="helpDocViewRecordListRef" :helpDocId="docId" />
  </a-card>
  <!-- 预览附件 -->
  <FilePreview ref="filePreviewRef" />
</template>
<script setup lang="ts">
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { nextTick, onMounted, ref } from 'vue';
  import { useRoute } from 'vue-router';
  import HelpDocViewRecordList from './components/help-doc-view-record-list.vue';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { Loading } from '/@/components/framework/loading';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  const route = useRoute();
  const user = useUserStore();
  const session = captureSession();
  const docId = typeof route.query.id === 'string' ? route.query.id : undefined;
  const canRead = () => route.query.id === docId && user.hasPermission('support:helpDoc:query') && isCurrentSession(session);
  const helpDocDetail = ref<{
    id: string;
    title?: string;
    author?: string;
    contentHtml?: string;
    pageViewCount?: number;
    createTime?: string;
    updateTime?: string;
    attachment?: UploadPreviewFile[];
  }>();
  const helpDocViewRecordListRef = ref<InstanceType<typeof HelpDocViewRecordList>>();
  onMounted(async () => {
    if (!docId || !canRead()) return;
    try {
      Loading.show();
      const result = await helpDocApi.queryUserDetail(docId);
      if (!canRead()) return;
      if (result.data?.id !== docId) {
        message.warning('文档已变更，请重新选择');
        return;
      }
      helpDocDetail.value = result.data;
      await nextTick();
      if (canRead()) helpDocViewRecordListRef.value?.onSearch();
    } catch (err) {
      errorReporter.captureError(err);
    } finally {
      Loading.hide();
    }
  });
  const filePreviewRef = ref();
  // 复用已授权的正文节点，避免按 HTML 注释截取整页或再次解析富文本。
  function print() {
    if (!docId || !canRead() || helpDocDetail.value?.id !== docId) return;
    window.print();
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
  @media print {
    /* 展开滚动容器，正文跨页排版，排除导航、附件和阅读记录。 */
    :global(html:has(.help-doc-paper)),
    :global(body:has(.help-doc-paper)) {
      height: auto !important;
      overflow: visible !important;
    }
    :global(body :has(.help-doc-paper)) {
      display: contents !important;
    }
    :global(body:has(.help-doc-paper) :not(:has(.help-doc-paper), .help-doc-paper, .help-doc-paper *)),
    .help-doc-print {
      display: none !important;
    }
    .help-doc-paper :deep(.content-html) {
      overflow: visible;
    }
    .help-doc-paper :deep(pre code) {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      color: black;
      background: white;
    }
    .help-doc-paper :deep(tr),
    .help-doc-paper :deep(img) {
      break-inside: avoid;
    }
  }
</style>
