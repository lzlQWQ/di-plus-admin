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
    <a-alert v-else-if="readbackIssue" type="warning" show-icon :message="readbackIssue" />
    <RecordSection v-else title="基本信息">
      <template #meta
        ><a-tag v-if="draft.status">{{ states[draft.status] }}</a-tag
        ><a-button type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开' : '收起' }}</a-button></template
      >
      <a-form v-show="!collapsed" :model="draft" layout="vertical" :disabled="busy">
        <div class="grid" :inert="busy || undefined">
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
            <ReferenceValues source="financeBook" label="账套" :id="draft.bookId" :enabled="bookVisible" />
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
                tree-node-label-prop="title"
              >
                <template #title="{ title, value }">{{ title }} <ReferenceLabel :detail="subjectInfo(value)" /></template>
              </a-tree-select>
              <span v-else>{{ key === 'debitId' ? draft.debitName : draft.creditName }}</span>
              <ReferenceValues source="supplySubject" :label="labels[key]" :id="draft[key]" :enabled="!collapsed && subjectsVisible" />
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
                tree-node-label-prop="title"
              >
                <template #title="{ title, value }">{{ title }} <ReferenceLabel :detail="subjectInfo(value)" /></template>
              </a-tree-select>
              <span v-else>{{ draft.adjustmentName || '未拆分' }}</span>
              <ReferenceValues source="supplySubject" label="调价差额科目" :id="draft.adjustmentId" :enabled="!collapsed && subjectsVisible" />
            </a-form-item>
          </template>
          <template v-if="kind === 'voucher'">
            <a-form-item v-if="generated && view('templateId')" label="制证模板" required :extra="mode === 'generate' ? templateIssue : undefined">
              <a-input :value="draft.templateName" readonly
                ><template #suffix><a-button v-if="mode === 'generate'" size="small" :disabled="!!templateIssue" @click="pick('template')">选择</a-button></template></a-input
              >
              <ReferenceValues source="financeTemplate" label="制证模板" :id="draft.templateId" :enabled="templateVisible" />
            </a-form-item>
            <a-form-item v-if="generated && view('sourceId')" :label="sourceNames[draft.sourceType ?? ''] || '来源单据'" required
              :extra="mode === 'generate' && draft.templateId ? originIssue : undefined">
              <a-space wrap>
                <a-button v-if="mode === 'generate'" :disabled="!draft.templateId || !!originIssue" @click="pick('source')">选择原单</a-button>
                <span v-if="draft.sourceNumbers?.length">已选 {{ draft.sourceNumbers.length }} 张</span>
              </a-space>
              <div class="source-list">
                <div v-for="(row, index) in documents" :key="row.id ?? index" class="source-info">
                  <a-tag>{{ row.number }}</a-tag>
                  <span v-for="column in documentFields" :key="column.dataIndex">{{ column.title }} {{ column.companyDisplay(row) }}</span>
                </div>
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
    <RecordSection v-if="!opening && !readbackIssue && kind === 'voucher' && mode !== 'generate' && view('lines')" title="凭证分录">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canAppend" :disabled="busy" @click="append()">新增分录</a-button>
          <RowSettings group="lines" :disabled="busy || dirty" />
        </div>
      </div>
      <RecordTable
        @column-visibility="lineAnchors.changed"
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
              tree-node-label-prop="title"
            >
              <template #title="{ title, value }">{{ title }} <ReferenceLabel :detail="subjectInfo(value)" /></template>
            </a-tree-select>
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
        ><a-button :disabled="busy" @click="requestClose">{{ dirty ? '取消' : '关闭' }}</a-button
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
    @close="closePicker"
  >
    <a-form class="query-form" layout="inline" :model="selection" @finish="loadOrigins(1)">
      <a-row class="query-form-row">
        <a-form-item v-if="showPickerNumber" class="query-form-item" label="编号">
          <a-input v-model:value="selection.keyword" placeholder="输入编号" aria-label="编号"
            :maxlength="draft.sourceType === 'costshare' && picker === 'source' ? 64 : 80" :disabled="searching" allow-clear />
        </a-form-item>
        <a-form-item v-else class="query-form-item">可在名称列筛选</a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button html-type="submit" type="primary" :loading="searching">查询</a-button>
            <a-button :disabled="searching" @click="resetOrigins">重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-alert v-if="pickerError" :message="pickerError" type="error" show-icon />
    <a-alert v-else-if="picker === 'template' && selected.length" type="warning" show-icon
      :message="'更换模板或改用新版本将清空已选的 ' + selected.length + ' 张原单。'" />
    <div v-if="picker === 'source' && pending.length" class="source-list">
      <div v-for="row in pending" :key="row.id" class="source-info">
        <a-tag closable @close.prevent="toggleSource(row)">{{ row.number }}</a-tag>
        <span v-for="column in pendingFields" :key="column.dataIndex">{{ column.title }} {{ column.companyDisplay(row) }}</span>
      </div>
    </div>
    <RecordTable
      @column-visibility="choiceAnchors.changed"
      :key="pickerTable"
      :table-id="pickerTable"
      row-key="id"
      :columns="choices"
      :data-source="origins"
      :scroll="{ x: 'max-content' }"
      :query="selection"
      :record-view="pickerList.table.recordView"
      :custom-row="pickerList.customRow"
      :pagination="false"
      :loading="searching"
      size="small"
      bordered
      @query-change="loadOrigins(1)"
    >
      <template #bodyCell="{ column, record }">
        <a-button v-if="column.dataIndex === 'choose'" size="small" type="link" :disabled="searching" @click="choose(record)">{{
          picker !== 'source' ? '选用' : isPicked(record) ? '移除' : '选入'
        }}</a-button>
        <template v-else-if="column.dataIndex === 'amount'">{{ record.amount == null ? '—' : displayDecimal(record.amount) }}</template>
      </template>
    </RecordTable>
    <div class="query-table-page">
      <span v-if="picker === 'source'" class="record-count">已选 {{ pending.length }} 张</span>
      <a-pagination
        :current="selection.pageNum"
        :total="selection.total"
        :page-size="selection.pageSize"
        :disabled="searching"
        show-less-items
        show-size-changer
        show-quick-jumper
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        @change="changeOriginPage"
      />
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="closePicker">取消</a-button>
        <a-button v-if="picker === 'source'" type="primary" :disabled="searching || !!pickerError || !pending.length || !!originIssue" @click="confirmSources">
          确定选入 {{ pending.length }} 张
        </a-button>
        <span v-if="picker === 'source' && pending.length">业务日期 {{ pending[0].date }}</span>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { computed, nextTick, ref, reactive, watch, onScopeDispose } from 'vue';
  import { message } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList, type RecordNavigation } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useFinanceColumns } from '/@/components/business/finance/reference-columns';
  import { voucherDocuments, voucherSource, type VoucherDocument } from './references';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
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
  import { useFinanceAccess } from '/@/api/business/finance/finance-model';
  import { costShareApi } from '/@/api/business/cost/share/share-api';
  import type { Id } from '/@/types/id';
  const { kind } = defineProps<{ kind: Kind; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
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
    readbackIssue = ref(''),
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
    () => !readbackIssue.value && can('query') && can(mode.value) && (original.value ? original.value.status === (kind === 'voucher' ? 'DRAFT' : 'DISABLED') : can('add'))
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
  const readyForReferences = () => visible.value && !opening.value && !readbackIssue.value && can('query');
  const bookVisible = computed(() => readyForReferences() && !collapsed.value && user.hasPermission('finance:book:query')
    && user.canViewField('financeBook', 'name') && (!generated.value || user.canViewField('financeTemplate', 'bookId')));
  const templateVisible = computed(() => readyForReferences() && !collapsed.value && user.hasPermission('finance:template:query')
    && ['name', 'sourceType'].every(key => user.canViewField('financeTemplate', key)));
  const subjectsVisible = computed(() => readyForReferences() && user.hasPermission('supply:subject:query')
    && ['number', 'name', 'status'].every((key) => user.canViewField('supplySubject', key)));
  const lineSubjectsVisible = () => subjectsVisible.value && kind === 'voucher' && mode.value !== 'generate' && view('lines') && view('subjectId')
    && (!generated.value || subjectKeys.every((key) => user.canViewField('financeTemplate', key)));
  const subjectInfo = useReferenceOptions({
    source: 'supplySubject', label: '科目', rows: () => tree.value,
    enabled: () => subjectsVisible.value && (kind === 'template'
      ? !collapsed.value && (subjectKeys.some(write) || write('adjustmentId'))
      : lineSubjectsVisible() && lineWrite('subjectId')),
  });
  const lineAnchors = useReferenceAnchors();
  const choiceAnchors = useReferenceAnchors();
  const lineFields = useFinanceColumns<Line>({
    source: 'supplySubject', label: '科目', slot: 'subject', view: 'detail',
    rows: () => draft.value.lines ?? [], id: (row) => row.subjectId,
    enabled: () => lineSubjectsVisible() && lineAnchors.visible('subjectId'),
  });
  const initial = ref('');
  const dirty = computed(() => visible.value && !opening.value && !readbackIssue.value && (extra.dirty.value || draftValue(draft.value) !== initial.value));
  provideRowSheet(
    () => draft.value,
    () => write('lines') && !busy.value,
    () => original.value
  );
  const columns = computed(() => [
    ...['subjectId', 'debit', 'credit', 'memo']
      .filter(view)
      .map((key) => ({ dataIndex: key, title: labels[key], width: key === 'subjectId' ? 184 : 132, headerQuery: 'resize' as const })),
    ...lineFields.value,
    ...dynamic.columns('lines'),
    ...(canAppend.value ? [{ dataIndex: 'operations', title: '操作', width: 128 }] : []),
  ]);
  type Picker = 'book' | 'template' | 'source';
  const picker = ref<Picker>(),
    searching = ref(false),
    pickerError = ref(''),
    selection = reactive<HeaderQuery & { pageNum: number; pageSize: number; keyword: string; total: number }>({
      pageNum: 1, pageSize: PAGE_SIZE, keyword: '', total: 0,
    }),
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
  const templateIssue = computed(() => {
    if (!write('templateId') || !view('sourceType') || !view('amount')) return '请核对模板选择权及来源类型、本币合计查看权。';
    if (!user.hasPermission('finance:template:query') || !['name', 'sourceType', 'status'].every(key => user.canViewField('financeTemplate', key))) {
      return '选择模板需要模板查询权及名称、来源类型和状态查看权。';
    }
    return '';
  });
  const originIssue = computed(() => {
    const source = draft.value.sourceType;
    if (templateIssue.value || !write('sourceId') || !draft.value.templateId || !source || !Object.hasOwn(sourceNames, source)) {
      return '请核对模板及来源单据权限。';
    }
    if (source === 'costshare') {
      return user.hasPermission('cost:share:query') && user.hasPermission('cost:share:voucher') &&
        ['number', 'date', 'status', 'amount', 'expense', 'adjustment', 'projects', 'byQuantity'].every(key => user.canViewField('costShare', key))
        ? '' : '请核对成本分摊的查询、制证和分摊资料查看权。';
    }
    const { view: sourceView } = useFinanceAccess(source as FinanceKind);
    return ['number', 'date', 'status', 'baseAmount'].every(key => sourceView(key))
      ? '' : '请核对原单查询权及编号、日期、状态和本币金额查看权。';
  });
  const pickerList = useRecordList(() => origins.value, {
    disabled: () => searching.value || busy.value || !picker.value,
    open: choose,
  });
  const showPickerNumber = computed(() => picker.value === 'source' || !!picker.value && user.canViewField(pages[picker.value].resource, 'number'));
  const sourceResource = computed(() => voucherSource(draft.value.sourceType));
  const documents = computed(() => voucherDocuments(draft.value, selected.value));
  const documentFields = useFinanceColumns<VoucherDocument>({
    source: () => sourceResource.value, label: '原单', slot: 'voucherOrigin', view: 'detail',
    rows: () => documents.value, id: (row) => row.id,
    enabled: () => !!sourceResource.value && templateVisible.value && view('sourceId') && view('sourceType') && generated.value
      && (mode.value === 'generate' ? !originIssue.value
        : draft.value.sourceType === 'costshare'
        ? user.hasPermission('cost:share:query') && user.canViewField('costShare', 'number')
        : useFinanceAccess(draft.value.sourceType as FinanceKind).view('number')),
  });
  const pendingFields = useFinanceColumns<Origin>({
    source: () => sourceResource.value, label: '原单', slot: 'pendingOrigin', view: 'detail',
    rows: () => pending.value, id: (row) => row.id,
    enabled: () => !!sourceResource.value && picker.value === 'source' && canPick('source') && pending.value.length > 0,
  });
  const choiceFields = useFinanceColumns<Origin>({
    source: () => picker.value === 'source' ? sourceResource.value : picker.value && pages[picker.value].resource,
    label: '候选', slot: 'voucherChoice',
    rows: () => origins.value, id: (row) => row.id,
    enabled: () => !!picker.value && !searching.value && !pickerError.value && canPick(picker.value) &&
      choiceAnchors.visible('number', 'name'),
  });
  const choices = computed(() => [
    ...(showPickerNumber.value ? [{ dataIndex: 'number', title: '编号', width: 210, configurable: picker.value !== 'source' }] : []),
    ...(picker.value === 'source' ? [
      { dataIndex: 'date', title: '日期', width: 140 },
      { dataIndex: 'amount', title: '本币金额', width: 176, align: 'right' },
    ] : [{ dataIndex: 'name', title: '名称', width: 230, configurable: false }]),
    ...choiceFields.value.map((column) => ({ ...column, headerQuery: 'resize' as const })),
    { dataIndex: 'choose', title: '操作', width: 76, fixed: 'right', headerQuery: false },
  ]);
  let session = captureSession(),
    epoch = 0,
    originEpoch = 0,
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
  function canPick(type: Picker) {
    if (!visible.value || busy.value || !isCurrentSession(session)) return false;
    if (type === 'book') return canPickBook.value;
    return mode.value === 'generate' && !(type === 'source' ? originIssue.value : templateIssue.value);
  }
  function closePicker() {
    originEpoch++;
    searching.value = false;
    picker.value = undefined;
    pending.value = [];
    origins.value = [];
    pickerError.value = '';
    pickerList.locate(undefined);
  }
  onScopeDispose(() => {
    epoch++;
    originEpoch++;
  });
  function pick(type: Picker) {
    if (picker.value || !canPick(type)) return;
    pending.value = type === 'source' ? [...selected.value] : [];
    picker.value = type;
    selection.pageSize = PAGE_SIZE;
    resetOrigins();
  }
  function resetOrigins() {
    Object.assign(selection, { keyword: '', headerFilters: undefined, headerSort: undefined, total: 0 });
    void loadOrigins(1);
  }
  function changeOriginPage(n: number, size: number) {
    const page = selection.pageSize === size ? n : 1;
    selection.pageSize = size;
    void loadOrigins(page);
  }
  async function loadOrigins(n: number): Promise<void> {
    const type = picker.value;
    if (!type || !canPick(type)) return;
    const token = ++originEpoch;
    const source = draft.value.sourceType;
    const active = () => token === originEpoch && picker.value === type && canPick(type) && (type !== 'source' || draft.value.sourceType === source);
    // 制证界面共用“本币金额”列。往来原单按 baseAmount 授权，成本分摊按 amount 授权。
    const field = (key: string) => type === 'source' && source !== 'costshare' && key === 'amount' ? 'baseAmount' : key;
    const { headerFilters, headerSort, pageSize } = selection;
    const params = {
      pageNum: n,
      pageSize,
      headerFilters: headerFilters?.map(item => ({ ...item, field: field(item.field) })),
      headerSort: headerSort && { ...headerSort, field: field(headerSort.field) },
    };
    const keyword = showPickerNumber.value ? selection.keyword.trim() : undefined;
    searching.value = true;
    pickerError.value = '';
    selection.pageNum = n;
    origins.value = [];
    pickerList.locate(undefined);
    try {
      const { data } =
        type !== 'source'
          ? await api.page(type, { ...params, keyword, status: 'ENABLED' })
          : source === 'costshare'
          ? await costShareApi.page({ ...params, number: keyword, status: 'POSTED' })
          : await financeApi(source as FinanceKind).page({ ...params, keyword, status: 'POSTED' });
      if (!active()) return;
      selection.total = Number(data.total);
      const last = Math.max(1, Math.ceil(selection.total / pageSize));
      if (n > last) return loadOrigins(last);
      origins.value = (data.list ?? []).flatMap((r) =>
        r.id && r.version != null && (type === 'source' ? r.number : 'name' in r && r.name)
          ? [
              {
                id: r.id,
                version: r.version,
                number: showPickerNumber.value ? r.number : undefined,
                name: 'name' in r ? r.name : undefined,
                date: 'date' in r ? r.date ?? undefined : undefined,
                amount: type !== 'source' ? undefined : source === 'costshare'
                  ? 'amount' in r ? r.amount : undefined
                  : 'baseAmount' in r ? r.baseAmount : undefined,
                sourceType: 'sourceType' in r ? r.sourceType : undefined,
              },
            ]
          : []
      );
    } catch (e) {
      if (!active()) return;
      origins.value = [];
      selection.total = 0;
      pickerError.value = '读取失败，请重新查询或重置筛选条件。';
      errorReporter.captureError(e);
    } finally {
      if (token === originEpoch) searching.value = false;
    }
  }
  function isPicked(row: Origin) {
    return pending.value.some((item) => item.id === row.id);
  }
  function toggleSource(row: Origin) {
    if (picker.value !== 'source' || !canPick('source')) return;
    const index = pending.value.findIndex((item) => item.id === row.id);
    if (index >= 0) {
      pending.value.splice(index, 1);
      return;
    }
    const issue = sourceIssue(pending.value, row);
    if (issue) {
      message.warning(issue);
      return;
    }
    pending.value.push(row);
  }
  function confirmSources() {
    if (picker.value !== 'source' || searching.value || pickerError.value || !pending.value.length || !canPick('source')) return;
    selected.value = [...pending.value];
    draft.value.sourceNumbers = selected.value.map((item) => item.number!);
    closePicker();
  }
  function choose(row: Origin) {
    if (!picker.value || !canPick(picker.value) || searching.value || !origins.value.includes(row)) return;
    if (picker.value === 'book') Object.assign(draft.value, { bookId: row.id, bookName: row.name });
    if (picker.value === 'template') {
      if (!row.sourceType || !Object.hasOwn(sourceNames, row.sourceType)) {
        message.warning('请核对模板来源类型及其查看权限');
        return;
      }
      // 重选同版模板无需重新挑选跨页原单。
      if (draft.value.templateId === row.id && draft.value.templateVersion === row.version && draft.value.sourceType === row.sourceType) {
        closePicker();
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
    closePicker();
  }
  function close() {
    epoch++;
    visible.value = false;
    opening.value = false;
    busy.value = false;
    closePicker();
    draft.value = {};
    initial.value = '';
    original.value = undefined;
    subjects.value = [];
    selected.value = [];
  }
  async function requestClose() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function loadFields(row: Entry | undefined, token: number) {
    const needSubjects =
      (kind === 'template' && (subjectKeys.some(write) || write('adjustmentId'))) ||
      (kind === 'voucher' && mode.value !== 'generate' && lineWrite('subjectId'));
    const [options] = await Promise.all([
      needSubjects ? api.subjects() : undefined,
      extra.load(row?.id, row?.version, false, row, editable.value),
    ]);
    if (token !== epoch || !isCurrentSession(session) || !can('query') || !extra.ready.value || extra.problem?.value) return false;
    subjects.value = options?.data ?? [];
    return true;
  }
  async function showModal(op: Save, id?: Id) {
    if (busy.value || visible.value || !can('query')) return;
    const token = ++epoch;
    session = captureSession();
    mode.value = op;
    readbackIssue.value = '';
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
      const loaded = await loadFields(row, token);
      if (token !== epoch || !isCurrentSession(session) || !can('query')) return;
      if (!loaded) {
        message.warning(extra.problem.value || '请刷新列表后重新打开');
        return;
      }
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
    let submitted = false;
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
      const restore = panel.value?.captureScroll?.();
      const input = extra.attach(body);
      submitted = true;
      const response = await api.save(kind, mode.value, input);
      const id = response?.data;
      const current = () => token === epoch && visible.value && isCurrentSession(session);
      if (!current()) return false;
      emit('reloadList', old?.id ?? id);
      // 生成和外来凭证均已落单，只能按新版本继续修改。原单、分录及字段权以回读结果为准。
      try {
        const latest = id && (!old || id === old.id) && can('query') ? (await api.detail(kind, id)).data : undefined;
        if (!current()) return false;
        if (!latest || latest.id !== id || latest.version == null || (old && latest.version <= old.version) || !can('query')) {
          throw new Error('保存后无法确认最新记录');
        }
        mode.value = 'update';
        selected.value = [];
        original.value = latest;
        draft.value = JSON.parse(JSON.stringify(latest));
        if (!(await loadFields(latest, token))) throw new Error('保存后无法确认最新字段');
        if (!current()) return false;
        initial.value = draftValue(draft.value);
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        if (current()) message.success('已保存');
      } catch (error) {
        if (current()) {
          readbackIssue.value = '已保存，但无法读取最新资料。请关闭后从列表重新打开。';
          mode.value = 'update';
          original.value = undefined;
          draft.value = {};
          subjects.value = [];
          selected.value = [];
          errorReporter.captureError(error);
        }
        return false;
      }
    } catch (e) {
      if (token === epoch && isCurrentSession(session)) {
        errorReporter.captureError(e);
        const { code } = readSaveFailure(e);
        if (submitted && (!code || code === 30004 || code === 30038)) {
          readbackIssue.value = code === 30038 ? '单据已变化，请关闭后重新打开。' : '请求结果未知，请关闭后重新核对，避免重复提交。';
          mode.value = 'update';
          emit('reloadList', original.value?.id);
        }
      }
      return false;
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
  .source-info {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 12px;
    overflow-wrap: anywhere;
    min-width: 0;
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
