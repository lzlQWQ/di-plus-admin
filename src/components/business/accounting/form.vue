<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="meta.title + (!opening && draft.number ? ' · ' + draft.number : '')"
    :navigation="!opening && original ? navigation : undefined"
    :busy="busy"
    :dirty="dirty"
    :draft="draft"
    :change-labels="labels"
    :tracking-ready="!opening && extra.ready.value"
    :save-changes="!opening && editable ? save : undefined"
    @close="close"
  >
    <div v-if="opening" class="opening" role="status"><a-spin />正在加载{{ meta.title }}…</div>
    <RecordSection v-else title="基本信息">
      <template #meta
        ><a-tag v-if="draft.status">{{ states[draft.status] }}</a-tag
        ><a-button type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开' : '收起' }}</a-button></template
      >
      <a-form v-show="!collapsed" :model="draft" layout="vertical" :disabled="busy">
        <div class="grid">
          <a-form-item v-if="kind !== 'voucher' && view('name')" label="名称" required
            ><a-input v-model:value="draft.name" :disabled="!write('name')" :maxlength="100"
          /></a-form-item>
          <a-form-item
            v-if="kind !== 'book' && view('bookId') && mode !== 'generate'"
            label="账套"
            :required="canPickBook"
            name="bookId"
            :extra="bookHint"
          >
            <a-input :value="draft.bookName" readonly :disabled="!canPickBook" :placeholder="canPickBook ? '选择启用的账套' : '—'">
              <template #suffix>
                <a-button v-if="canPickBook" size="small" :disabled="busy" @click="pick('book')">选择</a-button>
              </template>
            </a-input>
            <a-typography-text v-if="editable && !write('bookId')" type="danger">【无修改权限】</a-typography-text>
          </a-form-item>
          <a-form-item v-if="kind === 'template' && view('sourceType')" label="来源类型" required>
            <a-select v-model:value="draft.sourceType" :disabled="!write('sourceType')"
              ><a-select-option v-for="(text, key) in sourceNames" :key="key" :value="key">{{ text }}</a-select-option></a-select
            >
          </a-form-item>
          <template v-if="kind === 'template'">
            <a-form-item v-for="key in subjectKeys.filter(view)" :key="key" :label="labels[key]" required>
              <a-tree-select
                v-if="write(key)"
                v-model:value="draft[key]"
                :tree-data="tree"
                v-bind="treeScrollProps(tree, 'simple')"
                tree-data-simple-mode
                tree-node-filter-prop="title"
                show-search
                placeholder="选择已审核科目"
              />
              <span v-else>{{ key === 'debitId' ? draft.debitName : draft.creditName }}</span>
            </a-form-item>
            <a-form-item
              v-if="(draft.sourceType === 'payablestatement' || draft.adjustmentId) && view('adjustmentId')"
              label="调价差额科目"
              extra="应付对账可按原价和差额拆分，留空按应付总额制证。"
            >
              <a-tree-select
                v-if="write('adjustmentId')"
                v-model:value="draft.adjustmentId"
                :tree-data="tree"
                v-bind="treeScrollProps(tree, 'simple')"
                tree-data-simple-mode
                tree-node-filter-prop="title"
                show-search
                allow-clear
                placeholder="选择与借贷双方不同的科目"
              />
              <span v-else>{{ draft.adjustmentName || '未拆分' }}</span>
            </a-form-item>
          </template>
          <template v-if="kind === 'voucher'">
            <a-form-item v-if="generated && view('templateId')" label="制证模板" required>
              <a-input :value="draft.templateName" readonly
                ><template #suffix><a-button v-if="mode === 'generate'" size="small" @click="pick('template')">选择</a-button></template></a-input
              >
            </a-form-item>
            <a-form-item v-if="generated && view('sourceId')" :label="sourceNames[draft.sourceType ?? ''] || '来源单据'" required>
              <a-space wrap>
                <a-button v-if="mode === 'generate'" :disabled="!draft.templateId" @click="pick('source')">选择原单</a-button>
                <span v-if="draft.sourceNumbers?.length">已选 {{ draft.sourceNumbers.length }} 张</span>
              </a-space>
              <div class="source-list">
                <a-tag v-for="(number, index) in draft.sourceNumbers ?? (draft.sourceNumber ? [draft.sourceNumber] : [])" :key="index">{{
                  number
                }}</a-tag>
              </div>
            </a-form-item>
            <a-form-item v-if="view('date') && mode !== 'generate'" label="记账日期" :required="!generated && write('date')"
              ><a-date-picker v-model:value="draft.date" :disabled="generated || !write('date')" value-format="YYYY-MM-DD"
            /></a-form-item>
            <a-form-item v-if="view('externalNo') && (mode === 'external' || draft.externalNo)" label="外来凭证号" :required="mode === 'external'"
              ><a-input v-model:value="draft.externalNo" :disabled="mode !== 'external' || !write('externalNo')" :maxlength="80"
            /></a-form-item>
            <a-form-item v-if="draft.amount" label="本币合计">{{ displayDecimal(draft.amount) }}</a-form-item>
          </template>
          <a-form-item v-if="view('remark')" label="摘要"
            ><a-input v-model:value="draft.remark" :disabled="!write('remark')" :maxlength="300"
          /></a-form-item>
        </div>
        <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" />
      </a-form>
    </RecordSection>
    <a-alert
      v-if="!opening && mode === 'generate'"
      type="info"
      show-icon
      message="同一业务日可合并最多 100 张原单。按原单逐笔取本币金额，负数反向，合计不超过 200 条分录。"
    />
    <a-alert v-if="!opening && draft.failure" type="warning" :message="draft.failure" />
    <RecordSection v-if="!opening && kind === 'voucher' && mode !== 'generate' && view('lines')" title="凭证分录">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canAppend" :disabled="busy" @click="append()">新增分录</a-button>
          <RowSettings group="lines" :disabled="busy || dirty" />
        </div>
      </div>
      <RecordTable
        :table-id="TABLE_ID_CONST.BUSINESS.ACCOUNTING_LINES"
        :row-key="rowKey"
        :columns="columns"
        :data-source="draft.lines ?? []"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
      >
        <template #bodyCell="{ column, record, text }">
          <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
          <template v-else-if="column.dataIndex === 'subjectId'">
            <a-tree-select
              v-if="lineWrite('subjectId')"
              v-model:value="record.subjectId"
              :disabled="busy"
              :tree-data="tree"
              v-bind="treeScrollProps(tree, 'simple')"
              tree-data-simple-mode
              tree-node-filter-prop="title"
              show-search
              placeholder="选择科目"
              style="width: 100%"
            />
            <template v-else>{{ record.subjectName || '—' }}</template>
          </template>
          <template v-else-if="['debit', 'credit'].includes(column.dataIndex)">
            <DecimalNumber
              v-if="lineWrite(column.dataIndex)"
              v-model:value="record[column.dataIndex]"
              :disabled="busy"
              :min="0"
              :precision="2"
              style="width: 100%"
            />
            <template v-else>{{ displayDecimal(text) }}</template>
          </template>
          <a-input v-else-if="column.dataIndex === 'memo' && lineWrite('memo')" v-model:value="record.memo" :disabled="busy" :maxlength="200" />
          <a-space v-else-if="column.dataIndex === 'operations'"
            ><a-button size="small" :disabled="busy" @click="append(record)">复制</a-button
            ><a-button v-if="lineWrite('memo')" size="small" danger :disabled="busy" @click="remove(record)">移除</a-button></a-space
          >
        </template>
      </RecordTable>
    </RecordSection>
    <template #footer
      ><a-space
        ><a-button :disabled="busy" @click="requestClose">取消</a-button
        ><a-button v-if="editable && !opening" type="primary" :disabled="!!original && !dirty" :loading="busy" @click="save">{{
          mode === 'generate' ? '生成草稿' : '保存'
        }}</a-button></a-space
      ></template
    >
  </RecordPanel>
  <RecordPanel
    :open="!!picker"
    :title="picker === 'source' ? '选择原单' : picker === 'book' ? '选择账套' : '选择制证模板'"
    :busy="searching"
    :dirty="false"
    @close="picker = undefined"
  >
    <a-form v-if="showPickerNumber" class="query-form" :model="selection" @finish="loadOrigins(1)">
      <a-space
        ><a-input v-model:value="selection.keyword" placeholder="输入编号" allow-clear /><a-button
          html-type="submit"
          type="primary"
          :loading="searching"
          >查询</a-button
        ></a-space
      >
    </a-form>
    <div v-if="picker === 'source' && pending.length" class="source-list">
      <a-tag v-for="row in pending" :key="row.id" closable @close.prevent="toggleSource(row)">{{ row.number }}</a-tag>
    </div>
    <RecordTable
      :table-id="pickerTable"
      row-key="id"
      :columns="choices"
      :data-source="origins"
      :pagination="false"
      :loading="searching"
      size="small"
      bordered
    >
      <template #bodyCell="{ column, record }"
        ><a-button v-if="column.dataIndex === 'choose'" size="small" type="link" :disabled="searching" @click="choose(record)">{{
          picker !== 'source' ? '选用' : isPicked(record) ? '移除' : '选入'
        }}</a-button></template
      >
    </RecordTable>
    <div class="query-table-page">
      <a-pagination :current="selection.pageNum" :total="selection.total" :page-size="PAGE_SIZE" :show-size-changer="false" @change="loadOrigins" />
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="picker = undefined">取消</a-button>
        <a-button v-if="picker === 'source'" type="primary" :disabled="searching || !pending.length" @click="confirmSources">
          确定选入 {{ pending.length }} 张
        </a-button>
        <span v-if="picker === 'source' && pending.length">业务日期 {{ pending[0].date }}</span>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, ref, reactive, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { accountingApi as api } from '/@/api/business/finance/accounting/accounting-api';
  import {
    pages,
    labels,
    states,
    sourceNames,
    bookLockReason,
    linePatch,
    sourceIssue,
    sourcePayload,
    type Entry,
    type Kind,
    type Line,
    type Save,
    type Origin,
    type Subject,
  } from '/@/api/business/finance/accounting/accounting-model';
  import { financeApi, type Kind as FinanceKind } from '/@/api/business/finance/finance-api';
  import { costShareApi } from '/@/api/business/cost/share/share-api';
  import type { Id } from '/@/types/id';
  const { kind } = defineProps<{ kind: Kind; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore(),
    meta = pages[kind],
    extra = useInlineFields(meta.resource),
    dynamic = useRowColumns(extra.design);
  const subjectKeys = ['debitId', 'creditId'] as const;
  const panel = ref<InstanceType<typeof RecordPanel>>(),
    busy = ref(false),
    opening = ref(false),
    visible = ref(false),
    collapsed = ref(false);
  const mode = ref<Save>('add'),
    draft = ref<Partial<Entry>>({}),
    original = ref<Entry>(),
    subjects = ref<Subject[]>([]);
  const tree = computed(() =>
    subjects.value.map((row) => ({ id: row.id, pId: row.parentId ?? null, value: row.id, title: row.number + ' · ' + row.name }))
  );
  const generated = computed(() => mode.value === 'generate' || !!original.value?.templateId);
  const can = (op: string) => user.hasPermission('finance:' + kind + ':' + op);
  const view = (key: string) => user.canViewField(meta.resource, key);
  const editable = computed(
    () => can('query') && can(mode.value) && (original.value ? original.value.status === (kind === 'voucher' ? 'DRAFT' : 'DISABLED') : can('add'))
  );
  const write = (key: string) => editable.value && view(key) && user.canEditField(meta.resource + (original.value ? '' : 'Create'), key);
  const canQueryBooks = computed(
    () => user.hasPermission('finance:book:query') && user.canViewField('financeBook', 'name') && user.canViewField('financeBook', 'status')
  );
  const bookIssue = computed(() => bookLockReason(mode.value, original.value));
  const canPickBook = computed(() => kind !== 'book' && write('bookId') && !bookIssue.value && canQueryBooks.value);
  const bookHint = computed(() => {
    if (!write('bookId')) return undefined;
    if (bookIssue.value) return bookIssue.value;
    if (!canQueryBooks.value) return '选择账套需有账套查询权及名称、状态查看权。';
    return view('externalNo') && original.value?.externalNo ? '原账套保留外来号至凭证作废，期间可换回。' : undefined;
  });
  const lineWrite = (key: string) => write('lines') && write(key) && (!generated.value || key === 'memo');
  const canAppend = computed(() => ['subjectId', 'debit', 'credit'].every(lineWrite));
  const initial = ref('');
  const dirty = computed(() => visible.value && !opening.value && (extra.dirty.value || draftValue(draft.value) !== initial.value));
  provideRowSheet(
    () => draft.value,
    () => write('lines') && !busy.value,
    () => original.value
  );
  const columns = computed(() => [
    ...['subjectId', 'debit', 'credit', 'memo']
      .filter(view)
      .map((key) => ({ dataIndex: key, title: labels[key], width: key === 'subjectId' ? 184 : 132, headerQuery: 'resize' as const })),
    ...dynamic.columns('lines'),
    ...(canAppend.value ? [{ dataIndex: 'operations', title: '操作', width: 128 }] : []),
  ]);
  const picker = ref<'book' | 'template' | 'source'>(),
    searching = ref(false),
    selection = reactive({ pageNum: 1, keyword: '', total: 0 }),
    origins = ref<Origin[]>([]),
    pending = ref<Origin[]>([]),
    selected = ref<Origin[]>([]);
  const pickerTable = computed(() =>
    picker.value === 'book'
      ? TABLE_ID_CONST.BUSINESS.ACCOUNTING_BOOK_PICKER
      : picker.value === 'template'
      ? TABLE_ID_CONST.BUSINESS.ACCOUNTING_TEMPLATE_PICKER
      : TABLE_ID_CONST.BUSINESS.ACCOUNTING_SOURCE_PICKER
  );
  const showPickerNumber = computed(() => picker.value !== 'book' || user.canViewField('financeBook', 'number'));
  const choices = computed(() =>
    [
      ...(showPickerNumber.value ? [['number', '编号']] : []),
      ...(picker.value === 'source'
        ? [
            ['date', '日期'],
            ['amount', '本币金额'],
          ]
        : [['name', '名称']]),
      ['choose', '操作'],
    ].map(([dataIndex, title]) => ({ dataIndex, title }))
  );
  let session = captureSession(),
    epoch = 0,
    sequence = 0;
  function rowKey(row: Line) {
    return row.id ?? row.key!;
  }
  function append(copy?: Line) {
    const row: Line = { key: 'draft-' + ++sequence };
    if (copy) {
      row.subjectId = copy.subjectId;
      row.debit = copy.debit;
      row.credit = copy.credit;
      if (lineWrite('memo')) row.memo = copy.memo;
      dynamic.copy('lines', copy, row);
    }
    (draft.value.lines ??= []).push(row);
  }
  function remove(row: Line) {
    draft.value.lines = draft.value.lines?.filter((item) => rowKey(item) !== rowKey(row));
  }
  function pick(type: typeof picker.value) {
    if (searching.value || busy.value || !isCurrentSession(session) || (type === 'book' && !canPickBook.value)) return;
    pending.value = type === 'source' ? [...selected.value] : [];
    picker.value = type;
    selection.keyword = '';
    origins.value = [];
    void loadOrigins(1);
  }
  async function loadOrigins(n: number) {
    const token = epoch,
      type = picker.value;
    if (!type || searching.value || !isCurrentSession(session) || (type === 'book' && !canPickBook.value)) return;
    searching.value = true;
    const params = { pageNum: n, pageSize: PAGE_SIZE, keyword: showPickerNumber.value ? selection.keyword : undefined };
    try {
      const source = draft.value.sourceType;
      if (type === 'source' && (!source || !sourceNames[source])) return;
      const { data } =
        type !== 'source'
          ? await api.page(type, { ...params, status: 'ENABLED' })
          : source === 'costshare'
          ? await costShareApi.page({ pageNum: n, pageSize: PAGE_SIZE, number: selection.keyword, status: 'POSTED' })
          : await financeApi(source as FinanceKind).page({ ...params, status: 'POSTED' });
      if (token !== epoch || !isCurrentSession(session) || picker.value !== type || (type === 'book' && !canPickBook.value)) return;
      selection.pageNum = n;
      selection.total = Number(data.total);
      origins.value = (data.list ?? []).flatMap((r) =>
        r.id && r.version != null && (type === 'book' ? 'name' in r && r.name : r.number)
          ? [
              {
                id: r.id,
                version: r.version,
                number: r.number,
                name: 'name' in r ? r.name : undefined,
                date: 'date' in r ? r.date ?? undefined : undefined,
                amount: 'baseAmount' in r ? r.baseAmount : 'amount' in r ? r.amount : undefined,
                sourceType: 'sourceType' in r ? r.sourceType : undefined,
              },
            ]
          : []
      );
    } catch (e) {
      if (token !== epoch || !isCurrentSession(session) || picker.value !== type) return;
      origins.value = [];
      errorReporter.captureError(e);
    } finally {
      if (token === epoch) searching.value = false;
    }
  }
  function isPicked(row: Origin) {
    return pending.value.some((item) => item.id === row.id);
  }
  function toggleSource(row: Origin) {
    const index = pending.value.findIndex((item) => item.id === row.id);
    if (index >= 0) {
      pending.value.splice(index, 1);
      return;
    }
    const issue = sourceIssue(pending.value, row);
    if (issue) return message.warning(issue);
    pending.value.push(row);
  }
  function confirmSources() {
    if (picker.value !== 'source' || searching.value || !pending.value.length || !isCurrentSession(session)) return;
    selected.value = [...pending.value];
    draft.value.sourceNumbers = selected.value.map((item) => item.number!);
    picker.value = undefined;
  }
  function choose(row: Origin) {
    if (!isCurrentSession(session) || busy.value || searching.value || !origins.value.includes(row)) return;
    if (picker.value === 'book' && canPickBook.value) Object.assign(draft.value, { bookId: row.id, bookName: row.name });
    if (picker.value === 'template') {
      if (!row.sourceType || !sourceNames[row.sourceType]) {
        message.warning('请核对模板来源类型及其查看权限');
        return;
      }
      selected.value = [];
      Object.assign(draft.value, {
        sourceNumbers: undefined,
        templateId: row.id,
        templateName: row.name,
        templateVersion: row.version,
        sourceType: row.sourceType,
        sourceId: undefined,
        sourceNumber: undefined,
        sourceVersion: undefined,
      });
    }
    if (picker.value === 'source') return toggleSource(row);
    picker.value = undefined;
  }
  function close() {
    epoch++;
    visible.value = false;
    opening.value = false;
    busy.value = false;
    searching.value = false;
    picker.value = undefined;
    draft.value = {};
    initial.value = '';
    original.value = undefined;
    subjects.value = [];
    pending.value = [];
    selected.value = [];
    origins.value = [];
  }
  async function requestClose() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(op: Save, id?: Id) {
    if (busy.value || visible.value || !can('query')) return;
    const token = ++epoch;
    session = captureSession();
    mode.value = op;
    busy.value = true;
    opening.value = true;
    visible.value = true;
    try {
      const row = id ? (await api.detail(kind, id)).data : undefined;
      if (token !== epoch || !isCurrentSession(session) || !can('query')) return;
      if (id && (row?.id !== id || row.version == null)) {
        message.warning('详情已变化，请刷新列表后重新打开');
        return;
      }
      selected.value = [];
      pending.value = [];
      original.value = row;
      draft.value = row ? JSON.parse(JSON.stringify(row)) : {};
      if (!row) {
        const required =
          kind === 'book'
            ? ['name']
            : kind === 'template'
            ? ['name', 'bookId', 'sourceType', 'debitId', 'creditId']
            : [
                'bookId',
                'date',
                'lines',
                'subjectId',
                'debit',
                'credit',
                ...(op === 'generate' ? ['templateId', 'sourceId'] : op === 'external' ? ['externalNo'] : []),
              ];
        const missing = required.filter((key) => !write(key));
        if (missing.length) {
          message.warning('缺少新增权限 ' + missing.map((key) => labels[key]).join('、'));
          return;
        }
        if (kind !== 'book' && op !== 'generate' && !canQueryBooks.value) {
          message.warning('选择账套需有账套查询权及名称、状态查看权。');
          return;
        }
      }
      const needSubjects =
        (kind === 'template' && (subjectKeys.some(write) || write('adjustmentId'))) ||
        (kind === 'voucher' && mode.value !== 'generate' && lineWrite('subjectId'));
      const [options] = await Promise.all([
        needSubjects ? api.subjects() : undefined,
        extra.load(row?.id, row?.version, false, row, editable.value),
      ]);
      if (token !== epoch || !isCurrentSession(session) || !can('query')) return;
      if (!extra.ready.value) {
        message.warning(extra.problem.value || '请刷新列表后重新打开');
        return;
      }
      subjects.value = options?.data ?? [];
      if (kind === 'voucher' && !row && op !== 'generate') {
        append();
        append();
      }
      initial.value = draftValue(draft.value);
      collapsed.value = false;
      opening.value = false;
    } catch (e) {
      if (token === epoch && isCurrentSession(session)) errorReporter.captureError(e);
    } finally {
      if (token === epoch) {
        busy.value = false;
        if (opening.value) close();
      }
    }
  }
  async function save() {
    if (!editable.value || busy.value || !isCurrentSession(session) || !visible.value || (!dirty.value && original.value)) return;
    const token = epoch;
    busy.value = true;
    try {
      if (!extra.validate()) return;
      const row = draft.value,
        old = original.value;
      const body: Partial<Entry> = old ? { id: old.id, version: old.version } : {};
      for (const key of ['name', 'bookId', 'date', 'externalNo', 'remark', 'debitId', 'creditId', 'sourceType'] as const) {
        if (key === 'bookId' && !canPickBook.value) continue;
        if (key === 'externalNo' && mode.value !== 'external') continue;
        if (key === 'date' && generated.value) continue;
        if (key === 'sourceType' && kind !== 'template') continue;
        if (write(key) && row[key] !== old?.[key]) body[key] = row[key];
      }
      if (kind === 'template' && write('adjustmentId') && row.adjustmentId !== old?.adjustmentId) {
        body.adjustmentId = row.adjustmentId || '0';
      }
      if (mode.value === 'generate') {
        if (!row.templateId || !selected.value.length) {
          message.warning('请先选择制证模板和原单');
          return;
        }
        Object.assign(body, {
          templateId: row.templateId,
          templateVersion: row.templateVersion,
          ...sourcePayload(selected.value),
        });
      }
      if (row.lines && write('lines') && JSON.stringify(row.lines) !== JSON.stringify(old?.lines)) {
        const issue = dynamic.missing(row, old, () => write('lines'));
        if (issue) {
          message.warning(issue.message);
          return;
        }
        body.lines = linePatch(row.lines, old?.lines ?? [], lineWrite);
        dynamic.prepare('lines', row, old, body.lines);
      }
      if (old && !extra.dirty.value && Object.keys(body).length === 2) return;
      await api.save(kind, mode.value, extra.attach(body));
      if (token !== epoch || !isCurrentSession(session)) return;
      message.success('已保存');
      close();
      emit('reloadList');
    } catch (e) {
      if (token === epoch && isCurrentSession(session)) errorReporter.captureError(e);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion], close);
  defineExpose({ showModal, requestClose, busy, visible });
</script>
<style scoped>
  .opening {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    min-height: 140px;
    color: var(--di-secondary);
  }
  .source-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 128px;
    overflow-y: auto;
    margin: 8px 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    gap: 0 16px;
  }
  .grid :deep(.ant-picker) {
    width: 100%;
  }
</style>
