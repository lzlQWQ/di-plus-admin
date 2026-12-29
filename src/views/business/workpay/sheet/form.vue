<template>
  <RecordPanel
    ref="panel"
    :navigation="original ? navigation : undefined"
    :open="open"
    :initial-dock-width="1090"
    :title="'工票计件与工资月结 · ' + (original?.number ?? (original ? '详情' : '新建'))"
    :draft="draft"
    :dirty="dirty"
    :change-labels="labels"
    :busy="busy"
    :tracking-ready="open"
    :save-changes="editable ? save : undefined"
    @close="close"
  >
    <section class="salary">
      <a-space wrap>
        <a-tag v-if="draft.status">{{ states[draft.status] }}</a-tag>
        <span v-if="draft.baseAmount != null">工票小计 ¥ {{ displayDecimal(draft.baseAmount) }}</span>
        <span v-if="draft.reward != null">绩效 ¥ {{ displayDecimal(draft.reward) }}</span>
        <strong v-if="draft.amount != null">已保存应结 ¥ {{ displayDecimal(draft.amount) }}</strong>
        <a-button type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开主数据' : '收起主数据' }}</a-button>
      </a-space>
      <div v-show="!collapsed">
        <a-form layout="vertical" class="grid">
          <a-form-item v-if="shown('employeeId')" label="工资归属" data-design-field="employeeId" required>
            <CommonSelect
              v-if="!original && write('employeeId')"
              type="personnelEmployee"
              remote-search
              :value="draft.employeeId"
              placeholder="选择员工"
              :disabled="busy"
              @option-change="employee"
            />
            <span v-else>{{ draft.employeeName ?? '—' }}</span>
          </a-form-item>
          <a-form-item v-if="shown('month')" label="工资月份" data-design-field="month" required>
            <a-date-picker v-if="!original && write('month')" v-model:value="draft.month" picker="month" value-format="YYYY-MM" :disabled="busy" />
            <span v-else>{{ draft.month }}</span>
          </a-form-item>
          <a-form-item v-if="shown('includeReward')" label="月结时计入已审核绩效" data-design-field="includeReward">
            <a-switch v-model:checked="draft.includeReward" :disabled="busy || !write('includeReward')" />
          </a-form-item>
          <a-form-item v-if="shown('remark')" label="备注" data-design-field="remark">
            <a-input v-model:value="draft.remark" :disabled="busy || !write('remark')" :maxlength="500" allow-clear />
          </a-form-item>
        </a-form>
        <InlineFields :disabled="busy || !editable" :unsaved="dirty" />
      </div>
      <template v-if="view('items')">
        <div class="table-btn-block">
          <a-space wrap>
            <strong>工资工票（{{ draft.items?.length ?? 0 }}）</strong>
            <a-button v-if="appendable" data-design-button="添加工票" :disabled="busy" @click="draft.items?.push({})">添加工票</a-button>
            <RowSettings group="items" :disabled="busy || dirty" />
          </a-space>
        </div>
        <p v-if="appendable">裁床、派工及质检的工序和数量按来源带入。质检单须已签收并完成返修才能计件。临时工序按件，计时工资按小时。保存后需单独调价，选错来源请作废重建。</p>
        <RecordTable
          :table-id="TABLE_ID_CONST.BUSINESS.WORKPAY_ITEMS"
          :columns="columns"
          :data-source="draft.items"
          :row-key="rowKey"
          :pagination="false"
          size="small"
          bordered
          :scroll="{ x: 'max-content' }"
        >
          <template #bodyCell="{ column, record }">
            <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="items" :editable="!busy && write('items')" />
            <template v-else-if="column.key === 'controls'">
              <a-button v-if="!record.id && appendable" type="link" danger :disabled="busy" @click="remove(record)">移除</a-button>
              <a-button v-else-if="record.id && canAdjust" type="link" :disabled="busy || dirty" @click="startAdjustment(record)">调价</a-button>
            </template>
            <template v-else-if="record.id">{{ cell(record, column.dataIndex) }}</template>
            <a-select
              v-else-if="column.dataIndex === 'kind'"
              :value="record.kind"
              :options="kindOptions"
              :disabled="busy"
              placeholder="选择来源"
              @change="(value: Kind) => chooseKind(record, value)"
            />
            <a-select
              v-else-if="column.dataIndex === 'sourceId' && linked(record.kind)"
              show-search
              :filter-option="false"
              :value="record.sourceId"
              :options="optionsFor(record)"
              :disabled="busy"
              placeholder="搜索原单"
              @focus="lookup(record)"
              @search="(value: string) => lookup(record, value)"
              @change="(id: string, option: Choice) => choose(record, id, option.label)"
            />
            <a-input
              v-else-if="column.dataIndex === 'processName' && record.kind && !linked(record.kind)"
              v-model:value="record.processName"
              :maxlength="180"
              :disabled="busy"
            />
            <a-input-number
              v-else-if="column.dataIndex === 'price' || (column.dataIndex === 'quantity' && record.kind && !linked(record.kind))"
              v-model:value="record[column.dataIndex]"
              :string-mode="true"
              :disabled="busy"
              :controls="false"
            />
            <template v-else-if="linked(record.kind) && ['quantity', 'processName'].includes(column.dataIndex)">按原单</template>
            <template v-else>—</template>
          </template>
        </RecordTable>
      </template>
    </section>
    <template #footer>
      <a-space
        ><a-button :disabled="busy" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" data-design-button="保存" type="primary" :loading="busy" :disabled="!!original && !dirty" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <a-modal v-if="adjustment" open title="调整工票单价" :closable="!busy" :mask-closable="false" @cancel="!busy && (adjustment = undefined)">
    <a-form layout="vertical">
      <a-form-item label="核准单价" required
        ><a-input-number v-model:value="adjustment.price" :string-mode="true" :controls="false" :disabled="busy"
      /></a-form-item>
      <a-form-item label="调价原因" required><a-textarea v-model:value="adjustment.reason" :maxlength="300" :disabled="busy" /></a-form-item>
    </a-form>
    <template #footer
      ><div class="left">
        <a-space
          ><a-button :disabled="busy" @click="adjustment = undefined">取消</a-button
          ><a-button type="primary" :loading="busy" @click="adjust">确认调价</a-button></a-space
        >
      </div></template
    >
  </a-modal>
</template>
<script setup lang="ts">
  import { ref, computed } from 'vue';
  import { message } from 'ant-design-vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { workpayApi as api } from '/@/api/business/workpay/sheet/sheet-api';
  import type { Item, Kind, Saved, Sheet } from '/@/api/business/workpay/sheet/sheet-model';
  import { itemInput, kinds, labels, linked, resource, states } from '/@/constants/business/workpay/sheet/sheet-const';
  import { dispatchApi } from '/@/api/business/dispatch/dispatch-api';
  import { cuttingApi } from '/@/api/business/cutting/plan/plan-api';
  import { workshopApi } from '/@/api/business/quality/workshop/workshop-api';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const original = ref<Saved>(),
    draft = ref<Sheet>({});
  const busy = ref(false),
    open = ref(false),
    collapsed = ref(false);
  const adjustment = ref<{ itemId: string; price: string; reason: string }>();
  const user = useUserStore();
  const can = (action: string) => user.hasPermission('workpay:sheet:' + action);
  const view = (key: string) => user.canViewField(resource, key);
  const editable = computed(
    () => can('query') && view('status') && (original.value ? original.value.status === 'DRAFT' && can('update') : can('add'))
  );
  const write = (key: string) => editable.value && view(key) && user.canEditField(resource + (original.value ? '' : 'Create'), key);
  const appendable = computed(() => ['items', 'kind', 'quantity', 'price', 'processName'].every(write));
  const canAdjust = computed(
    () =>
      original.value?.status === 'DRAFT' &&
      can('adjust') &&
      ['price', 'reason', 'items'].every((k) => view(k) && user.canEditField(resource, k)) &&
      ['itemAmount', 'quantity', 'amount', 'baseAmount', 'month', 'employeeId'].every(view)
  );
  const extra = useInlineFields(resource),
    cols = useRowColumns(extra.design);
  const shown = (key: string) => view(key) && extra.design.shown(key);
  provideRowSheet(
    () => draft.value,
    (group) => group === 'items' && write('items'),
    () => original.value
  );
  const dirty = computed(() => open.value && (extra.dirty.value || JSON.stringify(draft.value) !== initial));
  const kindOptions = computed(() =>
    (Object.keys(kinds) as Kind[])
      .filter(
        (k) =>
          !linked(k) ||
          (write('sourceId') &&
            user.hasPermission(k === 'CUT' ? 'cutting:plan:query' : k === 'QUALITY' ? 'quality:workshop:query' : 'dispatch:job:query'))
      )
      .map((value) => ({ value, label: kinds[value] }))
  );
  const columns = computed(() => [
    ...['kind', 'sourceId', 'processName', 'quantity', 'price', 'itemAmount']
      .filter(view)
      .map((dataIndex) => ({ dataIndex, title: labels[dataIndex], width: dataIndex === 'sourceId' ? 224 : 145 })),
    ...cols.columns('items'),
    ...(canAdjust.value || appendable.value ? [{ key: 'controls', headerQuery: 'resize' as const, title: '操作', width: 90, fixed: 'right' as const }] : []),
  ]);
  let initial = '',
    serial = 0,
    epoch = 0;
  const localKeys = new WeakMap<Item, number>();
  function rowKey(row: Item) {
    if (!localKeys.has(row)) localKeys.set(row, ++serial);
    return row.id ?? localKeys.get(row)!;
  }
  const cell = (row: Item, key: keyof Item) =>
    key === 'kind' && row.kind
      ? kinds[row.kind]
      : key === 'sourceId'
      ? row.sourceNumber ?? '—'
      : key === 'processName'
      ? row.processName
      : displayDecimal(row[key]);
  const employee = (value?: string) => {
    draft.value.employeeId = value;
  };
  function remove(row: Item) {
    draft.value.items = draft.value.items?.filter((i) => i !== row);
  }
  type Choice = { label: string; value: string };
  const choices = ref<Choice[]>([]);
  const active = ref<Item>();
  const optionsFor = (row: Item) => (row === active.value ? choices.value : row.sourceId ? [{ label: row.sourceNumber, value: row.sourceId }] : []);
  function chooseKind(row: Item, value: Kind) {
    ++epoch;
    active.value = undefined;
    choices.value = [];
    Object.assign(row, { kind: value, sourceId: undefined, sourceNumber: undefined, quantity: undefined, processName: undefined });
  }
  function choose(row: Item, value: string, label: string) {
    row.sourceId = value;
    row.sourceNumber = label;
  }
  async function lookup(row: Item, keyword?: string) {
    if (!linked(row.kind) || !write('sourceId')) return;
    const token = ++epoch,
      session = captureSession();
    active.value = row;
    choices.value = [];
    let result: Choice[];
    if (row.kind === 'CUT') result = (await cuttingApi.tickets(keyword)).data.map((item) => ({ value: item.id, label: item.number }));
    else if (row.kind === 'QUALITY')
      result = (await workshopApi.page({ project: false, status: 'RESULT', pageNum: 1, pageSize: PAGE_SIZE, keyword })).data.list.flatMap((item) =>
        item.number ? [{ value: item.id, label: item.number }] : []
      );
    else
      result = (await dispatchApi.options(keyword)).data.flatMap((item) =>
        typeof item.value === 'string' ? [{ value: item.value, label: item.label }] : []
      );
    if (token === epoch && isCurrentSession(session)) choices.value = result;
  }
  function requestClose() {
    return adjustment.value ? false : panel.value?.requestClose() ?? true;
  }
  function close() {
    ++epoch;
    open.value = false;
    draft.value = {};
    original.value = undefined;
    adjustment.value = undefined;
    choices.value = [];
    active.value = undefined;
  }
  async function showModal(id?: string) {
    if (busy.value || open.value || !can('query')) return;
    const session = captureSession();
    busy.value = true;
    try {
      const row = id ? (await api.detail(id)).data : undefined;
      if (!isCurrentSession(session)) return;
      original.value = row;
      collapsed.value = false;
      draft.value = row ? JSON.parse(JSON.stringify(row)) : { items: [{}] };
      initial = JSON.stringify(draft.value);
      await extra.load(row?.id, row?.version, false, row, editable.value);
      if (isCurrentSession(session)) open.value = true;
    } finally {
      busy.value = false;
    }
  }
  function startAdjustment(row: Item) {
    if (row.id && row.price && canAdjust.value) adjustment.value = { itemId: row.id, price: row.price, reason: '' };
  }
  async function adjust() {
    if (!canAdjust.value || busy.value || !original.value || !adjustment.value) return;
    const { id, version } = original.value;
    if (!adjustment.value.reason.trim() || !adjustment.value.price) return message.warning('请输入核准单价和原因');
    busy.value = true;
    try {
      await api.adjust({ id, version, ...adjustment.value });
      message.success('已调整工价并保留调价前金额');
      close();
      emit('reloadList');
    } finally {
      busy.value = false;
    }
  }
  async function save() {
    if (busy.value || !editable.value) return false;
    busy.value = true;
    try {
      const doc = draft.value,
        old = original.value;
      if (!old && (!doc.month || !doc.employeeId)) {
        message.warning('请选择员工和工资月份');
        return false;
      }
      if (!extra.validate()) return false;
      const missing = cols.missing(doc, old, write);
      const issue = mainViolation(extra.design.schema.value?.appearance, doc, old, write);
      if (missing || issue) {
        message.warning(missing?.message ?? issue?.message);
        return false;
      }
      const payload: Sheet = old ? { id: old.id, version: old.version } : { month: doc.month, employeeId: doc.employeeId };
      if (write('remark') && doc.remark !== old?.remark) payload.remark = doc.remark ?? '';
      if (write('includeReward') && doc.includeReward !== old?.includeReward) payload.includeReward = doc.includeReward;
      if (write('items')) {
        const rows = doc.items ?? [];
        if (
          !rows.length ||
          rows.some((r) => !r.id && (!r.kind || !r.price || (linked(r.kind) ? !r.sourceId : !r.quantity || !r.processName?.trim())))
        ) {
          message.warning('请完整填写工票来源、数量及工价');
          return false;
        }
        payload.items = rows.map((r) => {
          const row = itemInput(r);
          cols.patch('items', r, old?.items?.find((v) => v.id === r.id), row);
          return row;
        });
      }
      await api.save(extra.attach(payload), extra.design.actionConfig());
      message.success('工资草稿已保存');
      close();
      emit('reloadList');
      return true;
    } finally {
      busy.value = false;
    }
  }
  defineExpose({ showModal, requestClose, dirty, open });
</script>
<style scoped>
  .salary {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
    min-width: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
    gap: 12px;
  }
  .grid :deep(.ant-picker),
  .salary :deep(.ant-select),
  .salary :deep(.ant-input-number) {
    width: 100%;
  }
  .left {
    text-align: left;
  }
  p {
    margin: 0;
    color: var(--ant-color-text-secondary);
  }
</style>
