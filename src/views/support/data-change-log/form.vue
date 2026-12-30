<!-- 数据变更日志 详情弹窗，展示单条变更记录的结构化明细。 -->
<template>
  <RecordPanel @close="close" :navigation="navigation" v-model:open="detailVisible" title="数据变更详情" :dirty="false">
    <a-spin v-if="loading" />
    <a-descriptions v-else-if="detailRecord" bordered :column="{ xs: 1, sm: 1, md: 2 }" size="small">
      <a-descriptions-item v-if="detailRecord.targetDataName" label="目标名称">{{ detailRecord.targetDataName }}</a-descriptions-item>
      <a-descriptions-item label="目标数据ID">{{ detailRecord.targetDataId || '-' }}</a-descriptions-item>
      <a-descriptions-item v-if="useUserStore().administratorFlag && detailRecord.detailUserId" label="操作人 ID">{{ detailRecord.detailUserId }}</a-descriptions-item>
      <a-descriptions-item label="操作者">{{ detailRecord.operatorUserName || '-' }}</a-descriptions-item>
      <a-descriptions-item label="操作">{{
        detailRecord.operation || (detailRecord.changeAction ? ACTION_LABELS[detailRecord.changeAction] : '') || '-'
      }}</a-descriptions-item>
      <a-descriptions-item label="发生时间">{{ detailRecord.occurTime || detailRecord.createTime || '-' }}</a-descriptions-item>
    </a-descriptions>
    <a-row v-if="detailFields.length" class="table-btn-block"
      ><div class="table-operate-block"><a-button :disabled="!list.single" @click="list.single && list.open(list.single)">详情</a-button></div></a-row
    >
    <RecordTable
      :local-value="fieldValue"
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      v-if="detailFields.length"
      class="margin-top10"
      size="small"
      :data-source="detailFields"
      :pagination="false"
      :columns="detailColumns"
      bordered
      row-key="field"
    >
      <template #bodyCell="{ text, record, column }">
        <template v-if="column.dataIndex === 'label'">{{ text || record.field }}</template>
        <template v-else-if="column.dataIndex === 'before' || column.dataIndex === 'after'">{{ formatFieldValue(text, record.field) }}</template>
      </template>
    </RecordTable>
    <div v-if="detailFields.length" class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
    <RecordPreview v-if="detailFields.length" :list="list" :columns="detailColumns" title="字段详情">
      <template #value="{ column }">{{ list.current && column.dataIndex ? fieldValue(list.current, column.dataIndex) : '-' }}</template>
    </RecordPreview>
    <a-empty v-if="!loading && !detailFields.length" description="暂无结构化变更明细" />
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  defineProps<{ navigation?: RecordNavigation }>();
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { ref } from 'vue';
  import dayjs from 'dayjs';
  import { errorReporter } from '/@/lib/error-reporter';
  import { dataChangeLogApi } from '/@/api/support/data-change-log-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface DataChangeFieldItem {
    field: string;
    label?: string;
    before?: unknown;
    after?: unknown;
  }

  interface DataChangeLogRecord {
    id: Id;
    targetDataId?: string;
    targetDataName?: string;
    operatorUserName?: string;
    detailUserId?: string;
    operation?: string;
    changeAction?: number;
    occurTime?: string;
    createTime?: string;
    changeDetail?: {
      fields?: DataChangeFieldItem[];
    };
  }

  const ACTION_LABELS: Record<number, string> = { 1: '新增', 2: '修改', 3: '删除' };
  const detailColumns = [
    { title: '字段名称', dataIndex: 'label', width: 180 },
    { title: '变更前', dataIndex: 'before' },
    { title: '变更后', dataIndex: 'after' },
  ];
  const detailVisible = ref(false);
  const detailRecord = ref<DataChangeLogRecord>();
  const detailFields = ref<DataChangeFieldItem[]>([]);

  // 历史时间戳数据的兼容显示：早期日志把时间类字段存成了 epoch 毫秒值，
  // 字段名限定 time/date，避免误伤银行账号等纯数字业务字段
  function formatFieldValue(text: unknown, field?: string) {
    if (text === null || text === undefined) {
      return '-';
    }
    if (/time|date/i.test(field || '') && /^\d{12,13}$/.test(String(text))) {
      return dayjs(Number(text)).format('YYYY-MM-DD HH:mm:ss');
    }
    return text;
  }

  const loading = ref(false);
  let sequence = 0;
  function close() {
    sequence++;
    detailVisible.value = false;
    detailRecord.value = undefined;
    displayedRows.value = [];
    detailFields.value = [];
    loading.value = false;
  }
  async function showModal(record: Record<string, unknown>) {
    if (!useUserStore().hasPermission('support:dataChangeLog:detail')) return;
    const seq = ++sequence;
    const session = captureSession();
    const id = record.id as Id;
    detailVisible.value = true;
    detailRecord.value = undefined;
    displayedRows.value = [];
    detailFields.value = [];
    loading.value = true;
    try {
      const response = await dataChangeLogApi.queryDetail(id);
      if (seq !== sequence || !isCurrentSession(session) || !useUserStore().hasPermission('support:dataChangeLog:detail')) return;
      const value = response.data as DataChangeLogRecord;
      if (!value || (value.id != null && value.id !== id)) {
        close();
        return;
      }
      detailRecord.value = value;
      detailFields.value = value.changeDetail?.fields || [];
    } catch (error) {
      if (seq !== sequence) return;
      close();
      errorReporter.captureError(error);
    } finally {
      if (seq === sequence) loading.value = false;
    }
  }
  defineExpose({ showModal, detailVisible, close });
  const displayedRows = ref<DataChangeFieldItem[]>([]);
  const list = useRecordList(() => displayedRows.value, { key: (row) => row.field });
  function fieldValue(row: DataChangeFieldItem, field: string) {
    if (field === 'label') return row.label || row.field;
    return formatFieldValue(row[field as keyof DataChangeFieldItem], row.field);
  }
</script>
