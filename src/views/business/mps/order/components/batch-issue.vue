<template>
  <a-button :disabled="disabled || open" :title="disabled ? '请选择 1 至 100 张已审且无待审调整的生产订单' : undefined" @click="show">
    {{ colorIssue() ? '批量 / 按色下达' : '批量下达' }}
  </a-button>
  <a-modal
    v-if="open"
    :open="true"
    title="批量下达生产制单"
    :width="single && byColor ? 'min(960px, 96vw)' : 'min(600px, 96vw)'"
    centered
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @cancel="close"
  >
    <div class="issue-body">
      <div class="scope"><strong>已选 {{ sources.length }} 张生产订单</strong>{{ sources.map((row) => row.orderNo).join('、') }}</div>
      <ReferenceValues v-for="order in sources" :key="order.id" source="productionOrder" :label="order.orderNo || '生产订单'" :id="order.id" :enabled="open && batchIssue()" />
      <a-space wrap>
        <a-radio-group v-if="single && colorIssue()" v-model:value="byColor" :disabled="saving" aria-label="下达范围">
          <a-radio :value="false">按整款（全部配码）</a-radio>
          <a-radio :value="true">按款色勾选</a-radio>
        </a-radio-group>
        <a-checkbox v-else-if="colorIssue()" v-model:checked="byColor" :disabled="saving">每款按颜色分单</a-checkbox>
        <a-checkbox v-if="byColor != null && authorized('approve')" v-model:checked="approve" :disabled="saving">生成后立即审核</a-checkbox>
      </a-space>
      <div v-if="byColor == null">请先选择下达范围。按整款时每款生成一张制单，按款色时可以单独选择颜色。</div>
      <template v-else-if="byColor && single">
        <a-alert v-if="failed" type="error" show-icon message="配码读取不完整或订单已变化，请关闭后刷新核对。" />
        <RecordTable
          @column-visibility="rowAnchors.changed"
          v-else
          :table-id="TABLE_ID_CONST.BUSINESS.MPS_COLOR_ISSUE"
          row-key="key"
          :columns="colorDisplayColumns"
          :data-source="choices"
          :loading="loading || saving"
          :row-selection="rowSelection"
          :scroll="{ x: 'max-content', y: 'min(40dvh, 420px)' }"
          size="small"
          bordered
          :pagination="false"
          @local-rows="keepVisible"
        >
          <template #action>
            <a-button :disabled="disabled || !eligible.size || loading || saving" @click="toggleAll">
              {{ all ? '清空选择' : '全选可下达（' + eligible.size + '）' }}
            </a-button>
            <span>当前 {{ visible.length }} / {{ choices.length }} 组，已占用 {{ visible.filter((row) => row.occupied).length }} 组</span>
          </template>
          <template #bodyCell="{ column, text, record }">
            <template v-if="column.dataIndex === 'sizeCount'">{{ record.ids.length }}</template>
            <template v-else-if="column.dataIndex === 'quantity'">{{ displayDecimal(text) }}</template>
            <a-tag v-else-if="column.dataIndex === 'occupied'" :color="record.occupied || !record.quantity ? 'default' : 'processing'">
              {{ state(record) }}
            </a-tag>
            <template v-else>{{ text || '—' }}</template>
          </template>
          <template #emptyText>{{ loading ? '正在核对生产订单配码' : choices.length ? '没有符合筛选条件的款色' : '没有可下达的款色' }}</template>
        </RecordTable>
        <span v-if="!failed && !loading">
          每组下达全部配码。筛选会取消隐藏行的勾选。已有占用时，请用「下达制单」办理余量。
          <template v-if="!exact">来源未返回色号，同名异码会分别生成制单。</template>
        </span>
      </template>
      <div v-else>
        {{ byColor ? '所有选中订单按款色分单，包含全部颜色。' : '每张订单每个款号生成一张制单，包含全部配码。' }}
        已有占用时整批取消，请用「下达制单」办理余量。拆子款请用「按子款下达」。
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <span v-if="single && byColor" aria-live="polite">
          已选 {{ chosen.length }} 组，{{ lineIds?.length }} 行配码，下达数量 {{ quantity }}{{ exact ? '，生成 ' + chosen.length + ' 张制单' : '' }}
        </span>
        <a-tag v-if="overLimit" color="warning">一次最多 100 张制单、500 行配码，请分批勾选</a-tag>
        <a-button :disabled="saving" @click="close">取消</a-button>
        <a-button type="primary" :disabled="!ready" :loading="saving" @click="submit">{{ approve ? '生成并审核' : '生成草稿' }}</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import { mpsApi } from '/@/api/business/mps/order/order-api';
  import type { Order } from '/@/api/business/order/order-api';
  import { colorChoices, useMpsAccess } from '../access';
  import { useIssueSelection } from './issue-selection';

  const props = defineProps<{ sources: readonly Order[]; blocked: boolean }>();
  const emit = defineEmits<{ reload: [] }>();
  const { batchIssue, colorIssue, authorized } = useMpsAccess();
  const open = ref(false);
  const byColor = ref<boolean>();
  const approve = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  const saving = ref(false);
  type Choice = ReturnType<typeof colorChoices>[number];
  const choices = ref<Choice[]>([]);
  // 同名款号或颜色不能作为引用键。按来源行号取回本组已核验的款号档案键。
  const itemsByLine = ref(new Map<string, string>());
  const exact = computed(() => choices.value.every((row) => row.colorCode != null));
  const state = (row: Choice) => row.occupied ? '已有占用' : row.quantity ? '可下达' : '数量异常';
  const columns = computed(() => [
    { dataIndex: 'itemCode', title: '款号', width: 164, configurable: false },
    ...(exact.value ? [{ dataIndex: 'colorCode', title: '色号', width: 120, configurable: false }] : []),
    { dataIndex: 'color', title: '颜色', width: 132, configurable: false },
    { dataIndex: 'sizeCount', title: '配码行', width: 108, ...detailHeader(true, (row: Choice) => row.ids.length) },
    { dataIndex: 'quantity', title: '订单数量', width: 126, ...detailHeader(true, (row: Choice) => row.quantity) },
    { dataIndex: 'occupied', title: '状态', width: 118, headerValue: state },
  ]);
  const single = computed(() => (props.sources.length === 1 ? props.sources[0] : undefined));
  const disabled = computed(
    () =>
      !batchIssue() || props.blocked || !props.sources.length || props.sources.length > 100 ||
      props.sources.some((row) => !row.id || row.version == null || !row.orderNo || !['APPROVED', 'FINANCED'].includes(row.status || '') || row.adjustmentStatus === 'PENDING')
  );
  const { rowSelection, keepVisible, chosen, quantity, visible, eligible, toggleAll, all } = useIssueSelection(
    (row: Choice) => row.key,
    () => saving.value || loading.value || disabled.value
  );
  const lineIds = computed(() => single.value && byColor.value ? chosen.value.flatMap((group) => group.ids) : undefined);
  const overLimit = computed(() => chosen.value.length > 100 || (lineIds.value?.length ?? 0) > 500);
  const ready = computed(
    () => open.value && byColor.value != null && !disabled.value && !saving.value && (!approve.value || authorized('approve')) &&
      (!byColor.value || (colorIssue() && (!single.value || (!failed.value && !loading.value && !overLimit.value && !!lineIds.value?.length))))
  );
  let generation = 0;
  let session = captureSession();
  const valid = (seq: number) => open.value && generation === seq && isCurrentSession(session) && batchIssue();
  function reset() {
    generation++;
    open.value = saving.value = failed.value = loading.value = false;
    byColor.value = approve.value = false;
    choices.value = [];
    itemsByLine.value.clear();
    keepVisible([]);
  }
  function close() {
    if (!saving.value) reset();
  }
  watch([() => JSON.stringify(props.sources.map(({ id, version }) => [id, version])), batchIssue, colorIssue], reset);
  watch(() => authorized('approve'), () => (approve.value = false));
  onBeforeUnmount(reset);
  function show() {
    if (disabled.value || open.value) return;
    session = captureSession();
    byColor.value = single.value && colorIssue() ? undefined : false;
    open.value = true;
  }
  watch(byColor, async (enabled) => {
    keepVisible([]);
    approve.value = false;
    const source = single.value;
    if (!enabled || !open.value || !source?.id || !colorIssue() || choices.value.length || loading.value) return;
    const seq = generation;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await mpsApi.source(source.id);
      if (!valid(seq) || !colorIssue()) return;
      if (data.version !== source.version || data.id !== source.id) {
        failed.value = true;
        return;
      }
      const rows = data.lines ?? [];
      const groups = colorChoices(rows);
      if (groups.reduce((count, group) => count + group.ids.length, 0) !== rows.length) {
        failed.value = true;
        return;
      }
      itemsByLine.value = new Map(rows.flatMap(line => line.productionLineId && line.itemId ? [[line.productionLineId, line.itemId] as const] : []));
      choices.value = groups;
    } catch {
      if (valid(seq)) failed.value = true;
    } finally {
      if (seq === generation) loading.value = false;
    }
  });
  async function submit() {
    const seq = generation;
    if (!valid(seq) || !ready.value || (byColor.value && !colorIssue()) || (approve.value && !authorized('approve'))) return;
    saving.value = true;
    try {
      const { data } = await mpsApi.createBatch({
        orders: props.sources.map((row) => ({ id: row.id!, version: row.version! })),
        byColor: byColor.value === true,
        autoApprove: approve.value,
        lineIds: lineIds.value,
      });
      if (!valid(seq)) return;
      message.success('已生成 ' + data.length + ' 张' + (approve.value ? '已审核制单' : '制单草稿'));
      reset();
      emit('reload');
    } catch (error) {
      if (!valid(seq)) return;
      const code = (error as { data?: { code?: number } })?.data?.code;
      if (code == null || code === 30004 || code === 30038) {
        message.warning('请先到生产制单核对下达结果，再刷新生产订单操作');
        reset();
        emit('reload');
      }
    } finally {
      if (seq === generation) saving.value = false;
    }
  }

  const rowAnchors = useReferenceAnchors();
  const colorReferences = useProductionReferences(() => choices.value, [
    {
      source: 'productItem', label: '款号', slot: 'itemId',
      enabled: () => open.value && !!byColor.value && colorIssue() && rowAnchors.visible('itemCode'),
      id: row => itemsByLine.value.get(row.ids[0]),
    },
  ]);
  const colorDisplayColumns = computed(() => [...(columns.value), ...colorReferences.value]);
</script>
<style scoped>
  .issue-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .scope {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    max-height: 22dvh;
    overflow: auto;
    overflow-wrap: anywhere;
  }
</style>
