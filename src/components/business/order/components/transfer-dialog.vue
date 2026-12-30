<template>
  <a-button v-if="available" :disabled="disabled || locked" :data-design-button="production ? '按款号转单' : '收货与检验'" @click="show">{{
    button
  }}</a-button>
  <a-modal
    :open="selecting"
    :width="960"
    :title="button + ' · ' + source.orderNo"
    :mask-closable="false"
    :keyboard="!busy"
    :closable="!busy"
    :destroy-on-close="true"
    @cancel="cancel"
  >
    <div v-if="selecting" class="transfer-body">
      <a-space v-if="targets.length" wrap>
        <a-button v-for="entry in targets" :key="entry" :type="entry === target ? 'primary' : 'default'" :disabled="busy" @click="target = entry">{{
          titles[entry]
        }}</a-button>
      </a-space>
      <a-space wrap>
        <a-input v-model:value="keyword" allow-clear :disabled="busy" :placeholder="production ? '款号、PO、颜色、尺码' : '物料、规格、颜色'" />
        <a-button v-if="multiple" :disabled="busy || !filtered.length" @click="selectFiltered">选中筛选结果</a-button>
        <a-button v-if="keys.length" :disabled="busy" @click="keys = []">清空选择</a-button>
        <span>已选 {{ keys.length }} 行</span>
      </a-space>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        :table-id="TABLE_ID_CONST.EMBEDDED.ORDER_TRANSFER"
        @local-rows="filtered = $event"
        @query-change="keys = []"
        :columns="[...columns, ...itemFields]"
        :data-source="rows"
        :row-selection="selection"
        :custom-row="customRow"
        :scroll="{ x: 'max-content', y: '34vh' }"
        row-key="id"
        size="small"
        bordered
        :pagination="false"
      >
        <template #bodyCell="{ column, text }">
          {{ column.dataIndex === 'quantity' ? displayDecimal(text) : text || '—' }}
        </template>
      </RecordTable>
      <span v-if="target" class="tip">{{ issue || tips[target] }}</span>
      <template v-if="inspection && selected.length === 1">
        <strong>当前采购行的检验记录</strong>
        <InspectionLinks :key="selected[0].id" :kind="inspection" :purchase-id="selected[0].id" readonly />
      </template>
    </div>
    <template #footer>
      <a-button :disabled="busy" @click="cancel">取消</a-button>
      <a-button v-if="target === 'Schedule' && schedule.split()" :disabled="busy || !!issue" @click="confirm(true)">拆分排期</a-button>
      <a-button v-if="target" type="primary" :loading="busy" :disabled="!!issue" @click="confirm()">带入{{ titles[target] }}草稿</a-button>
    </template>
  </a-modal>
  <SupplyList v-if="supply" :key="supply" ref="supplyPanel" embedded :kind="supply" @close="finish" @saved="saved = true" />
  <ScheduleForm v-if="splitting" ref="splitPanel" @close="finish" @saved="saved = true" />
  <SampleList v-if="sample" :key="sample" ref="samplePanel" embedded :kind="sample" @close="finish" />
  <CooperationForm v-if="cooperation" ref="cooperationPanel" kind="process" @saved="saved = true" />
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useLineItems } from '/@/components/business/order/reference-columns';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { kinds, orderApi, previewProductionTransfer, type Kind, type Line, type Order } from '/@/api/business/order/order-api';
  import SupplyList from '/@/components/business/supply/list.vue';
  import ScheduleForm from '/@/views/business/supply/schedule/form.vue';
  import { scheduleAccess } from '/@/views/business/supply/schedule/access';
  import SampleList from '/@/components/business/sample/list.vue';
  import CooperationForm from '/@/components/business/cooperation/form.vue';
  import InspectionLinks from '/@/components/business/supply/inspection/links.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import { productionTargets, resolveSelection, selectionIssue, targetAllowed, type Target, type PurchaseTarget } from './cross-transfer';

  const props = defineProps<{ source: Order; kind: Kind; disabled: boolean }>();
  const emit = defineEmits<{ refresh: [] }>();
  const user = useUserStore();
  const schedule = scheduleAccess(user);
  const splitting = ref(false);
  const splitPanel = ref<InstanceType<typeof ScheduleForm>>();
  const production = props.kind === 'productionOrder';
  const api = orderApi(props.kind);
  const titles: Record<Target, string> = {
    quote: '报价单',
    order: '样品订单',
    cooperation: '外协加工单',
    Schedule: '生产排产',
    Outsource: '外发加工',
    Extra: '生产补料',
    FabricDelivery: '面料送货单',
    AccessoryDelivery: '辅料送货单',
    Receipt: '采购收货',
  };
  const tips: Record<Target, string> = {
    quote: '复制所选款号和有权查看的客户。用料和价格在报价单中确认。',
    order: '同一款号和 PO 的颜色、尺码带入样品订单。相同款色码合并，样品数量默认 1。',
    cooperation: '按外协可用量逐行带入。请核对工厂、工序、数量和交期，保存后占用额度。',
    Schedule: '选择一个生产行，进入排产草稿填写生产线、产能和本次数量。',
    Outsource: '选择一个生产行，进入外发草稿选择工价并核对交期。',
    Extra: '选择一个生产行，补料另行登记，不占原订单需求。',
    FabricDelivery: '按采购明细登记本次送货的批次和卷号，审核后可分次收货。',
    AccessoryDelivery: '按采购明细登记本次送货的批次，审核后可分次收货。',
    Receipt: '可按采购行分批收货。请核对仓库、批次和本次数量，保存后占用未收额度。',
  };
  const view = (key: string) => user.canViewField(props.kind, key);
  const lineView = (key: string) => user.canViewField(props.kind + 'Line', key);
  const inspection = computed(() => {
    if (production) return undefined;
    const kind = props.kind === 'fabricPurchase' ? 'FabricQuality' : 'AccessoryQuality';
    return user.hasPermission('supply:' + kind.toLowerCase() + ':query') ? kind : undefined;
  });
  const targets = computed(() => {
    const options: Target[] = production ? productionTargets : ['Receipt', props.kind === 'fabricPurchase' ? 'FabricDelivery' : 'AccessoryDelivery'];
    return options.filter((kind) => targetAllowed(user, kind));
  });
  const button = computed(() => (production ? '按款号转单' : targets.value.some((kind) => kind.endsWith('Delivery')) ? '送货与收货' : inspection.value ? '收货与检验' : '转采购收货'));
  const available = computed(
    () =>
      user.permissionsReady &&
      user.hasPermission(kinds[props.kind].perm + ':query') &&
      ['orderNo', 'status', 'lines'].every(view) &&
      ['itemId', 'itemName', 'quantity'].every(lineView) &&
      ['APPROVED', 'FINANCED'].includes(props.source.status ?? '') &&
      (!production ||
        (user.hasPermission('order:productionorder:transfer') &&
          view('adjustmentStatus') &&
          props.source.adjustmentStatus !== 'PENDING' &&
          ['po', 'color', 'sizeName'].every(lineView))) &&
      (!!targets.value.length || !!inspection.value)
  );
  const selecting = ref(false);
  const busy = ref(false);
  const saved = ref(false);
  const keyword = ref('');
  const keys = ref<string[]>([]);
  const target = ref<Target>();
  const supply = ref<'Schedule' | 'Outsource' | 'Extra' | PurchaseTarget>();
  const sample = ref<'order' | 'quote'>();
  const cooperation = ref(false);
  const supplyPanel = ref<InstanceType<typeof SupplyList>>();
  const samplePanel = ref<InstanceType<typeof SampleList>>();
  const cooperationPanel = ref<InstanceType<typeof CooperationForm>>();
  const locked = computed(() => !!(selecting.value || busy.value || sample.value || cooperation.value || supply.value || splitting.value));
  const multiple = computed(() => ['quote', 'order', 'cooperation'].includes(target.value ?? ''));
  const columns = computed(() => {
    const fields = [
      ['itemCode', production ? '款号' : '物料编码'],
      ['itemName', production ? '款名' : '物料名称'],
      ['po', 'PO'],
      ['color', '颜色'],
      production ? ['sizeName', '尺码'] : ['spec', '规格'],
      ['quantity', '原单数量'],
    ];
    return fields
      .filter(([key]) => lineView(key))
      .map(([dataIndex, title]) => ({
        dataIndex,
        title,
        width: dataIndex === 'itemName' ? 180 : 118,
        ...detailHeader(dataIndex === 'quantity', (row: Line) => Reflect.get(row, dataIndex)),
      }));
  });
  const all = computed(() => (props.source.lines ?? []).filter((line) => line.id && line.itemId));
  const rows = computed(() => {
    const term = keyword.value.trim().toLowerCase();
    return term
      ? all.value.filter((row) =>
          columns.value.some(({ dataIndex }) =>
            String(Reflect.get(row, dataIndex) ?? '')
              .toLowerCase()
              .includes(term)
          )
        )
      : all.value;
  });
  const filtered = ref<Line[]>([]);
  function selectFiltered() {
    keys.value = filtered.value.map((line) => line.id!);
  }
  const selected = computed(() => all.value.filter((line) => keys.value.includes(line.id!)));
  const issue = computed(() => (target.value ? selectionIssue(target.value, selected.value) : ''));
  const selection = computed(() => ({
    type: multiple.value ? ('checkbox' as const) : ('radio' as const),
    selectedRowKeys: keys.value,
    onChange: (ids: string[]) => {
      keys.value = ids;
    },
    getCheckboxProps: () => ({ disabled: busy.value }),
  }));
  function customRow(row: Line) {
    return {
      onClick: (event: MouseEvent) => {
        if (busy.value || !row.id || (event.target as HTMLElement).closest('.ant-table-selection-column')) return;
        keys.value = !multiple.value ? [row.id] : keys.value.includes(row.id) ? keys.value.filter((id) => id !== row.id) : [...keys.value, row.id];
      },
    };
  }
  watch(
    keyword,
    () => {
      keys.value = [];
    },
    { flush: 'sync' }
  );
  watch(target, () => {
    if (!multiple.value && keys.value.length > 1) keys.value = [];
  });
  let sequence = 0;
  watch(
    () => [user.permissionVersion, props.source.id, props.source.version],
    () => {
      if (!selecting.value) return;
      sequence++;
      busy.value = false;
      selecting.value = false;
      keys.value = [];
    }
  );
  function show() {
    if (!available.value || locked.value || props.disabled) return;
    if (!all.value.length) return message.warning('未找到可用来源，请核对档案状态及可见范围');
    target.value = targets.value[0];
    keyword.value = '';
    keys.value = all.value.length === 1 ? [all.value[0].id!] : [];
    selecting.value = true;
  }
  function cancel() {
    if (!busy.value) selecting.value = false;
  }
  function finish() {
    splitting.value = false;
    sample.value = supply.value = undefined;
    cooperation.value = false;
    if (saved.value) {
      saved.value = false;
      void nextTick(() => emit('refresh'));
    }
  }
  watch(
    () => cooperationPanel.value?.visible,
    (visible, wasOpen) => {
      if (wasOpen && !visible) finish();
    }
  );
  onBeforeUnmount(() => {
    sequence++;
  });
  async function confirm(split = false) {
    const destination = target.value;
    if (split && (destination !== 'Schedule' || !schedule.split())) return;
    const { id, version } = props.source;
    if (
      !destination ||
      busy.value ||
      !id ||
      version == null ||
      !selecting.value ||
      issue.value ||
      !available.value ||
      !targets.value.includes(destination)
    )
      return;
    const token = ++sequence;
    const session = captureSession();
    const current = () =>
      token === sequence && isCurrentSession(session) && props.source.id === id && available.value && targets.value.includes(destination);
    busy.value = true;
    try {
      const latest = (await (destination === 'Receipt' || destination === 'FabricDelivery' || destination === 'AccessoryDelivery' ? api.detail(id) : previewProductionTransfer(id, version, destination))).data;
      if (!current()) return;
      const lines = resolveSelection(props.source, latest, keys.value, destination);
      if (!lines) {
        message.warning('来源状态、版本或权限已变更，请刷新后重新选择');
        return;
      }
      const first = lines[0];
      selecting.value = false;
      if (split) {
        splitting.value = true;
        await nextTick();
        if (!current() || !schedule.split() || !(await splitPanel.value?.showModal(undefined, first.id))) finish();
        return;
      }
      if (destination === 'order' || destination === 'quote') sample.value = destination;
      else if (destination === 'cooperation') cooperation.value = true;
      else supply.value = destination;
      await nextTick();
      if (!current()) return finish();
      if (sample.value) {
        const opened = await samplePanel.value?.openFromProduction({
          styleId: first.itemId!,
          productionOrderId: id,
          productionOrderVersion: latest.version,
          customerId: latest.partyId,
          dueDate: latest.deliveryDate,
          lines: lines.map((row) => ({ color: row.color ?? '', size: row.sizeName ?? '' })),
        });
        if (!opened) {
          if (current()) message.warning('未能带入草稿，请核对目标新增权限及款号状态');
          finish();
        }
      } else if (cooperation.value) {
        await cooperationPanel.value?.open({
          production: { id, number: latest.orderNo!, dueDate: latest.deliveryDate, lines: lines.map((line) => line.id!) },
        });
        if (!cooperationPanel.value?.visible) finish();
      } else if (supplyPanel.value) {
        await supplyPanel.value.open({
          field: production ? 'productionId' : 'purchaseId',
          value: first.id!,
          keyword: latest.orderNo!,
        });
      } else finish();
    } catch {
      if (token === sequence) finish();
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  defineExpose({ locked });
  const rowAnchors = useReferenceAnchors();
  const itemFields = useLineItems<Line>(props.kind, () => rows.value, line => line.itemId,
    () => selecting.value && available.value && !!target.value && targets.value.includes(target.value) &&
      rowAnchors.visible('itemCode', 'itemName'));
</script>

<style scoped>
  .transfer-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-height: 65vh;
    overflow: auto;
  }
  .tip {
    color: var(--di-secondary);
  }
</style>
