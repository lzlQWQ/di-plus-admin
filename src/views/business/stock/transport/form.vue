<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="title"
    :initial-dock-width="920"
    :navigation="navigation"
    :busy="busy"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="names"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <div v-if="visible" class="transport-form">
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
              placeholder="输入仓库名称"
              :options="warehouses"
              @focus="loadWarehouses()"
              @search="loadWarehouses"
              @change="clearSelection"
            />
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
          <InlineFields :disabled="busy || !editable" :unsaved="busy || dirty" />
        </div>
      </RecordSection>
      <a-tabs v-if="hasLines || hasFile" v-model:active-key="tab">
        <a-tab-pane v-if="hasLines" key="lines" tab="装运货品">
          <RecordSection title="来源与数量" :hint="hint">
            <template #meta><RowSettings group="lines" :disabled="busy || dirty" /></template>
            <a-space v-if="canSelect" wrap class="selectors">
              <a-select v-model:value="sourceType" :options="sourceOptions" :disabled="busy" style="width: 150px" @change="clearSelection" />
              <a-select
                v-model:value="selected"
                show-search
                :filter-option="false"
                :options="options"
                :loading="searching"
                :disabled="busy || (warehouse && !draft.warehouseId)"
                placeholder="按单号或批号搜索"
                class="picker"
                @focus="lookup()"
                @search="lookup"
              >
                <template #option="item">{{ item.label }} · 来源量 {{ displayDecimal(item.available) }}</template>
              </a-select>
              <a-button :disabled="busy || !selected" @click="addLine">带入货品</a-button>
            </a-space>
            <RecordTable
              :table-id="TABLE_ID_CONST.BUSINESS.STOCK_TRANSPORT_LINES"
              row-key="rowKey"
              :columns="columns"
              :data-source="draft.lines"
              :pagination="false"
              size="small"
              bordered
              :scroll="{ x: 'max-content' }"
            >
              <template #bodyCell="{ column, record, index }">
                <RowCell v-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="lines" :editable="write('lines')" />
                <template v-else-if="column.dataIndex === 'sourceType'">{{ sourceName(record.sourceType) }}</template>
                <template v-else-if="column.dataIndex === 'quantity'">
                  <DecimalNumber v-if="write('quantity')" v-model:value="record.quantity" :precision="6" :min="0" style="width: 140px" />
                  <template v-else>{{ displayDecimal(record.quantity) }}</template>
                </template>
                <a-input-number
                  v-else-if="column.dataIndex === 'capacity' && write('capacity')"
                  v-model:value="record.capacity"
                  :min="1"
                  :precision="0"
                  :max="2147483647"
                />
                <a-input v-else-if="column.dataIndex === 'lineRemark' && write('lineRemark')" v-model:value="record.lineRemark" :maxlength="240" />
                <a-button v-else-if="column.dataIndex === 'remove'" type="link" danger :disabled="busy" @click="draft.lines?.splice(index, 1)"
                  >移除</a-button
                >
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
        ><a-button :disabled="busy" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editable"
          type="primary"
          data-design-button="保存"
          :disabled="(!!original && !dirty) || !!pending"
          :loading="busy"
          @click="save"
          >保存草稿</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { resource, kinds, sources, states, names, allowedSources } from '/@/constants/business/stock/transport/transport-const';
  import { transportApi as api } from '/@/api/business/stock/transport/transport-api';
  import type { Candidate, DocumentRow, Line, Persisted } from '/@/api/business/stock/transport/transport-model';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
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

  const props = defineProps<{ ids: Id[] }>();
  const emit = defineEmits(['reloadList']);
  const user = useUserStore();
  const panel = ref<InstanceType<typeof RecordPanel>>();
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
  const dirty = computed(() => visible.value && (initial.value !== draftValue(draft.value) || extra.dirty.value));
  const can = (op: string) => user.permissionsReady && user.hasPermission('stock:transport:query') && user.hasPermission('stock:transport:' + op);
  const view = (key: string) => user.canViewField(resource, key);
  const editable = computed(() => (original.value ? original.value.status === 'DRAFT' && can('update') : can('add')));
  const write = (key: string) => editable.value && view(key) && user.canEditField(resource + (original.value ? '' : 'Create'), key);
  const title = computed(() => (original.value ? '预约与装运 · ' + (draft.value.number || '详情') : '新建预约与装运'));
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
  const canSelect = computed(() => ['lines', 'sourceType', 'sourceId', 'quantity'].every(write));
  const sourceType = ref<Line['sourceType']>(),
    selected = ref<Id>();
  const sourceOptions = computed(() => (draft.value.kind ? allowedSources[draft.value.kind].map((value) => ({ value, label: sources[value] })) : []));
  const sourceName = (key: keyof typeof sources) => sources[key];
  const warehouses = ref<Candidate[]>([]),
    options = ref<Candidate[]>([]),
    searching = ref(false);
  const columns = computed(() => [
    ...['sourceType', 'sourceId', 'quantity', 'capacity', 'boxes', 'lineRemark']
      .filter((k) => view(k) && (k !== 'boxes' || (view('quantity') && view('capacity'))))
      .map((k) => ({
        dataIndex: k === 'sourceId' ? 'sourceLabel' : k,
        title: names[k],
        width: k === 'sourceId' ? 260 : k === 'lineRemark' ? 200 : 160,
      })),
    ...rowFields.columns('lines'),
    ...(write('lines') ? [{ dataIndex: 'remove', title: '操作', width: 86 }] : []),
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
    request = 0,
    warehouseRequest = 0,
    lineKey = 0;
  function clearSelection() {
    request++;
    options.value = [];
    selected.value = undefined;
    searching.value = false;
  }
  function changeKind() {
    warehouseRequest++;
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
    const kind = draft.value.kind,
      session = captureSession(),
      seq = ++warehouseRequest;
    if (!kind || !write('warehouseId')) return;
    const { data } = await api.sources(kind, keyword);
    if (seq === warehouseRequest && isCurrentSession(session) && visible.value) warehouses.value = data;
  }
  async function lookup(keyword = '') {
    const type = sourceType.value,
      session = captureSession(),
      seq = ++request;
    if (!type || !canSelect.value || (warehouse.value && !draft.value.warehouseId)) return;
    searching.value = true;
    try {
      const { data } = await api.sources(type, keyword, draft.value.warehouseId);
      if (seq === request && isCurrentSession(session) && visible.value) options.value = data;
    } finally {
      if (seq === request) searching.value = false;
    }
  }
  function addLine() {
    const item = options.value.find((x) => x.value === selected.value);
    if (!item || !canSelect.value) return;
    const rows = (draft.value.lines ??= []);
    if (rows.length >= 50 || rows.some((x) => x.sourceType === sourceType.value && x.sourceId === item.value)) {
      message.warning('每单最多 50 行，同一来源请合并数量');
      return;
    }
    const prior = original.value?.lines?.find((x) => x.sourceType === sourceType.value && x.sourceId === item.value);
    if (prior) {
      rows.push({ ...JSON.parse(JSON.stringify(prior)), rowKey: prior.id });
    } else {
      rows.push({
        rowKey: 'new-' + ++lineKey,
        sourceType: sourceType.value,
        sourceId: item.value,
        sourceLabel: item.label,
        quantity: item.available,
      });
    }
    selected.value = undefined;
  }
  async function requestClose() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  function reset() {
    sequence++;
    warehouseRequest++;
    clearSelection();
    warehouses.value = [];
    visible.value = false;
    busy.value = false;
    pending.value = false;
    original.value = undefined;
    draft.value = {};
    collapsed.value = false;
    tab.value = 'lines';
  }
  async function open(id?: Id) {
    const session = captureSession();
    if (busy.value || !(await requestClose()) || !isCurrentSession(session) || !can('query')) return;
    const seq = ++sequence;
    busy.value = true;
    try {
      const row = id ? (await api.detail(id)).data : undefined;
      if (seq !== sequence || !isCurrentSession(session)) return;
      original.value = row;
      draft.value = row ? JSON.parse(JSON.stringify(row)) : { lines: [] };
      for (const line of draft.value.lines ?? []) line.rowKey = line.id;
      if (row?.warehouseId && row.warehouseName) warehouses.value = [{ value: row.warehouseId, label: row.warehouseName }];
      sourceType.value = sourceOptions.value[0]?.value;
      tab.value = hasLines.value ? 'lines' : 'file';
      await extra.load(id, row?.version, false, row, editable.value);
      if (seq !== sequence || !isCurrentSession(session)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '请重新打开');
        return;
      }
      initial.value = draftValue(draft.value);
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
    if (!editable.value || busy.value || pending.value) return false;
    busy.value = true;
    const session = captureSession(),
      seq = sequence;
    try {
      if (!extra.validate()) return false;
      const body = payload();
      if (!body || !isCurrentSession(session)) return false;
      await api.save(body, extra.design.actionConfig());
      if (seq !== sequence || !isCurrentSession(session)) return false;
      message.success('已保存草稿');
      reset();
      emit('reloadList');
      return true;
    } catch (error) {
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      if (
        seq === sequence &&
        isCurrentSession(session) &&
        ((e?.data?.code == null && e?.response?.status !== 403) || [30004, 30038].includes(e?.data?.code ?? 0))
      ) {
        reset();
        emit('reloadList');
      }
      return false;
    } finally {
      if (seq === sequence) busy.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], reset);
  onBeforeUnmount(reset);
  defineExpose({ open, visible, busy, requestClose });
</script>
<style scoped>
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
  .selectors {
    margin-bottom: 12px;
  }
  .picker {
    width: min(360px, 72vw);
  }
</style>
