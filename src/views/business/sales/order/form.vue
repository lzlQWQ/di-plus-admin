<template>
  <RecordPanel
    ref="panel"
    class="sales-panel"
    :open="visible"
    :title="title"
    :navigation="original ? navigation : undefined"
    :busy="locked"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <div class="sales-sheet">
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
              <template v-if="!write(key)">
                <span class="readonly">{{ key === 'customerId' ? draft.customerName || '—' : draft[key] || '—' }}</span>
                <span v-if="editable" class="blocked">无修改权限</span>
              </template>
              <CommonSelect
                v-else-if="key === 'customerId'"
                type="salesOrder"
                :params="customerParams"
                v-model:value="draft.customerId"
                remote-search
                :historical-labels="labels(original?.customerId, original?.customerName)"
                aria-label="客户"
                placeholder="搜索客户"
                :disabled="busy"
              />
              <a-date-picker
                v-else-if="key === 'date' || key === 'dueDate'"
                v-model:value="draft[key]"
                value-format="YYYY-MM-DD"
                :aria-label="titles[key]"
                :disabled="busy"
              />
              <a-input
                v-else-if="key === 'shop'"
                v-model:value="draft.shop"
                :maxlength="120"
                placeholder="店铺名称"
                aria-label="店铺"
                :disabled="busy"
                allow-clear
              />
            </a-form-item>
          </a-form>
          <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card work">
        <a-tabs v-model:activeKey="tab" size="small">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.title" :disabled="locked" />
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
          <p v-if="editable" class="hint">
            {{ mayAppend ? '每行选择一个款色尺码，同一 PO 可分多行录入。保存后审核，审核通过才能配货。' : '缺少新增明细所需的字段权限' }}
          </p>
          <p v-else-if="transferable" class="hint">未勾选时带入筛选结果内的可配明细。配货草稿会占用余量，销售出库承接同一额度。</p>
          <RecordTable
            :row-key="rowKey"
            :columns="columns"
            ref="detailTable"
            :data-source="lines"
            :local-page="localPage"
            @local-rows="syncRows"
            @query-change="queryChanged"
            :pagination="false"
            :row-selection="
              write('lines') || transferable ? { selectedRowKeys: checked, preserveSelectedRowKeys: true, onChange: select } : undefined
            "
            :scroll="{ x: 'max-content', y: collapsed ? 'max(260px,calc(100dvh - 350px))' : 'max(240px,calc(100dvh - 500px))' }"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ record, column, index }">
              <span v-if="column.dataIndex === 'idx'">{{ offset + index + 1 }}</span>
              <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
              <template v-else-if="view(column.dataIndex)">
                <template v-if="column.dataIndex === 'skuId'">
                  <CommonSelect
                    v-if="write('skuId')"
                    type="salesOrder"
                    :params="skuParams"
                    v-model:value="record.skuId"
                    remote-search
                    :historical-labels="labels(prior.get(record.id)?.skuId, prior.get(record.id)?.skuLabel)"
                    @option-change="(_id?: Id, label?: string) => (record.skuLabel = label)"
                    aria-label="款色尺码"
                    placeholder="搜索款号或条码"
                    :disabled="busy"
                  />
                  <span v-else class="readonly">{{ record.skuLabel || '—' }}</span>
                </template>
                <span v-else-if="column.dataIndex === 'amount'" class="decimal">{{
                  displayDecimal(editable ? subtotal(record) : record.amount)
                }}</span>
                <template v-else-if="!write(column.dataIndex)">
                  <span v-if="numeric.has(column.dataIndex)" class="decimal">{{ displayDecimal(record[column.dataIndex]) }}</span>
                  <span v-else class="readonly">{{ record[column.dataIndex] || '—' }}</span>
                  <a-button
                    v-if="canCorrect(column.dataIndex)"
                    type="link"
                    size="small"
                    :disabled="locked"
                    :data-design-button="column.dataIndex === 'quantity' ? '审核后调量' : '审核后调价'"
                    @click.stop="beginCorrection(record, column.dataIndex)"
                  >{{ column.dataIndex === 'quantity' ? '调量' : '调价' }}</a-button>
                </template>
                <DecimalNumber
                  v-else-if="column.dataIndex === 'quantity' || column.dataIndex === 'price'"
                  v-model:value="record[column.dataIndex]"
                  :controls="false"
                  :disabled="busy"
                  :aria-label="titles[column.dataIndex]"
                  :placeholder="column.dataIndex === 'price' ? '留空按 0' : '大于零'"
                />
                <a-input
                  v-else-if="column.dataIndex === 'po'"
                  v-model:value="record.po"
                  :maxlength="100"
                  :disabled="busy"
                  aria-label="PO"
                  allow-clear
                />
                <a-textarea
                  v-else-if="column.dataIndex === 'lineRemark'"
                  v-model:value="record.lineRemark"
                  :maxlength="500"
                  :disabled="busy"
                  aria-label="明细备注"
                  :auto-size="{ minRows: 1, maxRows: 4 }"
                />
                <span v-if="editable && lineKeys.some((key: string) => key === column.dataIndex) && !write(column.dataIndex)" class="blocked"
                  >无修改权限</span
                >
              </template>
            </template>
            <template #emptyText>{{ lines.length ? '没有符合筛选条件的明细' : mayAppend ? '点击「添加明细」录入单据' : '暂无明细' }}</template>
          </RecordTable>
          <div v-if="hasPages" class="query-table-page">
            <span class="record-count">已选 {{ selected.length }} 行</span>
            <a-pagination
              :current="page"
              :page-size="size"
              :total="matched.length"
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
      <div class="sales-actions">
        <a-space wrap>
          <a-button :disabled="locked" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
          <a-button v-if="editable" type="primary" data-design-button="保存" :loading="busy" :disabled="!!original && !dirty" @click="save"
            >保存草稿</a-button
          >
          <a-button
            v-for="op in available"
            :key="op"
            :danger="op === 'void'"
            :data-design-button="actions[op]"
            :data-design-key="actions[op]"
            :disabled="locked || dirty"
            :title="dirty ? '请先保存草稿' : undefined"
            @click="transition(op)"
            >{{ actions[op] }}</a-button
          >
          <a-button v-if="canTrace" :disabled="locked" data-design-button="关联生产单" @click="traceProduction">关联生产单</a-button>
          <a-button v-if="transferable" type="primary" :disabled="locked || !matched.length" data-design-button="转配货" @click="transfer(original, checked)"
            >转配货{{ checked.length ? '（' + checked.length + ' 行）' : '' }}</a-button
          >
        </a-space>
        <a-space wrap class="summary">
          <span v-if="view('totalQuantity')"
            >数量 <strong>{{ displayDecimal(totals.totalQuantity) }}</strong></span
          >
          <span v-if="view('totalAmount')"
            >金额 <strong>{{ displayDecimal(totals.totalAmount) }}</strong></span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
  <a-modal
    v-if="correction"
    open
    :title="correction.key === 'quantity' ? '审核后调量' : '审核后调价'"
    ok-text="确认调整"
    :confirm-loading="busy"
    :cancel-button-props="{ disabled: busy }"
    :closable="!busy"
    :mask-closable="false"
    @ok="saveCorrection"
    @cancel="!busy && (correction = undefined)"
  >
    <p>{{ correction.line.skuLabel }} · 原{{ titles[correction.key] }} {{ displayDecimal(correction.line[correction.key]) }}</p>
    <p v-if="correction.key === 'quantity'">已占用 {{ displayDecimal(correction.line.used) }}</p>
    <DecimalNumber v-model:value="correction.value" :controls="false" :disabled="busy" :aria-label="'新' + titles[correction.key]" />
    <p>确认后按公司设置联动关联生产单。任一环节失败，本次调整将全部撤回。</p>
  </a-modal>
  <StockForm v-if="withStock" ref="stock" kind="allocate" @saved="allocated" />
</template>
<script setup lang="ts">
  import { nextTick, ref, computed, watch, onBeforeUnmount } from 'vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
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
  import { salesApi as api } from '/@/api/business/sales/order/order-api';
  import type { Action, SalesOrder, SalesLine as Line } from '/@/api/business/sales/order/order-model';
  import {
    actions,
    operations,
    colors,
    states,
    numeric,
    titles,
    auditKeys,
    auditTime,
    useSalesAccess,
    meta,
    customerParams,
    skuParams,
    mandatory,
    lineKeys,
    lineColumns,
    valuesChanged,
    numberIssue,
    amounts,
    subtotal,
    quotaIds,
  } from './access';
  import { canAllocateSales } from '/@/components/business/stock/document-permissions';
  import StockForm from '/@/components/business/stock/form.vue';
  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const { can, view, write: canWrite, missing, allowed, hasSources } = useSalesAccess();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(meta.resource);
  const rows = useRowColumns(extra.design);
  const busy = ref(false),
    visible = ref(false),
    collapsed = ref(false),
    tab = ref('lines');
  const draft = ref<Partial<SalesOrder>>({}),
    original = ref<SalesOrder>();
  const stock = ref<InstanceType<typeof StockForm>>();
  const withStock = ref(false);
  const correction = ref<{ key: 'quantity' | 'price'; value?: string; line: Line }>();
  const locked = computed(() => busy.value || !!correction.value || !!stock.value?.busy || !!stock.value?.visible);
  const transferable = computed(() => allowed(original.value, 'transfer') && canAllocateSales());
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
    if (!busy.value && (write('lines') || transferable.value)) checked.value = keys;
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
    () => can('query') && (original.value ? status.value === 'DRAFT' && can('update') && hasSources(original.value) : can('add'))
  );
  const write = (key: string) => editable.value && canWrite(key, !original.value);
  const required = (key: string) => mandatory(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (required(key) || extra.design.shown(key));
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
      shown('customerId') && original.value?.customerId === draft.value.customerId && original.value?.customerName,
      shown('shop') && draft.value.shop,
      shown('dueDate') && draft.value.dueDate && '交货 ' + draft.value.dueDate,
    ]
      .filter(Boolean)
      .join(' · ')
  );
  const totals = computed(() => (editable.value ? amounts(lines.value) : draft.value));
  const labels = (id?: Id, label?: string) => (id && label ? { [id]: label } : {});
  const mayAppend = computed(() => write('lines') && lineKeys.filter(required).every(write));
  const widths: Record<string, number> = { skuId: 355, po: 148, quantity: 132, price: 135, amount: 152, used: 120, available: 120, lineRemark: 200 };
  const columns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
    ...lineColumns
      .filter((key) => !['used', 'available'].includes(key) || (!!status.value && status.value !== 'DRAFT'))
      .filter(shown)
      .map((key) => ({
        dataIndex: key,
        title: titles[key] + (write(key) && required(key) ? ' *' : ''),
        width: widths[key],
        ...detailHeader(numeric.has(key), (row: Line) => {
          if (key === 'skuId') return row.skuLabel;
          if (key === 'amount' && editable.value) return subtotal(row);
          return Reflect.get(row, key);
        }),
      })),
    ...rows.columns('lines'),
  ]);
  provideRowSheet(
    // 来源不可见时不向明细工作簿提供单据键，保留空表设计能力。
    () => (original.value && hasSources(original.value) ? draft.value : {}),
    () => write('lines') && !busy.value,
    () => original.value
  );
  // 仅渲染当前页的控件，勾选、校验、提交始终以整单为准。
  const { detailTable, page, size, offset, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } =
    useDetailPage(lines, checked, rowKey);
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
    if (result.skuId) result.skuLabel = row.skuLabel;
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
    detailTable.value?.reset?.();
    epoch++;
    confirm?.destroy();
    confirm = undefined;
    visible.value = false;
    busy.value = false;
    original.value = undefined;
    correction.value = undefined;
    draft.value = {};
    checked.value = [];
    collapsed.value = false;
    tab.value = 'lines';
    page.value = 1;
  }
  async function requestClose() {
    if (locked.value || confirm) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(id?: Id, copy = false) {
    if (locked.value || !can('query') || (visible.value && !(await requestClose()))) return;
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
      if (record && copy && !hasSources(record)) {
        message.warning('原订单的客户或规格不可见，无法复制');
        return;
      }
      await extra.load(record?.id, record?.version, copy);
      if (!valid()) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = creating ? undefined : record;
      if (record && !creating) draft.value = JSON.parse(JSON.stringify(record));
      else {
        draft.value = { date: dayjs().format('YYYY-MM-DD'), lines: [] };
        if (record) {
          for (const key of meta.headers.filter(write)) {
            if (key !== 'date' && record[key] != null) Reflect.set(draft.value, key, record[key]);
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
      if (required(key) && (!old || mandatory(key) || Reflect.get(old, key)) && !text) return warn(key, '请填写此项');
      if (text && text.length > (key === 'shop' ? 120 : 500)) return warn(key, key === 'shop' ? '最多 120 字' : '最多 500 字');
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) return warn(issue.key, issue.message);
    const patch: Record<string, unknown> = valuesChanged(draft.value, old, meta.headers.filter(write));
    if (draft.value.date && draft.value.dueDate && draft.value.date > draft.value.dueDate) return warn('dueDate', '交货日期不能早于开单日期');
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
          if (required(key) && (!before || mandatory(key) || before[key]) && !value) return warn(key, '请填写此项', i);
          if (key === 'quantity' || key === 'price') {
            const problem = numberIssue(value ?? '', key);
            if (problem) return warn(key, problem, i);
          }
          if (value && value.length > (key === 'po' ? 100 : 500)) return warn(key, key === 'po' ? '最多 100 字' : '最多 500 字', i);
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
    if (!editable.value || locked.value || !visible.value || !isCurrentSession(session) || (original.value && !dirty.value)) return;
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
    if (!row || !allowed(row, op) || dirty.value || locked.value) return;
    const token = epoch;
    const hint = op === 'close' ? '关闭后不能继续配货。' : '';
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
      op === 'void'
    );
  }
  const canTrace = computed(() =>
    !!original.value && hasSources(original.value) && view('number') && user.hasPermission('order:productionorder:query')
      && ['orderNo', 'status'].every((key) => user.canViewField('productionOrder', key))
  );
  async function traceProduction() {
    if (!original.value || locked.value || !canTrace.value) return;
    const token = epoch;
    busy.value = true;
    try {
      const { data } = await api.production(original.value.id);
      if (token !== epoch || !isCurrentSession(session) || !canTrace.value) return;
      const labels: Record<string, string> = { ...states, CANCELLED: '已作废', FINANCED: '已财审' };
      confirm = Modal.info({
        title: '关联生产单',
        content: data.map((item) => item.orderNo + ' · ' + (labels[item.status] || '未知状态')).join('，') || '暂无可见的关联生产单',
        afterClose: () => { confirm = undefined; },
      });
    } catch {
      if (token === epoch && isCurrentSession(session)) message.warning('关联生产单加载失败，请刷新重试');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function canCorrect(key: string) {
    if (!original.value || status.value !== 'APPROVED' || !hasSources(original.value) || !canWrite(key, false)) return false;
    return key === 'quantity' ? can('adjust') && view('used') : key === 'price' && can('reprice');
  }
  function beginCorrection(line: Line, key: 'quantity' | 'price') {
    if (line.id && !locked.value && canCorrect(key)) correction.value = { line, key, value: line[key] };
  }
  async function saveCorrection() {
    const current = correction.value;
    const order = original.value;
    if (busy.value || !order || !current?.line.id || !canCorrect(current.key) || !isCurrentSession(session)) return;
    const issue = numberIssue(current.value ?? '', current.key);
    if (issue || !current.value) return message.warning(issue || '请输入新单价');
    const token = epoch;
    busy.value = true;
    try {
      await api.adjust(order, current.line.id, current.key, current.value);
      if (token !== epoch || !isCurrentSession(session)) return;
      message.success('调整已保存');
      reset();
      emit('reloadList');
    } catch (error) {
      if (token === epoch && isCurrentSession(session)) writeFailed(error);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function transfer(row?: SalesOrder, chosen: Id[] = []) {
    if (!row || locked.value || dirty.value || !canAllocateSales() || !allowed(row, 'transfer')) return;
    const scope = row.id === original.value?.id && detailTable.value?.hasQuery ? matched.value : undefined;
    const inScope = scope && new Set(scope.map((line) => line.id));
    if (inScope && !inScope.size) return;
    const token = epoch,
      snapshot = captureSession();
    const valid = () => token === epoch && isCurrentSession(snapshot) && !dirty.value && canAllocateSales() && allowed(row, 'transfer');
    busy.value = true;
    try {
      const { data } = await api.quotas(row.id);
      if (!valid()) return;
      if (scope && scope !== matched.value) return;
      const lineIds = quotaIds(inScope ? data.filter((line) => inScope.has(line.id)) : data, chosen);
      if (!lineIds.length) {
        message.warning(chosen.length ? '所选明细已无足够可配余量，请刷新后重选' : '当前订单没有可配货的明细');
        return;
      }
      withStock.value = true;
      await nextTick();
      if (valid()) await stock.value?.open({ sales: { salesOrderId: row.id, version: row.version, lineIds } });
    } catch {
      if (valid()) message.warning('未能打开配货单，请刷新后核对订单余量和权限');
    } finally {
      if (epoch === token) busy.value = false;
    }
  }
  function allocated() {
    if (visible.value) reset();
    emit('reloadList');
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy: locked, transfer, showModal, requestClose });
</script>
<style scoped lang="less">
  :global(.record-panel.sales-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.sales-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .sales-sheet {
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
  .sales-sheet :deep(.ant-input-number) {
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
  .sales-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .table-btn-block,
  .sales-actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 15px;
  }
  .sales-actions {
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
  .sales-sheet :deep(.archive-summary) {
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
