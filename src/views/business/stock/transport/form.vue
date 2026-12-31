<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="title"
    :initial-dock-width="920"
    :navigation="saveIssue ? undefined : navigation"
    :busy="busy"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="names"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <a-alert v-if="saveIssue" type="warning" show-icon :message="saveIssue" />
    <div v-else-if="visible" class="transport-form">
      <RecordSection title="任务信息">
        <template #meta>
          <a-tag v-if="draft.status && view('status')">{{ states[draft.status] }}</a-tag>
          <span>{{ draft.number }}</span>
          <span v-if="draft.stockDocumentNumber && view('stockDocumentId')">已转入库单 {{ draft.stockDocumentNumber }}</span>
          <a-button type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开' : '收起' }}</a-button>
        </template>
        <a-form v-show="!collapsed" class="transport-head" layout="vertical" :model="draft">
          <a-form-item v-if="view('kind')" label="任务类型" required>
            <a-select
              v-model:value="draft.kind"
              :options="types"
              :disabled="!write('kind') || !!original || !!draft.lines?.length"
              @change="changeKind"
            />
          </a-form-item>
          <a-form-item v-if="view('date')" label="计划日期" required>
            <a-date-picker v-model:value="draft.date" value-format="YYYY-MM-DD" :disabled="!write('date')" style="width: 100%" />
          </a-form-item>
          <a-form-item v-if="warehouse && view('warehouseId')" label="成品仓库" required>
            <a-select
              v-model:value="draft.warehouseId"
              show-search
              :filter-option="false"
              :disabled="!write('warehouseId') || !!draft.lines?.length"
              :loading="warehouseLoading"
              placeholder="输入仓库名称"
              :options="warehouses"
              :virtual="!warehouseOptions.columns.value.length"
              :dropdown-match-select-width="!warehouseOptions.columns.value.length"
              :dropdown-style="{ maxWidth: 'min(560px, 90vw)' }"
              @dropdown-visible-change="warehouseOpen = $event"
              @focus="loadWarehouses()"
              @search="loadWarehouses"
              @change="clearSelection"
            >
              <template #option="item">
                <div class="warehouse-option">{{ item.label }}</div>
                <div v-for="column in warehouseOptions.columns.value" :key="column.key" class="warehouse-option warehouse-field">
                  {{ column.title }} {{ column.companyDisplay(item) }}
                </div>
              </template>
            </a-select>
            <ReferenceValues :enabled="warehouseShown" label="仓库" source="basicWarehouse" :id="draft.warehouseId" />
          </a-form-item>
          <a-form-item v-if="view('destination')" label="作业地点或目的地" required>
            <a-input v-model:value="draft.destination" :maxlength="180" :disabled="!write('destination')" />
          </a-form-item>
          <a-form-item
            v-if="view('reference') && draft.kind !== 'DISPATCH'"
            :label="draft.kind === 'AIR' ? '航班' : draft.kind === 'CABINET' ? '柜号' : '预约或装运参考号'"
          >
            <a-input v-model:value="draft.reference" :maxlength="120" :disabled="!write('reference')" />
          </a-form-item>
          <a-form-item v-if="view('crew') && draft.kind === 'DISPATCH'" label="作业班次与设备">
            <a-input v-model:value="draft.crew" :maxlength="120" :disabled="!write('crew')" />
          </a-form-item>
          <a-form-item v-if="view('remark')" label="作业说明" class="wide">
            <a-textarea v-model:value="draft.remark" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 6 }" :disabled="!write('remark')" />
          </a-form-item>
        </a-form>
        <div v-show="!collapsed">
          <ReferenceValues
            v-if="draft.stockDocumentNumber && view('stockDocumentId')"
            :enabled="!collapsed && can('query') && user.canViewField('stockSelfin', 'number')"
            label="已转入库单" source="stockSelfin" :id="draft.stockDocumentId"
          />
          <InlineFields :disabled="busy || !editable" :unsaved="busy || dirty" />
        </div>
      </RecordSection>
      <a-tabs v-if="hasLines || hasFile" v-model:active-key="tab">
        <a-tab-pane v-if="hasLines" key="lines" tab="装运货品">
          <RecordSection title="来源与数量" :hint="hint">
            <template #meta><RowSettings group="lines" :disabled="busy || dirty" /></template>
            <RecordTable
              @column-visibility="rowAnchors.changed"
              ref="lineTable"
              v-bind="lineBindings"
              :table-id="TABLE_ID_CONST.BUSINESS.STOCK_TRANSPORT_LINES"
              row-key="rowKey"
              :columns="columns"
              :data-source="draft.lines"
              :pagination="false"
              size="small"
              bordered
              :scroll="{ x: 'max-content', y: 'max(230px, 42dvh)' }"
            >
              <template #action>
                <template v-if="canSelect">
                  <a-select
                    v-if="sourceOptions.length > 1"
                    v-model:value="sourceType"
                    aria-label="来源类型"
                    :options="sourceOptions"
                    :disabled="busy || picking"
                    style="width: 150px"
                    @change="clearSelection"
                  />
                  <a-button type="primary" :disabled="!scope || picking || lines.length >= lineLimit" @click="picking = true">
                    选择装运货品
                  </a-button>
                  <a-button danger :disabled="busy || picking || !lineList.selected.length" @click="removeLines">移除所选</a-button>
                  <span v-if="warehouse && !draft.warehouseId">请先选择成品仓库</span>
                  <span v-else-if="draft.kind === 'BOOKING' && !write('capacity')">添加货品需整箱件数填写权</span>
                  <span v-else>已加入 {{ lines.length }} / {{ lineLimit }} 行，勾选 {{ lineList.selected.length }} 行</span>
                </template>
                <a-button v-if="lineTable?.hasQuery" :disabled="busy" @click="lineTable.reset()">清除查排</a-button>
                <a-button v-if="lineReferences.failed.value" type="link" @click="lineReferences.retry">重试读取来源字段</a-button>
                <a-spin v-else-if="lineReferences.loading.value" size="small" :delay="150" aria-label="正在读取来源字段" />
              </template>
              <template #bodyCell="{ column, record }">
                <RowCell v-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="lines" :editable="write('lines') && !busy" />
                <template v-else-if="column.dataIndex === 'sourceType'">{{ sourceName(record.sourceType) }}</template>
                <template v-else-if="column.dataIndex === 'quantity'">
                  <DecimalNumber v-if="editLine('quantity')" v-model:value="record.quantity" :disabled="busy" :precision="6" :min="0" style="width: 140px" />
                  <template v-else>{{ displayDecimal(record.quantity) }}</template>
                </template>
                <a-input-number
                  v-else-if="column.dataIndex === 'capacity' && editLine('capacity')"
                  v-model:value="record.capacity"
                  :disabled="busy"
                  :min="1"
                  :precision="0"
                  :max="2147483647"
                />
                <a-input v-else-if="column.dataIndex === 'lineRemark' && editLine('lineRemark')" v-model:value="record.lineRemark" :disabled="busy" :maxlength="240" />
              </template>
            </RecordTable>
          </RecordSection>
        </a-tab-pane>
        <a-tab-pane v-if="hasFile" key="file" tab="空运附件">
          <FileUpload
            v-if="write('fileId')"
            :default-file-list="draft.file ? [draft.file] : []"
            :max-upload-size="1"
            :max-size="10"
            accept=".png,.jpg,.jpeg,.pdf,.xlsx"
            :disabled="busy"
            @pending="pending = $event"
            @change="changeFile"
          />
          <FilePreview v-else-if="draft.file" :file-list="[draft.file]" />
          <a-empty v-else description="暂无空运附件" />
        </a-tab-pane>
      </a-tabs>
    </div>
    <template #footer="{ close }">
      <a-space
        ><a-button :disabled="busy" @click="close">{{ editable && (!original || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editable"
          type="primary"
          data-design-button="保存"
          :disabled="(!!original && !dirty) || !!pending || picking"
          :loading="busy"
          @click="save"
          >保存草稿</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <SourceBrowser
    v-if="visible && picking && scope"
    :context="scope"
    :lines="lines"
    :original="original?.lines ?? []"
    @cancel="clearSelection"
    @add="addLines"
  />
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { useSavedDetail } from '/@/components/business/stock/saved-detail';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { resource, kinds, sources, states, names, allowedSources } from '/@/constants/business/stock/transport/transport-const';
  import { transportApi as api } from '/@/api/business/stock/transport/transport-api';
  import type { Candidate, DocumentRow, Line, Persisted } from '/@/api/business/stock/transport/transport-model';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import SourceBrowser from './source-browser.vue';
  import { linkedKeys, useTransportSources, warehouseVisible } from './transport-references';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { available, lineLimit, sourceContext, sourceLine, suggestedQuantity, type SourceContext } from './source-selection';

  const props = defineProps<{ ids: Id[] }>();
  const emit = defineEmits(['reloadList']);
  const user = useUserStore();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const { saveIssue, blockSave, readSaved } = useSavedDetail(panel);
  const visible = ref(false),
    busy = ref(false),
    collapsed = ref(false),
    tab = ref('lines'),
    pending = ref(false);
  const original = ref<Persisted>(),
    draft = ref<DocumentRow>({}),
    initial = ref('');
  const extra = useInlineFields(resource);
  const rowFields = useRowColumns(extra.design);
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && !saveIssue.value && (initial.value !== draftValue(draft.value) || extra.dirty.value));
  const can = (op: string) => user.permissionsReady && user.hasPermission('stock:transport:query') && user.hasPermission('stock:transport:' + op);
  const view = (key: string) => user.canViewField(resource, key);
  const editable = computed(() => !saveIssue.value && (original.value ? original.value.status === 'DRAFT' && can('update') : can('add')));
  const write = (key: string) => editable.value && view(key) && user.canEditField(resource + (original.value ? '' : 'Create'), key);
  const title = computed(() => (saveIssue.value ? '预约与装运 · 核对保存结果' : original.value ? '预约与装运 · ' + (draft.value.number || '详情') : '新建预约与装运'));
  const types = Object.entries(kinds).map(([value, label]) => ({ value, label }));
  const warehouse = computed(() => draft.value.kind === 'BOOKING' || draft.value.kind === 'INBOUND');
  const hasLines = computed(() => !!draft.value.kind && draft.value.kind !== 'DISPATCH' && view('lines'));
  const hasFile = computed(() => draft.value.kind === 'AIR' && view('fileId'));
  const hint = computed(() =>
    draft.value.kind === 'BOOKING'
      ? '整箱件数必填，保存后逐行向上取整计算箱数。'
      : draft.value.kind === 'INBOUND'
      ? '已审报工按合格余量预约。转入库仅生成草稿，原单独立审核过账。'
      : '保存和审核重新核对来源与额度。'
  );
  const editLine = (key: string) => write('lines') && write(key);
  const canSelect = computed(() => hasLines.value && ['lines', 'sourceType', 'sourceId', 'quantity'].every(write));
  const sourceType = ref<Line['sourceType']>();
  const picking = ref(false);
  const scope = computed(() => {
    if (!canSelect.value || busy.value || (warehouse.value && !view('warehouseId'))) return;
    if (draft.value.kind === 'BOOKING' && !write('capacity')) return;
    return sourceContext(draft.value, sourceType.value);
  });
  const sourceOptions = computed(() => (draft.value.kind ? allowedSources[draft.value.kind].map((value) => ({ value, label: sources[value] })) : []));
  const sourceName = (key: keyof typeof sources) => sources[key];
  const warehouses = ref<Candidate[]>([]);
  const warehouseLoading = ref(false);
  const warehouseOpen = ref(false);
  const warehouseShown = computed(() => visible.value && !saveIssue.value && !collapsed.value && warehouse.value && warehouseVisible(user));
  const warehouseOptions = useReferenceFields<Candidate>({
    source: 'basicWarehouse', label: '仓库', slot: 'transport-warehouse', rows: () => warehouses.value,
    enabled: () => warehouseShown.value && warehouseOpen.value && !warehouseLoading.value && write('warehouseId'),
    id: row => row.value,
  });
  const lines = computed(() => draft.value.lines ?? []);
  const rowAnchors = useReferenceAnchors();
  const lineReferences = useTransportSources<Line>({
    kind: () => draft.value.kind, rows: () => lines.value, view: 'detail',
    selectedType: () => canSelect.value ? sourceType.value : undefined,
    enabled: () => visible.value && !saveIssue.value && tab.value === 'lines' && hasLines.value && rowAnchors.visible('sourceLabel'),
  });
  const lineTable = shallowRef<{ reset(): void; hasQuery: boolean }>();
  const lineList = useRecordList<Line>(() => lines.value, {
    key: (row) => row.rowKey!,
    disabled: () => !canSelect.value || busy.value || picking.value,
  });
  function removable(row: Line) {
    if (!row.rowKey || !canSelect.value || busy.value || picking.value) return false;
    const saved = row.id && original.value?.lines?.find((item) => item.id === row.id);
    if (!saved) return !row.id;
    return (saved.capacity == null || write('capacity')) && (saved.lineRemark == null || write('lineRemark'));
  }
  const lineBindings = computed(() => canSelect.value ? {
    ...lineList.table,
    rowSelection: { ...lineList.table.rowSelection, getCheckboxProps: (row: Line) => ({ disabled: !removable(row) }) },
  } : {});
  const columns = computed(() => [
    ...['sourceType', 'sourceId', 'quantity', 'capacity', 'boxes', 'lineRemark']
      .filter((k) => view(k) && (k !== 'boxes' || (view('quantity') && view('capacity'))))
      .map((k) => ({
        dataIndex: k === 'sourceId' ? 'sourceLabel' : k,
        title: names[k],
        width: k === 'sourceId' ? 260 : k === 'lineRemark' ? 200 : 160,
        configurable: k !== 'sourceId' && k !== 'quantity' && !(k === 'capacity' && draft.value.kind === 'BOOKING'),
        ...(k === 'sourceType' ? { headerValue: (row: Line) => row.sourceType ? sourceName(row.sourceType) : '' } : {}),
        ...(['quantity', 'capacity', 'boxes'].includes(k) ? detailHeader<Line>(true, (row) => Reflect.get(row, k)) : {}),
      })),
    ...rowFields.columns('lines'),
    ...lineReferences.saleColumns.value,
    ...lineReferences.columns.value,
  ]);
  provideRowSheet(
    () => draft.value,
    () => write('lines'),
    () => original.value
  );
  const navigation = computed(() => {
    const ids = props.ids,
      id = original.value?.id;
    if (!id) return;
    const i = ids.indexOf(id);
    if (i < 0) return;
    return {
      position: i + 1 + ' / ' + ids.length,
      previous: i > 0 ? () => open(ids[i - 1]) : undefined,
      next: i < ids.length - 1 ? () => open(ids[i + 1]) : undefined,
    };
  });
  let sequence = 0,
    warehouseRequest = 0,
    lineKey = 0;
  function clearSelection() {
    picking.value = false;
  }
  function changeKind() {
    warehouseRequest++;
    warehouseLoading.value = false;
    warehouseOpen.value = false;
    clearSelection();
    warehouses.value = [];
    Object.assign(draft.value, {
      warehouseId: undefined,
      warehouseName: undefined,
      fileId: undefined,
      file: undefined,
      reference: undefined,
      crew: undefined,
    });
    sourceType.value = sourceOptions.value[0]?.value;
    tab.value = hasLines.value ? 'lines' : 'file';
  }
  function changeFile(items: UploadPreviewFile[]) {
    if (!write('fileId')) return;
    draft.value.file = items[0];
    draft.value.fileId = items[0]?.id;
  }
  async function loadWarehouses(keyword = '') {
    const kind = draft.value.kind;
    if (!kind || !warehouse.value || !write('warehouseId') || busy.value || lines.value.length) return;
    const session = captureSession(),
      seq = ++warehouseRequest;
    warehouseLoading.value = true;
    try {
      const { data } = await api.sources(kind, keyword);
      if (seq === warehouseRequest && isCurrentSession(session) && visible.value) warehouses.value = data;
    } catch (error) {
      if (seq !== warehouseRequest || !isCurrentSession(session) || isStaleSessionError(error)) return;
      warehouses.value = [];
      errorReporter.captureError(error);
    } finally {
      if (seq === warehouseRequest) warehouseLoading.value = false;
    }
  }
  function addLines(origin: SourceContext, items: Candidate[]) {
    const current = scope.value;
    if (!visible.value || !picking.value || !current || current !== origin || !items.length) return;
    const rows = lines.value;
    if (rows.length + items.length > lineLimit || new Set(items.map((item) => item.value)).size !== items.length ||
      items.some((item) => !available(item, sourceLine(original.value?.lines ?? [], current.type, item.value)) ||
        sourceLine(rows, current.type, item.value))) {
      message.warning('请核对来源数量，同一来源只可带入一次，每单最多 50 行');
      return;
    }
    const additions = items.map((item): Line => {
      const prior = sourceLine(original.value?.lines ?? [], current.type, item.value);
      if (prior) {
        const restored: Line = { ...JSON.parse(JSON.stringify(prior)), rowKey: prior.id };
        if (current.type === 'PACKING') {
          // 保留原键和用户录入，仅按本次重查结果恢复只读出库引用。
          delete restored.saleId;
          delete restored.saleNumber;
          Object.assign(restored, linkedKeys(item, current.type));
        }
        return restored;
      }
      return {
        rowKey: 'new-' + ++lineKey,
        sourceType: current.type,
        sourceId: item.value,
        sourceLabel: item.label,
        ...linkedKeys(item, current.type),
        quantity: suggestedQuantity(item),
      };
    });
    draft.value.lines = [...rows, ...additions];
    lineTable.value?.reset();
    lineList.clear();
    clearSelection();
  }
  function removeLines() {
    if (!lineList.selected.length || !lineList.selected.every(removable)) return;
    const keys = new Set(lineList.selected.map((row) => row.rowKey));
    draft.value.lines = lines.value.filter((row) => !keys.has(row.rowKey));
    lineList.clear();
    lineList.locate(undefined);
  }
  async function requestClose() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  function reset() {
    sequence++;
    saveIssue.value = '';
    warehouseRequest++;
    warehouseOpen.value = false;
    warehouseLoading.value = false;
    clearSelection();
    lineList.clear();
    lineList.locate(undefined);
    warehouses.value = [];
    visible.value = false;
    busy.value = false;
    pending.value = false;
    original.value = undefined;
    draft.value = {};
    collapsed.value = false;
    tab.value = 'lines';
  }
  function assignDocument(row?: Persisted, keep = false) {
    original.value = row;
    draft.value = row ? JSON.parse(JSON.stringify(row)) : { lines: [] };
    for (const line of draft.value.lines ?? []) line.rowKey = line.id;
    warehouses.value = row?.warehouseId && row.warehouseName ? [{ value: row.warehouseId, label: row.warehouseName }] : [];
    if (!keep || !sourceOptions.value.some(option => option.value === sourceType.value)) sourceType.value = sourceOptions.value[0]?.value;
    if (!keep || !(tab.value === 'lines' ? hasLines.value : hasFile.value)) tab.value = hasLines.value ? 'lines' : 'file';
    initial.value = draftValue(draft.value);
  }
  async function open(id?: Id) {
    const session = captureSession();
    if (busy.value || !(await requestClose()) || !isCurrentSession(session) || !can('query')) return;
    const seq = ++sequence;
    busy.value = true;
    try {
      const row = id ? (await api.detail(id)).data : undefined;
      if (seq !== sequence || !isCurrentSession(session)) return;
      if (id && (!row || row.id !== id || row.version == null)) return;
      assignDocument(row);
      await extra.load(id, row?.version, false, row, editable.value);
      if (seq !== sequence || !isCurrentSession(session)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '请重新打开');
        return;
      }
      visible.value = true;
    } finally {
      if (seq === sequence) busy.value = false;
    }
  }
  function changes(item: object, old: object | undefined, keys: string[]) {
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      const current = Reflect.get(item, key),
        before = old ? Reflect.get(old, key) : undefined;
      if (write(key) && current !== before) out[key] = current ?? null;
    }
    return out;
  }
  function payload() {
    const doc = draft.value,
      old = original.value;
    const issue = mainViolation(extra.design.schema.value?.appearance, doc, old, write);
    if (issue) {
      message.warning(issue.message);
      collapsed.value = false;
      return;
    }
    if (!old && (!doc.kind || !doc.date || !doc.destination?.trim() || (warehouse.value && !doc.warehouseId))) {
      message.warning('请填写类型、日期、地点及适用仓库');
      collapsed.value = false;
      return;
    }
    const body: DocumentRow = changes(doc, old, ['kind', 'date', 'warehouseId', 'destination', 'reference', 'crew', 'fileId', 'remark']);
    if (old) {
      body.id = old.id;
      body.version = old.version;
    }
    if (hasLines.value && write('lines')) {
      if (!doc.lines?.length) {
        message.warning('请带入货品');
        return;
      }
      const missing = rowFields.missing(doc, old, () => write('lines'));
      if (missing) {
        tab.value = 'lines';
        lineTable.value?.reset();
        message.warning(missing.message);
        return;
      }
      const rows = doc.lines.map((row) => {
        const prior = row.id ? old?.lines?.find((item) => item.id === row.id) : undefined;
        const line: Line = changes(row, prior, ['sourceType', 'sourceId', 'quantity', 'capacity', 'lineRemark']);
        if (row.id) line.id = row.id;
        rowFields.patch('lines', row, prior, line);
        return line;
      });
      if (rows.length !== old?.lines?.length || rows.some((row) => !row.id || Object.keys(row).length > 1)) body.lines = rows;
    }
    if (old && !extra.dirty.value && Object.keys(body).length === 2) {
      message.info('没有可保存的变更');
      return;
    }
    return extra.attach(body);
  }
  async function save() {
    if (!visible.value || !editable.value || busy.value || pending.value || picking.value) return false;
    busy.value = true;
    const session = captureSession(),
      seq = sequence;
    const current = () => seq === sequence && visible.value && isCurrentSession(session);
    let selected: Id[] | undefined;
    try {
      if (!extra.validate()) return false;
      const body = payload();
      if (!body || !isCurrentSession(session)) return false;
      const restore = panel.value?.captureScroll?.();
      const prior = lineList.selected;
      const active = lineList.current;
      const saved = await api.save(body, extra.design.actionConfig());
      const ok = await readSaved({
        id: saved?.data,
        previous: original.value,
        current,
        canRead: () => can('query'),
        read: api.detail,
        restore,
        apply: async (detail) => {
          await extra.load(detail.id, detail.version, false, detail, detail.status === 'DRAFT' && can('update'), true);
          if (!current() || !can('query') || !extra.ready.value || extra.problem.value) return false;
          ++warehouseRequest;
          warehouseLoading.value = false;
          assignDocument(detail, true);
          // 同一类型的来源单据只能带入一次。新行按授权来源匹配，不按表格位置推断。
          const key = (row: Line) => row.id ?? (row.sourceType && row.sourceId ? sourceLine(lines.value, row.sourceType, row.sourceId)?.id : undefined);
          selected = prior.map(key).filter((id): id is Id => !!id);
          lineList.locate(active && canSelect.value ? key(active) : undefined);
          return true;
        },
        success: '已保存草稿',
      });
      if (current()) emit('reloadList', ok ? original.value?.id : undefined);
      return ok;
    } catch (error) {
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      if (
        seq === sequence &&
        isCurrentSession(session) &&
        ((e?.data?.code == null && e?.response?.status !== 403) || [30004, 30038].includes(e?.data?.code ?? 0))
      ) {
        blockSave('保存结果尚未确认，请关闭后从列表核对，勿重复提交。');
        emit('reloadList');
      }
      return false;
    } finally {
      if (seq === sequence) {
        busy.value = false;
        if (current() && selected && canSelect.value) {
          lineList.table.rowSelection.onChange(lines.value.filter(row => !!row.id && selected?.includes(row.id) && removable(row)).map(row => row.id!));
        }
      }
    }
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ open, visible, busy, requestClose });
</script>
<style scoped>
  .warehouse-option {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .warehouse-field {
    color: var(--ant-color-text-secondary, #68677b);
    font-size: 12px;
  }
  .transport-form {
    display: grid;
    min-width: 0;
    gap: var(--record-section-gap);
  }
  .transport-form > * {
    min-width: 0;
  }
  .transport-head {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(225px, 100%), 1fr));
    gap: 0 14px;
  }
  .wide {
    grid-column: 1/-1;
  }
</style>
