<template>
  <a-modal
    :open="true"
    :title="output ? '按订单加工' : '带入订单 BOM'"
    width="min(1160px, 96vw)"
    :mask-closable="false"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    @cancel="close"
  >
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-input-search
          v-if="!reviewing"
          v-model:value.trim="keyword"
          allow-clear
          placeholder="搜索生产单号"
          aria-label="生产单号"
          :disabled="busy"
          :maxlength="100"
          @search="search"
        />
        <a-button v-if="!reviewing" :disabled="busy" @click="reset">重置</a-button>
        <a-radio-group v-model:value="summary" button-style="solid" :disabled="busy || count > 0">
          <a-radio-button :value="false">按款色尺码</a-radio-button>
          <a-radio-button :value="true">按 BOM 汇总</a-radio-button>
        </a-radio-group>
        <a-button :disabled="busy || !count" @click="review">{{ reviewing ? '返回候选' : '查看已选（' + count + '）' }}</a-button>
        <a-button :disabled="busy || !count" @click="clear">清空选择</a-button>
      </div>
      <div class="table-setting-block" :style="{ display: reviewing ? 'none' : undefined }">
        <TableOperator
          :table-id="TABLE_ID_CONST.BUSINESS.COOPERATION_MATERIAL_BOM_PICKER"
          :model-value="columns"
          :refresh="load"
          :show-fullscreen="false"
          @update:model-value="setColumns"
          @columns-state="referenceSettingsChanged"
        />
      </div>
    </div>
    <p>
      <template v-if="count">切换明细和汇总前请先清空选择。</template>
      <template v-else>按 BOM 汇总时，同一订单的同一条 BOM 合并为一行。</template>
      <template v-if="output">请选择同一订单的加工产出。审核时按原 BOM 汇总已审加工量，工艺与采购单位不同时按档案换算为采购单位。</template>
      <template v-else>带入毛需求后可调整用量，不占用生产需求。工艺单位与采购单位不一致时，需按采购单位填写用量。</template>
    </p>
    <a-alert v-if="failure" :message="failure" type="error" show-icon />
    <RecordTable
      :key="reviewing ? 'review' : 'candidates'"
      ref="table"
      v-bind="tableBinding"
      :row-key="keyOf"
      :columns="personalListColumns"
      :data-source="rows"
      :loading="busy"
      :query="reviewing ? undefined : headers"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'min(44dvh,440px)' }"
      @query-change="page(1, pageSize)"
    >
      <template #bodyCell="{ record, column }">{{ localValue(record, column.dataIndex) ?? '—' }}</template>
      <template #emptyText>未找到可用的用料计划，请核对生产单号、订单 BOM 和物料权限</template>
    </RecordTable>
    <div class="query-table-page">
      <span aria-live="polite">
        已选 {{ count }} 行，最多可带入 {{ capacity }} 行
        <template v-if="output && count"> · 生产单 {{ targets[0].row.orderNo }}</template>
      </span>
      <a-button v-if="!reviewing && table?.hasQuery" type="link" :disabled="busy" @click="clearHeaders">清空明细筛选</a-button>
      <a-pagination
        v-if="!reviewing"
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
      <a-space wrap style="display: flex">
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :disabled="busy || !allowed || !targets.length" :loading="appending" @click="append">
          {{ needsReview ? '核对已选（' + count + '）' : count ? '带入所选（' + count + '）' : '带入当前行' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onMounted, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useSourceSelection } from '/@/components/business/source-selection';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { Line, Option } from '/@/api/business/cooperation/cooperation-api';
  import { queryPlan } from '/@/api/business/order/material-plan/material-plan-api';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import type { PlanLine, PlanQuery } from '/@/api/business/order/material-plan/material-plan-model';
  import { canUsePlan, copyPlan, planView, planVisible } from '/@/components/business/cooperation/components/processing';
  import { resolveMaterials } from '/@/components/business/cooperation/components/processing-archive';
  import { useCooperationFields, useProjection } from '../references';

  const props = defineProps<{ write: (key: string) => boolean; output?: boolean; order?: string; orderId?: Id; remaining?: number }>();
  const emit = defineEmits<{ close: []; append: [rows: Line[], production?: Option] }>();
  const user = useUserStore();
  const keyword = ref(props.output ? props.order ?? '' : ''),
    applied = ref(keyword.value),
    summary = ref(!!props.output),
    pageNum = ref(1),
    pageSize = ref(PAGE_SIZE);
  const capacity = computed(() => Math.max(0, props.remaining ?? 500));
  const allowed = computed(() => canUsePlan(user, props.write) && (!props.output || ['productionId', 'sourceBomId', 'spec'].every(props.write)));
  const headers = reactive<HeaderQuery>({});
  const table = ref<{ hasQuery: boolean }>();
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
  const reviewColumns = initial.map((col) => ({ ...col, headerQuery: 'resize' }));
  function setColumns(next: typeof initial) {
    columns.value = permittedColumns(next, (col) => initial.some((item) => item.dataIndex === col.dataIndex));
    if (table.value?.hasQuery) clearHeaders();
  }
  function clearHeaders() {
    Object.assign(headers, { headerFilters: [], headerSort: undefined });
    page(1, pageSize.value);
  }
  function reset() {
    keyword.value = props.output && props.orderId ? props.order ?? '' : '';
    Object.assign(headers, { headerFilters: [], headerSort: undefined });
    search();
  }
  type Row = PlanLine & { orderNo?: string };
  function localValue(row: Row, key: string) {
    if (key === 'accessoryFlag') return row.accessoryFlag ? '辅料' : '面料';
    if (key === 'plannedQty') return displayDecimal(row.plannedQty);
    return row[key as keyof Row];
  }
  const keyOf = (row: Row) => row.sourceOrderId + '/' + row.sourceBomId + '/' + (summary.value ? 'BOM' : row.sourceLineIds.join('/'));
  const selection = useSourceSelection<Row, PlanQuery>({
    title: '加工用料',
    allowed: () => allowed.value,
    key: keyOf,
    version: (row) => [row.sourceOrderVersion, [...row.sourceLineIds].sort(), row.itemId, ...initial.map((column) => row[column.dataIndex as keyof Row])],
    eligible: (row) => planVisible(user, row) && (!props.output || (!!row.orderNo && (!props.orderId || row.sourceOrderId === props.orderId))),
    validate: (items) => {
      if (items.length > capacity.value) return '产出和用料合计最多 500 行，请减少选择或按 BOM 汇总';
      if (props.output && items.some((row) => row.sourceOrderId !== items[0].sourceOrderId)) return '同一加工单请选同一张生产订单的用料';
    },
    fetch: async (params) => {
      const { data } = await queryPlan(params);
      const list = (data.list ?? []).flatMap((order) => (order.lines ?? [])
        .filter((row) => planVisible(user, row) && row.sourceOrderId === order.id && row.sourceOrderVersion != null &&
          (order.version == null || order.version === row.sourceOrderVersion) && (!params.orderId || order.id === params.orderId))
        .map((row) => ({ ...row, orderNo: order.orderNo })));
      return { list, total: data.total };
    },
  });
  const { busy, appending, failure, rows, tableBinding, targets, total, count, reviewing, needsReview, review, clear } = selection;
  const activeColumns = computed(() => reviewing.value ? reviewColumns : columns.value);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => displayColumns.value,
  );
  const hasColumn = (...keys: string[]) =>
    allowed.value && !busy.value && !failure.value && referenceVisible(...keys);
  const visibleRows = computed(() => rows.value.filter(row => planVisible(user, row)));
  const materialFields = useCooperationFields<Row>({
    kind: 'material', fields: ['materialId'], rows: () => visibleRows.value, view: 'list',
    subject: row => ({ materialId: row.itemId, accessoryFlag: row.accessoryFlag }), visible: () => hasColumn('itemCode', 'itemName'),
  });
  // 计划和生产单共用生产订单主键，BOM 行和来源明细键只用于原有的勾选与复核。
  const orderFields = ['productionOrder', 'materialPlan'].map(source => useProjection<Row>({
    source, label: source === 'productionOrder' ? '生产订单' : '用料计划', slot: 'plan_' + source, view: 'list',
    rows: () => visibleRows.value, id: row => row.sourceOrderId, enabled: () => hasColumn('orderNo'),
  }));
  const displayColumns = computed(() => [...activeColumns.value, ...materialFields.value, ...orderFields.flatMap(group => group.value)]);
  function search() {
    applied.value = keyword.value;
    page(1, pageSize.value);
  }
  function page(num: number, size: number) {
    if (reviewing.value || appending.value) return;
    pageNum.value = pageSize.value === size ? num : 1;
    pageSize.value = size;
    void load();
  }
  function load() {
    return selection.load({
      ...headers,
      pageNum: pageNum.value,
      pageSize: pageSize.value,
      orderId: props.output ? props.orderId : undefined,
      keyword: applied.value || undefined,
      processingMode: summary.value ? 'BOM' : 'LINES',
    }, (last) => { pageNum.value = last; });
  }
  function append() {
    return selection.confirm(async (selected, active) => {
      const archives = await resolveMaterials(
        selected,
        (row) => ({ id: row.itemId!, accessory: !!row.accessoryFlag }),
        active
      );
      if (!active() || !archives) return;
      const copied = selected.map((row, i) => copyPlan(user, row, props.write, archives[i].unitName));
      // 原料仍可自行核实用量。按订单加工需要可校验的单位，换算失败不得默认一比一。
      if (props.output && user.hasPermission('material:conversion:query') && planView(user, 'unitName')) {
        for (let i = 0; i < selected.length; i++) {
          const row = selected[i];
          const archive = archives[i];
          if (!copied[i].quantity && archive.convert && row.unitName && archive.processName === row.unitName) {
            copied[i].quantity = displayDecimal(await archive.convert(displayDecimal(row.plannedQty)));
            if (!active()) return;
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
    });
  }
  function close() {
    selection.reset();
    emit('close');
  }
  watch(summary, () => {
    selection.reset();
    page(1, pageSize.value);
  });
  watch([allowed, () => user.permissionVersion, () => user.loginStamp, () => props.output, () => props.orderId, () => props.order], close);
  onMounted(load);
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
