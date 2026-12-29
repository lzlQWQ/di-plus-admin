<template>
  <a-button data-design-button="自动排程" data-design-trigger="saved" :disabled="disabled" @click="begin">自动排程</a-button>
  <a-modal v-if="open" open title="自动排程" :width="870" :mask-closable="false" @cancel="close">
    <div class="plan-sheet">
      <div class="plan-head">
        <label>起排日期 <a-date-picker v-model:value="start" value-format="YYYY-MM-DD" :allow-clear="false" :disabled="loading" /></label>
        <a-radio-group v-if="estimate()" v-model:value="useWorkday" :disabled="loading" button-style="solid">
          <a-radio-button :value="false">自然日</a-radio-button>
          <a-radio-button :value="true">工作日</a-radio-button>
        </a-radio-group>
        <span v-if="useWorkday">工期按工作天数填写，跳过休假，未设置的日期照常计入。</span>
        <span v-else>按明细顺序依次安排，自然日计时。应用前请核对新日期。</span>
      </div>
      <RecordTable
        :table-id="TABLE_ID_CONST.EMBEDDED.SAMPLE_PLAN"
        :columns="columns"
        :data-source="rows"
        row-key="seq"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'max(160px, calc(100dvh - 360px))' }"
        size="small"
        bordered
      >
        <template #bodyCell="{ column, record }">
          <a-input-number
            v-if="column.dataIndex === 'days'"
            v-model:value="days[record.seq - 1]"
            :disabled="loading"
            :aria-label="'第 ' + record.seq + ' 行工期'"
            :min="1"
            :max="365"
            :precision="0"
          />
          <span v-else-if="column.dataIndex === 'planned'" class="planned">{{ record.planned }}</span>
          <span v-else>{{ record[column.dataIndex] || '—' }}</span>
        </template>
      </RecordTable>
    </div>
    <template #footer>
      <a-button @click="close">取消</a-button>
      <a-button :type="proposed.length ? 'default' : 'primary'" :loading="loading" @click="preview">试排</a-button>
      <a-button type="primary" :disabled="loading || !proposed.length || disabled" @click="apply">应用到明细</a-button>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { access } from '/@/components/business/workday/access';
  import { planRequest, previewPlan, type PlanDates } from '/@/api/business/sample/repair';
  import type { DocumentRow } from '/@/api/business/sample/sample-api';
  const props = defineProps<{ draft: DocumentRow; disabled: boolean }>();
  const emit = defineEmits<{ apply: [dates: PlanDates[]] }>();
  const columns = [
    { title: '行', dataIndex: 'seq', width: 48, headerQuery: false },
    { title: '节点', dataIndex: 'nodeName', width: 112 },
    { title: '人员', dataIndex: 'employeeName', width: 112 },
    { title: '工期（天）', dataIndex: 'days', width: 116, configurable: false },
    { title: '原计划', dataIndex: 'current', width: 208 },
    { title: '试排结果', dataIndex: 'planned', width: 208 },
  ];
  const open = ref(false),
    loading = ref(false),
    start = ref('');
  const proposed = ref<PlanDates[]>([]),
    days = ref<(number | null)[]>([]);
  const period = (line?: { startDate?: unknown; endDate?: unknown }) =>
    line?.startDate || line?.endDate ? [line.startDate || '—', line.endDate || '—'].join(' 至 ') : '—';
  const rows = computed(() =>
    (props.draft.lines ?? []).map((row, index) => ({
      seq: index + 1,
      days: days.value[index],
      planned: period(proposed.value[index]),
      nodeName: row.nodeName,
      employeeName: row.employeeName,
      current: period({ startDate: row.startDate, endDate: row.endDate }),
    }))
  );
  const { estimate } = access(useUserStore());
  const useWorkday = ref(false);
  const request = computed(() => planRequest(props.draft, start.value, days.value, useWorkday.value));
  watch(
    estimate,
    (allowed) => {
      if (!allowed && useWorkday.value) close();
    },
    { flush: 'sync' }
  );
  let session = captureSession(),
    attempt = 0;
  function close() {
    ++attempt;
    open.value = false;
    loading.value = false;
    proposed.value = [];
  }
  onBeforeUnmount(close);
  function begin() {
    session = captureSession();
    useWorkday.value = false;
    const lines = props.draft.lines ?? [];
    start.value = String(lines[0]?.startDate || props.draft.date || dayjs().format('YYYY-MM-DD'));
    days.value = lines.map((line) => {
      if (!line.startDate || !line.endDate) return 1;
      const duration = dayjs(String(line.endDate)).diff(String(line.startDate), 'day') + 1;
      return duration > 0 && duration <= 365 ? duration : 1;
    });
    if (typeof request.value === 'string') return message.warning(request.value);
    open.value = true;
  }
  watch(
    request,
    () => {
      proposed.value = [];
    },
    { flush: 'sync' }
  );
  async function preview() {
    if (loading.value || props.disabled || !isCurrentSession(session) || (useWorkday.value && !estimate())) return;
    const params = request.value;
    if (typeof params === 'string') return message.warning(params);
    const token = ++attempt;
    loading.value = true;
    proposed.value = [];
    try {
      const { data } = await previewPlan(params);
      if (token !== attempt || request.value !== params || !isCurrentSession(session) || props.disabled) return;
      if (data.length !== rows.value.length || data.some((row) => !row.startDate || !row.endDate))
        return message.warning('试排结果不完整，请重新试排');
      proposed.value = data;
    } finally {
      if (token === attempt) loading.value = false;
    }
  }
  function apply() {
    if (loading.value || props.disabled || !isCurrentSession(session) || !proposed.value.length || (useWorkday.value && !estimate())) return;
    emit('apply', proposed.value);
    close();
    message.success('日期已带入，请核对明细后保存');
  }
</script>
<style scoped>
  .plan-sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    padding: 8px 0;
  }
  .plan-head,
  .plan-head label {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .planned {
    font-weight: 600;
    color: var(--ant-primary-color);
  }
</style>
