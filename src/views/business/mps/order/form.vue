<template>
  <RecordPanel
    ref="panel"
    class="mps-panel"
    :open="visible"
    :title="savedIssue ? '保存结果' : title"
    :navigation="savedIssue ? undefined : original && (navigation?.recordKey == null || navigation.recordKey === original.id) ? navigation : undefined"
    :busy="locked"
    :dirty="!savedIssue && dirty"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="!savedIssue && extra.ready.value"
    :save-changes="savedIssue ? undefined : editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <a-alert v-if="savedIssue" type="warning" show-icon :message="savedIssue" />
    <div v-else class="sheet">
      <RecordSection class="sheet-card" title="制单信息">
        <template #meta>
          <a-tag v-if="status" :color="colors[status]">{{ states[status] }}</a-tag>
          <a-tag v-if="view('cutAllowedFlag') && typeof original?.cutAllowedFlag === 'boolean'" :color="original?.cutAllowedFlag ? 'success' : 'default'">
            {{ original?.cutAllowedFlag ? '已允许开裁' : '未允许开裁' }}
          </a-tag>
          <span v-if="collapsed">{{ summary }}</span>
          <a-button type="link" :aria-expanded="!collapsed" @click="collapsed = !collapsed"
            >{{ collapsed ? '展开单头' : '收起单头' }}<DownOutlined v-if="collapsed" /><UpOutlined v-else
          /></a-button>
        </template>
        <div v-show="!collapsed">
          <a-form ref="headerForm" class="header-grid" :model="draft" layout="vertical">
            <a-form-item
              v-for="key in mainFields"
              :key="key"
              :label="titles[key]"
              :name="key"
              :required="write(key) && required(key)"
              :data-design-field="key"
              :class="{ notes: key === 'remark' }"
            >
              <template v-if="!write(key) || (key === 'productionId' && original)">
                <span class="readonly">{{ key === 'productionId' ? draft.productionNo || '—' : draft[key] || '—' }}</span>
                <ReferenceValues v-if="key === 'productionId'" inline source="productionOrder" label="生产订单" :id="draft.productionId" :enabled="!collapsed && shown(key)" />
                <span v-if="editable && !write(key) && key !== 'productionId'" class="blocked">无修改权限</span>
              </template>
              <ArchiveBrowseField v-else-if="key === 'productionId'" v-slot="{ browsing }" label="生产订单"
                :request="{ kind: 'mps' }" :context="draft" :value="draft.productionId"
                :disabled="locked || !!original || !!lines.length || !write('productionId')" @choose="chooseSource($event.id, $event)">
                <CommonSelect
                  :key="sourcePicker"
                  v-model:value="draft.productionId"
                  type="mpsProduction"
                  remote-search
                  :historical-labels="draft.productionId && draft.productionNo ? { [draft.productionId]: draft.productionNo } : {}"
                  :disabled="locked || !!lines.length || browsing"
                  aria-label="生产订单"
                  placeholder="搜索已审核的生产订单"
                  @option-change="chooseSource($event)"
                />
              </ArchiveBrowseField>
              <a-date-picker
                v-else-if="key === 'date' || key === 'dueDate'"
                v-model:value="draft[key]"
                value-format="YYYY-MM-DD"
                :aria-label="titles[key]"
                :disabled="locked"
              />
              <a-textarea
                v-else
                v-model:value="draft.remark"
                :maxlength="1000"
                :auto-size="{ minRows: 1, maxRows: 4 }"
                :disabled="locked"
                aria-label="制单备注"
              />
            </a-form-item>
          </a-form>
          <InlineFields :disabled="!editable || locked" :unsaved="dirty || locked" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card">
        <a-tabs :active-key="tab" size="small" @change="changeTab">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.title" :disabled="locked" />
        </a-tabs>
        <template v-if="tab === 'lines' || tab === 'steps'">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button
                v-if="appendable"
                type="primary"
                :disabled="locked || (tab === 'lines' && !draft.productionId)"
                :data-design-button="addLabel"
                data-design-trigger="saved"
                @click="openPick"
                ><PlusOutlined />{{ addLabel }}</a-button
              >
              <template v-if="tab === 'steps' && write('steps')">
                <a-button data-design-button="上移" data-design-trigger="saved" :disabled="locked || moveAt <= 0" @click="move(-1)">上移</a-button>
                <a-button
                  data-design-button="下移"
                  data-design-trigger="saved"
                  :disabled="locked || moveAt < 0 || moveAt === steps.length - 1"
                  @click="move(1)"
                  >下移</a-button
                >
              </template>
              <a-button
                v-if="canRemove"
                danger
                :data-design-button="removeLabel"
                data-design-trigger="saved"
                :disabled="locked || !checked.length"
                @click="remove"
                >{{ removeLabel }}</a-button
              >
              <RowSettings v-if="view(tab)" :key="tab" :group="tab" :disabled="locked || dirty" />
            </div>
            <span class="hint"
              >共 {{ matched.length }} 行<span v-if="checked.length">，已选 {{ checked.length }} 行</span></span
            >
          </div>
          <p class="hint" v-if="split && tab === 'lines'">按子款生成，生产行和本次下达数量已锁定。</p>
          <ReferenceValues v-if="split && tab === 'lines'" source="productItem" label="下达子款" :id="original?.splitItemId" :enabled="shown('itemId') && shown('lines')" />
          <p class="hint" v-else-if="editable && tab === 'lines'">
            {{ !draft.productionId ? '先选择生产订单，再勾选同款生产行。' : '保存草稿即占用下达数量。可分多次下达，作废或删除后释放。' }}
          </p>
          <p v-if="editable && tab === 'steps'" class="hint">
            按实际生产顺序添加工序。{{ write('price') ? '新增工序留空工价时，保存时采用档案工价。' : '' }}
          </p>
        </template>
        <p v-else class="hint">首次保存时记录的来源快照，来源变更不会自动覆盖此处内容。</p>
        <RecordTable
          @column-visibility="rowAnchors.changed"
          :table-id="TABLE_ID_CONST.MPS_SHEET[tab]"
          v-if="view(tab)"
          :key="tab"
          :row-key="rowKey"
          :columns="sourceDisplayColumns"
          ref="detailTable"
          :data-source="dataRows"
          :local-page="localPage"
          @local-rows="syncRows"
          @query-change="queryChanged"
          :pagination="false"
          :row-selection="canRemove ? { selectedRowKeys: checked, preserveSelectedRowKeys: true, onChange: select } : undefined"
          :scroll="{ x: 'max-content', y: collapsed ? 'max(280px,calc(100dvh - 365px))' : 'max(250px,calc(100dvh - 490px))' }"
          size="small"
          bordered
          :data-change-field="tab"
        >
          <template #bodyCell="{ column, text, record }">
            <template v-if="column.dataIndex === 'idx'">{{ rowNumber(record) }}</template>
            <RowCell v-else-if="column.dynamic" :group="tab" :item="column.dynamic" :rows="[record]" :editable="write(tab) && !locked" />
            <template v-else-if="canInput(column.dataIndex)">
              <DecimalNumber
                v-if="numeric.has(column.dataIndex)"
                v-model:value="record[column.dataIndex]"
                :controls="false"
                :disabled="locked"
                :aria-label="titles[column.dataIndex]"
                :placeholder="column.dataIndex === 'price' ? '默认工价' : '正整数'"
              />
              <a-textarea
                v-else
                v-model:value="record[column.dataIndex]"
                :maxlength="500"
                :auto-size="{ minRows: 1, maxRows: 4 }"
                :disabled="locked"
                :aria-label="titles[column.dataIndex]"
              />
            </template>
            <template v-else>
              <span :class="{ decimal: numeric.has(column.dataIndex) }">{{
                numeric.has(column.dataIndex) ? displayDecimal(text) : text ?? '—'
              }}</span>
              <span v-if="editable && inputKeys.includes(column.dataIndex) && !fixed(column.dataIndex) && !write(column.dataIndex)" class="blocked">无修改权限</span>
            </template>
          </template>
          <template #emptyText>{{ dataRows.length ? '没有符合筛选条件的明细' : tab === 'lines' ? '尚未带入生产行' : tab === 'steps' ? '尚未添加工序' : '没有可见的快照数据' }}</template>
        </RecordTable>
        <div v-if="hasPages && view(tab)" class="query-table-page">
          <a-pagination
            :current="page"
            :page-size="size"
            :total="matched.length"
            :disabled="locked"
            show-less-items
            show-size-changer
            show-quick-jumper
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            @change="switchPage"
          />
        </div>
        <ArchiveSummary v-if="tab === 'packs' || tab === 'crafts'" class="snapshot-note" :fields="notes" />
      </section>
      <ArchiveSummary :fields="audit" />
    </div>
    <template #footer="{ close }">
      <a-space v-if="savedIssue" wrap>
        <a-button :disabled="locked" @click="requestClose">关闭</a-button>
        <a-button v-if="pendingRead && can('query')" :loading="busy" @click="retryRead">重试读取</a-button>
      </a-space>
      <div v-else class="actions">
        <a-space wrap>
          <a-button :disabled="locked" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
          <PrintPreview
            v-if="visible && original?.id && can('print') && tab === 'measurements' && view('measurements')"
            :key="original.id + ':' + measurementIndices.join(',')"
            module="mpsOrder"
            :ids="[original.id]"
            :disabled="locked || dirty || !measurementIndices.length"
            label="当前页尺寸打印预览"
            :subset="printMeasurements"
          />
          <template v-if="canFollow(original)">
            <a-button
              v-for="entry in links"
              :key="entry.kind"
              :data-design-button="entry.label"
              :disabled="locked || dirty || !canFollow(original, entry.kind)"
              @click="follow(entry.kind, original)"
              >{{ entry.label }}</a-button
            >
          </template>
          <a-button
            v-if="editable"
            type="primary"
            data-design-button="保存"
            :loading="busy"
            :disabled="locked || (!!original && !dirty)"
            @click="save"
            >保存草稿</a-button
          >
          <a-button
            v-for="op in available"
            :key="op"
            :danger="op === 'delete' || op === 'void'"
            :data-design-button="actions[op]"
            :data-design-key="actions[op]"
            :disabled="locked || dirty"
            :title="dirty ? '请先保存草稿' : undefined"
            @click="transition(op)"
            >{{ actions[op] }}</a-button
          >
        </a-space>
        <span v-if="view('totalQuantity')"
          >制单数量 <strong class="decimal">{{ displayDecimal(editable ? total(lines) : draft.totalQuantity) }}</strong></span
        >
      </div>
    </template>
  </RecordPanel>
  <PickRows
    v-if="picking"
    :group="picking"
    :source="selectableLines"
    :lines="lines"
    @cancel="picking = undefined"
    @lines="addLines"
    @steps="addSteps"
  />
</template>
<script setup lang="ts">
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import type { ArchiveOption } from '/@/components/business/archive-options';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { nextTick, ref, computed, watch, onBeforeUnmount } from 'vue';
  import PrintPreview from '/@/components/business/print/print-preview.vue';
  import type { PrintPreviewVO } from '/@/api/business/print/print-model';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import dayjs from 'dayjs';
  import { Modal, message, type FormInstance } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { mpsApi as api } from '/@/api/business/mps/order/order-api';
  import type { Action, MpsOrder, Source, Line, Operation, Snapshot } from '/@/api/business/mps/order/order-model';
  import PickRows from './components/pick.vue';
  import {
    actions,
    operations,
    colors,
    states,
    numeric,
    titles,
    auditKeys,
    auditTime,
    useMpsAccess,
    useMpsLinks,
    meta,
    measurementPage,
    mandatory,
    lineColumns,
    stepColumns,
    changes,
    numberIssue,
    total,
    labelKey,
    snapshots,
    groups,
  } from './access';
  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const { links, canFollow, follow } = useMpsLinks();
  const { can, view, write: canWrite, missing, allowed, transfer, order, hasSource, snapshotView } = useMpsAccess();
  const savedIssue = ref('');
  type SavedDraft = { id: Id; version?: number; token: number; restore?: () => Promise<void> };
  const pendingRead = ref<SavedDraft>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const headerForm = ref<FormInstance>();
  const extra = useInlineFields(meta.resource);
  const rows = useRowColumns(extra.design);
  type Group = 'lines' | 'steps';
  type Tab = Group | Snapshot;
  const busy = ref(false),
    visible = ref(false),
    collapsed = ref(false),
    tab = ref<Tab>('lines'),
    picking = ref<Group>();
  const draft = ref<Partial<MpsOrder>>({}),
    original = ref<MpsOrder>(),
    source = ref<Source>();
  const locked = computed(() => busy.value || !!picking.value);
  const lines = computed(() => draft.value.lines ?? []),
    steps = computed(() => draft.value.steps ?? []);
  const checked = ref<Id[]>([]);
  const sourcePicker = ref(0);
  const selectableLines = computed(() => {
    const fixed = original.value?.lines?.[0] ?? lines.value[0];
    return (source.value?.lines ?? []).filter(
      (line) => !fixed || (fixed.itemId ? fixed.itemId === line.itemId : !fixed.itemCode || fixed.itemCode === line.itemCode)
    );
  });
  const initial = ref('');
  let epoch = 0,
    session = captureSession();
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && (extra.dirty.value || initial.value !== draftValue(draft.value)));
  const title = computed(
    () => meta.title + (original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : ' · 分批下达')
  );
  const status = computed(() => (view('status') ? original.value?.status : undefined));
  const available = computed(() => operations.filter((op) => allowed(original.value, op)));
  const editable = computed(
    () =>
      can('query') &&
      (original.value ? status.value === 'DRAFT' && can('update') && hasSource() && !!original.value.productionId : transfer() && !missing().length)
  );
  const split = computed(() => !!original.value?.splitItemId);
  const fixed = (key: string) => split.value && (key === 'productionLineId' || key === 'quantity');
  const write = (key: string) => editable.value && !fixed(key) && canWrite(key, !original.value);
  const canRemove = computed(() => write(tab.value) && !(tab.value === 'lines' && split.value));
  const required = (key: string) => mandatory(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (required(key) || extra.design.shown(key));
  const mainFields = computed(() => meta.headers.filter(shown));
  const summary = computed(() =>
    [shown('productionId') && draft.value.productionNo, shown('dueDate') && draft.value.dueDate && '交货 ' + draft.value.dueDate]
      .filter(Boolean)
      .join(' · ')
  );
  const audit = computed(() =>
    original.value ? auditKeys.filter(view).map((k) => ({ key: k, title: titles[k], text: auditTime(original.value?.[k]) })) : []
  );
  const noteKey = (k: Tab) => (k === 'packs' ? 'packingRemark' : k === 'crafts' ? 'productionRemark' : undefined);
  const notes = computed(() => {
    const key = noteKey(tab.value);
    return key && shown(key) ? [{ key, title: titles[key], text: draft.value[key] || '—' }] : [];
  });
  const tabs = computed(() => {
    const available: Tab[] = ['lines', 'steps', ...(original.value ? groups : [])];
    return available
      .filter((k) => view(k) || (noteKey(k) && shown(noteKey(k)!)))
      .map((k) => ({ key: k, title: titles[k] + (view(k) ? ' · ' + (draft.value[k]?.length ?? 0) : '') }));
  });
  watch(tabs, (items) => {
    if (!items.some((i) => i.key === tab.value)) changeTab(items[0]?.key ?? 'lines');
  });
  function changeTab(key: Tab) {
    tab.value = key;
    checked.value = [];
    page.value = 1;
  }
  const dataRows = computed(() => (view(tab.value) ? draft.value[tab.value] ?? [] : []));
  const widths: Record<string, number> = {
    itemCode: 140,
    itemName: 148,
    po: 116,
    sizeName: 96,
    color: 100,
    available: 112,
    quantity: 136,
    lineRemark: 202,
    price: 144,
    stepRemark: 212,
    operationId: 184,
    operationCode: 158,
    instruction: 360,
    craftRemark: 300,
    materialName: 200,
  };
  const columns = computed(() => {
    const k = tab.value;
    const fields = k === 'lines' ? lineColumns : k === 'steps' ? stepColumns : snapshots[k];
    return [
      { dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
      ...fields
        .filter((key) => shown(key) && (k === 'lines' || k === 'steps' || snapshotView(k, key)))
        .map((key) => ({
          dataIndex: labelKey(key),
          title: titles[key] + (write(key) && required(key) ? ' *' : ''),
          width: widths[key] ?? 122,
          ...detailHeader(numeric.has(key), (row: object) => Reflect.get(row, labelKey(key))),
        })),
      ...(k === 'lines' || k === 'steps' ? rows.columns(k) : []),
    ];
  });
  const inputKeys = ['quantity', 'lineRemark', 'price', 'stepRemark'];
  const canInput = (key: string) => inputKeys.includes(key) && write(key);
  const keyMap = new WeakMap<object, string>();
  let seq = 0;
  function rowKey(row: object) {
    if (!keyMap.has(row)) keyMap.set(row, 'r' + ++seq);
    return keyMap.get(row)!;
  }
  function select(keys: Id[]) {
    if (!locked.value && canRemove.value) checked.value = keys;
  }
  provideRowSheet(
    () => draft.value,
    (key) => write(key) && !locked.value,
    () => original.value
  );
  const { detailTable, page, size, offset, rowNumber, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } =
    useDetailPage<object>(dataRows, checked, rowKey);
  const measurementIndices = computed(() => {
    if (tab.value !== 'measurements' || !view('measurements')) return [];
    return matched.value.slice(offset.value, offset.value + size.value).map((row) => (rowNumber(row) ?? 0) - 1);
  });
  async function printMeasurements(data: PrintPreviewVO) {
    const token = epoch;
    const record = original.value;
    if (!record?.id || record.version == null || !valid(token) || dirty.value || !can('print')) return;
    // 快照的行序在同一版本内稳定。预览后复查版本，切单、撤权和远端修改均拒绝沿用旧页码。
    const latest = (await api.detail(record.id)).data;
    if (!valid(token) || dirty.value || !can('print') || latest.id !== record.id || latest.version !== record.version) return;
    const count = record.measurements?.length;
    if (!count || latest.measurements?.length !== count) return;
    return measurementPage(data, count, measurementIndices.value);
  }

  const addLabel = computed(() => (tab.value === 'lines' ? '带入生产行' : '添加工序'));
  const removeLabel = computed(() => (tab.value === 'lines' ? '移除明细' : '移除工序'));
  const appendable = computed(() =>
    tab.value === 'lines' ? write('productionLineId') && write('quantity') && view('available') : tab.value === 'steps' && write('operationId')
  );
  const moveAt = computed(() => (!detailTable.value?.hasQuery && checked.value.length === 1 ? steps.value.findIndex((x) => checked.value.includes(rowKey(x))) : -1));
  function ask(title: string, action: () => void | Promise<void>, danger = false) {
    if (confirm || locked.value) return;
    const token = epoch;
    confirm = Modal.confirm({
      title,
      okText: '确认',
      cancelText: '取消',
      okType: danger ? 'danger' : 'primary',
      onOk: () => {
        if (token === epoch && isCurrentSession(session) && !locked.value) return action();
      },
      afterClose: () => {
        if (token === epoch) confirm = undefined;
      },
    });
  }
  function reset() {
    pendingRead.value = undefined;
    savedIssue.value = '';
    detailTable.value?.reset?.();
    epoch++;
    confirm?.destroy();
    confirm = undefined;
    visible.value = false;
    busy.value = false;
    picking.value = undefined;
    original.value = undefined;
    draft.value = {};
    source.value = undefined;
    collapsed.value = false;
    changeTab('lines');
  }
  async function requestClose() {
    if (locked.value || confirm) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  const valid = (token: number) => token === epoch && isCurrentSession(session) && can('query');
  async function showModal(id?: Id, productionId?: Id) {
    if (locked.value || !can('query') || (visible.value && !(await requestClose()))) return;
    if (visible.value || locked.value || !can('query')) return;
    if (!id) {
      if (!transfer()) return;
      const denied = missing();
      if (denied.length) {
        message.warning('下达缺少字段或来源权限：' + denied.map((k) => titles[k]).join('、'));
        return;
      }
    }
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const record = id ? (await api.detail(id)).data : undefined;
      if (!valid(token) || (id && (!record || record.id !== id || record.version == null))) return;
      await extra.load(record?.id, record?.version);
      if (!valid(token) || (!id && !transfer())) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = record;
      draft.value = record ? JSON.parse(JSON.stringify(record)) : { date: dayjs().format('YYYY-MM-DD'), lines: [], steps: [] };
      changeTab(tabs.value[0]?.key ?? 'lines');
      initial.value = draftValue(draft.value);
      visible.value = true;
    } catch {
      if (valid(token)) reset();
    } finally {
      if (token === epoch) busy.value = false;
    }
    if (!id && productionId && valid(token) && visible.value) await chooseSource(productionId);
  }
  async function chooseSource(id?: Id, confirmed?: ArchiveOption) {
    if (locked.value || original.value || lines.value.length || !write('productionId')) return;
    const token = epoch;
    busy.value = true;
    try {
      const next = id ? (await api.source(id)).data : undefined;
      if (!valid(token) || !write('productionId')) return;
      if (id && (next?.id !== id || (confirmed && (confirmed.id !== id || next.orderNo !== confirmed.label ||
          next.version !== confirmed.version || (confirmed.deliveryDate !== undefined && next.deliveryDate !== confirmed.deliveryDate))))) {
        draft.value.productionId = source.value?.id;
        sourcePicker.value++;
        message.warning('生产订单已变化，请重新选择');
        return;
      }
      const oldDate = source.value?.deliveryDate;
      source.value = next;
      draft.value.productionId = next?.id;
      draft.value.productionNo = next?.orderNo;
      draft.value.productionVersion = next?.version;
      if (write('dueDate') && order('deliveryDate') && (!draft.value.dueDate || draft.value.dueDate === oldDate))
        draft.value.dueDate = next?.deliveryDate;
      if (next) {
        headerForm.value?.clearValidate?.(draft.value.dueDate ? ['productionId', 'dueDate'] : ['productionId']);
        changeTab('lines');
        if (!next.lines?.length) message.info('没有可下达的生产行，请核对订单和权限');
        else if (appendable.value) picking.value = 'lines';
      }
    } catch {
      if (valid(token)) {
        draft.value.productionId = source.value?.id;
        sourcePicker.value++;
        message.warning('生产行读取失败，请核对来源和权限');
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function openPick() {
    if (locked.value || !appendable.value || !valid(epoch)) return;
    if (tab.value === 'steps') {
      picking.value = 'steps';
      return;
    }
    const id = draft.value.productionId;
    if (!id) return;
    const token = epoch;
    busy.value = true;
    try {
      const next = (await api.source(id, original.value?.id)).data;
      if (!valid(token) || !appendable.value || next?.id !== id) return;
      if (next.version !== draft.value.productionVersion) {
        message.warning('来源生产单版本已变化，请刷新后核对');
        return;
      }
      source.value = next;
      picking.value = 'lines';
    } catch {
      if (valid(token)) message.warning('生产行读取失败，请核对来源和权限');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function addLines(selected: Line[]) {
    if (!valid(epoch) || picking.value !== 'lines' || !appendable.value) return;
    if (lines.value.length + selected.length > 500) return message.warning('制单明细不能超过 500 行');
    const added = selected.map((row) => ({
      ...row,
      quantity: view('available') && row.available != null ? displayDecimal(row.available) : undefined,
    }));
    reveal(lines.value.length);
    draft.value.lines = [...lines.value, ...added];
    picking.value = undefined;
    extra.design.queue('详情·带入生产行');
  }
  function addSteps(selected: Operation[]) {
    if (!valid(epoch) || picking.value !== 'steps' || !appendable.value) return;
    if (steps.value.length + selected.length > 500) return message.warning('制单工序不能超过 500 行');
    const added = selected.map(({ id, operationCode, operationName, workHours, price }) => ({
      operationId: id,
      operationCode,
      operationName,
      workHours,
      price: view('price') ? price : undefined,
    }));
    reveal(steps.value.length);
    draft.value.steps = [...steps.value, ...added];
    picking.value = undefined;
    extra.design.queue('详情·添加工序');
  }
  function move(by: 1 | -1) {
    const at = moveAt.value,
      next = at + by;
    if (locked.value || !write('steps') || at < 0 || next < 0 || next >= steps.value.length) return;
    steps.value.splice(next, 0, steps.value.splice(at, 1)[0]);
    reveal(next);
    extra.design.queue(by === 1 ? '详情·下移' : '详情·上移');
  }
  function remove() {
    const group = tab.value;
    if ((group !== 'lines' && group !== 'steps') || !canRemove.value || !checked.value.length || locked.value) return;
    const target = new Set(checked.value);
    const keys = group === 'lines' ? ['productionLineId', 'quantity', 'lineRemark'] : ['operationId', 'price', 'stepRemark'];
    if (!keys.every(write) && draft.value[group]?.some((r) => r.id && target.has(rowKey(r))))
      return message.warning('移除已保存行需要该组全部填写列的修改权');
    ask(
      '确认移除所选 ' + target.size + ' 行' + titles[group] + '？',
      () => {
        if (tab.value !== group || !canRemove.value) return;
        if (group === 'lines') draft.value.lines = lines.value.filter((row) => !target.has(rowKey(row)));
        else draft.value.steps = steps.value.filter((row) => !target.has(rowKey(row)));
        checked.value = [];
        extra.design.queue('详情·' + removeLabel.value);
      },
      true
    );
  }
  function warn(label: string, issue: string, group?: Group, i = 0) {
    if (group) {
      changeTab(group);
      reveal(i);
    } else collapsed.value = false;
    message.warning((group ? titles[group] + ' 第 ' + (i + 1) + ' 行 ' : '') + (titles[label] ?? label) + '，' + issue);
    return undefined;
  }
  function payload() {
    const old = original.value;
    for (const key of meta.headers.filter(write)) {
      if (required(key) && (!old || mandatory(key) || old[key]) && !draft.value[key]?.trim()) return warn(key, '请填写此项');
    }
    if (!old && draft.value.productionVersion == null) return warn('productionId', '请重新选择');
    if (draft.value.date && draft.value.dueDate && draft.value.date > draft.value.dueDate) return warn('dueDate', '交期不能早于开单日期');
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) return warn(issue.key, issue.message);
    const patch: Record<string, unknown> = changes(draft.value, old, meta.headers.filter(write));
    const invalid = rows.missing(draft.value, old, write);
    if (invalid) {
      changeTab(invalid.group === 'steps' ? 'steps' : 'lines');
      reveal(invalid.index);
      message.warning(invalid.message);
      return;
    }
    if (write('lines') && (!old || draftValue(lines.value) !== draftValue(old.lines))) {
      if (split.value && (old?.lines?.length !== lines.value.length || lines.value.some((row, i) => row.id !== old?.lines?.[i]?.id)))
        return warn('lines', '子款制单不能调整生产行', 'lines');
      if (!lines.value.length) return warn('lines', '请至少带入一个生产行', 'lines');
      const previous = new Map(old?.lines?.map((row) => [row.id, row]));
      const submitted: Record<string, unknown>[] = [];
      for (const [i, row] of lines.value.entries()) {
        const before = row.id ? previous.get(row.id) : undefined;
        if (!before && (!row.productionLineId || !write('productionLineId') || !write('quantity')))
          return warn('productionLineId', '请检查生产行及权限', 'lines', i);
        if (write('quantity')) {
          const problem = numberIssue(row.quantity != null ? displayDecimal(row.quantity) : undefined, view('available') ? row.available : undefined);
          if (problem) return warn('quantity', problem, 'lines', i);
        }
        submitted.push(changes(row, before, ['productionLineId', 'quantity', 'lineRemark'].filter(write)));
      }
      rows.prepare('lines', draft.value, old, submitted);
      if (
        !old ||
        submitted.length !== old.lines?.length ||
        submitted.some((r, i) => r.id !== old.lines?.[i].id || Object.keys(r).some((k) => k !== 'id'))
      )
        patch.lines = submitted;
    }
    if (write('steps') && (!old ? steps.value.length : draftValue(steps.value) !== draftValue(old.steps))) {
      const previous = new Map(old?.steps?.map((row) => [row.id, row]));
      const submitted: Record<string, unknown>[] = [];
      for (const [i, row] of steps.value.entries()) {
        const before = row.id ? previous.get(row.id) : undefined;
        if (!before && (!row.operationId || !write('operationId'))) return warn('operationId', '请检查工序及权限', 'steps', i);
        if (write('price')) {
          const problem = numberIssue(row.price != null ? displayDecimal(row.price) : undefined, undefined, true);
          if (problem) return warn('price', problem, 'steps', i);
          if (before?.price != null && row.price == null) return warn('price', '已保存工价不能留空', 'steps', i);
        }
        submitted.push(changes(row, before, ['operationId', 'price', 'stepRemark'].filter(write)));
      }
      rows.prepare('steps', draft.value, old, submitted);
      if (
        !old ||
        submitted.length !== old.steps?.length ||
        submitted.some((r, i) => r.id !== old.steps?.[i].id || Object.keys(r).some((k) => k !== 'id'))
      )
        patch.steps = submitted;
    }
    if (old) {
      if (!Object.keys(patch).length && !extra.dirty.value) {
        message.info('没有需要保存的修改');
        return;
      }
      patch.id = old.id;
      patch.version = old.version;
    }
    patch.productionVersion = draft.value.productionVersion;
    return extra.attach(patch);
  }
  function writeFailed(error: unknown, retain = false) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    const code = e?.data?.code;
    if (code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403)) {
      if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
      if (retain) savedIssue.value = '保存结果或版本待核对。请关闭后从列表重新打开，确认后再操作。';
      else reset();
      emit('reloadList');
    }
  }
  // 写入已确认后只重读同一制单，不重放新增、修改或转单。
  async function readDraft(receipt: SavedDraft) {
    const { id, version, token, restore } = receipt;
    const current = () => visible.value && valid(token);
    if (!current()) return false;
    try {
      const record = (await api.detail(id)).data;
      if (!current()) return false;
      if (!record || record.id !== id || !Number.isSafeInteger(record.version) || record.version < 0 ||
        (version != null && record.version <= version)) throw new Error('草稿版本不可用');
      await extra.load(record.id, record.version, false, undefined, undefined, true);
      if (!current()) return false;
      if (!extra.ready.value || extra.problem.value) throw new Error('扩展资料不可用');
      // 只按持久化行键或唯一来源恢复勾选。相同档案可在多道工序中复用，不按数组位置猜行。
      const key = tab.value === 'steps' ? 'operationId' : 'productionLineId';
      const previous = dataRows.value.filter((item) => checked.value.includes(rowKey(item)));
      original.value = record;
      draft.value = JSON.parse(JSON.stringify(record));
      source.value = undefined;
      checked.value = canRemove.value ? previous.flatMap((before) => {
        const id = Reflect.get(before, 'id');
        const origin = Reflect.get(before, key);
        const matches = dataRows.value.filter((item) => id ? Reflect.get(item, 'id') === id : origin && Reflect.get(item, key) === origin);
        return matches.length === 1 ? [rowKey(matches[0])] : [];
      }) : [];
      initial.value = draftValue(draft.value);
      pendingRead.value = undefined;
      savedIssue.value = '';
      await nextTick();
      if (!current()) return false;
      panel.value?.resetChanges?.();
      await restore?.();
      return current();
    } catch {
      if (current()) {
        pendingRead.value = receipt;
        savedIssue.value = '已保存，暂时无法读取最新制单。可重试读取或关闭后从列表核对。';
      }
      return false;
    }
  }
  async function retryRead() {
    const receipt = pendingRead.value;
    if (!savedIssue.value || !receipt || locked.value || !visible.value || !valid(receipt.token)) return;
    busy.value = true;
    try {
      await readDraft(receipt);
    } finally {
      if (receipt.token === epoch) busy.value = false;
    }
  }
  async function save() {
    if (savedIssue.value || !editable.value || locked.value || !visible.value || !isCurrentSession(session) || (original.value && !dirty.value)) return;
    const token = epoch;
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      if (!extra.validate()) {
        collapsed.value = false;
        return;
      }
      const body = payload();
      if (!body || !editable.value || !isCurrentSession(session)) return;
      const before = original.value;
      let id: Id | undefined;
      try {
        const result = await api.save(body, extra.design.actionConfig());
        id = result?.data;
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) writeFailed(error, true);
        return false;
      }
      if (token !== epoch || !isCurrentSession(session)) return false;
      message.success('已保存草稿');
      if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id) || (id.length === 19 && id > '9223372036854775807') || (before && before.id !== id)) {
        savedIssue.value = '已保存，未能核对制单编号。请关闭后从列表核对，勿重复提交。';
        emit('reloadList', before?.id);
        return false;
      }
      try {
        return await readDraft({ id, version: before?.version, token, restore });
      } finally {
        if (token === epoch && isCurrentSession(session)) emit('reloadList', id);
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function transition(op: Action) {
    const row = original.value;
    if (!row || !allowed(row, op) || dirty.value || locked.value) return;
    const token = epoch;
    const hint =
      op === 'delete' || op === 'void'
        ? '当前制单的占用量将释放。'
        : op === 'allowCut'
        ? '允许后可根据本制单新建裁剪计划。如需反审核，请先取消开裁。'
        : op === 'cancelCut'
        ? '已有未作废裁剪计划时无法取消。'
        : op === 'close'
        ? '保留下达量并停止新增执行。如公司已开启结案归集，将同步保存未确认成本，已确认成本不变。'
        : op === 'reopen'
        ? '恢复已审核状态，原有成本记录将保留。'
        : '';
    ask(
      '确认' + actions[op] + '「' + title.value + '」？' + hint,
      async () => {
        if (!valid(token) || original.value !== row || !allowed(row, op) || dirty.value || locked.value || savedIssue.value) return;
        const restore = panel.value?.captureScroll?.();
        busy.value = true;
        try {
          await api.transition(op, row);
          if (token !== epoch || !isCurrentSession(session)) return;
          message.success('已' + actions[op]);
          if (op === 'allowCut' || op === 'cancelCut') {
            // 复用保存后的原单重读。刷新失败时只允许重读，不重复提交动作。
            emit('reloadList', row.id);
            await readDraft({ id: row.id, version: row.version, token, restore });
            return;
          }
          reset();
          emit('reloadList');
        } catch (error) {
          if (token === epoch && isCurrentSession(session)) writeFailed(error);
        } finally {
          if (token === epoch) busy.value = false;
        }
      },
      op === 'void' || op === 'delete'
    );
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy: locked, showModal, requestClose });

  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences<(typeof dataRows.value)[number]>(() => dataRows.value, [
    {
      source: 'productItem', label: '款号', slot: 'itemId',
      enabled: () => visible.value && tab.value === 'lines' && shown('itemId') && shown('itemCode')
        && rowAnchors.visible('itemCode', 'itemName'), id: row => 'itemId' in row && typeof row.itemId === 'string' ? row.itemId : undefined,
    },
    {
      source: 'processOperation', label: '工序', slot: 'operationId',
      enabled: () => visible.value && tab.value === 'steps' && shown('operationId') && rowAnchors.visible('operationName', 'operationCode'),
      id: row => 'operationId' in row && typeof row.operationId === 'string' ? row.operationId : undefined,
    },
  ], 'detail');
  const snapshotMaterials = computed(() => visible.value && tab.value === 'materials' && view('materials')
    && (['materialName', 'materialCode'].some(key => shown(key) && snapshotView('materials', key) && rowAnchors.visible(labelKey(key))))
    ? draft.value.materials ?? [] : []);
  const materialReferences = useProductionReferences(() => snapshotMaterials.value, [
    {
      source: 'materialItem', label: '面料', slot: 'fabricId',
      enabled: () => snapshotMaterials.value.some(row => row.accessoryFlag === false && !!row.materialId),
      id: row => row.accessoryFlag === false ? row.materialId : undefined,
    },
    {
      source: 'materialAccessory', label: '辅料', slot: 'accessoryId',
      enabled: () => snapshotMaterials.value.some(row => row.accessoryFlag === true && !!row.materialId),
      id: row => row.accessoryFlag === true ? row.materialId : undefined,
    },
  ], 'detail');
  const sourceDisplayColumns = computed(() => [...columns.value, ...sourceReferences.value, ...materialReferences.value]);
</script>
<style scoped>
  :global(.record-panel.mps-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.mps-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    align-content: start;
    color: var(--di-text);
    container-type: inline-size;
  }
  .sheet-card {
    min-width: 0;
    background: var(--di-surface);
    padding: 12px;
    border: 1px solid var(--di-line);
    border-radius: var(--ant-border-radius-lg, 8px);
  }
  .sheet-card :deep(.inline-fields) {
    margin-bottom: 0;
  }
  .header-grid {
    display: grid;
    grid-template-columns: 1.45fr 1fr 1fr 1.8fr;
    gap: 12px 16px;
    align-items: start;
  }
  .header-grid :deep(.ant-form-item) {
    min-width: 0;
    margin: 0;
  }
  .sheet-card :deep(.ant-input-number),
  .header-grid :deep(.ant-picker) {
    width: 100%;
  }
  .hint {
    color: var(--di-secondary);
    line-height: 1.65;
  }
  .decimal {
    font-variant-numeric: tabular-nums;
  }
  .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 16px;
    width: 100%;
  }
  .actions strong {
    font-size: 16px;
    margin-inline-start: 6px;
  }
  .blocked {
    color: var(--ant-color-error, #d4380d);
    font-size: 12px;
    margin-inline-start: 8px;
  }
  .readonly {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .snapshot-note {
    margin-block-start: 16px;
  }
  @container (max-width:980px) {
    .header-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @container (max-width:480px) {
    .header-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
