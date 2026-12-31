<template>
  <RecordPanel
    ref="panel"
    :open="opened"
    :title="creating && !savedWarning ? '新建待摊单' : sheet.number || '成本分摊'"
    :navigation="creating ? undefined : navigation"
    :busy="busy"
    :dirty="dirty"
    :draft="draft"
    :change-labels="labels"
    :tracking-ready="ready"
    @close="opened = false"
  >
    <a-spin :spinning="busy">
      <a-alert v-if="savedWarning" type="warning" show-icon :message="savedWarning" />
      <a-alert v-else-if="failed" type="error" show-icon message="未能读取分摊单或来源，请检查授权后重试" />
      <a-form v-else-if="ready" layout="vertical" :model="draft" :disabled="busy || stale">
        <a-card size="small" :bordered="false">
          <template #title>
            <a-space wrap>
              <a-button v-if="!creating" type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开' : '收起' }}主单</a-button>
              <a-tag v-if="sheet.status">{{ states[sheet.status] }}</a-tag>
              <a-popover v-if="sheet.history && view('history')" title="最近 100 条操作" trigger="click">
                <template #content>
                  <div style="max-height: 40vh; overflow: auto">
                    <a-empty v-if="!sheet.history.length" description="暂无操作历史" />
                    <div v-for="(event, index) in sheet.history" :key="index">{{ event.occurTime }} · {{ event.operation }}</div>
                  </div>
                </template>
                <a-button type="link">操作历史</a-button>
              </a-popover>
              <strong v-if="sheet.amount != null">待摊 {{ displayDecimal(sheet.amount) }} 元</strong>
            </a-space>
          </template>
          <template #extra><DesignTools :disabled="busy || dirty || stale" :id="sheet.id" :anchors="[{ value: 'record', label: '主单' }]" /></template>
          <a-row v-show="!collapsed" :gutter="16">
            <a-col v-if="view('date')" :xs="24" :sm="12" :xl="8">
              <a-form-item label="归属日期" :required="creating">
                <a-date-picker v-if="creating" v-model:value="sheet.date" value-format="YYYY-MM-DD" style="width: 100%" />
                <span v-else>{{ sheet.date }}</span>
              </a-form-item>
            </a-col>
            <a-col v-if="view('subject')" :xs="24" :sm="12" :xl="8">
              <a-form-item label="费用科目" :required="creating">
                <a-input v-if="creating" v-model:value="sheet.subject" :maxlength="100" placeholder="例如车间管理费" />
                <span v-else>{{ sheet.subject }}</span>
              </a-form-item>
            </a-col>
            <a-col v-if="view('expense')" :xs="24" :sm="12" :xl="8">
              <a-form-item label="待摊费用（不含工资）" :required="creating">
                <a-input-number
                  v-if="creating"
                  v-model:value="sheet.expense"
                  :min="0"
                  :precision="2"
                  :string-mode="true"
                  :formatter="decimalInput"
                  style="width: 100%"
                />
                <span v-else>{{ displayDecimal(sheet.expense) }}</span>
              </a-form-item>
            </a-col>
            <a-col v-if="creating && canWage" :xs="24" :md="12">
              <a-form-item label="本月已结转工资单">
                <a-select
                  :value="sheet.wageId"
                  :loading="loadingWages"
                  @change="chooseWage"
                  :disabled="busy || !choosingWage"
                  allow-clear
                  show-search
                  :filter-option="false"
                  placeholder="按工资单号搜索，可不选"
                  :options="wages"
                  :virtual="!wageOptions.columns.value.length"
                  @dropdown-visible-change="pickingWage = $event"
                  @focus="loadWages('')"
                  @search="loadWages"
                >
                  <template #option="{ label, value }">
                    {{ label }}
                    <small v-for="field in wageOptions.columns.value" :key="field.key" class="reference-option">
                      {{ field.title }} {{ field.companyDisplay({ label, value }) }}
                    </small>
                  </template>
                </a-select>
                <ReferenceValues v-if="sheet.wageId" source="workpaySheet" label="工资单" :id="sheet.wageId" :enabled="choosingWage" />
              </a-form-item>
            </a-col>
            <a-col v-if="sheet.wageNumber && canReadWage" :xs="24" :md="12">
              <a-form-item label="工资单与金额">
                {{ sheet.wageNumber }} · {{ displayDecimal(sheet.wageAmount) }} 元
                <ReferenceValues
                  v-if="sheet.wageId && !creating"
                  source="workpaySheet"
                  label="工资单"
                  :id="sheet.wageId"
                  :enabled="referencesReady && !collapsed && canReadWage"
                />
              </a-form-item>
            </a-col>
            <a-col v-if="!creating && view('adjustment')" :xs="24" :md="12">
              <a-form-item label="调账">{{ displayDecimal(sheet.adjustment) }} {{ view('reason') ? sheet.reason : '' }}</a-form-item>
            </a-col>
            <a-col v-if="!creating && view('byQuantity')" :xs="24" :md="12">
              <a-form-item label="分摊依据">{{ sheet.byQuantity ? '制造数量' : '分摊前成本' }}</a-form-item>
            </a-col>
            <a-col v-if="view('remark') && design.shown('remark')" :span="24">
              <a-form-item label="备注" :required="editable && edit('remark') && isRequired(design.schema.value?.appearance, 'remark')">
                <a-textarea v-if="editable && edit('remark')" v-model:value="sheet.remark" :maxlength="500" :rows="2" />
                <span v-else>{{ sheet.remark || '—' }}</span>
              </a-form-item>
            </a-col>
            <FieldSlot after="record" :disabled="!editable || busy || stale" />
          </a-row>
        </a-card>
        <a-card v-if="!creating && view('projects')" size="small" :bordered="false" class="projects">
          <a-tabs :active-key="tab" @change="switchTab">
            <a-tab-pane key="update" tab="制造项目">
              <a-space wrap>
                <a-button v-if="canAccumulate" :disabled="busy || dirty" @click="toggleAllocations">
                  {{ allocations ? '收起月末归集' : '查看月末归集' }}
                </a-button>
                <RowSettings group="projects" :disabled="busy || dirty || stale" />
              </a-space>
              <a-alert
                v-if="canAccumulate && allocations"
                type="info"
                show-icon
                :message="`截至 ${sheet.date?.slice(0, 7)} 月末，按当前权限汇总同一制单、同一核算版本的有效结转。累计额含本月，独立项目不跨单合并。`"
              />
              <RecordTable
                @column-visibility="rowAnchors.changed"
                row-key="id"
                size="small"
                bordered
                :columns="columns"
                :table-id="TABLE_ID_CONST.BUSINESS.COST_SHARE_PROJECT"
                :pagination="false"
                :data-source="projectRows"
                :scroll="{ x: 'max-content' }"
              >
                <template #bodyCell="{ column, text, record }">
                  <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="projects" :editable="!busy && !stale && editable && edit('projects')" />
                  <template v-else-if="column.align === 'right'">{{ text == null ? '—' : displayDecimal(text) }}</template>
                  <template v-else>{{ text || '—' }}</template>
                </template>
                <template #emptyText>暂无可见的制造项目</template>
              </RecordTable>
            </a-tab-pane>
            <a-tab-pane v-if="can('append')" key="append" tab="追加项目">
              <a-form-item label="项目来源">
                <a-radio-group v-model:value="fromMps">
                  <a-radio-button :value="false" :disabled="!independent">独立制造项目</a-radio-button>
                  <a-radio-button :value="true" :disabled="!canMps">已确认制单</a-radio-button>
                </a-radio-group>
              </a-form-item>
              <a-form-item v-if="fromMps" required label="制单">
                <a-select
                  :value="item.mpsId"
                :disabled="busy || !choosingOrder"
                :loading="loadingOrders"
                @change="chooseOrder"
                  allow-clear
                  show-search
                  :filter-option="false"
                  placeholder="输入制单号查询"
                  :options="orders"
                  :virtual="!orderOptions.columns.value.length"
                  @dropdown-visible-change="pickingOrder = $event"
                  @focus="loadOrders('')"
                  @search="loadOrders"
                >
                  <template #option="{ label, value }">
                    {{ label }}
                    <small v-for="field in orderOptions.columns.value" :key="field.key" class="reference-option">
                      {{ field.title }} {{ field.companyDisplay({ label, value }) }}
                    </small>
                  </template>
                </a-select>
                <ReferenceValues v-if="item.mpsId" source="mpsOrder" label="制单" :id="item.mpsId" :enabled="choosingOrder" />
              </a-form-item>
              <a-row v-else :gutter="16">
                <a-col :xs="24" :md="8"
                  ><a-form-item label="项目名称" required><a-input v-model:value="item.project" :maxlength="120" /></a-form-item
                ></a-col>
                <a-col :xs="24" :md="8"
                  ><a-form-item label="制造数量" required
                    ><a-input-number
                      v-model:value="item.quantity"
                      :string-mode="true"
                      :precision="4"
                      :formatter="decimalInput"
                      :min="0"
                      style="width: 100%" /></a-form-item
                ></a-col>
                <a-col :xs="24" :md="8"
                  ><a-form-item label="分摊前成本" required
                    ><a-input-number
                      v-model:value="item.cost"
                      :string-mode="true"
                      :precision="4"
                      :min="0"
                      :formatter="decimalInput"
                      style="width: 100%" /></a-form-item
                ></a-col>
              </a-row>
              <a-form-item v-if="lineAdd('quote')" label="对比报价单价（本币）">
                <a-input-number v-model:value="item.quote" :min="0" :precision="4" :string-mode="true" :formatter="decimalInput" />
              </a-form-item>
              <RowFields :row="item" group="projects" :editable="!busy && !stale" />
            </a-tab-pane>
            <a-tab-pane v-if="can('recalculate')" key="recalculate" tab="重算">
              <a-form-item label="分摊依据">
                <a-radio-group v-model:value="byQuantity"
                  ><a-radio :value="true">制造数量</a-radio><a-radio :value="false">分摊前成本</a-radio></a-radio-group
                >
              </a-form-item>
            </a-tab-pane>
            <a-tab-pane v-if="can('adjust')" key="adjust" tab="调账">
              <a-form-item label="调整额（覆盖原调账，调减填负数）" required
                ><a-input-number v-model:value="adjustment" :precision="2" :string-mode="true" :formatter="decimalInput"
              /></a-form-item>
              <a-form-item label="调账原因" required><a-textarea v-model:value="reason" :maxlength="300" /></a-form-item>
            </a-tab-pane>
          </a-tabs>
        </a-card>
      </a-form>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ dirty || (creating && !savedWarning) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="ready && (creating || can(tab))" type="primary" :loading="busy" :disabled="stale" @click="save">{{ button }}</a-button>
        <a-popconfirm
          v-for="op in transitions"
          :key="op"
          :title="'确认' + actions[op] + '本单？'"
          :disabled="busy || dirty || stale"
          @confirm="submit(op)"
        >
          <a-button :disabled="busy || dirty || stale" :danger="op === 'reverse' || op === 'cancel'">{{ actions[op] }}</a-button>
        </a-popconfirm>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, ref, watch, nextTick, onBeforeUnmount } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { compareNumber, decimalInput, displayDecimal } from '/@/lib/decimal';
  import { referenceId } from '/@/components/business/workforce/references';
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useDesign, fieldIssue } from '/@/components/business/design/page-design';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import DesignTools from '/@/components/business/design/design-tools.vue';
  import FieldSlot from '/@/components/business/design/field-slot.vue';
  import { workpayApi } from '/@/api/business/workpay/sheet/sheet-api';
  import { costApi } from '/@/api/business/cost/cost-api';
  import { costAccess, type CostRow } from '/@/api/business/cost/cost-model';
  import { costShareApi } from '/@/api/business/cost/share/share-api';
  import {
    headings,
    projectHeadings,
    allocationHeadings,
    withAllocations,
    actions,
    states,
    allowed,
    newProject,
    type Action,
    type Change,
    type Sheet,
    type Project,
  } from '/@/api/business/cost/share/share-model';

  defineProps<{ navigation: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore(),
    design = useDesign(),
    rowFields = useRowColumns();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const opened = ref(false),
    busy = ref(false),
    failed = ref(false),
    savedWarning = ref(''),
    ready = ref(false),
    stale = ref(false),
    collapsed = ref(false);
  const sheet = ref<Partial<Sheet>>({}),
    original = ref<Partial<Sheet>>({}),
    item = ref<Project>({});
  const tab = ref<Action>('update'),
    byQuantity = ref(true),
    fromMps = ref(false),
    adjustment = ref<string>(),
    reason = ref('');
  const creating = computed(() => !sheet.value.id);
  const view = (key: string) => user.canViewField('costShare', key);
  const lineView = (key: string) => user.canViewField('costShareProject', key);
  const edit = (key: string) => view(key) && user.canEditField(creating.value ? 'costShareCreate' : 'costShare', key);
  const lineAdd = (key: string) => lineView(key) && user.canEditField('costShareProjectCreate', key);
  const independent = computed(() => ['project', 'quantity', 'cost'].every(lineAdd));
  const access = costAccess(user);
  const canMps = computed(
    // 追加时按实时核算可操作权限核对。核算列表里的已确认快照本身不能证明仍可分摊。
    () => lineAdd('mpsId') && lineView('number') && canQueryItem(user) && access.allowed() &&
      ['number', 'confirmed', 'changed', 'issues', 'totalQuantity', 'totalAmount', 'unitCost'].every(access.view) &&
      ['kind', 'kindCode', 'sourceNo', 'name', 'quantity', 'price', 'amount', 'issue'].every(access.line)
  );
  const allocations = ref<Project[]>();
  const canAccumulate = computed(
    () =>
      sheet.value.status === 'POSTED' &&
      sheet.value.projects?.some((row) => row.mpsId) &&
      user.hasPermission('cost:share:query') &&
      access.allowed() &&
      ['date', 'status', 'projects', 'expense', 'adjustment', 'amount', 'byQuantity'].every(view) &&
      ['mpsId', 'number', 'quantity', 'cost', 'allocated'].every(lineView) &&
      (lineView('monthAllocated') || lineView('cumulativeAllocated'))
  );
  const projectRows = computed(() => {
    const rows = sheet.value.projects ?? [];
    return canAccumulate.value && allocations.value ? withAllocations(rows, allocations.value) : rows;
  });
  const canReadWage = computed(
    () =>
      view('date') &&
      view('wageId') &&
      view('wageNumber') &&
      view('wageAmount') &&
      user.hasPermission('workpay:sheet:query') &&
      user.hasPermission('personnel:employee:query') &&
      user.canViewField('personnelEmployee', 'name') &&
      ['number', 'month', 'status', 'amount', 'employeeId'].every((k) => user.canViewField('workpaySheet', k))
  );
  const canWage = computed(() => canReadWage.value && edit('wageId'));
  function can(op: Action) {
    if (!user.hasPermission('cost:share:' + op) || !allowed(sheet.value.status).includes(op)) return false;
    if (!['projects', 'amount', 'expense', 'adjustment', 'byQuantity', 'status'].every(view) || !['quantity', 'cost', 'allocated'].every(lineView))
      return false;
    if (op === 'adjust') return edit('adjustment') && edit('reason');
    if (op === 'recalculate') return edit('byQuantity');
    if (op === 'append') return edit('projects') && (independent.value || canMps.value);
    return true;
  }
  const transitions = computed(() => (['approve', 'revoke', 'post', 'reverse', 'cancel'] as Action[]).filter(can));
  const editable = computed(() => creating.value || (tab.value === 'update' && can('update')));
  provideRowSheet(
    () => sheet.value,
    (group) => group === 'projects' && editable.value && edit('projects'),
    () => original.value
  );
  const button = computed(() => (creating.value ? '生成待摊单' : actions[tab.value]));
  const referencesReady = computed(() => opened.value && ready.value && !failed.value && !stale.value && user.hasPermission('cost:share:query'));
  const rowAnchors = useReferenceAnchors();
  const projectOrders = useReferenceFields<Project>({
    source: 'mpsOrder',
    slot: 'shareOrder',
    label: '制单',
    view: 'detail',
    rows: () => projectRows.value,
    id: (row) => row.number ? row.mpsId : undefined,
    enabled: () => referencesReady.value && !creating.value && tab.value === 'update' && view('projects') && rowAnchors.visible('number') &&
      ['mpsId', 'number', 'cost', 'quantity'].every(lineView) && access.allowed() && access.view('number'),
  });
  const columns = computed(() => {
    const { number, ...remaining } = projectHeadings;
    const visible = canAccumulate.value && allocations.value ? { number, ...allocationHeadings, ...remaining } : projectHeadings;
    const fixedColumns = Object.entries(visible)
      .filter(([key]) => lineView(key) && (key !== 'cumulativeUnitCost' || (lineView('unitCost') && lineView('cumulativeAllocated'))))
      .map(([dataIndex, title]) => ({
        dataIndex,
        title,
        width: ['number', 'project', 'cumulativeAllocated'].includes(dataIndex) ? 180 : 146,
        align: ['number', 'project'].includes(dataIndex) ? undefined : ('right' as const),
      }));
    return [...fixedColumns, ...rowFields.columns('projects'), ...projectOrders.columns.value];
  });
  const labels = {
    ...headings,
    projects: '项目动态字段',
    item: '新增项目',
    reason: '调账原因',
    extensions: '动态字段',
    wageId: '工资单',
    byQuantity: '分摊依据',
  };
  const draft = computed(() => ({
    ...sheet.value,
    item: item.value,
    extensions: design.patch.value,
    reason: reason.value,
    byQuantity: byQuantity.value,
    adjustment: adjustment.value,
  }));
  const edited = computed(() => JSON.stringify(sheet.value) !== JSON.stringify(original.value) || Object.keys(design.patch.value).length > 0);
  const changed = computed(() => Object.values(item.value).some((v) => v != null && v !== ''));
  const adjusted = computed(() => reason.value !== (sheet.value.reason ?? '') || adjustment.value !== sheet.value.adjustment);
  const recalculated = computed(() => byQuantity.value !== (sheet.value.byQuantity ?? true));
  const dirty = computed(() => ready.value && !stale.value && (edited.value || changed.value || adjusted.value || recalculated.value));
  function switchTab(next: string | number) {
    if (busy.value || stale.value) return;
    if (dirty.value) return message.info('请先保存当前页签，或取消并放弃修改');
    tab.value = next as Action;
  }
  type DisplayOption = { label: string; value: Id };
  type Option = DisplayOption & { generation: number; version: number; revision?: number };
  const loadingWages = ref(false), loadingOrders = ref(false);
  const wages = ref<Option[]>([]),
    orders = ref<Option[]>([]);
  const pickingWage = ref(false),
    pickingOrder = ref(false);
  const choosingWage = computed(() => referencesReady.value && creating.value && !!sheet.value.date && canWage.value && user.hasPermission('cost:share:add'));
  const choosingOrder = computed(() => referencesReady.value && tab.value === 'append' && fromMps.value && can('append') && canMps.value);
  const wageOptions = useReferenceFields<DisplayOption>({
    source: 'workpaySheet',
    slot: 'shareWageOption',
    label: '工资单',
    rows: () => wages.value,
    id: (row) => row.value,
    enabled: () => choosingWage.value && pickingWage.value && wages.value.length > 0,
  });
  const orderOptions = useReferenceFields<DisplayOption>({
    source: 'mpsOrder',
    slot: 'shareOrderOption',
    label: '制单',
    rows: () => orders.value,
    id: (row) => row.value,
    enabled: () => choosingOrder.value && pickingOrder.value && orders.value.length > 0,
  });
  let wageSeq = 0,
    orderSeq = 0,
    sequence = 0;
  const wageMonth = computed(() => sheet.value.date?.slice(0, 7));
  function clearWages() {
    wageSeq++;
    loadingWages.value = pickingWage.value = false;
    wages.value = [];
    if (creating.value) delete sheet.value.wageId;
  }
  function clearOrders() {
    orderSeq++;
    loadingOrders.value = pickingOrder.value = false;
    orders.value = [];
    delete item.value.mpsId;
  }
  // 月份或来源切换不清手填项目和备注。隐藏的来源不能在切回时自动复活。
  watch(wageMonth, clearWages, { flush: 'sync' });
  watch(choosingWage, (on) => { if (!on) clearWages(); }, { flush: 'sync' });
  watch(choosingOrder, (on) => { if (!on) clearOrders(); }, { flush: 'sync' });
  const unique = (rows: Option[]) => {
    const ids = new Set(rows.map((row) => row.value));
    return ids.size === rows.length ? rows : [];
  };
  async function loadWages(number: string) {
    const month = wageMonth.value;
    if (!choosingWage.value || busy.value || !month) return;
    const token = ++wageSeq, session = captureSession();
    wages.value = [];
    loadingWages.value = true;
    try {
      const { data } = await workpayApi.page({ pageNum: 1, pageSize: PAGE_SIZE, month, status: 'POSTED', number });
      if (!isCurrentSession(session) || token !== wageSeq || !choosingWage.value || month !== wageMonth.value) return;
      // 隐藏绩效会使工资金额不可读。不得只凭单号展示其动态列，或把零额和厘以下数值四舍五入。
      wages.value = unique(data.list.flatMap((r) =>
        referenceId(r.id) && r.number?.trim() && referenceId(r.employeeId) && r.month === month && r.status === 'POSTED' &&
        Number.isSafeInteger(r.version) && r.version >= 0 && typeof r.amount === 'string' &&
        /^\d+(?:\.\d{1,2}0*)?$/.test(r.amount) && compareNumber(r.amount, '0') === 1
          ? [{ value: r.id, label: r.number, generation: token, version: r.version }] : []
      ));
    } catch {
      if (token === wageSeq && isCurrentSession(session)) message.warning('工资单查询失败，请核对权限后重试');
    } finally {
      if (token === wageSeq) loadingWages.value = false;
    }
  }
  function chooseWage(value?: Id, option?: Option) {
    if (!choosingWage.value || busy.value) return;
    if (value == null) return clearWages();
    if (loadingWages.value || option?.generation !== wageSeq || option.value !== value) return;
    const row = wages.value.find((r) => r.value === value && r.generation === wageSeq);
    if (row) sheet.value.wageId = row.value;
  }
  function usableCost(row: CostRow) {
    return referenceId(row.id) && row.number?.trim() && row.confirmed === true && row.changed !== true && row.canOperate !== false &&
      row.version != null && Number.isSafeInteger(row.version) && row.version >= 0 &&
      row.revision != null && Number.isSafeInteger(row.revision) && row.revision > 0 &&
      compareNumber(row.totalQuantity, '0') === 1 && [0, 1].includes(compareNumber(row.totalAmount, '0') ?? -1);
  }
  async function loadOrders(keyword: string) {
    if (!choosingOrder.value || busy.value) return;
    const token = ++orderSeq, session = captureSession();
    orders.value = [];
    loadingOrders.value = true;
    try {
      const { data } = await costApi.page({ pageNum: 1, pageSize: PAGE_SIZE, confirmed: true, keyword });
      if (!isCurrentSession(session) || token !== orderSeq || !choosingOrder.value) return;
      orders.value = unique(data.list.flatMap((r) => usableCost(r)
        ? [{ value: r.id, label: r.number!, generation: token, version: r.version!, revision: r.revision }] : []));
    } catch {
      if (token === orderSeq && isCurrentSession(session)) message.warning('制单查询失败，请核对核算权限后重试');
    } finally {
      if (token === orderSeq) loadingOrders.value = false;
    }
  }
  async function chooseOrder(value?: Id, option?: Option) {
    if (!choosingOrder.value || busy.value) return;
    if (value == null) return clearOrders();
    if (loadingOrders.value || option?.generation !== orderSeq || option.value !== value) return;
    const row = orders.value.find((r) => r.value === value && r.generation === orderSeq);
    if (!row) return;
    const token = ++orderSeq, session = captureSession();
    const current = () => token === orderSeq && isCurrentSession(session) && choosingOrder.value;
    delete item.value.mpsId;
    loadingOrders.value = true;
    try {
      // 仅复核用户选中的一张制单。列表不给实时变动标志，不能将空值当作“未变更”。
      const { data } = await costApi.detail(row.value);
      if (!current()) return;
      if (data?.id !== row.value || data.number !== row.label || data.version !== row.version || data.revision !== row.revision ||
          !usableCost(data) || data.changed !== false || data.canOperate !== true) {
        clearOrders();
        message.warning('制单核算已变化或不再可用，请重新查询');
        return;
      }
      item.value.mpsId = row.value;
    } catch {
      if (current()) {
        clearOrders();
        message.warning('制单核算复核失败，请重新查询');
      }
    } finally {
      if (token === orderSeq) loadingOrders.value = false;
    }
  }
  async function toggleAllocations() {
    const id = sheet.value.id;
    if (busy.value || !ready.value || !canAccumulate.value || !id) return;
    if (allocations.value) {
      allocations.value = undefined;
      return;
    }
    const token = sequence,
      session = captureSession();
    busy.value = true;
    try {
      const { data } = await costShareApi.allocations(id);
      if (isCurrentSession(session) && token === sequence && canAccumulate.value && opened.value) allocations.value = data;
    } catch {
      if (isCurrentSession(session) && token === sequence) message.error('无法读取月末归集，请核对结转状态及关联单据权限');
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  async function applySheet(doc: Partial<Sheet>, keepDesigner = false) {
    const projectIds = (doc.projects ?? []).map((row) => row.id);
    if (projectIds.some((id) => !id) || new Set(projectIds).size !== projectIds.length) throw new Error('分摊项目主键缺失或重复');
    sheet.value = doc;
    original.value = JSON.parse(JSON.stringify(doc));
    byQuantity.value = doc.byQuantity ?? true;
    adjustment.value = doc.adjustment;
    reason.value = doc.reason ?? '';
    item.value = {};
    design.reset(doc, !doc.id, keepDesigner);
    if (tab.value !== 'update' && !can(tab.value)) tab.value = 'update';
    ready.value = true;
    await nextTick();
    panel.value?.resetChanges();
  }
  async function showModal(id?: Id) {
    if (busy.value || !user.hasPermission('cost:share:query')) return;
    const token = ++sequence,
      session = captureSession();
    clearWages();
    clearOrders();
    ready.value = false;
    busy.value = true;
    opened.value = true;
    failed.value = false;
    savedWarning.value = '';
    stale.value = false;
    collapsed.value = false;
    sheet.value = {};
    allocations.value = undefined;
    original.value = {};
    tab.value = 'update';
    item.value = {};
    reason.value = '';
    adjustment.value = undefined;
    fromMps.value = !independent.value;
    try {
      if (!design.schema.value) await design.refresh();
      if (!isCurrentSession(session) || token !== sequence) return;
      const doc: Partial<Sheet> = id ? (await costShareApi.detail(id)).data : {};
      if (!isCurrentSession(session) || token !== sequence) return;
      if (id && (doc?.id !== id || doc.version == null)) throw new Error('分摊单或版本不匹配');
      await applySheet(doc);
      if (id && isCurrentSession(session) && token === sequence) design.opened(id);
    } catch {
      if (isCurrentSession(session) && token === sequence) {
        failed.value = true;
        errorReporter.captureError(new Error('分摊详情读取失败'));
      }
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  async function submit(op: Action | 'create') {
    if (busy.value || !ready.value || stale.value || !user.hasPermission('cost:share:query')) return;
    if (op === 'create' ? !creating.value || !user.hasPermission('cost:share:add') : !can(op)) return;
    if (loadingWages.value || loadingOrders.value) return message.info('请等待来源核对完成');
    const token = sequence,
      session = captureSession();
    const valid = () => token === sequence && isCurrentSession(session) && opened.value;
    const restore = panel.value?.captureScroll?.();
    let saved = false;
    let id = sheet.value.id;
    busy.value = true;
    try {
      const doc = sheet.value;
      if (
        (op !== 'update' && op !== 'create' && edited.value) ||
        (op !== 'append' && changed.value) ||
        (op !== 'adjust' && adjusted.value) ||
        (op !== 'recalculate' && recalculated.value)
      ) {
        return message.warning('请先保存当前修改，再执行其他操作');
      }
      if (op === 'create' || op === 'update') {
        const appearance = design.schema.value?.appearance;
        const before = creating.value ? undefined : original.value;
        const writable = (key: string) => key === 'remark' && edit(key);
        if (missingRequired(appearance, doc, before, writable)) return message.warning('请填写备注');
        const violation = mainViolation(appearance, doc, before, writable);
        if (violation) return message.warning(violation.message);
        const issue = fieldIssue(design.fields.value, design.values.value, design.initial.value, creating.value);
        if (issue) return message.warning(issue.message);
      }
      if (op === 'create') {
        if (!doc.date || !doc.subject?.trim() || doc.expense == null) return message.warning('请填写日期、费用科目和待摊费用');
        const result = await costShareApi.create({
          date: doc.date,
          subject: doc.subject.trim(),
          expense: doc.expense,
          remark: edit('remark') ? doc.remark : undefined,
          wageId: canWage.value ? doc.wageId : undefined,
          extensions: design.patch.value,
        });
        id = result?.data;
      } else {
        if (!doc.id || doc.version == null) return;
        const body: Change = { id: doc.id, version: doc.version };
        if (op === 'update') {
          if (!edited.value) return message.info('没有需要保存的修改');
          if (edit('remark') && doc.remark !== original.value.remark) body.remark = doc.remark ?? '';
          body.extensions = design.patch.value;
          const missing = rowFields.missing(doc, original.value, () => edit('projects'));
          if (missing) return message.warning(missing.message);
          if (edit('projects'))
            body.projects = doc.projects?.flatMap((r) => {
              const out: Project = { id: r.id };
              return rowFields.patch('projects', r, original.value.projects?.find((p) => p.id === r.id), out) ? [out] : [];
            });
        } else if (op === 'append') {
          if (fromMps.value && !choosingOrder.value) return message.warning('请重新选择项目来源');
          const selected = newProject(item.value, fromMps.value, lineAdd('quote'));
          if (fromMps.value ? !selected.mpsId : !selected.project || selected.quantity == null || selected.cost == null)
            return message.warning('请补齐项目资料');
          const missing = rowFields.missing({ projects: [item.value] }, undefined, () => true);
          if (missing) return message.warning(missing.message);
          rowFields.patch('projects', item.value, undefined, selected);
          body.projects = [selected];
        } else if (op === 'adjust') {
          if (!adjusted.value) return message.info('没有需要保存的修改');
          if (adjustment.value == null || !reason.value.trim()) return message.warning('请填写调账金额及原因');
          body.adjustment = adjustment.value;
          body.reason = reason.value.trim();
        } else if (op === 'recalculate') body.byQuantity = byQuantity.value;
        await costShareApi[op](body);
      }
      if (!valid()) return false;
      if (op !== 'create' && op !== 'update' && op !== 'adjust' && op !== 'append' && op !== 'recalculate') {
        message.success('成本分摊已' + actions[op]);
        opened.value = false;
        ready.value = false;
        emit('reloadList');
        return;
      }
      saved = true;
      if (typeof id !== 'string' || !id.trim() || !user.hasPermission('cost:share:query')) throw new Error('不能读取已保存的分摊单');
      const { data } = await costShareApi.detail(id);
      if (!valid()) return false;
      if (
        !user.hasPermission('cost:share:query') ||
        data?.id !== id ||
        data.version == null ||
        (doc.version != null && data.version <= doc.version)
      ) throw new Error('分摊单或版本不匹配');
      if (op === 'append') {
        const prior = new Set(doc.projects?.map((row) => row.id));
        if (!data.projects?.some((row) => row.id && !prior.has(row.id))) throw new Error('未读到新分摊项目');
      }
      await applySheet(data, true);
      if (!valid()) return false;
      message.success('成本分摊已保存');
      emit('reloadList', id);
    } catch (error) {
      if (!valid()) return false;
      if (saved) {
        ready.value = false;
        stale.value = true;
        savedWarning.value = '分摊单已保存，未能读取最新详情。请关闭后查询核对，勿重复提交。';
        sheet.value = typeof id === 'string' && id ? { id } : {};
        original.value = {};
        item.value = {};
        design.reset(undefined, false);
        emit('reloadList', sheet.value.id);
        return false;
      }
      const { code } = readSaveFailure(error);
      if (code === 30038 || code === 30005) {
        stale.value = true;
        ready.value = false;
        failed.value = true;
        sheet.value = { id };
        original.value = {};
        item.value = {};
        design.reset(undefined, false);
      } else if (code == null || code === 30004) {
        stale.value = true;
        Modal.warning({ title: '保存结果待核对', content: '请关闭详情并重新查询分摊单，核实状态后再操作。' });
      }
      return false;
    } finally {
      if (token === sequence) busy.value = false;
      if (saved && valid() && ready.value) await restore?.();
    }
  }
  const save = () => submit(creating.value ? 'create' : tab.value);
  const requestClose = () => panel.value?.requestClose() ?? true;
  onBeforeUnmount(() => {
    sequence++;
    orderSeq++;
    wageSeq++;
  });
  defineExpose({ showModal, requestClose, busy, opened });
</script>
<style scoped>
  .reference-option {
    display: block;
    color: var(--di-secondary);
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .projects {
    margin-top: 12px;
  }
</style>
