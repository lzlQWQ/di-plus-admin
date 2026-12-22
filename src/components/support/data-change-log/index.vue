<!--  *  数据变动记录 表格 组件  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <a-form class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="关键字" class="query-form-item">
        <a-input style="width: 300px" v-model:value="queryForm.keywords" placeholder="变更内容" />
      </a-form-item>
      <a-form-item class="query-form-item margin-left10">
        <a-button-group>
          <a-button type="primary" @click="onSearch">
            <template #icon> <SearchOutlined /> </template> 查询
          </a-button>
          <a-button @click="onReload">
            <template #icon> <ReloadOutlined /> </template> 重置
          </a-button>
        </a-button-group>
      </a-form-item>
    </a-row>
  </a-form>
  <a-card size="small" :bordered="false">
    <a-spin :spinning="tableLoading">
      <DataChangeLogTimeline :table-data="tableData" @show-detail="showDetail" />
    </a-spin>
    <div class="query-table-page">
      <a-pagination
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        :default-page-size="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:page-size="queryForm.pageSize"
        :total="total"
        @change="ajaxQuery"
        :show-total="showTableTotal"
      />
    </div>
    <RecordPanel v-model:open="visibleDiff" title="数据比对" :dirty="false">
      <RecordTable
        v-if="structuredDiff.length"
        size="small"
        :data-source="structuredDiff"
        :columns="structuredDiffColumns"
        :pagination="false"
        :scroll="{ x: 700 }"
        row-key="field"
        bordered
      >
        <!-- 字段名称列为空时回退显示字段标识 -->
        <template #bodyCell="{ text, record, column }">
          <template v-if="column.dataIndex === 'label'">{{ text || record.field }}</template>
        </template>
      </RecordTable>
      <div v-else v-html="prettyHtml"></div>
    </RecordPanel>
  </a-card>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import * as Diff from 'diff';
  import * as Diff2Html from 'diff2html';
  import 'diff2html/bundles/css/diff2html.min.css';
  import uaparser from 'ua-parser-js';
  import { nextTick, reactive, ref, watch } from 'vue';
  import { dataChangeLogApi } from '/@/api/support/data-change-log-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import DataChangeLogTimeline from './data-change-log-timeline.vue';
  let props = defineProps({
    // 被审计业务数据标识
    targetDataId: { type: [String, Number] },
    // 被审计业务类型
    businessType: { type: Number },
  }); // --------------- 查询表单、查询方法 ---------------
  const queryFormState = {
    pageNum: 1,
    pageSize: PAGE_SIZE,
    searchCount: true,
    targetDataId: undefined as string | number | undefined,
    businessType: undefined as number | undefined,
    keywords: undefined,
  };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);
  const tableData = ref([]);
  const total = ref(0);
  function onReload() {
    const pageSize = queryForm.pageSize;
    Object.assign(queryForm, queryFormState, { pageSize });
    onSearch();
  }
  function onSearch() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }
  async function ajaxQuery() {
    try {
      tableLoading.value = true;
      let responseModel = await dataChangeLogApi.queryPage(
        Object.assign({}, queryForm, { targetDataId: props.targetDataId, businessType: props.businessType })
      );
      for (const e of responseModel.data.list) {
        if (!e.userAgent) {
          continue;
        } // e.content = e.content.replaceAll('<br/>','；');
        let ua = uaparser(e.userAgent);
        e.browser = ua.browser.name;
        e.os = ua.os.name;
        e.device = ua.device.vendor ? ua.device.vendor + ua.device.model : '';
      }
      const list = responseModel.data.list;
      total.value = responseModel.data.total;
      tableData.value = list;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  } // ========= 定义 watch 监听 ===============
  watch(
    () => props.targetDataId,
    (e) => {
      if (e) {
        queryForm.targetDataId = e;
        onSearch();
      }
    },
    { immediate: true }
  ); // --------------- diff 特效 ---------------
  // diff
  const visibleDiff = ref(false);
  let prettyHtml = ref('');
  const structuredDiff = ref([]);
  const structuredDiffColumns = [
    { title: '字段名称', dataIndex: 'label', width: 180 },
    { title: '变更前', dataIndex: 'before' },
    { title: '变更后', dataIndex: 'after' },
  ];
  function showDetail(record) {
    visibleDiff.value = true;
    structuredDiff.value = record.changeDetail?.fields || [];
    if (structuredDiff.value.length) {
      prettyHtml.value = '';
      return;
    }
    const beforeData = (record.beforeData || '').replaceAll('<br/>', '\r\n');
    const afterData = (record.afterData || '').replaceAll('<br/>', '\r\n');
    const args = ['', beforeData, afterData, '变更前', '变更后'];
    let diffPatch = Diff.createPatch(...args);
    let html = Diff2Html.html(diffPatch, { drawFileList: false, matching: 'words', diffMaxChanges: 1000, outputFormat: 'side-by-side' });
    prettyHtml.value = html;
    nextTick(() => {
      let diffDiv = document.querySelectorAll('.d2h-file-side-diff');
      if (diffDiv.length > 0) {
        let left = diffDiv[0],
          right = diffDiv[1];
        left.addEventListener('scroll', function (e) {
          if (left.scrollLeft !== right.scrollLeft) {
            right.scrollLeft = left.scrollLeft;
          }
        });
        right.addEventListener('scroll', function (e) {
          if (left.scrollLeft !== right.scrollLeft) {
            left.scrollLeft = right.scrollLeft;
          }
        });
      }
    });
  }
</script>
