<template>
  <a-modal
    :open="true"
    :title="output ? '按订单加工' : '带入订单 BOM'"
    width="min(1160px, 96vw)"
    :mask-closable="false"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    @cancel="emit('close')"
  >
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-input-search
          v-model:value.trim="keyword"
          allow-clear
          placeholder="搜索生产单号"
          aria-label="生产单号"
          :disabled="busy"
          :maxlength="100"
          @search="search"
        />
        <a-radio-group v-model:value="summary" button-style="solid" :disabled="busy">
          <a-radio-button :value="false">按款色尺码</a-radio-button>
          <a-radio-button :value="true">按 BOM 汇总</a-radio-button>
        </a-radio-group>
      </div>
      <div class="table-setting-block">
        <TableOperator
          :table-id="TABLE_ID_CONST.BUSINESS.COOPERATION_MATERIAL_BOM_PICKER"
          :model-value="columns"
          :refresh="load"
          @update:model-value="setColumns"
        />
      </div>
    </div>
    <p>
      明细按款色尺码分页，汇总按同单同一 BOM
      合并后分页。表头筛选和排序覆盖全部可见结果。
      <template v-if="output">请选择同一订单的加工产出。审核时按原 BOM 汇总已审加工量，工艺与采购单位不同时按档案换算为采购单位。</template>
      <template v-else>带入毛需求后可调整用量，不占用生产需求。工艺单位与采购单位不一致时，需按采购单位填写用量。</template>
    </p>
    <a-alert v-if="failure" :message="failure" type="error" show-icon />
    <RecordTable
      ref="table"
      v-bind="list.table"
      :row-key="keyOf"
      :columns="columns"
      :data-source="rows"
      :loading="busy"
      :query="headers"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'min(44dvh,440px)' }"
      @query-change="search"
    >
      <template #bodyCell="{ record, column }">{{ localValue(record, column.dataIndex) ?? '—' }}</template>
      <template #emptyText>未找到可用的用料计划，请核对生产单号、订单 BOM 和物料权限</template>
    </RecordTable>
    <div class="query-table-page">
      <span>本页 {{ rows.length }} 行</span>
      <a-button v-if="table?.hasQuery" type="link" @click="clearHeaders">清空明细筛选</a-button>
      <a-pagination
        :current="pageNum"
        :page-size="pageSize"
        :total="total"
        :disabled="busy"
        show-size-changer
        show-less-items
        show-quick-jumper
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        @change="page"
      />
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="emit('close')">取消</a-button>
        <a-button type="primary" :disabled="busy || !list.targets.length" :loading="appending" @click="append"
          >带入所选（{{ list.targets.length }}）</a-button
        >
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { Line, Option } from '/@/api/business/cooperation/cooperation-api';
  import { queryPlan } from '/@/api/business/order/material-plan/material-plan-api';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import type { PlanLine, PlanOrder } from '/@/api/business/order/material-plan/material-plan-model';
  import { canUsePlan, copyPlan, planView, planVisible } from '/@/components/business/cooperation/components/processing';
  import { resolveMaterials } from '/@/components/business/cooperation/components/processing-archive';

  const props = defineProps<{ write: (key: string) => boolean; output?: boolean; order?: string }>();
  const emit = defineEmits<{ close: []; append: [rows: Line[], production?: Option] }>();
  const user = useUserStore();
  const keyword = ref(props.output ? props.order ?? '' : ''),
    summary = ref(!!props.output),
    pageNum = ref(1),
    pageSize = ref(PAGE_SIZE),
    total = ref(0);
  const orders = ref<PlanOrder[]>([]),
    loading = ref(false),
    appending = ref(false),
    failure = ref('');
  const busy = computed(() => loading.value || appending.value);
  const headers = reactive<HeaderQuery>({});
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const initial = [
    { dataIndex: 'orderNo', title: '生产单号', width: 190 },
    ...(
      [
        ['itemCode', '物料编码'],
        ['itemName', '物料名称'],
        ['spec', '规格'],
      ] as const
    )
      .filter(([key]) => planView(user, key) && (key !== 'spec' || props.write(key)))
      .map(([dataIndex, title]) => ({ dataIndex, title, width: 142 })),
    { dataIndex: 'accessoryFlag', title: '类别', width: 92 },
    { dataIndex: 'plannedQty', title: '毛需求', width: 132 },
    ...(
      [
        ['unitName', '工艺单位'],
        ['po', 'PO'],
        ['orderColor', '款色'],
        ['orderSize', '尺码'],
      ] as const
    )
      .filter(([key]) => planView(user, key))
      .map(([dataIndex, title]) => ({ dataIndex, title, width: 112 })),
  ];
  const columns = ref(initial);
  function setColumns(next: typeof initial) {
    columns.value = permittedColumns(next, (col) => initial.some((item) => item.dataIndex === col.dataIndex));
    if (table.value?.hasQuery) clearHeaders();
  }
  function clearHeaders() {
    table.value?.reset();
    search();
  }
  type Row = PlanLine & { orderNo?: string };
  const rows = computed(() =>
    orders.value.flatMap((order) => {
      const lines = (order.lines || []).filter((line) => planVisible(user, line));
      return lines.map((line) => ({ ...line, orderNo: order.orderNo }));
    })
  );
  function localValue(row: Row, key: string) {
    if (key === 'accessoryFlag') return row.accessoryFlag ? '辅料' : '面料';
    if (key === 'plannedQty') return displayDecimal(row.plannedQty);
    return row[key as keyof Row];
  }
  const keyOf = (row: Row) => row.sourceOrderId + '/' + row.sourceBomId + '/' + row.sourceLineIds.join('/');
  const list = useRecordList(() => rows.value, { key: keyOf, disabled: () => busy.value, open: () => {} });
  const session = captureSession();
  let epoch = 0;
  const current = (token: number) => epoch === token && isCurrentSession(session) && canUsePlan(user, props.write);
  function search() {
    pageNum.value = 1;
    void load();
  }
  function page(num: number, size: number) {
    pageNum.value = pageSize.value === size ? num : 1;
    pageSize.value = size;
    void load();
  }
  async function load() {
    if (appending.value || !current(epoch)) return;
    const token = ++epoch;
    loading.value = true;
    orders.value = [];
    list.clear();
    list.locate(undefined);
    failure.value = '';
    try {
      const { data } = await queryPlan({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        keyword: keyword.value || undefined,
        processingMode: summary.value ? 'BOM' : 'LINES',
        ...headers,
      });
      if (!current(token)) return;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / pageSize.value));
      if (pageNum.value > last) {
        pageNum.value = last;
        await load();
        return;
      }
      orders.value = data.list ?? [];
    } catch {
      if (current(token)) {
        failure.value = '用料计划读取失败，请刷新重试';
        total.value = 0;
      }
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  async function append() {
    const selected = list.targets;
    if (!current(epoch) || busy.value || !selected.length) return;
    const token = ++epoch;
    appending.value = true;
    failure.value = '';
    try {
      const archives = await resolveMaterials(
        selected,
        (row) => ({ id: row.itemId!, accessory: !!row.accessoryFlag }),
        () => current(token)
      );
      if (!current(token) || !archives) return;
      const copied = selected.map((row, i) => copyPlan(user, row, props.write, archives[i].unitName));
      // 原料仍可自行核实用量。按订单加工需要可校验的单位，换算失败不得默认一比一。
      if (props.output && user.hasPermission('material:conversion:query') && planView(user, 'unitName')) {
        for (let i = 0; i < selected.length; i++) {
          const row = selected[i];
          const archive = archives[i];
          if (!copied[i].quantity && archive.convert && row.unitName && archive.processName === row.unitName) {
            copied[i].quantity = displayDecimal(await archive.convert(displayDecimal(row.plannedQty)));
            if (!current(token)) return;
          }
        }
      }
      const missing = copied.filter((row) => !row.quantity).length;
      if (props.output) {
        const origin = selected[0];
        if (!origin.orderNo || selected.some((row) => row.sourceOrderId !== origin.sourceOrderId)) {
          failure.value = '同一加工单请选同一张生产订单的用料';
          return;
        }
        if (missing) {
          failure.value = '请核对工艺与采购单位、换算规则及其权限，不能直接按订单加工';
          return;
        }
        const rows = copied.map((row, i) => ({
          ...row, lineType: 'OUTPUT', sourceBomId: selected[i].sourceBomId, sourceBomName: origin.orderNo,
        }));
        emit('append', rows, { value: origin.sourceOrderId, label: origin.orderNo });
        return;
      }
      if (missing) message.warning(missing + ' 行单位不一致或未知，请核对采购单位并手工填写用量');
      emit('append', copied);
    } catch {
      if (current(token)) failure.value = '加工用料带入失败，请核对档案、权限和物料状态';
    } finally {
      if (token === epoch) appending.value = false;
    }
  }
  watch(summary, search);
  onMounted(load);
  onBeforeUnmount(() => ++epoch);
</script>
<style scoped>
  .table-btn-block,
  .table-operate-block,
  .query-table-page {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .table-operate-block :deep(.ant-input-search) {
    width: min(245px, 72vw);
  }
  .table-btn-block,
  .query-table-page {
    justify-content: space-between;
  }
  p {
    color: var(--di-secondary);
    margin: 10px 0;
  }
</style>
