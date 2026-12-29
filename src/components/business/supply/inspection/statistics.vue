<template>
  <RecordPanel :open="canStatistics()" :title="meta.title + ' · 检验统计'" :dirty="false" @close="emit('close')">
    <RecordSection title="按检验日期汇总" hint="仅统计已审核单据。除状态外，沿用列表的查询、表头和扩展筛选。超过 2000 单请缩小日期范围。">
      <a-form class="query-form" :model="query" :disabled="loading" @finish="refresh">
        <a-row class="query-form-row">
          <a-form-item label="检验日期" class="query-form-item">
            <a-range-picker v-model:value="query.range" value-format="YYYY-MM-DD" />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-space wrap>
              <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
              <a-button @click="reset"><ReloadOutlined />重置</a-button>
            </a-space>
          </a-form-item>
        </a-row>
      </a-form>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-typography-text v-if="statisticVisible('dyeLots')" type="secondary">缸数按单去重，同一缸跨单分别计数。</a-typography-text>
        </div>
        <div class="table-setting-block">
          <TableOperator :model-value="columns" :table-id="tableId" :show-fullscreen="false" :refresh="refresh" @update:model-value="changeColumns" />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="检验统计加载失败，请核对权限和日期范围后重试。" />
      <template v-else>
        <RecordTable
          :columns="columns"
          :data-source="rows"
          :local-page="page"
          :loading="loading"
          row-key="bizDate"
          bordered
          size="small"
          :scroll="{ x: 'max-content' }"
          :pagination="false"
          @local-total="total = $event"
          @query-change="page.current = 1"
        >
          <template #bodyCell="{ record, column }">{{ record[column.dataIndex] ?? '—' }}</template>
        </RecordTable>
        <div class="query-table-page">
          <a-pagination
            :current="page.current"
            :page-size="page.pageSize"
            :total="total"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            :disabled="loading"
            show-size-changer
            show-quick-jumper
            show-less-items
            @change="changePage"
          />
        </div>
      </template>
    </RecordSection>
    <template #footer="{ close }"><a-space><a-button @click="close">关闭</a-button></a-space></template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { inspectionAccess, type InspectionKind } from '/@/api/business/supply/quality-model';
  import { supplyApi, type InspectionFilters, type InspectionStatistics } from '/@/api/business/supply/supply-api';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ kind: InspectionKind; filters: InspectionFilters }>();
  const emit = defineEmits(['close']);
  const { meta, user, canStatistics, statisticVisible } = inspectionAccess(props.kind);
  const api = supplyApi(props.kind);
  const tableId = props.kind === 'FabricQuality' ? TABLE_ID_CONST.BUSINESS.SUPPLY_FABRIC_QUALITY_STATS : TABLE_ID_CONST.BUSINESS.SUPPLY_ACCESSORY_QUALITY_STATS;
  const headings: Record<keyof InspectionStatistics, string> = {
    bizDate: '检验日期', batches: '检验单数', failedBatches: '不合格单数', exemptBatches: '免检单数',
    dyeLots: '缸数', testedItems: '理化项目数', failedItems: '理化不合格数',
  };
  const columns = ref<TableColumn[]>(Object.entries(headings).filter(([key]) => statisticVisible(key)).map(([dataIndex, title]) =>
    ({ dataIndex, title, width: dataIndex === 'bizDate' ? 156 : 128 })));
  function changeColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, ({ dataIndex }) => statisticVisible(dataIndex));
  }
  const rows = ref<InspectionStatistics[]>([]);
  const query = reactive<{ range?: [string, string] | null }>({});
  const page = reactive({ current: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const failed = ref(false);
  const loading = ref(false);
  let request = 0;
  async function refresh() {
    if (loading.value || !canStatistics()) return;
    const session = captureSession();
    const ticket = ++request;
    const valid = () => request === ticket && isCurrentSession(session) && canStatistics();
    loading.value = true;
    failed.value = false;
    page.current = 1;
    rows.value = [];
    try {
      const { data } = await api.statistics({ ...props.filters, startDate: query.range?.[0], endDate: query.range?.[1] });
      if (valid()) rows.value = data;
    } catch (error) {
      if (!valid()) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (ticket === request) loading.value = false;
    }
  }
  function changePage(current: number, pageSize: number) {
    if (!loading.value) Object.assign(page, { current, pageSize });
  }
  function reset() {
    query.range = undefined;
    void refresh();
  }
  watch(() => PAGE_SIZE_OPTIONS.join(','), () => {
    if (!PAGE_SIZE_OPTIONS.includes(String(page.pageSize))) changePage(1, PAGE_SIZE);
  });
  watch(() => [user.permissionVersion, user.fieldPermissionMap, canStatistics()], () => {
    ++request;
    rows.value = [];
    columns.value = [];
    emit('close');
  });
  onMounted(refresh);
  onBeforeUnmount(() => ++request);
</script>
