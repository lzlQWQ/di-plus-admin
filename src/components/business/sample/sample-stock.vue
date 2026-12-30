<template>
  <a-button v-if="visible" data-design-button="样衣仓" data-design-trigger="saved" :disabled="disabled || !sourceId || open" @click="showModal">
    样衣仓
  </a-button>
  <RecordPanel
    v-if="visible"
    v-model:open="open"
    :title="'样衣仓 · ' + (page?.number ?? '')"
    :busy="saving"
    :show-ok="false"
    :dirty="!!code"
    @close="close"
  >
    <ReferenceValues v-if="page" source="sampleOrder" label="样品订单" :id="sourceId" :enabled="showSources()" />
    <RecordSection v-if="writable" title="逐件收发" hint="首次入库后，该样单只能逐件扫码借还。每次过账一件。">
      <a-space wrap>
        <a-select
          v-model:value="warehouse"
          :disabled="loading || saving"
          :options="page?.warehouses"
          :field-names="{ value: 'id', label: 'label' }"
          style="width: 218px"
          placeholder="选择可操作样衣仓"
          aria-label="过账样衣仓"
          show-search
          option-filter-prop="label"
          allow-clear
        >
          <template #option="{ label, id }">
            {{ label }}
            <small v-if="warehouseNote(id)" style="display: block; white-space: normal">{{ warehouseNote(id) }}</small>
          </template>
        </a-select>
        <a-input
          v-model:value="code"
          :maxlength="64"
          style="width: 268px"
          aria-label="过账逐件码"
          autocomplete="off"
          :disabled="loading || saving"
          placeholder="扫描或输入完整逐件码"
          allow-clear
        />
        <a-button v-if="can('stockIn')" :disabled="!ready" @click="confirmPost('stockIn')">入库过账</a-button>
        <a-button v-if="can('stockOut')" :disabled="!ready" @click="confirmPost('stockOut')">出库过账</a-button>
      </a-space>
      <ReferenceValues v-if="permitted(warehouse)" source="basicWarehouse" label="样衣仓" :id="warehouse" :enabled="showSources() && writable" />
    </RecordSection>
    <RecordSection title="逐件库存" hint="结存是本次动作完成后的实存，借单草稿占用仍不能发出。">
      <a-tabs :active-key="tab" @change="changeTab">
        <a-tab-pane key="current" tab="当前状态" />
        <a-tab-pane key="history" tab="收发流水" />
        <a-tab-pane v-if="labels" key="pieces" tab="样单逐件码" />
      </a-tabs>
      <a-form class="query-form" @submit.prevent="load(1)">
        <a-row class="query-form-row">
          <a-form-item class="query-form-item" label="逐件码">
            <a-input v-model:value="search" :maxlength="64" allow-clear placeholder="完整码精确查询" />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-button type="primary" html-type="submit" :loading="loading" :disabled="saving">查询</a-button>
            <a-button :disabled="saving" @click="reset">重置</a-button>
          </a-form-item>
        </a-row>
      </a-form>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="writable" :disabled="loading || saving || !list.single" @click="list.single && usePiece(list.single)">带入逐件码</a-button>
          <a-button v-if="tab !== 'pieces' && can('stockReverse')" :disabled="!reversible" danger @click="confirmPost('stockReverse')">
            冲销收发
          </a-button>
        </div>
      </div>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        v-if="open"
        :key="tab"
        v-bind="list.table"
        row-key="id"
        size="small"
        bordered
        :table-id="tab === 'pieces' ? TABLE_ID_CONST.EMBEDDED.SAMPLE_PIECES : TABLE_ID_CONST.EMBEDDED.SAMPLE_STOCK"
        :query="headers"
        :pagination="false"
        :columns="tab === 'pieces' ? columns.slice(0, 3) : [...columns, ...warehouseFields]"
        :data-source="rows"
        :loading="loading"
        :scroll="{ y: 'max(160px, calc(100dvh - 540px))' }"
        @query-change="load(1)"
      />
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="pageNum"
          :page-size="pageSize"
          :total="total"
          :show-total="showTableTotal"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :disabled="loading || saving"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="load"
        />
      </div>
    </RecordSection>
    <template #footer="{ close: requestClose }">
      <a-space><a-button :disabled="saving" @click="requestClose">关闭</a-button></a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSourceColumns, useOptionNotes } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { availablePieces, type SamplePiece } from '/@/api/business/sample/loan-returns';
  import {
    stockPage,
    postStock,
    operations,
    stockAccess,
    type Operation,
    type StockPage,
    type StockRow,
  } from '/@/api/business/sample/sample-stock-api';
  import type { Id } from '/@/types/id';

  type Row = SamplePiece & { id: Id } & Partial<StockRow>;
  const props = defineProps<{ sourceId?: Id; disabled: boolean }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const visible = computed(() => stockAccess(user));
  const can = (op: Operation) => stockAccess(user, op);
  const writable = computed(() => can('stockIn') || can('stockOut'));
  const labels = computed(
    () =>
      user.hasPermission('sample:loan:scan') &&
      ['sourceId', 'pieceCode', 'quantity', 'lines', 'color', 'size'].every((key) => user.canViewField('sampleLoan', key))
  );
  const open = ref(false),
    saving = ref(false),
    loading = ref(false);
  const page = ref<StockPage>(),
    headers = ref<HeaderQuery>({});
  const rows = ref<Row[]>([]);
  const tab = ref('current'),
    code = ref(''),
    search = ref(''),
    warehouse = ref<Id>();
  const pageNum = ref(1),
    pageSize = ref(PAGE_SIZE),
    total = ref(0);
  const controlled: Record<string, string> = { movement: 'stockAction', delta: 'stockDelta', balance: 'stockBalance', createTime: 'stockTime' };
  const columns = computed(() =>
    [
      { dataIndex: 'pieceCode', title: '逐件码', width: 280, headerQuery: true },
      { dataIndex: 'color', title: '颜色', width: 150, headerQuery: true },
      { dataIndex: 'size', title: '尺码', width: 110, headerQuery: true },
      { dataIndex: 'warehouse', title: '样衣仓', width: 190, headerQuery: true },
      { dataIndex: 'movement', title: '收发动作', width: 130, headerQuery: true },
      { dataIndex: 'delta', title: '增减件数', width: 112, headerQuery: true },
      { dataIndex: 'balance', title: '结存', width: 96, headerQuery: true },
      { dataIndex: 'createTime', title: '过账时间', width: 182, headerQuery: true },
    ].filter((entry) => !controlled[entry.dataIndex] || user.canViewField('sampleOrder', controlled[entry.dataIndex]))
  );
  const list = useRecordList<Row>(() => rows.value, { disabled: () => saving.value || loading.value, open: usePiece });
  const permitted = (id?: Id) => !!id && page.value?.warehouses.some((option) => option.id === id);
  const ready = computed(() => !loading.value && !saving.value && !!code.value.trim() && permitted(warehouse.value));
  const reversible = computed(
    () =>
      !loading.value &&
      !saving.value &&
      !!list.single &&
      permitted(list.single.warehouseId) &&
      ['入库', '出库', '出库冲销', '借出冲销'].includes(list.single.movement ?? '')
  );
  let epoch = 0,
    source = '';
  let session = captureSession();
  let confirmation: ReturnType<typeof Modal.confirm> | undefined;
  const active = () => open.value && visible.value && isCurrentSession(session);
  function showModal() {
    if (props.disabled || !props.sourceId || open.value || !visible.value) return;
    session = captureSession();
    source = props.sourceId;
    open.value = true;
    tab.value = 'current';
    reset();
  }
  function close() {
    ++epoch;
    confirmation?.destroy();
    open.value = saving.value = loading.value = false;
    rows.value = [];
    warehouse.value = page.value = undefined;
    search.value = code.value = source = '';
  }
  watch(visible, (value) => {
    if (!value) close();
  });
  onBeforeUnmount(close);
  function usePiece(row: Row) {
    if (!active() || saving.value || !writable.value) return;
    code.value = row.pieceCode;
    if (row.warehouseId) warehouse.value = permitted(row.warehouseId) ? row.warehouseId : undefined;
  }
  function changeTab(key: string | number) {
    if (saving.value || typeof key !== 'string' || (key === 'pieces' && !labels.value)) return;
    tab.value = key;
    reset();
  }
  function reset() {
    search.value = '';
    headers.value = {};
    void load(1);
  }
  async function load(next: number, size = pageSize.value) {
    if (!active() || saving.value) return;
    const token = ++epoch;
    list.clear();
    list.locate(undefined);
    loading.value = true;
    rows.value = [];
    total.value = 0;
    pageNum.value = pageSize.value === size ? next : 1;
    pageSize.value = size;
    try {
      const pieceCode = search.value.trim() || undefined;
      if (tab.value === 'pieces') {
        if (!labels.value) return;
        const { data } = await availablePieces(source, pageNum.value, size, pieceCode, headers.value);
        if (token !== epoch || !active() || !labels.value) return;
        rows.value = data.list.map((row) => ({ ...row, id: row.pieceCode }));
        total.value = data.total;
      } else {
        page.value = undefined;
        const { data } = await stockPage({
          ...headers.value,
          sourceId: source,
          pageNum: pageNum.value,
          pageSize: size,
          currentOnly: tab.value === 'current',
          pieceCode,
        });
        if (token !== epoch || !active()) return;
        page.value = data;
        rows.value = data.list;
        total.value = data.total;
        if (!permitted(warehouse.value)) warehouse.value = undefined;
      }
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function confirmPost(op: Operation) {
    const reverse = op === 'stockReverse';
    if (!active() || !can(op) || !page.value || !(reverse ? reversible.value : ready.value)) return;
    const id = reverse ? list.single?.warehouseId : warehouse.value;
    const label = reverse ? list.single?.pieceCode : code.value.trim();
    const event = reverse ? list.single?.id : undefined;
    const location = page.value.warehouses.find((item) => item.id === id);
    if (!id || !label || !location) return;
    const version = page.value.version;
    const token = epoch;
    saving.value = true;
    confirmation = Modal.confirm({
      title: '确认' + operations[op] + '一件？',
      content: location.label + ' · ' + label,
      okText: operations[op],
      cancelText: '取消',
      onCancel: () => {
        if (token === epoch) saving.value = false;
      },
      async onOk() {
        try {
          if (!active() || !can(op) || token !== epoch || !permitted(id)) return;
          await postStock(op, source, version, label, id, event);
          if (!active() || token !== epoch) return;
          message.success('已' + operations[op]);
          if (!reverse) code.value = '';
        } finally {
          if (token === epoch) {
            saving.value = false;
            // 公共请求层已提示业务失败或结果未明，旧确认窗不得再次发起提交。
            confirmation?.destroy();
            if (active()) {
              emit('reloadList');
              tab.value = 'current';
              reset();
            }
          }
        }
      },
    });
  }

  const showSources = () => open.value && visible.value && !!page.value && !loading.value && props.sourceId === source;
  const rowAnchors = useReferenceAnchors();
  const warehouseFields = useSourceColumns<Row>(() => rows.value, () => showSources() && tab.value !== 'pieces' && rowAnchors.visible('warehouse'), [
    { source: 'basicWarehouse', slot: 'warehouse', label: '样衣仓', id: (row) => row.warehouseId },
  ]);
  const warehouseNote = useOptionNotes(() => page.value?.warehouses ?? [], () => showSources() && writable.value, [
    { source: 'basicWarehouse', slot: 'warehouseChoice', label: '样衣仓', id: (row) => row.id },
  ]);
</script>
