<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :navigation="original ? navigation : undefined"
    :title="title + ' · ' + (original?.number ?? (original ? '详情' : '新建'))"
    :draft="draft"
    :dirty="dirty"
    :busy="busy || uploading"
    :tracking-ready="ready"
    :change-labels="labels"
    :save-changes="editable ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="busy">
      <div class="project-sheet">
        <a-card size="small" :title="title">
          <template #extra>
            <a-space>
              <a-tag v-if="original?.status">{{ stages[original.status] }}</a-tag>
              <a-button type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开' : '收起' }}</a-button>
            </a-space>
          </template>
          <a-form v-show="!collapsed" :model="draft" layout="vertical" :disabled="busy">
            <a-row :gutter="16">
              <a-col v-for="key in formHeaders.filter(shown)" :key="key" :xs="24" :md="['remark', 'fileId'].includes(key) ? 24 : 12">
                <a-form-item :label="key === 'name' ? title + '名称' : labels[key]" :name="key" :required="mandatory.includes(key)">
                  <FileUpload
                    v-if="key === 'fileId'"
                    :key="draft.id ?? 'new'"
                    :max-upload-size="1"
                    :multiple="false"
                    :default-file-list="draft.attachment ? [draft.attachment] : []"
                    :disabled="!write(key)"
                    @change="fileChanged"
                    @pending="(pending: boolean) => (uploading = pending)"
                  />
                  <span v-else-if="!write(key)">{{ display(draft, key) }}</span>
                  <CommonSelect
                    v-else-if="key === 'employeeId'"
                    type="user"
                    v-model:value="draft.employeeId"
                    :historical-labels="historical(key)"
                    @option-change="(_: string | undefined, label?: string) => (draft.employeeIdLabel = label)"
                  />
                  <CommonSelect
                    v-else-if="key === 'customerId'"
                    type="customer"
                    v-model:value="draft.customerId"
                    :historical-labels="historical(key)"
                    @option-change="(_: string | undefined, label?: string) => (draft.customerIdLabel = label)"
                  />
                  <a-date-picker v-else-if="key === 'dueDate'" v-model:value="draft.dueDate" value-format="YYYY-MM-DD" class="full" />
                  <a-switch
                    v-else-if="key === 'closingRequired'"
                    v-model:checked="draft.closingRequired"
                    checked-children="是"
                    un-checked-children="否"
                  />
                  <a-input-number
                    v-else-if="key === 'depositAmount'"
                    v-model:value="draft.depositAmount"
                    class="full"
                    :min="0"
                    :precision="2"
                    :string-mode="true"
                    placeholder="无保证金可留空。有保证金时归档须核对结算"
                  />
                  <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" :maxlength="500" :rows="2" />
                  <a-input v-else v-model:value="draft.name" :maxlength="160" />
                </a-form-item>
              </a-col>
            </a-row>
            <InlineFields :disabled="busy || !editable" :unsaved="dirty" />
            <a-descriptions v-if="draft.opinion || draft.passed != null || draft.specialReason || draft.contractNo" size="small" :column="1">
              <a-descriptions-item v-if="view('specialReason') && draft.specialReason" label="立项特批原因">{{
                draft.specialReason
              }}</a-descriptions-item>
              <a-descriptions-item v-if="draft.passed != null" label="结果">{{
                kind === 'design' ? (draft.passed ? '通过' : '未通过') : bidResult(draft)
              }}</a-descriptions-item>
              <a-descriptions-item v-if="draft.opinion" label="最近意见">{{ draft.opinion }}</a-descriptions-item>
              <a-descriptions-item v-if="draft.contractNo && view('contractNo')" label="合同编号">{{ draft.contractNo }}</a-descriptions-item>
              <a-descriptions-item v-if="draft.deliveryDate && view('deliveryDate')" label="交货日">{{ draft.deliveryDate }}</a-descriptions-item>
              <a-descriptions-item v-if="draft.contractAmount != null && view('contractAmount')" label="合同合计">{{
                displayDecimal(draft.contractAmount)
              }}</a-descriptions-item>
            </a-descriptions>
          </a-form>
        </a-card>
        <a-card v-if="view('lines')" size="small">
          <a-tabs v-model:active-key="lineTab">
            <a-tab-pane key="lines" :tab="kind === 'design' ? '设计款式' : '投标明细'">
              <RecordTable
                ref="linesTable"
                :table-id="lineTable"
                :row-key="identity"
                :columns="lineColumns"
                :data-source="draft.lines ?? []"
                :local-value="display"
                bordered
                size="small"
                :pagination="false"
                :scroll="{ x: 'max-content', y: 'max(250px,calc(100dvh - 500px))' }"
              >
                <template #action>
                  <a-button v-if="canAppend" type="primary" :disabled="busy || uploading || (draft.lines?.length ?? 0) >= 100" @click="append">
                    添加明细
                  </a-button>
                  <a-button v-if="linesTable?.hasQuery" @click="linesTable.reset()">重置筛选与排序</a-button>
                  <RowSettings group="lines" :disabled="busy || dirty" />
                </template>
                <template #bodyCell="{ record, column }">
                  <span v-if="column.dataIndex === 'position'">{{ rowNumber(record) }}</span>
                  <RowCell v-else-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="lines" :editable="write('lines') && !busy" />
                  <a-button
                    v-else-if="column.dataIndex === 'remove'"
                    type="link"
                    danger
                    :disabled="busy || !canRemove(record)"
                    @click="remove(record)"
                    >移除</a-button
                  >
                  <span v-else-if="!lineEditable(column.dataIndex)">{{ display(record, column.dataIndex) }}</span>
                  <SampleField
                    v-else-if="
                      ['styleId', 'materialId'].includes(column.dataIndex) || (['color', 'size'].includes(column.dataIndex) && record.styleId)
                    "
                    :kind="kind === 'design' ? 'order' : 'quote'"
                    :row="record"
                    :field="column.dataIndex"
                    :label="labels[column.dataIndex]"
                    :parent="['color', 'size'].includes(column.dataIndex) ? record.styleId : undefined"
                    @change="(value?: string, label?: string) => change(record, column.dataIndex, value, label)"
                  />
                  <a-input-number
                    v-else-if="numbers.includes(column.dataIndex)"
                    v-model:value="record[column.dataIndex]"
                    class="full"
                    :precision="column.dataIndex === 'quantity' ? 0 : 6"
                    :string-mode="true"
                    :min="column.dataIndex === 'quantity' ? 1 : 0"
                  />
                  <a-input
                    v-else
                    v-model:value="record[column.dataIndex]"
                    :maxlength="column.dataIndex === 'lineRemark' ? 500 : column.dataIndex === 'itemName' ? 160 : 100"
                  />
                </template>
              </RecordTable>
            </a-tab-pane>
            <a-tab-pane v-if="kind === 'bid' && view('depositReturns') && draft.depositReturns?.length" key="returns" tab="保证金退回">
              <p v-if="view('returnedAmount') && draft.returnedAmount != null">已退合计 {{ displayDecimal(draft.returnedAmount) }}</p>
              <RecordTable
                row-key="position"
                size="small"
                :data-source="draft.depositReturns"
                :columns="returnColumns"
                :pagination="false"
                :scroll="{ x: 'max-content', y: 320 }"
                bordered
              >
                <template #bodyCell="{ column, record }">
                  <span v-if="column.dataIndex === 'amount'">{{ displayDecimal(record.amount) }}</span>
                  <a-tag v-else-if="column.dataIndex === 'reversed'">{{ record.reversed ? '已撤销' : '有效' }}</a-tag>
                  <template v-else-if="column.dataIndex === 'attachment'">
                    <FileUpload v-if="record.attachment" disabled :default-file-list="[record.attachment]" :max-upload-size="1" />
                    <span v-else>—</span>
                  </template>
                </template>
              </RecordTable>
            </a-tab-pane>
          </a-tabs>
        </a-card>
        <a-descriptions v-if="original?.createTime || original?.updateTime" :column="1" size="small">
          <a-descriptions-item v-if="original.createTime" label="创建时间">{{ original.createTime }}</a-descriptions-item>
          <a-descriptions-item v-if="original.updateTime" label="更新时间">{{ original.updateTime }}</a-descriptions-item>
        </a-descriptions>
      </div>
    </a-spin>
    <template #footer>
      <a-space>
        <a-button :disabled="busy || uploading" @click="requestClose">取消</a-button>
        <a-button v-if="editable" type="primary" :disabled="!ready || uploading || (!!original && !dirty)" :loading="busy" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { RecordNavigation, RecordTableHandle } from '/@/components/framework/record-list';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useSourceRowNumber } from '/@/components/business/design/detail-page';
  import { useRowColumns, provideRowSheet, compareNumber } from '/@/components/business/design/row-columns';
  import SampleField from '/@/components/business/sample/field.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { projectApi } from '/@/api/business/project/project-api';
  import {
    bidResult,
    columns,
    headers,
    labels,
    patch,
    stages,
    type DepositReturn,
    type Kind,
    type Project,
    type Row,
  } from '/@/api/business/project/project-model';

  const { kind, navigation } = defineProps<{ kind: Kind; navigation?: RecordNavigation }>();
  const emit = defineEmits(['reloadList', 'open', 'close']);
  const user = useUserStore();
  const resource = kind === 'design' ? 'designTask' : 'bidProject';
  const title = kind === 'design' ? '设计师任务' : '招投标项目';
  const api = projectApi(kind);
  const extra = useInlineFields(resource);
  const dynamic = useRowColumns(extra.design);
  const lineTable = kind === 'design' ? TABLE_ID_CONST.BUSINESS.DESIGN_TASK_LINE : TABLE_ID_CONST.BUSINESS.BID_PROJECT_LINE;
  const mandatory = ['name', 'customerId', 'employeeId', 'dueDate'];
  const keys = columns(kind);
  const requiredLines = keys.filter((key) => !['styleId', 'lineRemark'].includes(key));
  const formHeaders = kind === 'bid' ? [...headers, 'closingRequired', 'depositAmount'] : headers;
  const numbers = ['quantity', 'consumption', 'price', 'bidPrice', 'amount', 'orderPrice', 'orderAmount', 'depositAmount'];
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<Partial<Project>>({});
  const linesTable = ref<RecordTableHandle>();
  const lineTab = ref('lines');
  const rowNumber = useSourceRowNumber(computed(() => draft.value.lines ?? []));
  const original = ref<Project>();
  const open = ref(false);
  const busy = ref(false);
  const ready = ref(false);
  const uploading = ref(false);
  const collapsed = ref(false);
  const start = ref('');
  const dirty = computed(() => ready.value && (extra.dirty.value || start.value !== draftValue(draft.value)));
  const view = (key: string) => user.permissionsReady && user.hasPermission('project:' + kind + ':query') && user.canViewField(resource, key);
  const shown = (key: string) => view(key) && extra.design.shown(key);
  const editable = computed(
    () =>
      view('status') &&
      (!original.value || original.value.status === 'DRAFT') &&
      user.hasPermission('project:' + kind + ':' + (original.value ? 'update' : 'add'))
  );
  const write = (key: string) => editable.value && view(key) && user.canEditField(resource + (original.value ? '' : 'Create'), key);
  const lineEditable = (key: string) => !busy.value && write('lines') && keys.includes(key) && write(key);
  const canAppend = computed(() => write('lines') && requiredLines.every(write));
  const canRemove = (row: Row) => !row.id || keys.every(write);
  const returnColumns = computed(() => [
    { title: '序号', dataIndex: 'position', width: 72, headerCompare: compareNumber },
    { title: '退回日期', dataIndex: 'returnDate', width: 150 },
    {
      title: '退回金额',
      dataIndex: 'amount',
      width: 150,
      headerValue: (row: DepositReturn) => displayDecimal(row.amount),
      headerCompare: compareNumber,
    },
    { title: '状态', dataIndex: 'reversed', width: 120, headerValue: (row: DepositReturn) => (row.reversed ? '已撤销' : '有效') },
    ...(view('fileId') ? [{ title: '退回凭据', dataIndex: 'attachment', width: 240, headerQuery: false }] : []),
  ]);
  const lineColumns = computed(() => [
    { title: '行号', dataIndex: 'position', width: 66, fixed: 'left', headerQuery: false },
    ...(kind === 'design' ? ['series', 'designerId'].filter(view).map((key) => ({ title: labels[key], dataIndex: key, width: 152 })) : []),
    ...(kind === 'bid' && ['AWARDED', 'ARCHIVED'].includes(original.value?.status ?? '')
      ? [
          ...(view('passed') ? [{ title: '标段结果', dataIndex: 'passed', width: 112 }] : []),
          ...(view('opinion') ? [{ title: '标段说明', dataIndex: 'opinion', width: 200 }] : []),
          ...(view('passed') && view('orderPrice') ? [{ title: '合同单价', dataIndex: 'orderPrice', width: 132, headerCompare: compareNumber }] : []),
          ...(view('passed') && view('quantity') && view('orderPrice') && view('orderAmount')
            ? [{ title: '合同金额', dataIndex: 'orderAmount', width: 150, headerCompare: compareNumber }]
            : []),
        ]
      : []),
    ...[...keys, ...(kind === 'bid' && view('quantity') && view('bidPrice') ? ['amount'] : []), 'targetId'].filter(view).map((key) => ({
      title: labels[key] + (requiredLines.includes(key) ? ' *' : ''),
      dataIndex: key,
      width: key.endsWith('Id') ? 218 : 156,
      customCell: () => ({ 'data-field': key }),
      headerCompare: numbers.includes(key) ? compareNumber : undefined,
    })),
    ...dynamic.columns('lines').map((column) => ({ ...column, customCell: () => ({ 'data-field': column.dataIndex }) })),
    ...(write('lines') ? [{ title: '操作', dataIndex: 'remove', width: 78, fixed: 'right', headerQuery: false }] : []),
  ]);
  provideRowSheet(
    () => draft.value,
    write,
    () => original.value
  );
  const ids = new WeakMap<Row, string>();
  let index = 0;
  function identity(row: Row) {
    if (row.id) return row.id;
    if (!ids.has(row)) ids.set(row, 'draft-' + ++index);
    return ids.get(row)!;
  }
  function historical(key: string) {
    const id = draft.value[key],
      label = draft.value[key + 'Label'];
    return typeof id === 'string' && typeof label === 'string' ? { [id]: label } : undefined;
  }
  function display(row: Row, key: string) {
    if (key === 'amount' && dirty.value) return '保存后计算';
    if (key === 'closingRequired') return row.closingRequired ? '是' : '否';
    if (key === 'passed') return row.passed == null ? '—' : row.passed ? '中标' : '未中标';
    if (numbers.includes(key)) return displayDecimal(row[key] as string | number | undefined);
    return String(row[key.endsWith('Id') ? key + 'Label' : key] ?? '—');
  }
  function change(row: Row, key: string, value?: string, label?: string) {
    if (!lineEditable(key)) return;
    row[key] = value;
    if (key.endsWith('Id')) {
      row[key + 'Label'] = label;
      row[key.replace(/Id$/, 'Name')] = label;
    }
  }
  function reveal(at: number, field: string) {
    const row = draft.value.lines?.[at];
    if (!row) return;
    lineTab.value = 'lines';
    linesTable.value?.reset();
    void linesTable.value?.focusRow(identity(row), field);
  }
  function append() {
    if (!open.value || !ready.value || !canAppend.value || busy.value || uploading.value || (draft.value.lines?.length ?? 0) >= 100) return;
    draft.value.lines = [...(draft.value.lines ?? []), {}];
    reveal(draft.value.lines.length - 1, 'itemName');
  }
  function remove(row: Row) {
    if (open.value && !busy.value && !uploading.value && write('lines') && canRemove(row))
      draft.value.lines = draft.value.lines?.filter((v) => v !== row);
  }
  function fileChanged(list: UploadPreviewFile[]) {
    if (!write('fileId')) return;
    draft.value.attachment = list[0];
    draft.value.fileId = list[0]?.id;
  }
  function close() {
    open.value = false;
    ready.value = false;
    emit('close');
  }
  function requestClose() {
    return open.value ? panel.value?.requestClose() ?? false : true;
  }
  async function showModal(id?: string) {
    if (busy.value || uploading.value) return;
    const session = captureSession();
    busy.value = true;
    ready.value = false;
    try {
      const record = id ? await api.detail(id) : undefined;
      if (!isCurrentSession(session)) return;
      original.value = record;
      const next: Partial<Project> = record ? JSON.parse(JSON.stringify(record)) : { lines: [{}] };
      for (const row of next.lines ?? []) {
        row.styleName = row.styleIdLabel;
        row.materialName = row.materialIdLabel;
      }
      draft.value = next;
      await extra.load(record?.id, record?.version, false, record, editable.value);
      if (!isCurrentSession(session)) return;
      start.value = draftValue(next);
      lineTab.value = 'lines';
      linesTable.value?.reset();
      collapsed.value = false;
      open.value = true;
      ready.value = true;
      emit('open');
    } finally {
      busy.value = false;
    }
  }
  async function save() {
    if (!ready.value || busy.value || uploading.value || !editable.value) return;
    busy.value = true;
    const session = captureSession();
    try {
      if (!extra.validate()) return;
      const problem = dynamic.missing(draft.value, original.value, write);
      if (problem) {
        if (problem.group === 'lines') reveal(problem.index, problem.code);
        message.warning(problem.message);
        return;
      }
      const data = draft.value;
      for (const key of mandatory)
        if (write(key) && !data[key]) {
          message.warning('请填写' + labels[key]);
          return;
        }
      const body: Partial<Project> = { ...patch(data, original.value, formHeaders, write), version: original.value?.version };
      if (write('lines')) {
        if (!data.lines?.length) {
          message.warning('至少保留一行明细');
          return;
        }
        for (const [at, row] of data.lines.entries()) {
          const missing = requiredLines.find((key) => write(key) && !String(row[key] ?? '').trim());
          if (missing) {
            reveal(at, missing);
            message.warning('明细第 ' + (at + 1) + ' 行请填写' + labels[missing]);
            return;
          }
        }
        body.lines = data.lines.map((row) => patch(row, row.id ? original.value?.lines?.find((old) => old.id === row.id) : undefined, keys, write));
        dynamic.prepare('lines', data, original.value, body.lines);
      }
      await api.save(extra.attach(body), extra.design.actionConfig());
      if (!isCurrentSession(session)) return;
      message.success('已保存');
      close();
      emit('reloadList');
    } finally {
      busy.value = false;
    }
  }
  defineExpose({ showModal, requestClose });
</script>
<style scoped>
  .project-sheet {
    display: grid;
    gap: var(--record-section-gap, 16px);
    grid-template-columns: minmax(0, 1fr);
  }
  .full {
    width: 100%;
  }
</style>
