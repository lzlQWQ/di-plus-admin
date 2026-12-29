<!--  *  数据变动记录 表格 组件  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <a-form class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="关键字" class="query-form-item">
        <a-input style="width: 300px" v-model:value="queryForm.keywords" placeholder="变更内容" />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-button type="primary" @click="onSearch">
          <template #icon> <SearchOutlined /> </template> 查询
        </a-button>
        <a-button @click="onReload">
          <template #icon> <ReloadOutlined /> </template> 重置
        </a-button>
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
  import { nextTick, reactive, ref, watch, type PropType } from 'vue';
  import { dataChangeLogApi } from '/@/api/support/data-change-log-api';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import type { IdInput } from '/@/types/id';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import DataChangeLogTimeline from './data-change-log-timeline.vue';
  interface DataChangeLogRow {
    id: IdInput;
    changeSummary?: string | null;
    beforeData?: string | null;
    afterData?: string | null;
    changeDetail?: {
      fields?: { field: string; label?: string; before?: unknown; after?: unknown }[];
    } | null;
    createTime?: string | null;
    operatorUserName?: string | null;
    clientIpRegion?: string | null;
    clientIp?: string | null;
    userAgent?: string | null;
    browser?: string | null;
    os?: string | null;
    device?: string | null;
    [key: string]: unknown;
  }
  type CustomQueryPageFn = (
    param: Record<string, unknown>
  ) => Promise<ResponseModel<PageResultModel<Record<string, unknown>>> | undefined | null>;
  let props = defineProps({
    // 被审计业务数据标识
    targetDataId: { type: [String, Number] },
    // 被审计业务类型
    businessType: { type: Number },
    // 可选自定义分页查询方法，缺省沿用通用数据变更日志接口
    queryPage: { type: Function as PropType<CustomQueryPageFn>, default: undefined },
  }); // --------------- 查询表单、查询方法 ---------------
  const queryFormState = {
    pageNum: 1,
    pageSize: PAGE_SIZE,
    searchCount: true,
    targetDataId: undefined as string | number | undefined,
    businessType: undefined as number | undefined,
    keywords: undefined as string | undefined,
  };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);
  const tableData = ref<DataChangeLogRow[]>([]);
  const total = ref(0);
  const visibleDiff = ref(false);
  // 请求序号用于丢弃切换目标或连续查询时的迟到响应
  let requestSeq = 0;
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
    const seq = ++requestSeq;
    const session = captureSession();
    try {
      tableLoading.value = true;
      const params = Object.assign({}, queryForm, { targetDataId: props.targetDataId, businessType: props.businessType });
      let responseModel = props.queryPage ? await props.queryPage(params) : await dataChangeLogApi.queryPage(params);
      // 仅接收最新一次请求且会话未变更的有效响应，防止换档或换账号迟到响应覆盖当前列表
      if (seq !== requestSeq || !isCurrentSession(session) || !responseModel?.data) {
        return;
      }
      const list = (responseModel.data.list || []) as DataChangeLogRow[];
      for (const e of list) {
        if (!e.userAgent || typeof e.userAgent !== 'string') {
          continue;
        }
        let ua = uaparser(e.userAgent);
        e.browser = ua.browser.name;
        e.os = ua.os.name;
        e.device = ua.device.vendor ? ua.device.vendor + ua.device.model : '';
      }
      total.value = responseModel.data.total || 0;
      tableData.value = list;
    } catch (e) {
      if (seq === requestSeq && isCurrentSession(session)) {
        errorReporter.captureError(e);
      }
    } finally {
      if (seq === requestSeq) {
        tableLoading.value = false;
      }
    }
  } // ========= 定义 watch 监听 ===============
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (PAGE_SIZE_OPTIONS.includes(String(queryForm.pageSize))) return;
      queryForm.pageSize = PAGE_SIZE;
      if (props.targetDataId) onSearch();
    }
  );
  watch(
    () => [props.targetDataId, props.businessType] as const,
    ([targetId]) => {
      // 切换目标或业务类型时先作废在途请求并清空旧内容，避免新旧记录串显
      requestSeq += 1;
      tableData.value = [];
      total.value = 0;
      visibleDiff.value = false;
      if (targetId) {
        queryForm.targetDataId = targetId;
        onSearch();
      } else {
        queryForm.targetDataId = undefined;
        tableLoading.value = false;
      }
    },
    { immediate: true }
  ); // --------------- diff 特效 ---------------
  // diff
  let prettyHtml = ref('');
  const structuredDiff = ref<NonNullable<NonNullable<DataChangeLogRow['changeDetail']>['fields']>>([]);
  const structuredDiffColumns = [
    { title: '字段名称', dataIndex: 'label', width: 180 },
    { title: '变更前', dataIndex: 'before' },
    { title: '变更后', dataIndex: 'after' },
  ];
  function showDetail(record: Pick<DataChangeLogRow, 'changeDetail' | 'beforeData' | 'afterData'>) {
    visibleDiff.value = true;
    structuredDiff.value = record.changeDetail?.fields || [];
    if (structuredDiff.value.length) {
      prettyHtml.value = '';
      return;
    }
    const beforeData = (record.beforeData || '').replaceAll('<br/>', '\r\n');
    const afterData = (record.afterData || '').replaceAll('<br/>', '\r\n');
    const args = ['', beforeData, afterData, '变更前', '变更后'] as const;
    let diffPatch = Diff.createPatch(...args);
    let html = Diff2Html.html(diffPatch, { drawFileList: false, matching: 'words', diffMaxChanges: 1000, outputFormat: 'side-by-side' });
    prettyHtml.value = html;
    nextTick(() => {
      let diffDiv = document.querySelectorAll('.d2h-file-side-diff');
      if (diffDiv.length > 0) {
        let left = diffDiv[0],
          right = diffDiv[1];
        left.addEventListener('scroll', function () {
          if (left.scrollLeft !== right.scrollLeft) {
            right.scrollLeft = left.scrollLeft;
          }
        });
        right.addEventListener('scroll', function () {
          if (left.scrollLeft !== right.scrollLeft) {
            left.scrollLeft = right.scrollLeft;
          }
        });
      }
    });
  }
</script>
