<template>
  <a-button :disabled="disabled || open" @click="show">按子款下达</a-button>
  <a-modal
    v-if="open"
    :open="true"
    :title="'按子款下达 · ' + source?.orderNo"
    width="min(880px, 96vw)"
    centered
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @cancel="close"
  >
    <div class="issue-body">
      <ReferenceValues source="productionOrder" label="生产订单" :id="source?.id" :enabled="open && splitSuit()" />
      <a-space wrap>
        <span>制单号后缀</span>
        <a-radio-group v-model:value="suffix" aria-label="制单号后缀" :disabled="saving">
          <a-radio :value="1">子款编码</a-radio>
          <a-radio :value="2">子款名</a-radio>
          <a-radio :value="3">组成序号</a-radio>
        </a-radio-group>
        <a-checkbox v-if="authorized('approve')" v-model:checked="approve" :disabled="saving">生成后立即审核</a-checkbox>
      </a-space>
      <span>每个勾选的子款生成一张制单。下达数量按每套用量和规格对照计算，生成后不能改量。筛选会取消隐藏行的勾选。</span>
      <a-alert v-if="failed" type="error" show-icon message="读取套装组成失败，请关闭后重新打开。" />
      <RecordTable
        @column-visibility="rowAnchors.changed"
        :table-id="TABLE_ID_CONST.EMBEDDED.MPS_SUIT"
        v-else
        row-key="partId"
        :columns="suitDisplayColumns"
        :data-source="options"
        :loading="loading || saving"
        :row-selection="rowSelection"
        @local-rows="keepVisible"
        :scroll="{ x: 'max-content', y: 'min(40dvh, 420px)' }"
        size="small"
        bordered
        :pagination="false"
      >
        <template #action>
          <a-button :disabled="disabled || !eligible.size || loading || saving" @click="toggleAll">
            {{ all ? '清空选择' : '全选可下达（' + eligible.size + '）' }}
          </a-button>
          <span>当前 {{ visible.length }} / {{ options.length }} 项，已下达 {{ visible.filter((row) => row.occupied).length }} 项</span>
        </template>
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'quantity'">{{ displayDecimal(text) }}</template>
          <a-tag v-else-if="column.dataIndex === 'occupied'" :color="text ? 'default' : 'processing'">{{ text ? '已下达' : '可下达' }}</a-tag>
          <template v-else>{{ text }}</template>
        </template>
        <template #emptyText>{{ loading ? '正在核对套装组成' : options.length ? '没有符合筛选条件的子款' : '没有可拆分的套装组成，请核对生产订单、套装及规格对照。' }}</template>
      </RecordTable>
    </div>
    <template #footer>
      <a-space wrap>
        <span aria-live="polite">已选 {{ chosen.length }} 项，下达 {{ quantity }} 件，生成 {{ chosen.length }} 张制单</span>
        <a-tag v-if="chosen.length > 500" color="warning">一次最多下达 500 项，请分批勾选</a-tag>
        <a-button :disabled="saving" @click="close">取消</a-button>
        <a-button type="primary" :disabled="!ready" :loading="saving" @click="submit">
          {{ approve ? '生成并审核' : '生成草稿' }}
        </a-button>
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
  import type { Order } from '/@/api/business/order/order-api';
  import { mpsApi } from '/@/api/business/mps/order/order-api';
  import type { SuitCommand, SuitOption } from '/@/api/business/mps/order/order-model';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useMpsAccess } from '../access';
  import { useIssueSelection } from './issue-selection';

  const props = defineProps<{ source?: Order; blocked: boolean }>();
  const emit = defineEmits<{ reload: [] }>();
  const { splitSuit, authorized } = useMpsAccess();
  const columns = [
    { dataIndex: 'setItemCode', title: '套装款号', width: 150 },
    { dataIndex: 'itemCode', title: '子款编码', width: 155 },
    { dataIndex: 'itemName', title: '子款名', width: 190 },
    { dataIndex: 'quantity', title: '下达件数', width: 116, ...detailHeader(true, (row: SuitOption) => row.quantity) },
    { dataIndex: 'occupied', title: '状态', width: 100, headerValue: (row: SuitOption) => (row.occupied ? '已下达' : '可下达') },
  ];
  const open = ref(false),
    loading = ref(false),
    failed = ref(false),
    saving = ref(false);
  const suffix = ref<SuitCommand['billGenType']>(1);
  const approve = ref(false);
  const options = ref<SuitOption[]>([]);
  const disabled = computed(() => props.blocked || !props.source?.id || props.source.version == null || !splitSuit());
  const { rowSelection, keepVisible, chosen, quantity, visible, eligible, toggleAll, all } = useIssueSelection(
    (row: SuitOption) => row.partId,
    () => saving.value || loading.value || disabled.value
  );
  const ready = computed(
    () => open.value && !loading.value && !failed.value && !saving.value && !disabled.value && chosen.value.length > 0 && chosen.value.length <= 500
  );
  let generation = 0,
    session = captureSession();
  const valid = (seq: number) => generation === seq && open.value && isCurrentSession(session) && splitSuit();
  function reset() {
    generation++;
    open.value = false;
    loading.value = saving.value = false;
    options.value = [];
    keepVisible([]);
  }
  function close() {
    if (!saving.value) reset();
  }
  watch([() => props.source?.id, () => props.source?.version, splitSuit], reset);
  watch(() => authorized('approve'), () => (approve.value = false));
  onBeforeUnmount(reset);

  async function show() {
    if (open.value || disabled.value || !props.source?.id) return;
    const seq = ++generation;
    session = captureSession();
    open.value = loading.value = true;
    failed.value = approve.value = false;
    suffix.value = 1;
    try {
      const { data } = await mpsApi.suitCandidates(props.source.id);
      if (!valid(seq)) return;
      options.value = data;
    } catch {
      if (valid(seq)) failed.value = true;
    } finally {
      if (seq === generation) loading.value = false;
    }
  }
  async function submit() {
    const { id, version } = props.source ?? {};
    const seq = generation;
    if (!ready.value || !valid(seq) || !id || version == null || (approve.value && !authorized('approve'))) return;
    saving.value = true;
    try {
      const { data } = await mpsApi.splitSuit({
        productionId: id,
        productionVersion: version,
        partIds: chosen.value.map((row) => row.partId),
        billGenType: suffix.value,
        autoApprove: approve.value,
      });
      if (!valid(seq)) return;
      message.success('已生成 ' + data.length + ' 张' + (approve.value ? '已审核制单' : '制单草稿') + '，可在生产制单中按生产订单查询');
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
      if (generation === seq) saving.value = false;
    }
  }

  const rowAnchors = useReferenceAnchors();
  const suitReferences = useProductionReferences(() => options.value, [
    {
      source: 'productItem', label: '套装子款', slot: 'itemId',
      enabled: () => open.value && splitSuit() && rowAnchors.visible('itemCode', 'itemName'), id: row => row.itemId,
    },
  ], 'detail');
  const suitDisplayColumns = computed(() => [...(columns), ...suitReferences.value]);
</script>
<style scoped>
  .issue-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
</style>
