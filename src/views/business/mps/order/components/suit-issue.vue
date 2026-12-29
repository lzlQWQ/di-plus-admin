<template>
  <a-button :disabled="disabled || open" @click="show">按子款下达</a-button>
  <a-modal
    v-if="open"
    :open="true"
    :title="'按子款下达 · ' + source?.orderNo"
    width="min(880px, 96vw)"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @cancel="close"
  >
    <a-space direction="vertical" size="middle" style="width: 100%">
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
        :table-id="TABLE_ID_CONST.EMBEDDED.MPS_SUIT"
        v-else
        row-key="partId"
        :columns="columns"
        :data-source="options"
        :loading="loading"
        :row-selection="{ selectedRowKeys: selected, onChange: select, getCheckboxProps }"
        @rows-change="keepVisible"
        :scroll="{ x: 'max-content', y: '42dvh' }"
        size="small"
        bordered
        :pagination="false"
      >
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'quantity'">{{ displayDecimal(text) }}</template>
          <a-tag v-else-if="column.dataIndex === 'occupied'" :color="text ? 'default' : 'processing'">{{ text ? '已下达' : '可下达' }}</a-tag>
          <template v-else>{{ text }}</template>
        </template>
        <template #emptyText>{{ options.length ? '没有符合筛选条件的子款' : '没有可拆分的套装组成，请核对生产订单、套装及规格对照。' }}</template>
      </RecordTable>
    </a-space>
    <template #footer>
      <a-space wrap>
        <span>已选 {{ selected.length }} 项</span>
        <a-tag v-if="selected.length > 500" color="warning">一次最多下达 500 项，请分批勾选</a-tag>
        <a-button :disabled="saving" @click="close">取消</a-button>
        <a-button type="primary" :disabled="!ready" :loading="saving" @click="submit">
          {{ approve ? '生成并审核' : '生成草稿' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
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
  import type { Id } from '/@/types/id';
  import { useMpsAccess } from '../access';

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
  const selected = ref<Id[]>([]);
  const disabled = computed(() => props.blocked || !props.source?.id || props.source.version == null || !splitSuit());
  const ready = computed(
    () => open.value && !loading.value && !failed.value && !saving.value && !disabled.value && selected.value.length > 0 && selected.value.length <= 500
  );
  let generation = 0,
    session = captureSession();
  const valid = (seq: number) => generation === seq && open.value && isCurrentSession(session) && splitSuit();
  const getCheckboxProps = (row: SuitOption) => ({ disabled: row.occupied || saving.value });
  function select(keys: Id[]) {
    if (saving.value || loading.value) return;
    const allowed = new Set(options.value.filter((row) => !row.occupied).map((row) => row.partId));
    selected.value = [...new Set(keys.filter((key) => allowed.has(key)))];
  }
  function keepVisible(rows: readonly SuitOption[]) {
    if (saving.value || loading.value || !selected.value.length) return;
    const visible = new Set(rows.map((row) => row.partId));
    selected.value = selected.value.filter((key) => visible.has(key));
  }
  function reset() {
    generation++;
    open.value = false;
    loading.value = saving.value = false;
    options.value = [];
    selected.value = [];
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
      selected.value = data.filter((row) => !row.occupied).map((row) => row.partId);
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
        partIds: [...selected.value],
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
</script>
