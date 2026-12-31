<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="saveIssue ? '装箱计划 · 核对保存结果' : plan?.number || (plan ? '装箱详情' : '新建装箱计划')"
    :initial-dock-width="920"
    :busy="busy"
    :dirty="dirty"
    :draft="{ mark, boxes: plan?.boxes, extensions: extra.design.values.value }"
    :save-changes="editable && !sourceBlocked && !uncertain ? save : undefined"
    :tracking-ready="extra.ready.value"
    @close="close"
  >
    <a-alert v-if="saveIssue" type="warning" show-icon :message="saveIssue" />
    <div v-else class="workbench">
      <RecordSection title="装箱计划">
        <template #meta>
          <a-tag v-if="plan?.status">{{ stages[plan.status] }}</a-tag>
          <span v-if="collapsed && plan && view('documentNumber')">{{ plan.documentNumber }}</span>
          <a-button v-if="plan" type="link" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
            {{ collapsed ? '展开计划' : '收起计划' }}
          </a-button>
        </template>
        <a-form v-show="!collapsed" layout="vertical" class="plan">
          <template v-if="!plan">
            <a-form-item label="来源类别" required>
              <a-select v-model:value="kind" :options="sourceKinds" :disabled="busy" placeholder="选择成品单据类型" @change="resetSource" />
            </a-form-item>
            <a-form-item label="来源单号" required>
              <a-input-search
                v-model:value.trim="keyword"
                :disabled="busy || !kind"
                :loading="finding"
                :maxlength="40"
                placeholder="输入单号后检索"
                @search="lookup(1)"
              />
            </a-form-item>
            <a-form-item label="每箱上限（件）" required
              ><a-input-number v-model:value="capacity" :min="1" :max="500" :precision="0" :disabled="busy"
            /></a-form-item>
            <div v-if="found" class="span">
              <a-alert v-if="!options.length" type="info" message="本页未找到可用的草稿或已审核单据，请翻页或核对单号和来源权限" />
              <a-radio-group v-else v-model:value="sourceId" :disabled="busy" class="candidates">
                <a-radio v-for="row in options" :key="row.id" :value="row.id">
                  {{ row.number }} · {{ states[row.status!] }} {{ row.warehouseName }}
                  <span v-if="candidateColumns.length" class="candidate-values">
                    <span v-for="column in candidateColumns" :key="column.key">
                      <span class="field-title">{{ column.title }}</span> {{ column.companyDisplay(row) }}
                    </span>
                  </span>
                </a-radio>
              </a-radio-group>
              <p v-if="checking" role="status"><a-spin size="small" /> 正在核对来源明细…</p>
              <a-alert v-else-if="sourceIssue || planHint" :type="sourceIssue ? 'warning' : 'info'" show-icon :message="sourceIssue || planHint">
                <template #action>
                  <a-button :disabled="busy" size="small" @click="checkSource(sourceId)">重新核对</a-button>
                </template>
              </a-alert>
              <ReferenceValues
                v-if="existingPlan && showCandidates() && view('number') && view('status')"
                source="stockPacking"
                label="已有装箱计划"
                :id="existingPlan.id"
                :enabled="true"
              />
              <ReferenceValues
                v-if="sourceId && !checking && !sourceIssue"
                :source="documentModule(kind)"
                label="已选来源单"
                :id="sourceId"
                :enabled="showCandidates()"
              />
              <a-pagination
                v-if="sourceTotal > PAGE_SIZE"
                size="small"
                :current="sourcePage"
                :page-size="PAGE_SIZE"
                :total="sourceTotal"
                :show-size-changer="false"
                :disabled="finding || busy"
                @change="lookup"
              />
            </div>
          </template>
          <template v-else>
            <a-form-item v-if="plan.kind" label="来源类别">{{ sources[plan.kind] }}</a-form-item>
            <a-form-item v-if="view('documentNumber')" label="来源单号">{{ plan.documentNumber }}</a-form-item>
            <a-form-item v-if="view('bundleCode') && plan.bundleCode" label="外箱码">{{ plan.bundleCode }}</a-form-item>
            <a-form-item v-if="view('quantity')" label="计划件数">{{ plan.quantity }}</a-form-item>
            <a-form-item v-if="view('capacity')" label="每箱上限">{{ plan.capacity }}</a-form-item>
          </template>
          <a-form-item v-if="view('mark')" label="唛头"
            ><a-input v-model:value="mark" :disabled="!writeMark || busy" :maxlength="200" allow-clear
          /></a-form-item>
        </a-form>
        <ReferenceValues
          v-if="plan && !collapsed"
          :source="documentModule(plan.kind)"
          label="来源单"
          :id="plan.documentId"
          :enabled="showDocument()"
        />
        <div v-show="!collapsed"><InlineFields :disabled="!editable || busy" :unsaved="dirty" /></div>
        <template v-if="!plan && writeBoxes">
          <RowSettings group="boxes" :disabled="busy || dirty" />
          <div v-if="rows.fields('boxes').length">新箱默认值（本次生成的每箱均适用）</div>
          <RowFields group="boxes" :row="boxDefaults" :editable="!busy" />
        </template>
      </RecordSection>
      <a-alert v-if="!plan" type="info" show-icon message="按库存明细逐行分箱，尾数独立成箱。生成计划后如需调整来源，请先撤销计划。" />
      <a-alert v-if="plan?.bundleCode" type="info" show-icon message="此计划已合箱。如需冲销，请回到列表按外箱码查询，勾选全部关联计划后解除合箱。" />
      <template v-if="plan">
        <a-tabs v-model:active-key="tab">
          <a-tab-pane v-if="view('boxes')" key="boxes" tab="箱贴与称重">
            <RecordTable
              ref="detailTable"
              v-bind="boxBindings"
              row-key="id"
              size="small"
              bordered
              :table-id="TABLE_ID_CONST.BUSINESS.STOCK_PACKING_LABELS"
              :columns="boxColumns"
              :data-source="boxes"
              :scroll="{ x: 'max-content', y: 'max(230px, 42dvh)' }"
              :pagination="false"
              :local-page="localPage"
              @local-rows="syncRows"
              @query-change="queryChanged"
            >
              <template #action>
                <a-button v-if="canChoose" type="primary" :disabled="busy || !boxList.current?.boxCode" @click="choose(boxList.current)">
                  进入扫码与稽查
                </a-button>
                <a-button v-if="canPrint" :disabled="busy || dirty" @click="preview(false)">预览箱贴</a-button>
                <a-button v-if="canPrint" :disabled="busy || dirty" @click="preview(true)">预览单件码</a-button>
                <RowSettings group="boxes" :disabled="busy || dirty" />
                <a-button v-if="detailTable?.hasQuery" :disabled="busy" @click="reveal(0)">清除查排</a-button>
              </template>
              <template #bodyCell="{ record, column, text }">
                <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="boxes" :editable="editable && writeBoxes && !busy" />
                <a-button v-else-if="column.dataIndex === 'boxCode' && canChoose" type="link" size="small" :disabled="busy || !text" @click="choose(record)">
                  {{ text }}
                </a-button>
                <a-tag v-else-if="column.dataIndex === 'boxStatus'">{{ seals[text] }}</a-tag>
                <span v-else-if="column.dataIndex === 'weight'">{{ text == null ? '—' : displayDecimal(text) }}</span>
              </template>
            </RecordTable>
            <div v-if="hasPages" class="query-table-page">
              <a-pagination
                :total="matched.length"
                :page-size="size"
                :current="page"
                :page-size-options="PAGE_SIZE_OPTIONS"
                :show-total="showTableTotal"
                show-size-changer
                show-less-items
                show-quick-jumper
                @change="switchPage"
              />
            </div>
          </a-tab-pane>
          <a-tab-pane v-if="canChoose" key="items" tab="扫码与稽查">
            <div class="controls">
              <a-input v-model:value.trim="boxCode" :maxlength="40" placeholder="扫描箱贴" :disabled="busy" allow-clear />
              <a-tag v-if="view('boxStatus') && current?.boxStatus">{{ seals[current.boxStatus] }}</a-tag>
              <span v-if="current && view('quantity')">{{ current.quantity }} 件</span>
              <span v-if="boxCode && !current">未匹配此计划下的箱贴</span>
            </div>
            <template v-if="current">
              <div v-if="pieceAccess && active && current.boxStatus === 'OPEN'" class="controls">
                <a-input
                  ref="scanInput"
                  v-model:value.trim="pieceCode"
                  :disabled="blocked"
                  :maxlength="40"
                  placeholder="扫描单件码后按回车装箱"
                  @press-enter="run('scan')"
                />
                <a-button
                  v-for="name in unitActions"
                  :key="name"
                  :disabled="blocked || !pieceCode"
                  :type="name === 'scan' ? 'primary' : 'default'"
                  @click="run(name)"
                  >{{ operations[name] }}</a-button
                >
              </div>
              <div v-if="active && current.boxStatus === 'OPEN' && canSeal" class="controls">
                <a-input-number
                  v-model:value="weight"
                  :disabled="blocked"
                  :string-mode="true"
                  :min="'0.001'"
                  :max="'999999999.999'"
                  :precision="3"
                  :formatter="decimalInput"
                  placeholder="毛重 (kg)"
                />
                <a-button :disabled="blocked || !weight" @click="run('seal')">称重封箱</a-button>
              </div>
              <div v-if="active && current.boxStatus !== 'OPEN' && permit('open') && view('weight') && view('openCount')" class="controls">
                <a-button :disabled="blocked" @click="run('open')">开箱</a-button>
                <span>开箱后需重新称重和稽查</span>
              </div>
              <template v-if="active && batchAction">
                <RowFields v-if="batchAction === 'regroup' && !targetBox && writeBoxes" group="boxes" :row="boxDefaults" :editable="!busy" />
                <a-textarea
                  v-model:value="scans"
                  :disabled="blocked"
                  :rows="3"
                  :placeholder="batchAction === 'inspect' ? '逐件复扫本箱全部单件码，每行一个' : '扫描要移出的件码，每行一个，原箱至少保留一件'"
                />
                <div class="controls">
                  <a-input
                    v-if="batchAction === 'regroup'"
                    v-model:value.trim="targetBox"
                    :maxlength="40"
                    :disabled="blocked"
                    placeholder="目标箱码，留空拆成新箱"
                  />
                  <a-button type="primary" :disabled="blocked || !scans.trim()" @click="run(batchAction)">{{ operations[batchAction] }}</a-button>
                </div>
              </template>
              <RecordTable
                @column-visibility="pieceAnchors.changed"
                v-if="view('pieces')"
                row-key="id"
                :table-id="TABLE_ID_CONST.BUSINESS.STOCK_PACKING_CODES"
                :columns="pieceColumns"
                :data-source="current.pieces ?? []"
                bordered
                size="small"
                :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: true }"
                :scroll="{ x: 'max-content' }"
              >
                <template #bodyCell="{ text }"
                  ><span v-if="typeof text === 'boolean'">{{ text ? '是' : '否' }}</span></template
                >
              </RecordTable>
            </template>
          </a-tab-pane>
          <a-tab-pane v-if="canPost" key="post" tab="扫码过账">
            <a-alert
              type="warning"
              show-icon
              :message="plan.kind === 'sale' ? '核对全单箱贴后，原销售出库单将过账扣减库存。' : '核对全单箱贴后，原入库单将过账增加库存。'"
              description="请先在库存单据中完成审核。所有箱贴均需通过稽查。"
            />
            <a-textarea v-model:value="shipment" class="shipment" :rows="5" :disabled="blocked" placeholder="扫描全部箱码，每行一个" />
            <a-button type="primary" :disabled="blocked || !shipment.trim()" @click="run('post')">{{
              plan.kind === 'sale' ? '扫码发货过账' : '扫码入库过账'
            }}</a-button>
          </a-tab-pane>
          <a-tab-pane v-if="view('status') && user.hasPermission('support:dataChangeLog:query')" key="history" tab="稽查记录">
            <a-list :data-source="history" size="small"
              ><template #renderItem="{ item }"
                ><a-list-item>{{ item.operation }} · {{ item.occurTime }}</a-list-item></template
              ></a-list
            >
          </a-tab-pane>
        </a-tabs>
      </template>
      <a-alert v-if="uncertain" type="warning" message="提交结果未确认，请重新打开计划核对后再操作" />
    </div>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">{{ editable && (!plan || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :disabled="uncertain || sourceBlocked || (!!plan && !dirty)" :loading="busy" @click="save">{{
          plan ? '保存' : '生成装箱计划'
        }}</a-button>
        <a-button v-for="name in saveIssue ? [] : planActions" :key="name" :disabled="blocked" :danger="name === 'reverse' || name === 'cancel'" @click="run(name)">{{
          operations[name]
        }}</a-button>
      </a-space>
    </template>
  </RecordPanel>
  <a-modal v-if="labels.length" :open="true" title="条码预览" :width="800" @cancel="labels = []">
    <ReferenceValues
      v-if="plan"
      :source="documentModule(plan.kind)"
      label="来源单"
      :id="plan.documentId"
      :enabled="canPrint && showDocument()"
    />
    <ReferenceValues v-if="plan" source="stockPacking" label="装箱计划" :id="plan.id" :enabled="canPrint && view('number')" />
    <div class="labels">
      <article v-for="label in visibleLabels" :key="label.code">
        <QRCode :value="label.code" type="svg" :bordered="false" color="#000" bg-color="#fff" :size="112" />
        <div>
          <strong>{{ label.code }}</strong>
          <div>{{ label.text }}</div>
          <div>{{ label.detail }}</div>
          <div v-for="column in labelItems.columns.value" :key="column.key" class="label-field">
            <span class="field-title">{{ column.title }}</span> {{ column.companyDisplay(label) }}
          </div>
        </div>
      </article>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="labels = []">关闭</a-button>
        <a-pagination v-model:current="labelPage" size="small" :total="labels.length" :page-size="PAGE_SIZE" :show-size-changer="false" show-quick-jumper />
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useSavedDetail } from '/@/components/business/stock/saved-detail';
  import { message, Modal, QRCode } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { documentModule } from './references';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import type { DetailRow } from '/@/components/business/design/row-columns';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import { can, canView, stockApi, states, type DocumentRow } from '/@/api/business/stock/stock-api';
  import { packingApi } from '/@/api/business/stock/packing/packing-api';
  import {
    activePacking,
    packingLabels,
    packingSourceIssue,
    scanList,
    type Plan,
    type PackingAction,
    type PackingKind,
    type Box,
    type Piece,
    type Label,
  } from '/@/api/business/stock/packing/packing-model';
  import { sources, stages, seals, operations, titles } from '/@/constants/business/stock/packing/packing-const';
  import type { Id } from '/@/types/id';

  const emit = defineEmits(['reloadList']);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const { saveIssue, blockSave, readSaved } = useSavedDetail(panel);
  const user = useUserStore();
  const view = (field: string) => user.canViewField('stockPacking', field);
  const permit = (action: string) => user.hasPermission('stock:packing:' + action);
  const visible = ref(false),
    collapsed = ref(false),
    checking = ref(false),
    sourceIssue = ref(''),
    planHint = ref(''),
    existingPlan = ref<Plan>(),
    busy = ref(false),
    uncertain = ref(false),
    finding = ref(false),
    found = ref(false);
  const kind = ref<PackingKind>(),
    sourceId = ref<Id>(),
    capacity = ref<number>(),
    options = ref<DocumentRow[]>([]);
  const keyword = ref(''),
    mark = ref(''),
    plan = ref<Plan>(),
    original = ref<Plan>();
  const tab = ref('boxes'),
    boxCode = ref(''),
    pieceCode = ref(''),
    scans = ref(''),
    targetBox = ref(''),
    shipment = ref('');
  const weight = ref<string>(),
    labels = ref<Label[]>([]),
    history = ref<{ occurTime: string; operation: string }[]>([]);
  const scanInput = ref<{ focus: () => void }>();
  const labelPage = ref(1);
  const visibleLabels = computed(() => labels.value.slice((labelPage.value - 1) * PAGE_SIZE, labelPage.value * PAGE_SIZE));
  const extra = useInlineFields('stockPacking');
  const rows = useRowColumns(extra.design);
  const sourcePage = ref(1),
    sourceTotal = ref(0);
  const boxDefaults = ref<DetailRow>({});
  const writeBoxes = computed(() => view('boxes') && user.canEditField(plan.value ? 'stockPacking' : 'stockPackingCreate', 'boxes'));
  const active = computed(() => plan.value?.status === 'DRAFT');
  const editable = computed(() => !saveIssue.value && permit('query') && (plan.value ? active.value && permit('update') : permit('add')));
  provideRowSheet(
    () => plan.value ?? {},
    (group) => group === 'boxes' && !!plan.value && editable.value && !busy.value && writeBoxes.value,
    () => original.value
  );
  const writeMark = computed(() => editable.value && view('mark') && user.canEditField(plan.value ? 'stockPacking' : 'stockPackingCreate', 'mark'));
  const sourceKinds = computed(() =>
    (Object.keys(sources) as PackingKind[])
      .filter((k) => can(k, 'query') && ['number', 'status', 'quantity', 'warehouseId', 'lines', 'skuId', 'unit'].every((field) => canView(k, field)))
      .map((value) => ({ value, label: sources[value] }))
  );
  const showDocument = () => visible.value && !saveIssue.value && permit('query') &&
    ['kind', 'documentNumber'].every(field => view(field) && extra.design.shown(field));
  const showCandidates = () => showDocument() && !plan.value && !collapsed.value && found.value &&
    !!kind.value && sourceKinds.value.some((option) => option.value === kind.value);
  const candidateDocs = useReferenceFields<DocumentRow>({
    source: () => documentModule(kind.value), label: '来源单', slot: 'document',
    rows: () => options.value, id: row => row.id, enabled: showCandidates,
  });
  const candidateWarehouses = useReferenceFields<DocumentRow>({
    source: 'basicWarehouse', label: '仓库', slot: 'warehouse',
    rows: () => options.value,
    id: row => typeof row.warehouseId === 'string' ? row.warehouseId : undefined,
    enabled: () => showCandidates() && !!kind.value && canView(kind.value, 'warehouseId'),
  });
  const candidateColumns = computed(() => [...candidateDocs.columns.value, ...candidateWarehouses.columns.value]);
  const dirty = computed(
    () => !saveIssue.value && (
      extra.dirty.value ||
      mark.value !== (original.value?.mark ?? '') ||
      (plan.value
        ? JSON.stringify(plan.value.boxes) !== JSON.stringify(original.value?.boxes)
        : !!sourceId.value || !!capacity.value || !!boxDefaults.value.rowExtensions))
  );
  const blocked = computed(() => busy.value || dirty.value || uncertain.value || !!saveIssue.value);
  const sourceBlocked = computed(() => !plan.value && (checking.value || !!sourceIssue.value));
  const current = computed(() => plan.value?.boxes?.find((b) => b.boxCode === boxCode.value));
  const pieceAccess = computed(() => ['pieces', 'pieceCode', 'quantity', 'stopped', 'packed', 'boxStatus'].every(view));
  const canSeal = computed(
    () =>
      permit('seal') && user.canEditField('stockPacking', 'weight') && ['quantity', 'weight', 'pieces', 'packed', 'stopped', 'boxStatus'].every(view)
  );
  const canPrint = computed(
    () =>
      permit('print') &&
      !!plan.value &&
      plan.value.status !== 'CANCELLED' &&
      ['status', 'boxes', 'boxCode', 'pieces', 'pieceCode', 'quantity', 'stopped'].every(view)
  );
  const canPost = computed(
    () =>
      active.value &&
      permit('post') &&
      !!plan.value?.kind &&
      can(plan.value.kind, 'post') &&
      ['boxes', 'boxCode', 'boxStatus', 'quantity', 'pieces', 'packed', 'stopped', 'weight'].every(view)
  );
  const unitActions = computed(() => (['scan', 'unpack', 'stop', 'start'] as const).filter(permit));
  const planActions = computed(() => {
    const enabled: PackingAction[] = active.value
      ? ['suspend', 'cancel']
      : plan.value?.status === 'HELD'
      ? ['resume', 'cancel']
      : plan.value?.status === 'POSTED' && !plan.value.bundleCode && plan.value.kind && can(plan.value.kind, 'reverse')
      ? ['reverse']
      : [];
    return enabled.filter(permit);
  });
  const batchAction = computed(() => {
    if (current.value?.boxStatus === 'OPEN' && permit('regroup') && pieceAccess.value && view('capacity')) return 'regroup';
    if (current.value?.boxStatus === 'SEALED' && permit('inspect') && ['pieces', 'pieceCode', 'quantity'].every(view)) return 'inspect';
    return undefined;
  });
  const visibleColumns = (keys: string[]) =>
    keys.filter(view).map((key) => ({ dataIndex: key, title: titles[key], width: key.endsWith('Code') || key === 'sku' ? 216 : 122 }));
  const boxColumns = computed(() => [
    ...visibleColumns(['boxCode', 'boxStatus', 'quantity', 'weight', 'openCount']).map((column) => {
      if (column.dataIndex === 'boxCode') return { ...column, configurable: false };
      if (column.dataIndex === 'boxStatus') return { ...column, headerValue: (row: Box) => seals[row.boxStatus ?? ''] ?? '' };
      return { ...column, ...detailHeader<Box>(true, (row) => Reflect.get(row, column.dataIndex)) };
    }),
    ...rows.columns('boxes'),
  ]);
  const boxes = computed(() => plan.value?.boxes ?? []);
  const canChoose = computed(() => permit('query') && view('boxes') && view('boxCode'));
  const { detailTable, page, size, offset, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } = useDetailPage(boxes);
  const currentBoxes = computed(() => matched.value.slice(offset.value, offset.value + size.value));
  const boxList = useRecordList<Box>(() => currentBoxes.value, { disabled: () => busy.value || !canChoose.value, open: choose });
  const boxBindings = computed(() => canChoose.value ? {
    ...boxList.table,
    rowSelection: {
      type: 'radio',
      selectedRowKeys: boxList.current ? [boxList.current.id] : [],
      getCheckboxProps: (row: Box) => ({ disabled: busy.value || !row.boxCode }),
      onChange(ids: Id[]) {
        if (!busy.value && canChoose.value) boxList.locate(ids[0]);
      },
    },
  } : {});
  watch([page, size], () => boxList.locate(undefined));
  // 单件码和货品规格均是快照。仅展示由库存来源行授权返回的款号，不按条码、箱贴或规格文本反查。
  const showItems = () => visible.value && !saveIssue.value && permit('query') && !!plan.value?.kind &&
    ['kind', 'boxes', 'pieces', 'sku'].every(view) && canView(plan.value.kind, 'skuId');
  const pieceAnchors = useReferenceAnchors();
  const pieceItems = useReferenceFields<Piece>({
    source: 'productItem', label: '款号', slot: 'piece', view: 'detail',
    enabled: () => tab.value === 'items' && canChoose.value && !!current.value && showItems() && pieceAnchors.visible('sku'),
    rows: () => current.value?.pieces ?? [],
    id: row => row.itemId,
  });
  const pieceColumns = computed(() => [
    ...visibleColumns(['pieceCode', 'sku', 'packed', 'stopped']),
    ...pieceItems.columns.value,
  ]);
  const labelItems = useReferenceFields<Label>({
    source: 'productItem', label: '款号', slot: 'label', view: 'detail',
    enabled: () => !!labels.value.length && canPrint.value && showItems() && visibleLabels.value.some(label => !!label.itemId),
    rows: () => visibleLabels.value,
    id: row => row.itemId,
  });
  let seq = 0;
  let request = 0;
  function resetSource() {
    request++;
    finding.value = false;
    found.value = false;
    options.value = [];
    sourceId.value = undefined;
  }
  watch(keyword, resetSource);
  watch(sourceId, checkSource, { flush: 'sync' });
  async function checkSource(id?: Id) {
    const token = ++request;
    const doc = options.value.find((row) => row.id === id);
    checking.value = false;
    sourceIssue.value = '';
    existingPlan.value = undefined;
    planHint.value = '';
    const type = kind.value;
    if (!id || !doc || !type || plan.value || busy.value || !visible.value) return;
    const session = captureSession();
    checking.value = true;
    try {
      const current = () => token === request && sourceId.value === id && type === kind.value && isCurrentSession(session);
      const { data } = await stockApi(type).detail(id);
      if (!current()) return;
      sourceIssue.value = packingSourceIssue(doc, data);
      // 只核对可见计划，不用同号记录推断另一仓库或其他部门的占用。最终唯一性由保存事务检查。
      if (sourceIssue.value || !showCandidates() || !view('status') || !doc.number) return;
      try {
        const { data: page } = await packingApi.page({ documentNumber: doc.number, pageNum: 1, pageSize: PAGE_SIZE });
        if (!current() || !showCandidates() || !view('status')) return;
        const active = activePacking(page.list, type, doc);
        if (active) {
          existingPlan.value = active;
          const number = view('number') && active.number ? ' ' + active.number : '';
          sourceIssue.value = '本单已有装箱计划' + number + '（' + stages[active.status!] + '），请从装箱列表继续办理，或先撤销原计划。';
        } else if (page.total > page.list.length) {
          planHint.value = `仅核对了前 ${page.list.length} 条可见计划，保存时将再次检查来源是否已占用。`;
        }
      } catch (error) {
        if (!current()) return;
        planHint.value = '未能核对已有装箱计划，保存时将检查来源是否已占用。';
        errorReporter.captureError(error);
      }
    } catch (error) {
      if (token !== request || !isCurrentSession(session)) return;
      sourceIssue.value = '未能核对来源明细，请重新检索并选择单据。';
      errorReporter.captureError(error);
    } finally {
      if (token === request) checking.value = false;
    }
  }
  function clearBoxInputs() {
    boxDefaults.value = {};
    weight.value = undefined;
    scans.value = '';
    pieceCode.value = '';
    targetBox.value = '';
  }
  function clearScans() {
    clearBoxInputs();
    shipment.value = '';
  }
  watch(boxCode, clearBoxInputs);
  function choose(box?: Box) {
    if (!visible.value || !canChoose.value || busy.value || !box?.boxCode || !currentBoxes.value.includes(box)) return;
    const code = box.boxCode;
    const enter = () => {
      if (!visible.value || !canChoose.value || busy.value || !currentBoxes.value.includes(box)) return;
      boxList.locate(box.id);
      boxCode.value = code;
      tab.value = 'items';
      void nextTick(() => scanInput.value?.focus());
    };
    if (code !== boxCode.value && (pieceCode.value || scans.value || targetBox.value || weight.value || boxDefaults.value.rowExtensions)) {
      Modal.confirm({
        title: '切换到箱贴 ' + code + '？',
        content: '切换会清除当前箱未提交的扫码、称重和重组内容。',
        okText: '切换箱贴',
        cancelText: '取消',
        onOk: enter,
      });
    } else enter();
  }
  function close() {
    seq++;
    saveIssue.value = '';
    boxList.locate(undefined);
    reveal(0);
    collapsed.value = false;
    visible.value = false;
    busy.value = false;
    uncertain.value = false;
    plan.value = undefined;
    original.value = undefined;
    history.value = [];
    labels.value = [];
    kind.value = undefined;
    capacity.value = undefined;
    mark.value = '';
    keyword.value = '';
    tab.value = 'boxes';
    boxCode.value = '';
    resetSource();
    clearScans();
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], close);
  onBeforeUnmount(close);
  async function lookup(page: number) {
    if (!kind.value || finding.value) return;
    resetSource();
    const token = ++request,
      session = captureSession();
    finding.value = true;
    try {
      const { data } = await stockApi(kind.value).page({ pageNum: page, pageSize: PAGE_SIZE, keyword: keyword.value });
      if (token !== request || !isCurrentSession(session)) return;
      options.value = data.list.filter((row) => !!row.number && !!row.id && row.version != null && ['DRAFT', 'APPROVED'].includes(row.status ?? ''));
      sourcePage.value = page;
      sourceTotal.value = data.total;
      found.value = true;
    } catch (error) {
      if (token === request) errorReporter.captureError(error);
    } finally {
      if (token === request) finding.value = false;
    }
  }
  async function applyPlan(data: Plan, current: () => boolean, afterSave = false) {
    await extra.load(data.id, data.version, false, data, data.status === 'DRAFT' && permit('update'), afterSave);
    if (!current() || !permit('query') || !extra.ready.value || extra.problem.value) return false;
    plan.value = data;
    original.value = JSON.parse(JSON.stringify(data));
    mark.value = data.mark ?? '';
    if (!afterSave) clearScans();
    else if (boxCode.value && !data.boxes?.some(box => box.boxCode === boxCode.value)) boxCode.value = '';
    if (tab.value === 'post' && !canPost.value) tab.value = 'boxes';
    if (tab.value === 'history') await loadHistory();
    return current();
  }
  async function detail(id: Id, token: number) {
    const session = captureSession();
    const current = () => seq === token && isCurrentSession(session);
    const { data } = await packingApi.detail(id);
    if (!current()) return;
    if (!data || data.id !== id || data.version == null || !(await applyPlan(data, current))) throw new Error('装箱计划已变化，请重新打开');
  }
  async function open(id?: Id) {
    if (busy.value || !permit('query')) return;
    close();
    const token = ++seq;
    busy.value = true;
    try {
      if (id) await detail(id, token);
      else await extra.load();
      if (seq === token && permit('query') && extra.ready.value && !extra.problem.value) visible.value = true;
    } catch (error) {
      if (seq === token) errorReporter.captureError(error);
    } finally {
      if (seq === token) busy.value = false;
    }
  }
  async function loadHistory() {
    if (!plan.value || !user.hasPermission('support:dataChangeLog:query')) return;
    const token = seq,
      session = captureSession();
    const { data } = await packingApi.history(plan.value.id);
    if (token === seq && isCurrentSession(session)) history.value = data;
  }
  watch(tab, (key) => {
    if (key === 'history') void loadHistory();
  });
  async function preview(units: boolean) {
    if (!plan.value || !canPrint.value || blocked.value) return;
    const token = seq,
      session = captureSession();
    busy.value = true;
    try {
      const { data } = await packingApi.labels(plan.value.id);
      if (token !== seq || !isCurrentSession(session)) return;
      if (data.id !== plan.value.id || data.version !== plan.value.version) {
        message.warning('计划已变化，请重新打开');
        return;
      }
      labelPage.value = 1;
      labels.value = packingLabels(data, units);
      if (!labels.value.length) message.info('当前没有可预览的有效标签');
    } finally {
      if (token === seq) busy.value = false;
    }
  }
  async function submit(send: () => ReturnType<typeof packingApi.create>, focus = false) {
    const token = seq,
      session = captureSession();
    let committed = false;
    try {
      const { data } = await send();
      if (token !== seq || !isCurrentSession(session)) return;
      committed = true;
      emit('reloadList');
      await detail(data, token);
      if (token !== seq) return;
      message.success('操作成功');
      if (focus) void nextTick(() => scanInput.value?.focus());
    } catch (error) {
      // 错码等明确的业务拒绝允许就地更正。写成功但详情获取失败也必须先刷新，不能重放。
      const replied = error && typeof error === 'object' && (('status' in error && 'data' in error) || ('response' in error && error.response));
      if (token === seq && (committed || !replied)) {
        uncertain.value = true;
        emit('reloadList');
      }
      if (token === seq) errorReporter.captureError(error);
    }
  }
  async function persist(send: () => ReturnType<typeof packingApi.create>) {
    const token = seq, session = captureSession();
    const current = () => token === seq && visible.value && isCurrentSession(session);
    const restore = panel.value?.captureScroll?.();
    const previous = original.value;
    if (!current() || !editable.value) return false;
    try {
      const saved = await send();
      const ok = await readSaved({
        id: saved?.data,
        previous,
        current,
        canRead: () => permit('query'),
        read: packingApi.detail,
        apply: detail => applyPlan(detail, current, true),
        restore,
        success: previous ? '已保存装箱计划' : '已生成装箱计划',
      });
      if (current()) emit('reloadList', ok ? saved?.data : undefined);
      return ok;
    } catch (error) {
      if (!current()) return false;
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      if ((e?.data?.code == null && e?.response?.status !== 403) || [30004, 30038].includes(e?.data?.code ?? 0)) {
        blockSave('装箱计划保存结果尚未确认，请关闭后从列表核对，勿重复提交。');
        emit('reloadList');
      }
      errorReporter.captureError(error);
      return false;
    }
  }
  async function save() {
    if (!visible.value || !editable.value || busy.value || uncertain.value || sourceBlocked.value || (plan.value && !dirty.value)) return false;
    const token = seq;
    busy.value = true;
    try {
      if (!extra.validate()) return;
      const item = plan.value;
      const value = writeMark.value ? mark.value : undefined;
      if (!item) {
        const doc = options.value.find((row) => row.id === sourceId.value);
        if (!kind.value || !doc || !capacity.value) {
          message.warning('请检索并选择来源，填写每箱上限');
          return;
        }
        const issue = rows.missing({ boxes: [boxDefaults.value] }, undefined, () => writeBoxes.value);
        if (issue) {
          message.warning(issue.message);
          return;
        }
        const input = extra.attach({
          kind: kind.value,
          documentId: doc.id,
          documentVersion: doc.version,
          capacity: capacity.value,
          mark: value,
          boxDefaults: writeBoxes.value ? boxDefaults.value.rowExtensions : undefined,
        });
        return await persist(() => packingApi.create(input));
      } else {
        const issue = rows.missing(item, original.value, () => editable.value && writeBoxes.value);
        if (issue) {
          message.warning(issue.message);
          return;
        }
        const boxes = writeBoxes.value ? item.boxes?.map((box) => ({ id: box.id })) : undefined;
        if (boxes) rows.prepare('boxes', item, original.value, boxes);
        const input = extra.attach({ id: item.id, version: item.version, mark: value, boxes });
        return await persist(() => packingApi.update(input));
      }
    } finally {
      if (seq === token) busy.value = false;
    }
  }
  async function run(name: PackingAction) {
    const item = plan.value;
    if (!item || blocked.value || !permit(name)) return;
    busy.value = true;
    try {
      if (['post', 'reverse', 'cancel', 'open', 'regroup'].includes(name)) {
        const confirmed = await new Promise<boolean>((resolve) =>
          Modal.confirm({
            title: '确认' + operations[name] + '？',
            content: name === 'post' || name === 'reverse' ? '将同时变更来源单和实际库存。' : '操作会更新当前计划与箱贴状态。',
            onOk: () => resolve(true),
            onCancel: () => resolve(false),
          })
        );
        if (!confirmed || plan.value !== item) return;
      }
      const payload = {
        id: item.id,
        version: item.version,
        boxCode: boxCode.value || undefined,
        pieceCode: pieceCode.value || undefined,
        targetBox: name === 'regroup' ? targetBox.value : undefined,
        boxDefaults: name === 'regroup' && !targetBox.value && writeBoxes.value ? boxDefaults.value.rowExtensions : undefined,
        weight: name === 'seal' ? weight.value : undefined,
        codes: name === 'post' ? scanList(shipment.value) : name === 'regroup' || name === 'inspect' ? scanList(scans.value) : undefined,
      };
      await submit(() => packingApi.action(name, payload), name === 'scan');
    } finally {
      busy.value = false;
    }
  }
  defineExpose({ open, visible, busy, requestClose: () => panel.value?.requestClose() });
</script>
<style scoped>
  .workbench {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    min-width: 0;
  }
  .plan {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(196px, 100%), 1fr));
    gap: 0 14px;
  }
  .span {
    grid-column: 1/-1;
    margin-bottom: 12px;
  }
  .candidates {
    display: grid;
    gap: 8px;
    max-height: 34dvh;
    overflow: auto;
  }
  .candidates :deep(.ant-radio-wrapper) {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .candidate-values {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    font-size: 12px;
  }
  .label-field {
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .field-title {
    color: var(--ant-color-text-secondary, #68677b);
  }
  .controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin: 10px 0;
  }
  .controls .ant-input,
  .controls .ant-input-number {
    width: min(256px, 100%);
  }
  .shipment {
    margin: 14px 0;
  }
  .labels {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(auto-fit, minmax(min(330px, 100%), 1fr));
    max-height: 62vh;
    overflow: auto;
  }
  .labels article {
    display: flex;
    align-items: center;
    gap: 10px;
    border: 1px solid var(--di-line);
    padding: 8px;
    overflow-wrap: anywhere;
  }
</style>
