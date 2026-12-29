<template>
  <RecordPanel :open="visible" :dialog-width="990" title="旧版 AQL 抽检档位" :dirty="false" @close="close">
    <template v-if="visible">
      <a-form layout="inline" :model="filter" @finish="reload">
        <a-form-item label="检验水平" required
          ><EnumSelect v-model:value="filter.samplingLevel" :options="levels" width="115px" @change="reload"
        /></a-form-item>
        <a-form-item label="接收质量限" required
          ><EnumSelect v-model:value="filter.qualityLevel" :options="limits" width="115px" @change="reload"
        /></a-form-item>
        <a-form-item
          ><a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button></a-form-item
        >
      </a-form>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" :disabled="!list.single || loading || !canCopy" @click="copy(list.single)">复制为新档位</a-button>
          <span>仅展示旧版原始档位，已发布的调整请在方案列表查询。</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.QUALITY_BASELINE"
            :refresh="reload"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="旧版档位加载失败，请重新查询" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="rowKey"
        size="small"
        bordered
        :data-source="rows"
        :columns="columns"
        :pagination="false"
        :loading="loading"
        :scroll="{ y: 400 }"
        @rows-change="showRows"
      />
    </template>
    <template #footer><a-button @click="close">关闭</a-button></template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed, reactive, onBeforeUnmount } from 'vue';
  import { SearchOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { qualityPlanApi as api } from '/@/api/business/quality/plan/plan-api';
  import type { PlanFields } from '/@/api/business/quality/plan/plan-model';
  import { planAccess, labels, levels, limits, tiers, mandatory } from './plan';

  type Tier = PlanFields & { rowKey: number };
  const emit = defineEmits<{ copy: [row: PlanFields] }>();
  const { can, view, write } = planAccess(useUserStore());
  const filter = reactive({ samplingLevel: 'II', qualityLevel: '2.5' });
  const visible = ref(false),
    loading = ref(false),
    failed = ref(false);
  const canCopy = computed(() => mandatory('AQL').every((key) => write(key, true)));
  const columns = ref<TableColumn[]>([]);
  const rows = ref<Tier[]>([]),
    visibleRows = ref<Tier[]>([]);
  const list = useRecordList<Tier>(() => visibleRows.value, { key: (row) => row.rowKey, disabled: () => loading.value, open: copy });
  function showRows(value: Tier[]) {
    visibleRows.value = value;
  }
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => tiers.some((key) => key === c.dataIndex && view(key)));
  }
  let request = 0;
  function close() {
    request++;
    visible.value = false;
    loading.value = false;
    rows.value = [];
    visibleRows.value = [];
  }
  function copy(row?: Tier) {
    if (!row || !visible.value || loading.value || !canCopy.value) return;
    close();
    emit('copy', row);
  }
  function show() {
    if (!tiers.every(view)) return;
    columns.value = tiers.filter(view).map((dataIndex) => ({ dataIndex, key: dataIndex, title: labels[dataIndex], width: 125 }));
    visible.value = true;
    void reload();
  }
  async function reload() {
    const token = ++request,
      session = captureSession();
    rows.value = [];
    visibleRows.value = [];
    list.clear();
    list.locate(undefined);
    loading.value = false;
    failed.value = false;
    if (!visible.value || !tiers.every(view) || !filter.samplingLevel || !filter.qualityLevel) return;
    loading.value = true;
    try {
      const { data } = await api.baselines(filter.samplingLevel, filter.qualityLevel);
      if (token !== request || !isCurrentSession(session)) return;
      rows.value = data.map((row, rowKey) => ({ ...row, rowKey }));
    } catch (error) {
      if (token !== request || !isCurrentSession(session)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === request) loading.value = false;
    }
  }
  onBeforeUnmount(() => {
    request++;
  });
  defineExpose({ show, visible });
</script>
