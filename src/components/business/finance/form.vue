<template>
  <RecordPanel
    ref="panel"
    class="finance-panel"
    :open="visible"
    :title="title"
    :navigation="original ? navigation : undefined"
    :busy="busy"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <div class="finance-sheet">
      <RecordSection class="sheet-card" title="单据信息">
        <template #meta>
          <a-tag v-if="status" :color="colors[status]">{{ states[status] }}</a-tag>
          <span v-if="collapsed" class="summary">{{ summary }}</span>
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
            {{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div v-show="!collapsed">
          <a-form :model="draft" class="header-grid" layout="vertical">
            <a-form-item
              v-for="key in mainFields"
              :key="key"
              :name="key"
              :label="titles[key]"
              :data-design-field="key"
              :required="write(key) && required(key)"
            >
              <a-input v-if="!write(key) || (key === 'partnerType' && !meta.payable)" disabled :value="shownValue(key)" :aria-label="titles[key]" />
              <a-date-picker v-else-if="key === 'date'" v-model:value="draft.date" :disabled="busy" value-format="YYYY-MM-DD" aria-label="开单日期" />
              <a-select
                v-else-if="key === 'partnerType'"
                :value="draft.partnerType"
                :disabled="busy || !write('partnerId')"
                aria-label="往来类型"
                placeholder="选择往来类型"
                @change="changeType"
              >
                <a-select-option v-for="type in partners()" :key="type" :value="type">{{ partnerNames[type] }}</a-select-option>
              </a-select>
              <a-input v-else-if="key === 'partnerId' && !draft.partnerType" disabled placeholder="请先选择往来类型" />
              <CommonSelect
                v-else-if="key === 'partnerId'"
                :key="draft.partnerType"
                v-model:value="draft.partnerId"
                type="finance"
                remote-search
                :params="partnerParams"
                :disabled="busy"
                aria-label="往来对象"
                placeholder="搜索往来对象"
                :historical-labels="labels(original?.partnerType === draft.partnerType ? original?.partnerId : undefined, original?.partnerName)"
              />
              <CommonSelect
                v-else-if="key === 'currencyId'"
                v-model:value="draft.currencyId"
                type="finance"
                remote-search
                :params="currencyParams"
                :disabled="busy"
                aria-label="币种"
                placeholder="搜索币种"
                :historical-labels="labels(original?.currencyId, original?.currencyName)"
              />
              <DecimalNumber
                v-else-if="key === 'exchangeRate'"
                v-model:value="draft.exchangeRate"
                :controls="false"
                :disabled="busy"
                aria-label="汇率"
                placeholder="最多 6 位小数"
              />
              <CommonSelect
                v-else-if="key === 'accountId'"
                v-model:value="draft.accountId"
                type="finance"
                remote-search
                :params="accountParams"
                :disabled="busy"
                aria-label="收款账户"
                placeholder="搜索收款账户"
                :historical-labels="labels(original?.accountId, original?.accountName)"
              />
              <a-input
                v-else-if="key === 'receiptNo'"
                v-model:value="draft.receiptNo"
                :maxlength="80"
                :disabled="busy"
                aria-label="收款参考号"
                allow-clear
              />
              <span v-if="editable && !write(key)" class="blocked">无修改权限</span>
              <span v-else-if="key === 'partnerType' && meta.payable && editable && !write('partnerId')" class="blocked"
                >更换类型需要往来对象修改权限</span
              >
            </a-form-item>
          </a-form>
          <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card work">
        <a-tabs v-model:activeKey="tab" size="small">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.title" />
        </a-tabs>
        <div v-show="tab === 'lines'" v-if="view('lines')">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button
                v-if="mayAppend"
                type="primary"
                :disabled="busy"
                data-design-button="添加明细"
                data-design-trigger="saved"
                @click="append(false)"
                ><PlusOutlined />添加明细</a-button
              >
              <a-button
                v-if="mayAppend"
                :disabled="busy || !selected.length"
                data-design-button="复制明细"
                data-design-trigger="saved"
                @click="append(true)"
                >复制明细</a-button
              >
              <a-button
                v-if="write('lines')"
                :disabled="busy || !selected.length"
                danger
                data-design-button="移除明细"
                data-design-trigger="saved"
                @click="remove"
                >移除所选</a-button
              >
              <RowSettings group="lines" :disabled="busy || dirty" />
            </div>
            <div class="table-setting-block">
              <span>已选 {{ selected.length }} 行</span>
            </div>
          </div>
          <p v-if="editable" class="hint">{{ mayAppend ? meta.hint : '缺少新增明细所需的字段权限' }}</p>
          <RecordTable
            :row-key="rowKey"
            :columns="columns"
            :data-source="pageRows"
            :pagination="false"
            :row-selection="write('lines') ? { selectedRowKeys: checked, preserveSelectedRowKeys: true, onChange: select } : undefined"
            :scroll="{ x: 'max-content', y: collapsed ? 'max(260px,calc(100dvh - 350px))' : 'max(240px,calc(100dvh - 500px))' }"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ record, column, index }">
              <span v-if="column.dataIndex === 'idx'">{{ offset + index + 1 }}</span>
              <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
              <template v-else-if="view(column.dataIndex)">
                <template v-if="!write(column.dataIndex)">
                  <span class="readonly">{{
                    column.dataIndex === 'amount' ? displayDecimal(record.amount) : record[labelKey(column.dataIndex)] || '—'
                  }}</span>
                  <span v-if="editable" class="blocked">{{
                    column.dataIndex === 'subjectId' && !view('amount') ? '更换科目需要金额查看权限' : '无修改权限'
                  }}</span>
                </template>
                <CommonSelect
                  v-else-if="column.dataIndex === 'subjectId'"
                  v-model:value="record.subjectId"
                  type="finance"
                  :disabled="busy"
                  remote-search
                  aria-label="凭证科目"
                  placeholder="搜索凭证科目"
                  :params="subjectParams"
                  :historical-labels="labels(prior.get(record.id)?.subjectId, prior.get(record.id)?.subjectName)"
                />
                <DecimalNumber
                  v-else-if="column.dataIndex === 'amount'"
                  v-model:value="record.amount"
                  :controls="false"
                  :disabled="busy"
                  aria-label="金额"
                  :placeholder="meta.signed ? '负数调减' : '正数'"
                />
                <a-textarea
                  v-else-if="column.dataIndex === 'reason'"
                  v-model:value="record.reason"
                  :maxlength="500"
                  :disabled="busy"
                  aria-label="原因"
                  :auto-size="{ minRows: 1, maxRows: 4 }"
                />
              </template>
            </template>
            <template #emptyText>{{ mayAppend ? '点击「添加明细」录入单据' : '暂无明细' }}</template>
          </RecordTable>
          <div v-if="hasPages" class="query-table-page">
            <span class="record-count">已选 {{ selected.length }} 行</span>
            <a-pagination
              :current="page"
              :page-size="size"
              :total="lines.length"
              :disabled="busy"
              show-less-items
              show-size-changer
              show-quick-jumper
              :page-size-options="PAGE_SIZE_OPTIONS"
              :show-total="showTableTotal"
              @change="switchPage"
            />
          </div>
        </div>
        <a-form v-if="tab === 'remark' && shown('remark')" :model="draft" layout="vertical">
          <a-form-item label="备注" name="remark" data-design-field="remark" :required="write('remark') && required('remark')">
            <a-textarea v-model:value="draft.remark" :rows="4" :maxlength="500" :disabled="busy || !write('remark')" aria-label="备注" />
            <span v-if="editable && !write('remark')" class="blocked">无修改权限</span>
          </a-form-item>
        </a-form>
      </section>
      <ArchiveSummary :fields="audit" />
    </div>
    <template #footer="{ close }">
      <div class="finance-actions">
        <a-space wrap>
          <a-button :disabled="busy" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
          <a-button v-if="editable" type="primary" data-design-button="保存" :loading="busy" :disabled="!!original && !dirty" @click="save"
            >保存草稿</a-button
          >
          <a-button
            v-for="op in available"
            :key="op"
            :danger="op === 'void' || op === 'reverse'"
            :data-design-button="actions[op]"
            :data-design-key="actions[op]"
            :disabled="busy || dirty"
            :title="dirty ? '请先保存草稿' : undefined"
            @click="transition(op)"
            >{{ actions[op] }}</a-button
          >
        </a-space>
        <a-space wrap class="summary">
          <span>仅记内部往来，不发起收付款</span>
          <span v-if="balance != null" title="同对象、同币种、同往来方向的可见已过账余额"
            >往来余额 <strong>{{ displayDecimal(balance) }}</strong></span
          >
          <span v-if="view('totalAmount')"
            >原币合计 <strong>{{ displayDecimal(totals.totalAmount) }}</strong></span
          >
          <span v-if="view('baseAmount')"
            >本币合计 <strong>{{ displayDecimal(totals.baseAmount) }}</strong></span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed, watch, onBeforeUnmount } from 'vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import dayjs from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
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
  import { financeApi, type Kind, type Action, type FinanceDocument, type Line } from '/@/api/business/finance/finance-api';
  import {
    states,
    colors,
    partnerNames,
    useFinanceAccess,
    lineKeys,
    auditKeys,
    auditTime,
    titles,
    actions,
    operations,
    amounts,
    numberIssue,
    valuesChanged,
    labelKey,
    numeric,
  } from '/@/api/business/finance/finance-model';

  const props = defineProps<{ kind: Kind; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const kind = props.kind;
  const user = useUserStore();
  const api = financeApi(kind);
  const { can, meta, view, write: canWrite, allowed, sourcesVisible, missing, partners } = useFinanceAccess(kind);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(meta.resource);
  const rows = useRowColumns(extra.design);
  const busy = ref(false),
    visible = ref(false),
    collapsed = ref(false),
    tab = ref('lines');
  const draft = ref<FinanceDocument>({}),
    original = ref<FinanceDocument>();
  const lines = computed(() => draft.value.lines ?? []);
  const prior = computed(() => new Map(original.value?.lines?.map((row) => [row.id, row])));
  const checked = ref<Id[]>([]);
  const initial = ref('');
  let epoch = 0,
    sequence = 0;
  let session = captureSession();
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const trackKeys = new WeakMap<Line, string>();
  function rowKey(row: Line) {
    if (row.id) return row.id;
    if (!trackKeys.has(row)) trackKeys.set(row, 'new-' + ++sequence);
    return trackKeys.get(row)!;
  }
  function select(keys: Id[]) {
    if (!busy.value && write('lines')) checked.value = keys;
  }
  const selected = computed(() => lines.value.filter((row) => checked.value.includes(rowKey(row))));
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && (extra.dirty.value || initial.value !== draftValue(draft.value)));
  const title = computed(
    () => meta.title + (original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : ' · 新建')
  );
  const status = computed(() => (view('status') ? original.value?.status : undefined));
  const available = computed(() => operations.filter((op) => allowed(original.value, op)));
  const editable = computed(
    () => can('query') && (original.value ? status.value === 'DRAFT' && can('update') && sourcesVisible(original.value.partnerType) : can('add'))
  );
  const write = (key: string) =>
    editable.value && canWrite(key, !original.value, draft.value.partnerType) && (key !== 'partnerId' || view('partnerType'));
  const required = (key: string) => meta.required.includes(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key, draft.value.partnerType) && (required(key) || extra.design.shown(key));
  const mainFields = computed(() => meta.headers.filter((key) => key !== 'remark' && shown(key)));
  const tabs = computed(() => [
    ...(view('lines') ? [{ key: 'lines', title: '单据明细（' + lines.value.length + '）' }] : []),
    ...(shown('remark') ? [{ key: 'remark', title: '备注' }] : []),
  ]);
  watch(tabs, (items) => {
    if (!items.some((i) => i.key === tab.value)) tab.value = items[0]?.key ?? '';
  });
  const audit = computed(() =>
    original.value ? auditKeys.filter((k) => view(k)).map((k) => ({ key: k, title: titles[k], text: auditTime(original.value?.[k]) })) : []
  );
  const summary = computed(() =>
    [
      view('date') && draft.value.date,
      view('partnerType') && partnerNames[draft.value.partnerType ?? ''],
      view('partnerId', draft.value.partnerType) &&
        original.value?.partnerType === draft.value.partnerType &&
        original.value?.partnerId === draft.value.partnerId &&
        original.value?.partnerName,
    ]
      .filter(Boolean)
      .join(' · ')
  );
  const totals = computed(() =>
    !editable.value || !view('amount') ? draft.value : amounts(lines.value, view('exchangeRate') ? draft.value.exchangeRate : undefined)
  );
  const balance = computed(() =>
    view('balance', draft.value.partnerType) &&
    original.value &&
    draft.value.partnerType === original.value.partnerType &&
    draft.value.partnerId === original.value.partnerId &&
    draft.value.currencyId === original.value.currencyId
      ? original.value.balance
      : undefined
  );
  const partnerParams = computed(() => ({ financeKind: kind, financeField: 'partnerId' as const, partnerType: draft.value.partnerType }));
  const currencyParams = { financeKind: kind, financeField: 'currencyId' as const };
  const accountParams = { financeKind: kind, financeField: 'accountId' as const };
  const subjectParams = { financeKind: kind, financeField: 'subjectId' as const };
  const labels = (id?: Id, label?: string) => (id && label ? { [id]: label } : {});
  function changeType(type: string) {
    if (busy.value || !write('partnerType') || !write('partnerId') || !meta.payable || !partners().includes(type) || draft.value.partnerType === type)
      return;
    draft.value.partnerType = type;
    draft.value.partnerId = undefined;
    draft.value.partnerName = undefined;
  }
  function shownValue(key: string) {
    if (key === 'partnerType') return partnerNames[draft.value.partnerType ?? ''] ?? '—';
    const value = Reflect.get(draft.value, labelKey(key));
    return numeric.has(key) ? displayDecimal(value) : value || '—';
  }
  const mayAppend = computed(() => write('lines') && lineKeys.filter(required).every(write));
  const widths: Record<string, number> = { subjectId: 218, amount: 168, reason: 228 };
  const columns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
    ...lineKeys
      .filter(shown)
      .map((key) => ({ dataIndex: key, title: titles[key] + (write(key) && required(key) ? ' *' : ''), width: widths[key], headerQuery: 'resize' })),
    ...rows.columns('lines'),
  ]);
  provideRowSheet(
    () => draft.value,
    () => write('lines') && !busy.value,
    () => original.value
  );
  // 仅渲染当前页的控件，勾选、校验、提交始终以整单为准。
  const page = ref(1),
    size = ref(PAGE_SIZE);
  const hasPages = computed(() => lines.value.length > Math.min(size.value, PAGE_SIZE));
  const offset = computed(() => (page.value - 1) * size.value);
  const pageRows = computed(() => lines.value.slice(offset.value, offset.value + size.value));
  function switchPage(at: number, limit: number) {
    page.value = limit === size.value ? at : 1;
    size.value = limit;
  }
  function reveal(index: number) {
    page.value = Math.floor(Math.max(0, index) / size.value) + 1;
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(size.value))) switchPage(1, PAGE_SIZE);
    }
  );
  watch(
    () => lines.value.length,
    (n) => {
      if (n <= offset.value) reveal(n - 1);
    }
  );
  function ask(title: string, action: () => void | Promise<void>, danger = false) {
    if (confirm || busy.value) return;
    const token = epoch;
    confirm = Modal.confirm({
      title,
      okText: '确认',
      cancelText: '取消',
      okType: danger ? 'danger' : 'primary',
      onOk: () => {
        if (token === epoch && isCurrentSession(session) && !busy.value) return action();
      },
      afterClose: () => {
        if (token === epoch) confirm = undefined;
      },
    });
  }

  function copyLine(row: Line) {
    const result: Line = {};
    for (const key of lineKeys.filter(write)) if (row[key] != null) result[key] = row[key];
    if (result.subjectId) result.subjectName = row.subjectName;
    rows.copy('lines', row, result);
    return result;
  }
  function append(copy: boolean) {
    if (!mayAppend.value || busy.value || (copy && !selected.value.length)) return;
    const items = copy ? selected.value.map(copyLine) : [{}];
    if (lines.value.length + items.length > 500) return message.warning('每单最多 500 行明细，请分单录入');
    reveal(lines.value.length);
    (draft.value.lines ??= []).push(...items);
    checked.value = [];
    extra.design.queue(copy ? '详情·复制明细' : '详情·添加明细');
  }
  function remove() {
    if (!write('lines') || busy.value || !selected.value.length) return;
    const targets = new Set(selected.value);
    if (selected.value.some((row) => row.id) && !lineKeys.every(write)) return message.warning('移除已保存明细需要所有明细列的修改权限');
    ask(
      '确认移除选中的 ' + targets.size + ' 行明细？',
      () => {
        if (!write('lines')) return;
        draft.value.lines = lines.value.filter((row) => !targets.has(row));
        checked.value = [];
        extra.design.queue('详情·移除明细');
      },
      true
    );
  }
  function reset() {
    epoch++;
    confirm?.destroy();
    confirm = undefined;
    visible.value = false;
    busy.value = false;
    original.value = undefined;
    draft.value = {};
    checked.value = [];
    collapsed.value = false;
    tab.value = 'lines';
    page.value = 1;
  }
  async function requestClose() {
    if (busy.value || confirm) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(id?: Id, copy = false) {
    if (busy.value || !can('query') || (visible.value && !(await requestClose()))) return;
    if (visible.value || busy.value || !can('query')) return;
    const creating = !id || copy;
    if (creating) {
      if (!can('add')) return;
      const denied = missing();
      if (denied.length) {
        message.warning('新建缺少字段或来源权限：' + denied.map((key) => titles[key]).join('、'));
        return;
      }
    }
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    const valid = () => token === epoch && isCurrentSession(session) && can('query') && (!creating || (can('add') && !missing().length));
    try {
      const record = id ? (await api.detail(id)).data : undefined;
      if (!valid() || (id && (!record || record.id !== id || record.version == null))) return;
      await extra.load(record?.id, record?.version, copy);
      if (!valid()) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = creating ? undefined : record;
      if (record && !creating) draft.value = JSON.parse(JSON.stringify(record));
      else {
        draft.value = { date: dayjs().format('YYYY-MM-DD'), partnerType: meta.payable ? partners()[0] : 'CUSTOMER', lines: [] };
        if (record) {
          if (record.partnerType && partners().includes(record.partnerType)) draft.value.partnerType = record.partnerType;
          for (const key of meta.headers) {
            if (
              ['date', 'partnerType', 'receiptNo'].includes(key) ||
              !write(key) ||
              (record.partnerType !== draft.value.partnerType && key === 'partnerId')
            )
              continue;
            if (Reflect.get(record, key) != null) Reflect.set(draft.value, key, Reflect.get(record, key));
          }
          draft.value.lines = (record.lines ?? []).map(copyLine);
        }
        if (!lines.value.length) draft.value.lines = [{}];
      }
      tab.value = tabs.value[0]?.key ?? '';
      initial.value = draftValue(draft.value);
      visible.value = true;
    } catch {
      if (token === epoch) reset();
    } finally {
      if (token === epoch) busy.value = false;
    }
  }

  function warn(key: string, issue: string, index?: number) {
    if (index != null) {
      tab.value = 'lines';
      reveal(index);
    } else if (key === 'remark') tab.value = 'remark';
    else collapsed.value = false;
    message.warning((index != null ? '第 ' + (index + 1) + ' 行 ' : '') + (titles[key] ?? key) + '，' + issue);
    return undefined;
  }
  function payload() {
    const old = original.value;
    for (const key of meta.headers.filter(write)) {
      const text = Reflect.get(draft.value, key)?.trim();
      if (required(key) && (!old || meta.required.includes(key) || Reflect.get(old, key)) && !text) return warn(key, '请填写此项');
      if (key === 'exchangeRate') {
        const issue = numberIssue(text ?? '', 'exchangeRate', false);
        if (issue) return warn(key, issue);
      }
      if (key === 'receiptNo' && text?.length > 80) return warn(key, '最多 80 字');
      if (text?.length > 500) return warn(key, '最多 500 字');
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) return warn(issue.key, issue.message);
    const patch: Record<string, unknown> = valuesChanged(draft.value, old, meta.headers.filter(write));
    if (old && patch.partnerType && write('partnerId')) patch.partnerId = draft.value.partnerId;
    if (write('lines') && (!old || draftValue(lines.value) !== draftValue(old.lines))) {
      if (!lines.value.length || lines.value.length > 500) return warn('lines', '请填写 1 至 500 行明细', 0);
      const submitted: Record<string, unknown>[] = [];
      for (const [i, row] of lines.value.entries()) {
        const before = row.id ? prior.value.get(row.id) : undefined;
        for (const key of lineKeys) {
          if (!write(key)) {
            if (!before && required(key)) return warn(key, '缺少填写权限', i);
            continue;
          }
          const value = row[key]?.trim();
          if (required(key) && (!before || meta.required.includes(key) || before[key]) && !value) return warn(key, '请填写此项', i);
          if (key === 'amount') {
            const problem = numberIssue(value ?? '', 'amount', meta.signed);
            if (problem) return warn(key, problem, i);
          }
          if (value && value.length > 500) return warn(key, '最多 500 字', i);
        }
        submitted.push(valuesChanged(row, before, lineKeys.filter(write)));
      }
      const invalid = rows.missing(draft.value, old, () => write('lines'));
      if (invalid) {
        tab.value = 'lines';
        const found = /第 (\d+) 行/.exec(invalid.message);
        if (found) reveal(Number(found[1]) - 1);
        message.warning(invalid.message);
        return;
      }
      rows.prepare('lines', draft.value, old, submitted);
      if (
        !old ||
        submitted.length !== old.lines?.length ||
        submitted.some((row, i) => row.id !== old.lines?.[i].id || Object.keys(row).some((k) => k !== 'id'))
      )
        patch.lines = submitted;
    }
    if (view('amount') && totals.value.totalAmount === '0.00') return warn('lines', '原币合计不能为零', 0);
    if (view('amount') && view('exchangeRate') && /^-?0\.00$/.test(totals.value.baseAmount ?? ''))
      return warn('exchangeRate', '折算本币后金额为零，请检查汇率和明细金额');
    if (old) {
      if (!Object.keys(patch).length && !extra.dirty.value) {
        message.info('没有需要保存的修改');
        return;
      }
      patch.id = old.id;
      patch.version = old.version;
    }
    return extra.attach(patch);
  }
  function writeFailed(error: unknown) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    const code = e?.data?.code;
    if (code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403)) {
      if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
      reset();
      emit('reloadList');
    }
  }
  async function save() {
    if (!editable.value || busy.value || !visible.value || !isCurrentSession(session) || (original.value && !dirty.value)) return;
    const token = epoch;
    busy.value = true;
    try {
      if (!extra.validate()) {
        collapsed.value = false;
        return;
      }
      const body = payload();
      if (!body || !editable.value || !isCurrentSession(session)) return;
      try {
        await api.save(body, extra.design.actionConfig());
        if (token !== epoch || !isCurrentSession(session)) return;
        message.success('已保存草稿');
        reset();
        emit('reloadList');
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) writeFailed(error);
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function transition(op: Action) {
    const row = original.value;
    if (!row || !allowed(row, op) || dirty.value || busy.value) return;
    const token = epoch;
    const hint = op === 'post' || op === 'reverse' ? '此操作将变更内部往来余额，不发起收付款。' : '';
    ask(
      '确认' + actions[op] + '「' + title.value + '」？' + hint,
      async () => {
        if (!allowed(row, op) || dirty.value) return;
        busy.value = true;
        try {
          await api.transition(op, row);
          if (token !== epoch || !isCurrentSession(session)) return;
          message.success('已' + actions[op]);
          reset();
          emit('reloadList');
        } catch (error) {
          if (token === epoch && isCurrentSession(session)) writeFailed(error);
        } finally {
          if (token === epoch) busy.value = false;
        }
      },
      op === 'reverse' || op === 'void'
    );
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy, showModal, requestClose });
</script>
<style scoped lang="less">
  :global(.record-panel.finance-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.finance-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .finance-sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    align-content: start;
    color: var(--di-text);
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
  .sheet-card :deep(.record-section-heading:only-child) {
    margin-bottom: 0;
  }
  .collapse {
    margin-left: auto;
  }
  .summary,
  .hint {
    font-size: 13px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .header-grid :deep(.ant-picker),
  .finance-sheet :deep(.ant-input-number) {
    width: 100%;
    min-width: 0;
  }
  .readonly {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .hint {
    margin: 0 0 12px;
  }
  .header-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(196px, 100%), 1fr));
    gap: 12px 16px;
    .ant-form-item {
      margin: 0;
      min-width: 0;
    }
  }
  .blocked {
    display: block;
    font-size: 12px;
    color: var(--ant-color-error, #d4380d);
  }
  .work {
    container-type: inline-size;
  }
  .work :deep(.ant-tabs-nav) {
    margin: 0 0 14px;
  }
  .table-btn-block,
  .table-operate-block,
  .table-setting-block,
  .finance-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .table-btn-block,
  .finance-actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 15px;
  }
  .finance-actions {
    width: 100%;
    min-height: 36px;
    padding-block: 2px;
    .ant-space {
      min-width: 0;
    }
  }
  .summary strong,
  .table-setting-block strong {
    color: var(--di-text);
  }
  .finance-sheet :deep(.archive-summary) {
    background: var(--di-surface);
  }
  @container (max-width:540px) {
    .header-grid {
      grid-template-columns: repeat(auto-fit, minmax(min(168px, 100%), 1fr));
    }
    .table-btn-block .table-setting-block {
      margin-left: 0;
    }
  }
</style>
