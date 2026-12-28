<template>
  <RecordPanel
    ref="panel"
    class="cooperation-panel"
    :open="visible"
    :title="title"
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
    <div class="coop-sheet">
      <RecordSection class="sheet-card" title="单据信息">
        <template #meta>
          <a-tag v-if="status" :color="status === 'POSTED' ? 'success' : status === 'APPROVED' ? 'processing' : undefined">{{
            states[status]
          }}</a-tag>
          <a-tag v-if="adjustmentPending(kind, original)" color="gold">调整待审</a-tag>
          <span v-if="collapsed" class="summary">{{ summary }}</span>
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed"
            >{{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div :hidden="collapsed">
          <a-form :model="draft" class="header-grid" layout="vertical">
            <a-form-item
              v-for="key in mainFields"
              :key="key"
              :label="names[key]"
              :name="key"
              :data-design-field="key"
              :required="editable && required(key)"
            >
              <EntryField
                :row="draft"
                :kind="kind"
                :field="key"
                :label="names[key]"
                :readonly="!write(key) || busy || headerLocked(key)"
                v-on="{ change: setHeader.bind(null, key) }"
              />
              <span v-if="key === 'warehouseId' && suggested && write(key)" class="summary">按默认规则带入，可更换</span>
              <span v-if="editable && !write(key)" class="blocked">无修改权限</span>
            </a-form-item>
          </a-form>
          <InlineFields :disabled="busy || !editable" :unsaved="busy || dirty" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card work" aria-label="单据明细">
        <a-tabs v-model:activeKey="tab" size="small">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.title" />
        </a-tabs>
        <template v-if="tab === 'notes'">
          <a-form :model="draft" class="header-grid" layout="vertical">
            <a-form-item
              v-for="key in notesFields"
              :key="key"
              :name="key"
              :label="names[key]"
              :class="{ remark: key === 'remark' }"
              :data-design-field="key"
              :required="editable && required(key)"
            >
              <a-textarea
                v-if="key === 'remark' && write(key)"
                :value="text(draft[key])"
                :rows="4"
                :maxlength="500"
                :disabled="busy"
                aria-label="备注"
                @update:value="setHeader(key, $event)"
              />
              <EntryField
                v-else
                :row="draft"
                :kind="kind"
                :field="key"
                :label="names[key]"
                :readonly="!write(key) || busy"
                v-on="{ change: setHeader.bind(null, key) }"
              />
              <span v-if="editable && !write(key)" class="blocked">无修改权限</span>
            </a-form-item>
          </a-form>
        </template>
        <SizeMatrix
          v-else-if="tab === 'matrix' && showMatrix"
          :rows="outputs"
          :row-key="rowKey"
          :collapsed="collapsed"
          :show-sku="config.columns.includes('skuId') && view('skuId')"
          :by-bin="matrixByBin"
          :editable="!busy && cellWrite('quantity')"
          @change="changeMatrix"
        />
        <template v-else-if="view('lines') && (tab === 'OUTPUT' || tab === 'BOM')">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button
                v-if="sourced && mayAppend"
                type="primary"
                data-design-button="来源带入"
                data-design-trigger="saved"
                :disabled="busy || !source"
                @click="picking = true"
              >
                <ImportOutlined />从{{ mpsNumber ? '生产制单' : sourceTitle }}带入
              </a-button>
              <a-button
                v-if="canImportBom"
                data-design-button="带入订单 BOM"
                data-design-trigger="saved"
                :disabled="busy"
                @click="pickingBom = true"
              ><ImportOutlined />带入订单 BOM</a-button>
              <a-button
                v-if="!sourced && mayAppend"
                type="primary"
                data-design-button="添加明细"
                data-design-trigger="saved"
                :disabled="busy"
                @click="add"
              >
                <PlusOutlined />添加明细
              </a-button>
              <a-button
                v-if="mayAppend"
                data-design-button="复制明细"
                data-design-trigger="saved"
                :disabled="busy || !checkedRows.length"
                @click="duplicate"
                >复制明细</a-button
              >
              <a-button
                v-if="write('lines')"
                danger
                data-design-button="移除明细"
                data-design-trigger="saved"
                :disabled="busy || !checkedRows.length"
                @click="remove"
                >移除所选</a-button
              >
              <RowSettings group="lines" :disabled="busy || dirty" />
            </div>
            <div class="table-setting-block">
              <span v-if="checkedRows.length">已选 {{ checkedRows.length }} 行</span>
              <span v-if="view('quantity') && activeRows.length"
                >{{ kind === 'consume' ? '实耗' : '数量合计' }} <strong>{{ total(activeRows, 'quantity') }}</strong></span
              >
              <span v-if="kind === 'consume' && view('lossQuantity') && activeRows.length"
                >损耗 <strong>{{ total(activeRows, 'lossQuantity') }}</strong></span
              >
            </div>
          </div>
          <p v-if="hint" class="hint">{{ hint }}</p>
          <RecordTable
            :key="tab"
            :row-key="rowKey"
            :columns="columns"
            :data-source="activeRows"
            :pagination="false"
            :row-selection="write('lines') ? { selectedRowKeys: checked, onChange: select } : undefined"
            :scroll="{ x: 'max-content', y: collapsed ? 'max(260px,calc(100dvh - 350px))' : 'max(260px,calc(100dvh - 510px))' }"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ record, column, index }">
              <span v-if="column.dataIndex === 'idx'">{{ index + 1 }}</span>
              <span v-else-if="column.dataIndex === 'amount'">{{ displayDecimal(editable ? lineAmount(record) : record.amount) }}</span>
              <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
              <template v-else>
                <EntryField
                  :kind="kind"
                  :row="record"
                  :field="column.dataIndex"
                  :label="names[column.dataIndex]"
                  :warehouse="text(draft.warehouseId)"
                  :readonly="busy || !cellWrite(column.dataIndex) || lockedReference(record, column.dataIndex)"
                  v-on="{ change: setLine.bind(null, record, column.dataIndex) }"
                />
                <span v-if="lockedReference(record, column.dataIndex)" class="blocked">关联字段不可修改</span>
                <span
                  v-else-if="editable && !(config.outside && column.dataIndex === 'stockId') && (!write('lines') || !write(column.dataIndex))"
                  class="blocked"
                  >无修改权限</span
                >
              </template>
            </template>
            <template #emptyText>{{ emptyMessage }}</template>
          </RecordTable>
        </template>
      </section>
      <ArchiveSummary :fields="audit" />
    </div>
    <template #footer="{ close: leave }">
      <div class="coop-actions">
        <a-space wrap>
          <a-button :disabled="busy" @click="leave">{{ editable ? '取消' : '关闭' }}</a-button>
          <a-button v-if="editable" type="primary" data-design-button="保存" :loading="busy" :disabled="!!original && !dirty" @click="save"
            >保存草稿</a-button
          >
          <a-button
            v-for="key in operations"
            :key="key"
            :danger="['delete', 'void', 'reverse'].includes(key)"
            :data-design-button="actions[key]"
            :data-design-key="actions[key]"
            :disabled="busy || dirty"
            @click="transition(key)"
            >{{ actions[key] }}</a-button
          >
          <a-dropdown v-if="downstream.length" :trigger="['click']" :disabled="busy || dirty">
            <a-button>转单 <DownOutlined /></a-button>
            <template #overlay>
              <a-menu>
                <a-menu-item v-for="target in downstream" :key="target" @click="transfer(target)">转{{ configs[target].title }}</a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
        </a-space>
        <a-space wrap class="summary">
          <span v-if="kind === 'settle'">仅记内部台账</span>
          <span v-if="totals.quantity != null"
            >{{ names.totalQuantity }} <strong>{{ displayDecimal(totals.quantity) }}</strong></span
          >
          <span v-if="totals.amount != null"
            >总金额 <strong>¥ {{ displayDecimal(totals.amount) }}</strong></span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
  <ProcessingBomPicker v-if="visible && pickingBom && canImportBom" :write="write" @append="appendBom" @close="pickingBom = false" />
  <ProcessingApproval v-if="approval" :key="approval.row.id" :job="approval" />
  <SourcePicker
    v-if="visible && picking && source && sourced && mayAppend"
    :kind="kind"
    :source="source"
    :field="reference"
    :title="mpsNumber ? '生产制单' : sourceTitle"
    :source-label="mpsNumber || text(draft[labelKey(sourceField)])"
    :mps-id="text(draft.mpsId)"
    :process="text(draft.processId)"
    :editing-id="kind === 'processin' || kind === 'process' ? original?.id : undefined"
    :lines="lines"
    :previous="previousLines"
    :fields="sourceFields"
    :with-loss="kind === 'consume' && write('lossQuantity')"
    @append="append"
    @close="picking = false"
  />
</template>

<script setup lang="ts">
  import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
  import dayjs from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, ImportOutlined, PlusOutlined } from '@ant-design/icons-vue';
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
  import type { Module } from '/@/components/business/design/modules';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { recommendWarehouse } from '/@/api/business/basic/warehouse-rule/warehouse-rule-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import {
    cooperationApi,
    captions,
    configs,
    sourceCaption,
    canView,
    actions,
    allowed,
    adjustmentPending,
    canTransfer,
    canUsePick,
    pickSources,
    targets,
    labelKey,
    states,
    changes,
    type Kind,
    type DocumentRow,
    type Line,
    type Option,
  } from '/@/api/business/cooperation/cooperation-api';
  import EntryField from '/@/components/business/cooperation/components/entry-field.vue';
  import SourcePicker from '/@/components/business/cooperation/components/source-picker.vue';
  import ProcessingBomPicker from '/@/components/business/cooperation/components/ProcessingBomPicker.vue';
  import ProcessingApproval from '/@/components/business/cooperation/components/processing-approval.vue';
  import { ApprovalStopped, useProcessingApproval } from '/@/components/business/cooperation/components/processing-approval';
  import { canUsePlan } from '/@/components/business/cooperation/components/processing';
  import SizeMatrix from '/@/components/business/cooperation/components/size-matrix.vue';
  import {
    fromSource,
    total,
    validQuantity,
    validConsumption,
    text,
    lineAmount,
    outputAmount,
    sizedOutput,
  } from '/@/components/business/cooperation/components/detail-lines';

  const props = defineProps<{ kind: Kind; ids?: string[] }>();
  const emit = defineEmits<{ saved: []; transfer: [kind: Kind, row: DocumentRow] }>();
  const kind = props.kind;
  const config = configs[kind];
  const api = cooperationApi(kind);
  const { approval, transitionWithPlan, stopApproval } = useProcessingApproval(kind);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const extra = useInlineFields(config.resource as Module);
  const rowFields = useRowColumns(extra.design);
  const names: Record<string, string> = { ...captions, extensions: '动态字段', lines: '明细' };
  const sourceField = config.source ? 'sourceId' : 'productionId';
  const reference = config.source ? 'sourceLineId' : 'productionLineId';
  const sourceTitle = sourceCaption(kind);
  if (config.source) names.sourceId = sourceTitle;
  if (config.outside) {
    names.warehouseId = '原发料仓库';
    names.stockId = '原库存批次';
    names.quantity = kind === 'consume' ? '实耗数量' : '退料数量';
    if (kind === 'consume') names.totalQuantity = '核销合计（含损耗）';
  }
  const readOnly = ref(false);
  const suggested = ref(false);
  let useDefault = false;
  const visible = ref(false),
    busy = ref(false),
    picking = ref(false),
    collapsed = ref(false);
  const draft = ref<DocumentRow>({}),
    original = ref<DocumentRow>();
  const recordIds = ref<string[]>([]);
  const initial = ref('');
  const tab = ref('');
  const checked = ref<string[]>([]);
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
  const can = (key: string) => user.permissionsReady && user.hasPermission(config.permission + key);
  const view = (key: string) => canView(kind, key);
  const status = computed(() => (view('status') ? original.value?.status : undefined));
  const title = computed(
    () => config.title + (original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : ' · 新建')
  );
  const source = computed(() => (view(sourceField) ? text(draft.value[sourceField]) : undefined));
  const mpsNumber = computed(() => (kind === 'process' && view('mpsId') ? text(draft.value.mpsName) : undefined));
  const lines = computed(() => draft.value.lines ?? []);
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && (extra.dirty.value || initial.value !== draftValue(draft.value)));
  const editable = computed(
    () =>
      !readOnly.value &&
      can('query') &&
      (original.value ? status.value === 'DRAFT' && can('update') : can('add')) &&
      (!(config.source || draft.value.productionId || original.value?.productionId) || can('transfer'))
  );
  const fieldRight = (key: string) => view(key) && user.canEditField(config.resource + (original.value ? '' : 'Create'), key);
  const write = (key: string) => editable.value && fieldRight(key) && (!['productionId', 'mpsId'].includes(key) || can('transfer'));
  const required = (key: string) => config.required.includes(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) =>
    view(key) &&
    (extra.design.shown(key) || required(key)) &&
    (editable.value || !!extra.design.designing?.value || !!text(draft.value[labelKey(key)])?.trim());
  const noteKeys = ['contractId', 'extraFee', 'remark'];
  const mainFields = computed(() => config.headers.filter((key) => !noteKeys.includes(key) && shown(key)));
  const notesFields = computed(() => config.headers.filter((key) => noteKeys.includes(key) && shown(key)));
  const summary = computed(() =>
    mainFields.value
      .map((key) => text(draft.value[labelKey(key)]))
      .filter(Boolean)
      .join(' · ')
  );
  const audit = computed(() =>
    original.value
      ? ['createByName', 'createTime', 'updateByName', 'updateTime'].filter(view).map((key) => ({
          key,
          title: names[key],
          text: text(original.value?.[key]) || '—',
        }))
      : []
  );
  const operations = computed(() =>
    !readOnly.value && original.value ? Object.keys(actions).filter((key) => allowed(kind, original.value!, key)) : []
  );
  const downstream = computed(() =>
    !readOnly.value && original.value ? targets(kind).filter((target) => canTransfer(kind, target, original.value)) : []
  );
  const outputTitle =
    kind === 'refund'
      ? '退料明细'
      : kind === 'consume'
      ? '用料核销'
      : config.pick
      ? '领料明细'
      : config.columns.includes('styleId')
      ? '款色与尺码'
      : '加工物料';
  const showMatrix = computed(
    () =>
      config.columns.includes('styleId') &&
      ['lines', 'lineType', 'styleId', 'po', 'color', 'size', 'price', 'quantity', 'totalQuantity'].every(view) &&
      ((!config.source && !source.value) || (view(sourceField) && view(reference))) &&
      outputs.value.some(sizedOutput)
  );
  const tabs = computed(() => {
    const items = [];
    if (view('lines')) {
      items.push({ key: 'OUTPUT', title: outputTitle + ' · ' + outputs.value.length });
      if (showMatrix.value) items.push({ key: 'matrix', title: '横向配码' });
      if (config.bom && view('lineType')) items.push({ key: 'BOM', title: '用料 BOM · ' + materials.value.length });
    }
    if (notesFields.value.length) items.push({ key: 'notes', title: notesFields.value.some((key) => key !== 'remark') ? '合同与费用' : '备注' });
    return items;
  });
  const outputs = computed(() => lines.value.filter((row) => row.lineType !== 'BOM'));
  const matrixByBin = computed(() => view('binId') && outputs.value.some((row) => !!row.binId));
  const materials = computed(() => lines.value.filter((row) => row.lineType === 'BOM'));
  const totals = computed(() => {
    const estimate = editable.value && view('lines') && outputs.value.length > 0;
    return {
      quantity: view('totalQuantity')
        ? estimate
          ? total(outputs.value, 'quantity', kind === 'consume' ? 'lossQuantity' : undefined)
          : draft.value.totalQuantity
        : undefined,
      amount: view('totalAmount') ? (estimate ? outputAmount(outputs.value, text(draft.value.extraFee)) : draft.value.totalAmount) : undefined,
    };
  });
  const activeRows = computed(() => (tab.value === 'BOM' ? materials.value : outputs.value));
  const checkedRows = computed(() => activeRows.value.filter((row) => checked.value.includes(rowKey(row))));
  const sourced = computed(() => tab.value === 'OUTPUT' && (!!config.source || !!source.value));
  const lineKeys = (bom: boolean) =>
    config.columns.filter((key) => {
      if (key === 'lineType') return false;
      if (kind !== 'process') return true;
      return bom
        ? !['productionLineId', 'styleId', 'po', 'color', 'size'].includes(key)
        : !['materialId', 'spec'].includes(key) && (key !== 'productionLineId' || !!source.value);
    });
  const previousLines = computed(() =>
    original.value?.[sourceField] === source.value && original.value?.processId === draft.value.processId ? original.value?.lines ?? [] : []
  );
  // 原批次仅展示，不进入可编辑列或差异提交。
  function displayKeys(bom: boolean) {
    const fields = lineKeys(bom);
    if (config.outside) fields.splice(fields.indexOf('quantity'), 0, 'stockId');
    return fields;
  }
  const sourceFields = computed(() => [...displayKeys(false), 'available'].filter((key) =>
    (key !== 'skuId' || kind === 'processin') && (key !== 'stockId' || config.outside) && view(key)
  ));
  function columnWidth(key: string) {
    if (key === 'stockId' || key === 'lineRemark') return 218;
    if (key === reference) return 212;
    if (key.endsWith('Id')) return editable.value ? 198 : 170;
    if (['quantity', 'lossQuantity', 'price', 'amount'].includes(key)) return editable.value ? 128 : 110;
    return cellWrite(key) ? 126 : 92;
  }
  const columns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 52, headerQuery: false },
    ...[...displayKeys(tab.value === 'BOM'), 'amount']
      .filter((key) => view(key) && (editable.value || activeRows.value.some((row) => row[key] != null)))
      .map((key) => ({
        dataIndex: key,
        title: (kind === 'material' && tab.value === 'OUTPUT' && key === 'price' ? '加工工价（元）' : names[key]) +
          (editable.value && (required(key) || key === reference || ['styleId', 'materialId'].includes(key)) ? ' *' : ''),
        headerQuery: false,
        width: columnWidth(key),
      })),
    ...rowFields.columns('lines'),
  ]);
  const mayAppend = computed(
    () =>
      write('lines') &&
      write('lineType') &&
      write('quantity') &&
      lineKeys(tab.value === 'BOM')
        .filter((key) => required(key) || key === reference || ['styleId', 'materialId'].includes(key))
        .every(write)
  );
  const pickingBom = ref(false);
  const canImportBom = computed(() => kind === 'material' && tab.value === 'BOM' && mayAppend.value && canUsePlan(user, write));
  function appendBom(rows: Line[]) {
    if (!pickingBom.value || !canImportBom.value || busy.value || !isCurrentSession(session) || !rows.length) return;
    if (lines.value.length + rows.length > 500) return message.warning('产出和用料合计最多 500 行，请减少选择或按 BOM 汇总');
    (draft.value.lines ??= []).push(...rows);
    checked.value = [];
    pickingBom.value = false;
    extra.design.queue('详情·带入订单 BOM');
  }
  const cellWrite = (key: string) =>
    write('lines') &&
    write(key) &&
    key !== 'amount' &&
    !(config.outside && key === 'stockId') &&
    key !== reference &&
    !(sourced.value && ['styleId', 'materialId', 'po', 'color', 'size', 'spec'].includes(key));
  const hint = computed(() => {
    if (!editable.value) return '';
    if (!mayAppend.value) return '缺少明细新增所需的字段权限';
    if (tab.value === 'BOM') return '填写本单耗用的面辅料总量，作为领料依据。用料不计入产出合计。';
    if (kind === 'material' && view('price')) return '按产出物料填写加工数量和每单位工价。原料请在「用料 BOM」中登记。';
    if (mpsNumber.value) return '子款按本制单、本工序剩余件数加工，工价单独填写。普通款还受生产订单剩余数量限制。';
    if (kind === 'process' && source.value && view('mpsId')) return '已拆分的套装请先选对应的子款制单，再带入明细。';
    if (kind === 'processin' && view('skuId')) return '子款按制单配码入库，请核对带入的货品规格。自制与外协入库共用同一份制单额度。';
    if (sourced.value && !source.value) return '请先选择' + sourceTitle + '，再按可用量带入明细。';
    if (kind === 'refund') return '退料与核销共用领料余额。过账后退回原仓库、原批次。';
    if (kind === 'consume') return '实耗与损耗合计冲减在外余额，不再扣减仓库库存。仅登记损耗时，实耗填 0。';
    if (config.pick) return '按采购单位录入数量。选择仓库后按明细分配库存批次，跨批次可复制行并拆分数量。';
    if (sourced.value) return '保存草稿后占用来源额度。可分批带入，每次只填写本次数量。';
    return '';
  });
  const emptyMessage = computed(() => (mayAppend.value ? (sourced.value ? '选择来源并带入明细' : '点击「添加明细」开始录入') : '暂无明细'));
  provideRowSheet(
    () => draft.value,
    () => write('lines') && !busy.value,
    () => original.value
  );
  watch(
    tab,
    () => {
      checked.value = [];
      picking.value = false;
    },
    { flush: 'sync' }
  );
  watch(tabs, (items) => {
    if (!items.some((item) => item.key === tab.value)) tab.value = items[0]?.key ?? '';
  });

  const navigation = computed(() => {
    const id = original.value?.id;
    if (!id) return;
    const ids = recordIds.value.length ? recordIds.value : props.ids ?? [];
    const index = ids.indexOf(id);
    if (index < 0) return;
    return {
      position: index + 1 + ' / ' + ids.length,
      previous: index > 0 ? () => open({ id: ids[index - 1], ids }) : undefined,
      next: index < ids.length - 1 ? () => open({ id: ids[index + 1], ids }) : undefined,
    };
  });

  function select(keys: string[]) {
    checked.value = keys;
  }
  function setValue(row: Line, key: string, value?: string, option?: Option) {
    row[key] = value;
    if (key.endsWith('Id')) row[labelKey(key)] = option?.label;
  }
  function lockedReference(row: Line, key: string) {
    if (!editable.value || sourced.value || !row[key] || !cellWrite(key)) return false;
    const children = key === 'styleId' ? ['color', 'size'] : key === 'materialId' ? ['spec'] : [];
    return children.some((field) => !cellWrite(field) && (!!row.id || !!row[field]));
  }
  function setLine(row: Line, key: string, value?: string, option?: Option) {
    if (busy.value || !cellWrite(key) || lockedReference(row, key) || row[key] === value) return;
    setValue(row, key, value, option);
    if (key === 'styleId') {
      for (const variant of ['color', 'size']) if (cellWrite(variant)) row[variant] = undefined;
    }
    if (key === 'materialId' && cellWrite('spec')) row.spec = undefined;
  }
  function changeMatrix(row: Line, value?: string) {
    if (tab.value === 'matrix' && showMatrix.value && outputs.value.includes(row) && sizedOutput(row)) setLine(row, 'quantity', value);
  }
  const returning = kind === 'buyreturn' || kind === 'processreturn' || config.outside;
  const singleMaterial = computed(() => {
    if (!config.materialType || !view('materialId')) return;
    const material = text(lines.value[0]?.materialId);
    return material && lines.value.every((row) => row.materialId === material) ? material : undefined;
  });
  function mayRecommend() {
    return (
      visible.value &&
      useDefault &&
      write('warehouseId') &&
      !original.value &&
      (config.pick || config.inbound) &&
      !lines.value.some((row) => row.stockId || row.binId)
    );
  }
  // 先应用业务默认仓。带入单一物料时可再按分类匹配，用户选仓、选批次或选库位后即停止自动替换。
  watch([visible, singleMaterial], async ([open, materialId], _, onCleanup) => {
    if (!open || !mayRecommend()) return;
    const token = epoch;
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    try {
      const match = await recommendWarehouse('cooperation', kind, { field: 'warehouseId', materialId });
      if (cancelled || token !== epoch || !isCurrentSession(session) || !mayRecommend() || busy.value || confirm) return;
      if (!match && !suggested.value) return;
      const wasClean = !dirty.value;
      draft.value.warehouseId = match?.id;
      draft.value.warehouseName = match?.label;
      suggested.value = !!match;
      if (wasClean) initial.value = draftValue(draft.value);
    } catch {
      // 推荐失败时保留正常选仓入口，接口错误由公共请求层提示。
    }
  });
  function headerLocked(key: string) {
    if (returning && key === 'sourceId' && !write('warehouseId')) return true;
    if (returning && key === 'warehouseId') return true;
    if (key === 'productionId' && draft.value.mpsId && !write('mpsId')) return true;
    if (key === 'mpsId' && (!write('lines') || !write(reference) || !user.canViewField('mpsOrder', 'quantity')
        || !user.canViewField('mpsOrder', 'lines') || !user.canViewField('mpsOrder', 'productionLineId'))) return true;
    if ((key === sourceField || key === 'mpsId') && outputs.value.length && (!write('lines') || !view(reference) || !removable(outputs.value)))
      return true;
    if (key === 'warehouseId' && config.pick && lines.value.length && (!write('lines') || !write('stockId'))) return true;
    if (key === 'warehouseId' && config.inbound && lines.value.some((row) => row.id || row.binId) && (!write('lines') || !write('binId')))
      return true;
    return false;
  }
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
  function setHeader(key: string, value?: string, option?: Option) {
    if (busy.value || !write(key) || headerLocked(key) || draft.value[key] === value) return;
    if (returning && key === 'sourceId' && value && !option?.warehouseId) {
      message.warning('该来源的原仓库不可用，请核对仓库及来源权限');
      return;
    }
    if (config.outside && key === 'sourceId' && value && !pickSources.some((s) => s === option?.sourceKind && canUsePick(s))) {
      message.warning('无法使用该领料单，请核对领料明细和库存批次权限');
      return;
    }
    const discard = (key === sourceField || key === 'mpsId') && outputs.value.length > 0;
    const dependent = config.pick ? 'stockId' : config.inbound ? 'binId' : undefined;
    const changeStock = key === 'warehouseId' && dependent && lines.value.some((r) => r[dependent]);
    const apply = () => {
      if (!write(key) || headerLocked(key)) return;
      if (discard) {
        draft.value.lines = [...materials.value];
        checked.value = [];
      }
      if (key === 'warehouseId') {
        useDefault = false;
        suggested.value = false;
      }
      if (changeStock) for (const row of lines.value) setValue(row, dependent);
      if (key === 'productionId') setValue(draft.value, 'mpsId');
      setValue(draft.value, key, value, option);
      if (returning && key === 'sourceId' && write('warehouseId')) {
        draft.value.warehouseId = option?.warehouseId;
        draft.value.warehouseName = option?.warehouseName;
      }
      if (key === sourceField || key === 'mpsId') tab.value = 'OUTPUT';
    };
    if (discard || changeStock)
      ask(
        discard
          ? '切换来源会清空现有来源明细，确认继续？'
          : config.inbound
          ? '更换仓库将清空已选择的库位，确认继续？'
          : '更换仓库需要重新选择所有库存批次，确认继续？',
        apply,
        true
      );
    else apply();
  }
  function copyValues(row: Line, keys: string[]) {
    const result: Line = {};
    for (const key of keys) {
      if (!write(key) || row[key] == null) continue;
      result[key] = row[key];
      if (key.endsWith('Id')) result[labelKey(key)] = row[labelKey(key)];
    }
    return result;
  }
  function copyLine(row: Line) {
    const result = copyValues(row, config.columns);
    if (config.outside && view('stockId') && row.stockName) result.stockName = row.stockName;
    rowFields.copy('lines', row, result);
    return result;
  }
  function append(rows: Option[]) {
    if (!picking.value || busy.value) return;
    addSources(rows);
  }
  function addSources(rows: Option[]) {
    if (!sourced.value || !source.value || !mayAppend.value) return;
    const incoming = rows.map((row) => fromSource(row, reference, write, (key) => lineKeys(false).includes(key) && view(key)));
    if (config.outside && view('stockId')) incoming.forEach((row, index) => (row.stockName = rows[index].stockName));
    const blocked = rows.some((row) =>
      ['styleId', 'materialId', 'color', 'size', 'po', 'spec'].some((key) => row[key] != null && lineKeys(false).includes(key) && !write(key))
    );
    if (blocked) return message.warning('缺少来源明细对应字段的填写权限，请联系管理员');
    if (view('price') && !write('price') && rows.some((row) => row.price != null)) message.warning('没有单价填写权限，本次未带入单价');
    (draft.value.lines ??= []).push(...incoming);
    picking.value = false;
    checked.value = [];
    extra.design.queue('详情·来源带入');
  }
  function add() {
    if (!mayAppend.value || sourced.value || busy.value) return;
    (draft.value.lines ??= []).push({ lineType: tab.value });
    extra.design.queue('详情·添加明细');
  }
  function duplicate() {
    if (!mayAppend.value || !checkedRows.value.length || busy.value) return;
    const copies = checkedRows.value.map(copyLine);
    if (sourced.value)
      for (const copy of copies) {
        delete copy.quantity;
        delete copy.lossQuantity;
        if (config.pick) setValue(copy, 'stockId');
      }
    (draft.value.lines ??= []).push(...copies);
    checked.value = [];
    extra.design.queue('详情·复制明细');
  }
  function removable(rows: Line[]) {
    const prior = new Map((original.value?.lines ?? []).map((row) => [row.id, row]));
    return rows.every((row) => !row.id || config.columns.every((key) => prior.get(row.id)?.[key] == null || write(key)));
  }
  function remove() {
    if (!write('lines') || !checkedRows.value.length || busy.value) return;
    if (!removable(checkedRows.value)) return message.warning('移除已保存明细需要原行已填字段的修改权限');
    const removing = new Set(checkedRows.value);
    ask(
      '确认移除选中的 ' + removing.size + ' 行？',
      () => {
        if (!write('lines')) return;
        draft.value.lines = lines.value.filter((row) => !removing.has(row));
        checked.value = [];
        extra.design.queue('详情·移除明细');
      },
      true
    );
  }
  function reset() {
    ++epoch;
    stopApproval();
    confirm?.destroy();
    confirm = undefined;
    busy.value = false;
    visible.value = false;
    picking.value = false;
    pickingBom.value = false;
    original.value = undefined;
    draft.value = {};
    checked.value = [];
    recordIds.value = [];
    collapsed.value = false;
    readOnly.value = false;
    useDefault = false;
    suggested.value = false;
  }
  async function requestClose() {
    if (busy.value || picking.value || confirm) return false;
    if (!visible.value) return true;
    return (await panel.value?.requestClose()) ?? false;
  }
  type Opening = {
    id?: string;
    copy?: boolean;
    sourceId?: string;
    sourceName?: string;
    sourceLineId?: string;
    readOnly?: boolean;
    ids?: string[];
    production?: { id: string; number: string; lines: string[]; dueDate?: string };
  };
  async function open(input: Opening = {}) {
    if (busy.value || !can('query')) return;
    if (visible.value && !(await requestClose())) return;
    if (busy.value || visible.value || !can('query')) return;
    const creating = !input.id || input.copy;
    if (creating) {
      if (!can('add') || (config.source && !can('transfer'))) return;
      const needed = ['lines', ...config.required, ...(kind === 'process' ? ['styleId'] : [])];
      const denied = needed.filter((key) => !view(key) || !user.canEditField(config.resource + 'Create', key));
      if (!view('status')) denied.push('status');
      if (denied.length) {
        message.warning('新建缺少字段权限：' + denied.map((key) => names[key]).join('、'));
        return;
      }
    }
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const record = input.id ? (await api.detail(input.id)).data : undefined;
      if (token !== epoch || !isCurrentSession(session) || !can('query')) return;
      if (input.id && (!record || record.id !== input.id)) return;
      await extra.load(creating ? undefined : record?.id, creating ? undefined : record?.version);
      if (token !== epoch || !isCurrentSession(session) || !can('query')) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = creating ? undefined : record;
      readOnly.value = !!input.readOnly;
      useDefault = !record && !returning;
      recordIds.value = input.ids ?? [];
      if (record && !creating) draft.value = JSON.parse(JSON.stringify(record));
      else {
        draft.value = {};
        if (record) {
          draft.value = copyValues(record, config.headers);
          extra.design.reset(record, true);
          if (write('lines')) {
            const linked = kind === 'process' && !!record.productionId;
            draft.value.lines = (record.lines ?? [])
              .filter((row) => (row.lineType === 'BOM' ? write('materialId') : !linked || (!!draft.value.productionId && (!record.mpsId || !!draft.value.mpsId) && write(reference))))
              .map(copyLine);
          }
        }
        if (write('date')) draft.value.date = dayjs().format('YYYY-MM-DD');
        if (write('dueDate') && text(draft.value.dueDate) && text(draft.value.dueDate)! < dayjs().format('YYYY-MM-DD'))
          draft.value.dueDate = undefined;
        draft.value.lines ??= [];
        if (input.sourceId && config.source && write('sourceId')) {
          draft.value.sourceId = input.sourceId;
          draft.value.sourceName = input.sourceName;
          if (returning && write('warehouseId')) {
            const { data } = await api.options('sourceId', input.sourceName);
            if (token !== epoch || !isCurrentSession(session)) return;
            const entry = data.find((item) => item.value === input.sourceId);
            if (!entry?.warehouseId) {
              message.warning('原仓库不可用，请刷新来源并核对仓库及字段权限');
              return;
            }
            draft.value.sourceName = entry.label;
            draft.value.warehouseId = entry.warehouseId;
            draft.value.warehouseName = entry.warehouseName;
          }
        }
      }
      tab.value = tabs.value[0]?.key ?? '';
      initial.value = draftValue(draft.value);
      if (input.production) {
        const origin = input.production;
        if (kind !== 'process' || input.id || !origin.lines.length || !write('productionId') || !can('transfer')) {
          message.warning('请检查外协加工单的生产来源填写和转单权限');
          return;
        }
        // 使用外协自己的选单接口重查来源和余量，不照搬生产单售价及订单总量。
        const heads = await api.options('productionId', origin.number);
        if (token !== epoch || !isCurrentSession(session) || !write('productionId')) return;
        const head = heads.data.find((option) => option.value === origin.id);
        if (!head) {
          message.warning('生产订单已变更或不可用，请重新选择');
          return;
        }
        setValue(draft.value, 'productionId', head.value, head);
        if (origin.dueDate && write('dueDate') && origin.dueDate >= dayjs().format('YYYY-MM-DD')) draft.value.dueDate = origin.dueDate;
        const { data } = await api.options('productionLineId', '', head.value);
        if (token !== epoch || !isCurrentSession(session)) return;
        const selected = new Set(origin.lines);
        const entries = data.filter((option) => selected.has(option.value));
        if (!mayAppend.value || entries.length !== origin.lines.length) {
          message.warning(view('mpsId') ? '未能带入全部明细。已拆分的套装请在外协加工单选择子款制单，其他明细请核对款号范围与新增权限。' : '未能带入全部生产明细，请核对款号范围与明细新增权限');
          return;
        }
        const numbered = entries.map((entry) => ({ ...entry, take: view('available') ? entry.available : undefined }));
        if (numbered.some((entry) => entry.take != null && !validQuantity(entry.take))) {
          message.warning('所选明细包含已无可用量的生产行，请重新选择或在外协单按指定工序带入');
          return;
        }
        addSources(numbered);
        if (lines.value.length !== entries.length) return;
      }
      if (config.outside && input.sourceLineId && source.value && mayAppend.value) {
        // 从在外台账转单时，重查已过账来源行，不采用台账页面之前展示的可用量。
        const { data } = await api.options(reference, '', source.value);
        if (token !== epoch || !isCurrentSession(session) || !mayAppend.value) return;
        const entry = data.find((item) => item.value === input.sourceLineId);
        const take = view('available') ? entry?.available : undefined;
        if (!entry || (take != null && !validQuantity(take))) {
          message.warning('该领料行已不可用，请刷新在外台账后重新选择');
          return;
        }
        addSources([{ ...entry, take }]);
        if (!lines.value.length) return;
      }
      visible.value = true;
      if (input.sourceId && source.value && mayAppend.value && !input.sourceLineId) picking.value = true;
    } catch {
      if (token === epoch) reset();
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function headerIssue(key: string, issue: string) {
    if (noteKeys.includes(key)) tab.value = 'notes';
    else collapsed.value = false;
    message.warning((names[key] ?? key) + '，' + issue);
  }
  function lineIssue(row: Line, issue: string) {
    tab.value = row.lineType === 'BOM' ? 'BOM' : 'OUTPUT';
    const index = activeRows.value.indexOf(row);
    message.warning((tab.value === 'BOM' ? '用料' : '明细') + '第 ' + (index + 1) + ' 行，' + issue);
  }
  function decimalIssue(value: unknown) {
    return value != null && value !== '' && !/^\d{1,18}(?:\.\d{1,8})?$/.test(displayDecimal(value));
  }
  function buildPayload() {
    const old = original.value;
    for (const key of config.headers.filter(write)) {
      if (required(key) && (config.required.includes(key) || !old || old[key]) && !text(draft.value[key])?.trim()) {
        headerIssue(key, '请填写此项');
        return;
      }
      if (key === 'extraFee' && decimalIssue(draft.value[key])) {
        headerIssue(key, '应为非负数，最多 18 位整数、8 位小数');
        return;
      }
    }
    if (
      write('dueDate') &&
      view('date') &&
      text(draft.value.dueDate) &&
      text(draft.value.date) &&
      text(draft.value.dueDate)! < text(draft.value.date)!
    ) {
      headerIssue('dueDate', '不能早于业务日期');
      return;
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) {
      headerIssue(issue.key, issue.message);
      return;
    }
    const payload: DocumentRow = changes(draft.value, old, config.headers.filter(write));
    if (old) {
      payload.id = old.id;
      payload.version = old.version;
    }
    if (write('lines') && (!old || draftValue(old.lines) !== draftValue(lines.value))) {
      if (lines.value.length > 500) {
        message.warning('每单最多保存 500 行明细，请分单录入');
        return;
      }
      if (!outputs.value.length) {
        tab.value = 'OUTPUT';
        message.warning('请至少填写一行' + outputTitle);
        return;
      }
      const before = new Map((old?.lines ?? []).map((row) => [row.id, row]));
      const result: Line[] = [];
      for (const row of lines.value) {
        const prior = row.id ? before.get(row.id) : undefined;
        const keys = ['lineType', ...lineKeys(row.lineType === 'BOM')];
        for (const key of keys) {
          const mandatory = key === 'skuId' ? !prior || !!prior.skuId : required(key) || ['styleId', 'materialId', reference].includes(key);
          if (mandatory && !prior && !write(key)) {
            lineIssue(row, '没有' + names[key] + '填写权限');
            return;
          }
          if (!write(key)) continue;
          if (mandatory && !text(row[key])?.trim()) {
            lineIssue(row, '请填写' + names[key]);
            return;
          }
          if (key === 'quantity' && kind !== 'consume' && !validQuantity(row[key])) {
            lineIssue(row, '数量必须大于零');
            return;
          }
          if (['quantity', 'lossQuantity', 'price'].includes(key) && decimalIssue(row[key])) {
            lineIssue(row, names[key] + '应为非负数，最多 18 位整数、8 位小数');
            return;
          }
        }
        if (
          kind === 'consume' &&
          view('quantity') &&
          (view('lossQuantity') || !prior) &&
          (write('quantity') || write('lossQuantity')) &&
          !validConsumption(row.quantity, row.lossQuantity)
        ) {
          lineIssue(row, '实耗和损耗合计必须大于零');
          return;
        }
        result.push(changes(row, prior, keys.filter(write)));
      }
      const missing = rowFields.missing(draft.value, old, () => write('lines'));
      if (missing) {
        const number = /第 (\d+) 行/.exec(missing.message);
        if (number) tab.value = lines.value[Number(number[1]) - 1]?.lineType === 'BOM' ? 'BOM' : 'OUTPUT';
        message.warning(missing.message);
        return;
      }
      rowFields.prepare('lines', draft.value, old, result);
      payload.lines = result;
    }
    if (old && !extra.dirty.value && !Object.keys(payload).some((key) => !['id', 'version'].includes(key))) {
      message.info('没有需要保存的修改');
      return;
    }
    return extra.attach(payload);
  }
  function writeFailed(error: unknown) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    if ((e?.data?.code == null && e?.response?.status !== 403) || e?.data?.code === 30004 || e?.data?.code === 30038) {
      reset();
      emit('saved');
    }
  }
  async function save() {
    if (!editable.value || !visible.value || busy.value || !isCurrentSession(session) || (!!original.value && !dirty.value)) return;
    const token = epoch;
    busy.value = true;
    try {
      if (!extra.validate()) {
        collapsed.value = false;
        return;
      }
      const body = buildPayload();
      if (!body || !editable.value || !isCurrentSession(session)) return;
      try {
        await api.save(body, extra.design.actionConfig());
        if (token !== epoch || !isCurrentSession(session)) return;
        message.success('已保存草稿');
        reset();
        emit('saved');
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) writeFailed(error);
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function transition(key: string) {
    const row = original.value;
    if (readOnly.value || !row || !allowed(kind, row, key) || dirty.value || busy.value) return;
    const token = epoch;
    const submit = async () => {
      if (!allowed(kind, row, key) || dirty.value) return;
      busy.value = true;
      try {
        await transitionWithPlan(key, row, () => token === epoch && !dirty.value && !readOnly.value);
        if (token !== epoch || !isCurrentSession(session)) return;
        message.success('已' + actions[key]);
        reset();
        emit('saved');
      } catch (error) {
        if (!(error instanceof ApprovalStopped) && token === epoch && isCurrentSession(session)) writeFailed(error);
      } finally {
        if (token === epoch) busy.value = false;
      }
    };
    // 释放普通确认框的焦点，后续加工选批次仅保留一个模态层。
    ask('确认' + actions[key] + '「' + title.value + '」？', () => void submit(), ['void', 'delete', 'reverse'].includes(key));
  }
  async function transfer(target: Kind) {
    const row = original.value;
    if (readOnly.value || !row || !canTransfer(kind, target, row) || dirty.value || busy.value || !isCurrentSession(session)) return;
    reset();
    await nextTick();
    if (isCurrentSession(session) && canTransfer(kind, target, row)) emit('transfer', target, row);
  }
  watch(
    () => [
      user.permissionsReady,
      user.permissionVersion,
      user.fieldPermissionMap,
      can('query'),
      can('transfer'),
      ...config.headers.map(view),
      ...config.columns.map(view),
    ],
    reset
  );
  onBeforeUnmount(reset);
  defineExpose({ visible, busy, open, requestClose, close: requestClose });
</script>
<style scoped lang="less">
  :global(.record-panel.cooperation-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.cooperation-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .coop-sheet {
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
    .remark {
      grid-column: 1/-1;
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
  .coop-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .table-btn-block,
  .coop-actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 15px;
  }
  .coop-actions {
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
  .coop-sheet :deep(.archive-summary) {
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
