<template>
  <RecordPanel
    ref="panel"
    class="notice-panel"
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
    <div class="notice-sheet">
      <RecordSection class="sheet-card" title="单据信息">
        <template #meta>
          <a-tag v-if="status" :color="colors[status]">{{ states[status] }}</a-tag>
          <span v-if="collapsed" class="summary">{{ summary }}</span>
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
            {{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div v-show="!collapsed">
          <p v-if="view('targetId') && original?.allotNumbers?.length">
            关联调拨单 {{ original.allotNumbers.join('、') }}，请在库存调拨单中核对过账状态。
          </p>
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
                <router-link v-if="key === 'sourceId' && sourceLink && !dirty" :to="sourceLink">{{ label(key) }}</router-link>
                <router-link
                  v-else-if="key === 'mpsId' && draft.mpsId && draft.mpsIdLabel && !dirty"
                  :to="{ path: '/business/mps/order/list', query: { usageId: draft.mpsId } }"
                  >{{ label(key) }}</router-link
                >
                <span v-else class="readonly">{{ label(key) }}</span>
                <span v-if="editable" class="blocked">无修改权限</span>
              </template>
              <a-select
                v-else-if="key === 'sourceType'"
                :value="draft.sourceType"
                aria-label="来源类型"
                :disabled="locked || sourceLocked || !write('sourceId')"
                @change="changeSource"
              >
                <a-select-option v-for="type in availableSources()" :key="type" :value="type">{{ sources[type] }}</a-select-option>
              </a-select>
              <CommonSelect
                v-else-if="key === 'warehouseId' || key === 'sourceId' || key === 'mpsId'"
                :key="key + ':' + (key === 'warehouseId' ? '' : draft.sourceType) + (key === 'mpsId' ? draft.sourceId : '')"
                type="notice"
                remote-search
                :params="options[key]"
                :value="draft[key]"
                :aria-label="titles[key]"
                :placeholder="'搜索' + titles[key]"
                :historical-labels="labels(draft[key], label(key))"
                :disabled="locked || referenceLocked(key)"
                @option-change="(id?: Id, text?: string) => setOption(key, id, text)"
              />
              <a-date-picker
                v-else-if="key === 'date' || key === 'dueDate'"
                v-model:value="draft[key]"
                value-format="YYYY-MM-DD"
                :aria-label="titles[key]"
                :disabled="busy"
              />
            </a-form-item>
          </a-form>
          <div v-if="editable && sourceLocked" class="lock-hint">
            {{ lines.length ? '来源已锁定。如需更换，请先移除通知明细。' : '当前制单只读，暂不能更换来源。' }}
          </div>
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
                :disabled="locked || !draft.sourceId"
                data-design-button="选择来源明细"
                data-design-trigger="saved"
                @click="picking = true"
                ><PlusOutlined />选择来源明细</a-button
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
            {{
              !mayAppend
                ? '请核对来源单、剩余用量的查看权及明细填写权'
                : !draft.sourceId
                ? '先选择来源单，再带入需要领用的明细。'
                : '保存草稿占用来源需求。分批领用时，请按本次用量填写，多次开单。'
            }}
          </p>
          <p v-else-if="status === 'APPROVED' && available.includes('allocate')" class="hint">
            在「配库明细」中自动分配或按批次拆分数量。配库只预占可用库存。
          </p>
          <RecordTable
            :row-key="rowKey"
            :columns="columns"
            ref="detailTable"
            :data-source="lines"
            :local-page="localPage"
            @local-rows="syncRows"
            @query-change="queryChanged"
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
                  <span v-if="numeric.has(column.dataIndex)" class="decimal">{{ displayDecimal(record[column.dataIndex]) }}</span>
                  <span v-else class="readonly">{{ record[labelKey(column.dataIndex)] || '—' }}</span>
                </template>
                <span v-else-if="column.dataIndex === 'demand'" class="readonly">{{ record.demandLabel || '—' }}</span>
                <DecimalNumber
                  v-else-if="column.dataIndex === 'quantity'"
                  v-model:value="record.quantity"
                  :controls="false"
                  :disabled="busy"
                  aria-label="通知数量"
                  placeholder="大于零"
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
            <template #emptyText>{{ lines.length ? '没有符合筛选条件的明细' : mayAppend ? '点击「选择来源明细」带入需要领用的物料' : '暂无明细' }}</template>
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
        <AllocationPanel
          v-if="showAllocation && original"
          v-show="tab === 'allocations'"
          :key="original.id"
          ref="allocation"
          :kind="kind"
          :notice="original"
          :busy="busy"
        />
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
      <div class="notice-actions">
        <a-space wrap>
          <a-button :disabled="locked" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
          <a-button v-if="editable" type="primary" data-design-button="保存" :loading="busy" :disabled="!!original && !dirty" @click="save"
            >保存草稿</a-button
          >
          <a-button
            v-for="op in available"
            :key="op"
            :danger="op === 'void' || op === 'delete'"
            :type="['allocate', 'transfer', 'approve'].includes(op) ? 'primary' : 'default'"
            :data-design-button="actions[op]"
            :data-design-key="actions[op]"
            :disabled="locked || (dirty && op !== 'allocate')"
            :title="dirty && op !== 'allocate' ? '请先保存或放弃更改' : effects[op]"
            @click="transition(op)"
            >{{ actions[op] }}</a-button
          >
        </a-space>
        <a-space wrap class="summary">
          <span v-if="view('totalQuantity')"
            >通知合计 <strong>{{ displayDecimal(totalQuantity) }}</strong></span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
  <DemandPicker v-if="picking" :draft="draft" :kind="kind" @close="picking = false" @add="append" />
</template>
<script setup lang="ts">
  import { ref, computed, watch, onBeforeUnmount } from 'vue';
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
  import { noticeApi } from '/@/api/business/notice/notice-api';
  import type { Action, Kind, Line, Notice, Source } from '/@/api/business/notice/notice-model';
  import {
    actions,
    operations,
    colors,
    states,
    numeric,
    titles,
    auditKeys,
    auditText,
    useAccess,
    mandatory,
    lineKeys,
    lineColumns,
    labelKey,
    sources,
    headers,
    effects,
  } from './access';
  import { changed, quantityIssue, sumQuantity } from './lines';
  import DemandPicker from './demand-picker.vue';
  import AllocationPanel from './allocation.vue';
  const { kind } = defineProps<{ kind: Kind; navigation?: RecordNavigation }>();
  const api = noticeApi(kind);
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const { meta, can, view, write: canWrite, missing, allowed, hasSources, availableSources, source, canChoose, mayUseDemand } = useAccess(kind);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(meta.resource);
  const rows = useRowColumns(extra.design);
  const busy = ref(false),
    visible = ref(false),
    collapsed = ref(false),
    tab = ref('lines');
  const draft = ref<Partial<Notice>>({}),
    original = ref<Notice>();
  const picking = ref(false);
  const allocation = ref<InstanceType<typeof AllocationPanel>>();
  const locked = computed(() => busy.value || picking.value);
  const showAllocation = computed(
    () => !!original.value && view('allocations') && (allowed(original.value, 'allocate') || !!original.value.allocations?.length)
  );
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
  const dirty = computed(() => visible.value && (allocation.value?.dirty || extra.dirty.value || initial.value !== draftValue(draft.value)));
  const title = computed(
    () => meta.title + (original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : ' · 新建')
  );
  const status = computed(() => (view('status') ? original.value?.status : undefined));
  const available = computed(() => operations.filter((op) => allowed(original.value, op)));
  const editable = computed(
    () =>
      can('query') &&
      (original.value
        ? status.value === 'DRAFT' && !original.value.allotNumbers?.length && can('update') && hasSources(original.value)
        : can('add'))
  );
  const write = (key: string) => editable.value && canWrite(key, !original.value);
  const required = (key: string) => mandatory(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (required(key) || extra.design.shown(key));
  const mainFields = computed(() =>
    headers.filter((key) => key !== 'remark' && (key !== 'mpsId' || draft.value.sourceType === 'plan') && shown(key))
  );
  const tabs = computed(() => [
    ...(view('lines') ? [{ key: 'lines', title: '单据明细（' + lines.value.length + '）' }] : []),
    ...(showAllocation.value
      ? [{ key: 'allocations', title: '配库明细' + (original.value?.allocations?.length ? '（' + original.value.allocations.length + '）' : '') }]
      : []),
    ...(shown('remark') ? [{ key: 'remark', title: '备注' }] : []),
  ]);
  watch(tabs, (items) => {
    if (!items.some((i) => i.key === tab.value)) tab.value = items[0]?.key ?? '';
  });
  const audit = computed(() =>
    original.value
      ? auditKeys
          .filter((k) => view(k))
          .map((k) => ({ key: k, title: titles[k], text: k.endsWith('Time') ? auditText(original.value?.[k]) : original.value?.[k] || '—' }))
      : []
  );
  const sourceLocked = computed(() => !!lines.value.length || !!(draft.value.mpsId && !write('mpsId')));
  const sourceLink = computed(() => {
    const { sourceType, sourceId, sourceIdLabel } = draft.value;
    if (!sourceId || !sourceType || !sourceIdLabel || !source(sourceType)) return;
    return {
      path: sourceType === 'plan' ? '/business/order/production-order/list' : '/business/cooperation/' + sourceType + '/list',
      query: { usageId: sourceId },
    };
  });
  const referenceLocked = (key: string) =>
    key !== 'warehouseId' &&
    (sourceLocked.value || !canChoose(draft.value.sourceType) || !draft.value.sourceType || (key === 'mpsId' && !draft.value.sourceId));
  const options = computed(() => {
    const { sourceType, sourceId, id } = draft.value;
    return {
      sourceId: { kind, field: 'sourceId' as const, sourceType, id },
      mpsId: { kind, field: 'mpsId' as const, sourceType, sourceId, id },
      warehouseId: { kind, field: 'warehouseId' as const, id },
    };
  });
  function changeSource(value: unknown) {
    if (
      locked.value ||
      sourceLocked.value ||
      !write('sourceType') ||
      !write('sourceId') ||
      !canChoose(value as Source) ||
      draft.value.sourceType === value
    )
      return;
    draft.value.sourceType = value as Source;
    setOption('sourceId');
  }
  function setOption(key: 'sourceId' | 'mpsId' | 'warehouseId', id?: Id, text?: string) {
    if (locked.value || referenceLocked(key) || !write(key)) return;
    if (key === 'sourceId' && draft.value.sourceId !== id) {
      draft.value.mpsId = undefined;
      draft.value.mpsIdLabel = undefined;
    }
    draft.value[key] = id;
    draft.value[`${key}Label`] = text;
  }
  function label(key: string): string {
    if (key === 'sourceType') return draft.value.sourceType ? sources[draft.value.sourceType] : '—';
    return Reflect.get(draft.value, labelKey(key)) || '—';
  }
  const summary = computed(() =>
    ['sourceId', 'warehouseId', 'dueDate']
      .filter(shown)
      .map(label)
      .filter((text) => text !== '—')
      .join(' · ')
  );
  const totalQuantity = computed(() => (editable.value && view('lines') ? sumQuantity(lines.value) : draft.value.totalQuantity));
  const labels = (id?: Id, label?: string) => (id && label ? { [id]: label } : {});
  const mayAppend = computed(() => write('lines') && mayUseDemand(draft.value.sourceType) && lineKeys.filter(required).every(write));
  const widths: Record<string, number> = {
    demand: 256,
    materialId: 200,
    spec: 145,
    color: 128,
    unit: 85,
    remaining: 128,
    quantity: 138,
    lineRemark: 210,
  };
  const columns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
    ...lineColumns
      .filter(shown)
      .map((key) => ({
        dataIndex: key,
        title: titles[key] + (write(key) && required(key) ? ' *' : ''),
        width: widths[key],
        ...detailHeader(numeric.has(key), (row: Line) => Reflect.get(row, labelKey(key))),
      })),
    ...rows.columns('lines'),
  ]);
  provideRowSheet(
    () => draft.value,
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
    for (const key of ['demandLabel', 'materialIdLabel', 'spec', 'color', 'unit'] as const)
      if (view(key.replace('Label', ''))) result[key] = row[key];
    rows.copy('lines', row, result);
    return result;
  }
  function append(items: Line[]) {
    picking.value = false;
    if (!mayAppend.value || busy.value || !items.length || !draft.value.sourceId) return;
    reveal(lines.value.length);
    (draft.value.lines ??= []).push(...items);
    checked.value = [];
    extra.design.queue('详情·选择来源明细');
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
    picking.value = false;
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
    if (locked.value || confirm) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(id?: Id, copy = false, allocate = false, from?: { sourceId: Id; mpsId: Id; active: () => boolean }) {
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
    const valid = () =>
      token === epoch && isCurrentSession(session) && can('query') && (!creating || (can('add') && !missing().length)) && (!from || from.active());
    try {
      const record = id ? (await api.detail(id)).data : undefined;
      if (!valid() || (id && (!record || record.id !== id || record.version == null))) return;
      if (record && copy && (!hasSources(record) || !mayUseDemand(record.sourceType))) {
        message.warning('来源或仓库不可见，无法复制');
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
        draft.value = { date: dayjs().format('YYYY-MM-DD'), sourceType: availableSources().find(mayUseDemand), lines: [] };
        if (from) {
          // 只接收路由里的主键。来源关系、可见标签和最新可选状态从服务端重新取得。
          if (!valid() || !write('mpsId') || !mayUseDemand('plan')) return message.warning('请核对生产来源及制单填写权限');
          const { sourceId, mpsId } = from;
          const [orders, batches] = await Promise.all([
            api.options({ field: 'sourceId', sourceType: 'plan', sourceId }),
            api.options({ field: 'mpsId', sourceType: 'plan', sourceId }),
          ]);
          if (!valid() || !write('mpsId') || !mayUseDemand('plan')) return;
          const order = orders.data.find((option) => option.value === sourceId);
          const batch = batches.data.find((option) => option.value === mpsId);
          if (!order?.label || !batch?.label) return message.warning('生产订单或制单已不可选，请刷新制单后重试');
          Object.assign(draft.value, { sourceType: 'plan', sourceId, sourceIdLabel: order.label, mpsId, mpsIdLabel: batch.label });
        }
        if (record) {
          for (const key of headers.filter(write)) {
            if (key !== 'date' && record[key] != null) Reflect.set(draft.value, key, record[key]);
          }
          for (const key of ['sourceId', 'mpsId', 'warehouseId'] as const)
            if (write(key) && record[key]) draft.value[`${key}Label`] = record[`${key}Label`];
          draft.value.lines = (record.lines ?? []).map(copyLine);
          message.info('请核对复制的通知数量，保存时会重新核验剩余需求。');
        }
      }
      tab.value = allocate && showAllocation.value ? 'allocations' : tabs.value[0]?.key ?? '';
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
    for (const key of headers.filter(write)) {
      if (key === 'mpsId' && draft.value.sourceType !== 'plan') continue;
      const text = Reflect.get(draft.value, key)?.trim();
      if (required(key) && (!old || mandatory(key) || Reflect.get(old, key)) && !text) return warn(key, '请填写此项');
      if (key === 'remark' && text && text.length > 500) return warn(key, '最多 500 字');
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) return warn(issue.key, issue.message);
    const patch: Record<string, unknown> = changed(draft.value, old, headers.filter(write));
    if (draft.value.date && draft.value.dueDate && draft.value.date > draft.value.dueDate) return warn('dueDate', '需料日期不能早于开单日期');
    if (write('lines') && (!old || draftValue(lines.value) !== draftValue(old.lines))) {
      if (!lines.value.length || lines.value.length > 500) return warn('lines', '请填写 1 至 500 行明细', 0);
      if (totalQuantity.value && quantityIssue(totalQuantity.value)) return warn('totalQuantity', '通知数量合计超限，请拆单', 0);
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
          if (key === 'quantity') {
            const problem = quantityIssue(value, row.remaining);
            if (problem) return warn(key, problem, i);
          }
          if (key === 'lineRemark' && value && value.length > 500) return warn(key, '最多 500 字', i);
        }
        submitted.push(changed(row, before, lineKeys.filter(write)));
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
    if (!row || !allowed(row, op) || (op !== 'allocate' && dirty.value) || locked.value) return;
    if (op === 'allocate' && tab.value !== 'allocations') {
      tab.value = 'allocations';
      return;
    }
    if (op === 'allocate' && !allocation.value) return;
    const inputs = op === 'allocate' ? allocation.value!.submit() : undefined;
    if (inputs === false) return;
    const token = epoch;
    const name = op === 'allocate' ? (inputs ? '手工配库' : '自动配库') : actions[op];
    ask(
      '确认' + name + '「' + title.value + '」？' + effects[op],
      async () => {
        if (!allowed(row, op) || (op !== 'allocate' && dirty.value)) return;
        busy.value = true;
        try {
          await api.transition(op, row, inputs);
          if (token !== epoch || !isCurrentSession(session)) return;
            if (op === 'autoAllot') message.success('已生成调拨单，请核对调拨过账状态后再审核领料通知');
            else message.success(op === 'transfer' ? '已生成领料草稿，请在对应领料单中审核、过账' : '已' + name);
          reset();
          emit('reloadList');
            if (op === 'allocate' || op === 'transfer' || op === 'autoAllot') await showModal(row.id, false, true);
        } catch (error) {
          if (token === epoch && isCurrentSession(session)) writeFailed(error);
        } finally {
          if (token === epoch) busy.value = false;
        }
      },
      ['void', 'delete', 'release'].includes(op)
    );
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy: locked, showModal, requestClose });
</script>
<style scoped lang="less">
  :global(.record-panel.notice-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.notice-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .notice-sheet {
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
  .notice-sheet :deep(.ant-input-number) {
    width: 100%;
    min-width: 0;
  }
  .readonly {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .lock-hint {
    margin-top: 8px;
    color: var(--di-secondary);
    font-size: 13px;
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
  .notice-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .table-btn-block,
  .notice-actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 15px;
  }
  .notice-actions {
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
  .notice-sheet :deep(.archive-summary) {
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
