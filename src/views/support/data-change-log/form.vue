<!-- 数据变更日志 详情弹窗，展示单条变更记录的结构化明细。 -->
<template>
  <a-modal v-model:open="detailVisible" title="数据变更详情" :footer="null" width="900px">
    <a-descriptions v-if="detailRecord" bordered :column="2" size="small">
      <a-descriptions-item label="目标数据ID">{{ detailRecord.targetDataId || '-' }}</a-descriptions-item>
      <a-descriptions-item label="操作者">{{ detailRecord.operatorUserName || '-' }}</a-descriptions-item>
      <a-descriptions-item label="操作">{{
        detailRecord.operation || (detailRecord.changeAction ? ACTION_LABELS[detailRecord.changeAction] : '') || '-'
      }}</a-descriptions-item>
      <a-descriptions-item label="发生时间" :span="2">{{ detailRecord.occurTime || detailRecord.createTime || '-' }}</a-descriptions-item>
    </a-descriptions>
    <a-table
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
    </a-table>
    <a-empty v-else description="暂无结构化变更明细" />
  </a-modal>
</template>

<script setup lang="ts">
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
    operatorUserName?: string;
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

  // 打开详情弹窗：优先请求后端详情，失败时回退使用列表行数据
  async function showModal(record: Record<string, unknown>) {
    if (!useUserStore().hasPermission('support:dataChangeLog:detail')) return;
    const baseRecord = record as unknown as DataChangeLogRecord;
    try {
      const response = await dataChangeLogApi.queryDetail(baseRecord.id);
      detailRecord.value = (response.data as DataChangeLogRecord) || baseRecord;
    } catch (error) {
      detailRecord.value = baseRecord;
      errorReporter.captureError(error);
    }
    detailFields.value = detailRecord.value?.changeDetail?.fields || [];
    detailVisible.value = true;
  }
  defineExpose({ showModal });
</script>
