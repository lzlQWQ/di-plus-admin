<template>
  <section class="address-sheet" data-change-field="addresses">
    <div class="toolbar">
      <strong>收货地址 <span>{{ rows.length }} / {{ MAX_ADDRESSES }}</span></strong>
      <RowSettings group="addresses" :disabled="busy" />
      <a-button v-if="table?.hasQuery" @click="table.reset()">清空表头条件</a-button>
      <a-button v-if="canAdd" type="primary" :disabled="busy || full" @click="append()">新增地址</a-button>
      <a-button v-if="canRemove" danger :disabled="busy || !selected.length" @click="remove">
        删除所选{{ selected.length ? '（' + selected.length + '）' : '' }}
      </a-button>
    </div>
    <div v-if="canAdd && (canReadAddress || legacy)" class="toolbar">
      <template v-if="canReadAddress">
        <CommonSelect
          type="basicDeliveryAddress" :value="sourceId" width="min(280px, 100%)" placeholder="选择送货地址档案"
          :disabled="busy || full || fetching" @change="chooseSource"
        />
        <a-button :disabled="busy || full || !sourceId" :loading="fetching" @click="bringAddress">从档案带入</a-button>
      </template>
      <a-button v-if="legacy" :disabled="busy || full" @click="append(legacy)">带入原收货地址</a-button>
    </div>
    <small>明细随客户档案保存。带入后可单独维护，不会自动改写联系资料。</small>
    <RecordTable
      ref="table"
      :table-id="TABLE_ID_CONST.EMBEDDED.CUSTOMER_ADDRESSES"
      row-key="localKey" size="small" bordered :pagination="false" :columns="columns"
      :data-source="tableRows" :row-selection="selection" :scroll="{ y: 'clamp(250px, 42vh, 520px)' }"
      @local-rows="syncRows"
    >
      <template #bodyCell="{ column, record }">
        <RowCell
          v-if="column.dynamic" :item="column.dynamic" group="addresses" :rows="[record.row]"
          :editable="access.edit && !busy"
        />
        <template v-else-if="column.dataIndex === 'shippingAddress'">
          <a-input
            v-if="access.editAddress"
            v-model:value="record.row.shippingAddress"
            allow-clear :maxlength="500" :disabled="busy" placeholder="请输入详细收货地址"
          />
          <span v-else>{{ record.row.shippingAddress || '—' }}</span>
        </template>
        <a-checkbox
          v-else-if="column.dataIndex === 'preferred'" :checked="!!record.row.preferred"
          :disabled="busy || !access.editPreferred" @change="togglePreferred(record.row)"
        >默认</a-checkbox>
      </template>
    </RecordTable>
    <div v-if="preferred && syncAllowed && preferred !== legacy" class="toolbar">
      <span>默认地址</span>
      <span class="default-address">{{ preferred }}</span>
      <a-button :disabled="busy" @click="syncAddress">同步至联系资料</a-button>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, h, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { basicDeliveryAddressApi } from '/@/api/business/basic/delivery-address/delivery-address-api';
  import type { CustomerShippingRow } from '/@/api/business/customer/customer-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import type { Id } from '/@/types/id';
  import { MAX_ADDRESSES, type ShippingAccess } from './shipping';

  const props = defineProps<{ access: ShippingAccess; busy: boolean; legacy?: string | null; syncAllowed: boolean }>();
  const emit = defineEmits<{ syncAddress: [address: string] }>();
  const rows = defineModel<CustomerShippingRow[]>({ required: true });
  const user = useUserStore();
  const dynamic = useRowColumns();
  const sourceId = ref<Id>();
  const fetching = ref(false);
  const table = ref<{ hasQuery: boolean; reset(): void }>();
  const selected = ref<string[]>([]);
  const full = computed(() => rows.value.length >= MAX_ADDRESSES);
  const canAdd = computed(() => props.access.edit && props.access.editAddress);
  const removable = (row: CustomerShippingRow) => canAdd.value && (!row.id || props.access.editPreferred);
  const canRemove = computed(() => canAdd.value && (props.access.editPreferred || rows.value.some((row) => !row.id)));
  const canReadAddress = computed(() => user.hasPermission('basic:deliveryaddress:query') && user.canViewField('basicDeliveryAddress', 'address'));
  const preferred = computed(() => props.access.viewPreferred && props.access.viewAddress
    ? rows.value.find((row) => row.preferred)?.shippingAddress?.trim() : undefined);
  const columns = computed(() => [
    { title: '行', dataIndex: 'position', width: 52, headerQuery: false },
    ...(props.access.viewPreferred ? [{ title: '默认收货', dataIndex: 'preferred', width: 120,
      headerValue: ({ row }: AddressRow) => row.preferred ? '是' : '否' }] : []),
    ...(props.access.viewAddress ? [{ title: '收货地址 *', dataIndex: 'shippingAddress', width: 380,
      headerValue: ({ row }: AddressRow) => row.shippingAddress ?? '' }] : []),
    ...dynamic.columns('addresses'),
  ]);
  let mounted = true;
  onBeforeUnmount(() => { mounted = false; });

  // 本地行键只用于选中状态，不参与保存或草稿比对。
  const keys = new WeakMap<CustomerShippingRow, string>();
  let counter = 0;
  const tableRows = computed(() => rows.value.map((row, index) => {
    if (!keys.has(row)) keys.set(row, row.id ?? 'new-' + (++counter));
    // RowCell 写入原草稿，动态列的表头取值也要始终读取同一行的最新值。
    return { row, position: index + 1, localKey: keys.get(row)!, get rowExtensions() { return row.rowExtensions; } };
  }));
  type AddressRow = (typeof tableRows.value)[number];
  const visible = shallowRef<Set<string>>();
  const candidates = computed(() => tableRows.value.filter(({ localKey, row }) => visible.value?.has(localKey) && removable(row)));
  function syncRows(current: readonly AddressRow[]) {
    visible.value = new Set(current.map(({ localKey }) => localKey));
  }
  function select(ids: string[]) {
    const checked = new Set(ids);
    selected.value = candidates.value.filter(({ localKey }) => checked.has(localKey)).map(({ localKey }) => localKey);
  }
  watch(candidates, () => select(selected.value));
  const selection = computed(() => canRemove.value ? {
    selectedRowKeys: selected.value,
    onChange: (ids: string[]) => { if (!props.busy) select(ids); },
    getCheckboxProps: ({ row }: { row: CustomerShippingRow }) => ({ disabled: props.busy || !removable(row) }),
  } : undefined);

  function append(text = '') {
    if (!mounted || props.busy || !canAdd.value || full.value) return;
    const address = text.trim();
    if (address.length > 500 || /[\r\n]/.test(address)) return message.warning('每个地址限一行、500 字以内，请手动录入');
    if (address && rows.value.some((row) => row.shippingAddress?.trim() === address)) return message.warning('该收货地址已存在');
    table.value?.reset();
    rows.value = [...rows.value, { shippingAddress: address }];
    sourceId.value = undefined;
  }

  function chooseSource(value?: Id | Id[]) {
    sourceId.value = Array.isArray(value) ? undefined : value;
  }

  async function bringAddress() {
    const id = sourceId.value;
    if (!id || fetching.value || !canAdd.value || !canReadAddress.value || props.busy || full.value) return;
    const session = captureSession();
    fetching.value = true;
    try {
      const { data } = await basicDeliveryAddressApi.queryDetail(id);
      if (!mounted || !isCurrentSession(session) || id !== sourceId.value || !canReadAddress.value) return;
      if (data.disabledFlag || !data.address?.trim()) return message.warning('档案已停用或没有可带入的地址');
      append(data.address);
    } catch (error) {
      if (mounted && isCurrentSession(session) && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      fetching.value = false;
    }
  }

  function remove() {
    if (!selected.value.length || props.busy || !canRemove.value) return;
    const session = captureSession();
    const removed = new Set(selected.value);
    const targets = candidates.value.filter(({ localKey }) => removed.has(localKey));
    if (targets.length !== removed.size) return;
    Modal.confirm({
      title: '删除选中的 ' + removed.size + ' 个收货地址？',
      content: '保存客户档案后生效，联系资料中的地址保留。',
      onOk: () => {
        if (!mounted || !isCurrentSession(session) || props.busy || !canRemove.value) return;
        if (selected.value.length !== removed.size || !targets.every(({ localKey, row }) =>
          selected.value.includes(localKey) && candidates.value.some((item) => item.localKey === localKey && item.row === row)
        )) return message.warning('地址或勾选范围已变化，请重新核对');
        rows.value = tableRows.value.filter(({ localKey }) => !removed.has(localKey)).map(({ row }) => row);
        selected.value = [];
      },
    });
  }

  function togglePreferred(target: CustomerShippingRow) {
    if (props.busy || !props.access.editPreferred) return;
    const choose = !target.preferred;
    for (const row of rows.value) row.preferred = row === target && choose;
  }

  function syncAddress() {
    const value = preferred.value;
    const original = props.legacy;
    if (!value || !props.syncAllowed || props.busy) return;
    const apply = () => {
      if (mounted && !props.busy && props.syncAllowed && preferred.value === value && props.legacy === original) emit('syncAddress', value);
    };
    if (!original) return apply();
    Modal.confirm({
      title: '替换联系资料中的收货地址？',
      content: h('div', { style: { overflowWrap: 'anywhere' } }, [
        h('p', '原地址：' + original),
        h('p', '新地址：' + value),
        '保存客户档案后生效。',
      ]),
      okText: '替换地址',
      cancelText: '取消',
      onOk: apply,
    });
  }
</script>

<style scoped lang="less">
  .address-sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding-bottom: 12px;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    strong { margin-inline-end: auto; }
  }
  small, strong span { color: var(--di-secondary); font-size: 12px; font-weight: 400; }
  .default-address { flex: 1 1 180px; overflow-wrap: anywhere; }
</style>
