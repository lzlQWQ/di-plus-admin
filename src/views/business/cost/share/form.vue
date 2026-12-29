<template>
  <RecordPanel
    ref="panel"
    :open="opened"
    :title="creating ? '新建待摊单' : sheet.number || '成本分摊'"
    :navigation="creating ? undefined : navigation"
    :busy="busy"
    :dirty="dirty"
    :draft="draft"
    :change-labels="labels"
    :save-changes="dirty ? save : undefined"
    :save-label="button"
    :tracking-ready="ready"
    @close="opened = false"
  >
    <a-spin :spinning="busy">
      <a-alert v-if="failed" type="error" show-icon message="未能读取分摊单或来源，请检查授权后重试" />
      <a-form v-else-if="ready" layout="vertical" :model="draft" :disabled="busy">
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
          <template #extra><DesignTools :disabled="busy || dirty" :id="sheet.id" :anchors="[{ value: 'record', label: '主单' }]" /></template>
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
                  v-model:value="sheet.wageId"
                  :disabled="!sheet.date"
                  allow-clear
                  show-search
                  :filter-option="false"
                  placeholder="按工资单号搜索，可不选"
                  :options="wages"
                  @focus="loadWages('')"
                  @search="loadWages"
                />
              </a-form-item>
            </a-col>
            <a-col v-if="sheet.wageNumber" :xs="24" :md="12">
              <a-form-item label="工资单与金额">{{ sheet.wageNumber }} · {{ displayDecimal(sheet.wageAmount) }} 元</a-form-item>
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
            <FieldSlot after="record" :disabled="!editable" />
          </a-row>
        </a-card>
        <a-card v-if="!creating && view('projects')" size="small" :bordered="false" class="projects">
          <a-tabs :active-key="tab" @change="switchTab">
            <a-tab-pane key="update" tab="制造项目">
              <a-space wrap>
                <a-button v-if="canAccumulate" :disabled="busy || dirty" @click="toggleAllocations">
                  {{ allocations ? '收起月末归集' : '查看月末归集' }}
                </a-button>
                <RowSettings group="projects" :disabled="busy || dirty" />
              </a-space>
              <a-alert
                v-if="canAccumulate && allocations"
                type="info"
                show-icon
                :message="`截至 ${sheet.date?.slice(0, 7)} 月末，按当前权限汇总同一制单、同一核算版本的有效结转。累计额含本月，独立项目不跨单合并。`"
              />
              <RecordTable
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
                  <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="projects" :editable="editable && edit('projects')" />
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
                  v-model:value="item.mpsId"
                  allow-clear
                  show-search
                  :filter-option="false"
                  placeholder="输入制单号查询"
                  :options="orders"
                  @focus="loadOrders('')"
                  @search="loadOrders"
                />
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
              <RowFields :row="item" group="projects" editable />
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
        <a-button :disabled="busy" @click="requestClose">取消</a-button>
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
  import { computed, ref, watch, nextTick, onBeforeUnmount } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useDesign, fieldIssue } from '/@/components/business/design/page-design';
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
  import { costAccess } from '/@/api/business/cost/cost-model';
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
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore(),
    design = useDesign(),
    rowFields = useRowColumns();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const opened = ref(false),
    busy = ref(false),
    failed = ref(false),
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
    () => lineAdd('mpsId') && lineView('number') && access.allowed() && ['number', 'confirmed', 'totalQuantity', 'totalAmount'].every(access.view)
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
  const canWage = computed(
    () =>
      edit('wageId') &&
      view('wageNumber') &&
      view('wageAmount') &&
      user.hasPermission('workpay:sheet:query') &&
      ['number', 'month', 'status', 'amount', 'employeeId'].every((k) => user.canViewField('workpaySheet', k))
  );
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
    return [...fixedColumns, ...rowFields.columns('projects')];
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
  const adjusted = computed(() => !!reason.value || adjustment.value != null);
  const recalculated = computed(() => byQuantity.value !== (sheet.value.byQuantity ?? true));
  const dirty = computed(() => ready.value && !stale.value && (edited.value || changed.value || adjusted.value || recalculated.value));
  function switchTab(next: string | number) {
    if (dirty.value) return message.info('请先保存当前页签，或取消并放弃修改');
    tab.value = next as Action;
  }
  type Option = { label: string; value: Id };
  const wages = ref<Option[]>([]),
    orders = ref<Option[]>([]);
  let wageSeq = 0,
    orderSeq = 0,
    sequence = 0;
  watch(
    () => sheet.value.date,
    () => {
      if (creating.value) {
        wageSeq++;
        wages.value = [];
        delete sheet.value.wageId;
      }
    }
  );
  async function loadWages(number: string) {
    if (!canWage.value || !sheet.value.date) return;
    const token = ++wageSeq,
      session = captureSession();
    try {
      const { data } = await workpayApi.page({ pageNum: 1, pageSize: PAGE_SIZE, month: sheet.value.date.slice(0, 7), status: 'POSTED', number });
      if (isCurrentSession(session) && token === wageSeq && canWage.value)
        wages.value = data.list.flatMap((r) => (r.number ? [{ value: r.id, label: r.number }] : []));
    } catch {
      if (isCurrentSession(session) && token === wageSeq) wages.value = [];
    }
  }
  async function loadOrders(keyword: string) {
    if (!canMps.value) return;
    const token = ++orderSeq,
      session = captureSession();
    try {
      const { data } = await costApi.page({ pageNum: 1, pageSize: PAGE_SIZE, confirmed: true, keyword });
      if (isCurrentSession(session) && token === orderSeq && canMps.value)
        orders.value = data.list.flatMap((r) => (r.number ? [{ value: r.id, label: r.number }] : []));
    } catch {
      if (isCurrentSession(session) && token === orderSeq) orders.value = [];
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
  async function showModal(id?: Id) {
    if (busy.value || !user.hasPermission('cost:share:query')) return;
    const token = ++sequence,
      session = captureSession();
    wageSeq++;
    orderSeq++;
    orders.value = [];
    wages.value = [];
    ready.value = false;
    busy.value = true;
    opened.value = true;
    failed.value = false;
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
      const doc = id ? (await costShareApi.detail(id)).data : {};
      if (!isCurrentSession(session) || token !== sequence) return;
      sheet.value = doc;
      original.value = JSON.parse(JSON.stringify(doc));
      byQuantity.value = sheet.value.byQuantity ?? true;
      design.reset(doc, !id);
      if (id) design.opened(id);
      ready.value = true;
      await nextTick();
      panel.value?.resetChanges();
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
    const token = sequence,
      session = captureSession();
    const valid = () => token === sequence && isCurrentSession(session);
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
        await costShareApi.create({
          date: doc.date,
          subject: doc.subject.trim(),
          expense: doc.expense,
          remark: edit('remark') ? doc.remark : undefined,
          wageId: canWage.value ? doc.wageId : undefined,
          extensions: design.patch.value,
        });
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
          const selected = newProject(item.value, fromMps.value, lineAdd('quote'));
          if (fromMps.value ? !selected.mpsId : !selected.project || selected.quantity == null || selected.cost == null)
            return message.warning('请补齐项目资料');
          const missing = rowFields.missing({ projects: [item.value] }, undefined, () => true);
          if (missing) return message.warning(missing.message);
          rowFields.patch('projects', item.value, undefined, selected);
          body.projects = [selected];
        } else if (op === 'adjust') {
          if (adjustment.value == null || !reason.value.trim()) return message.warning('请填写调账金额及原因');
          body.adjustment = adjustment.value;
          body.reason = reason.value.trim();
        } else if (op === 'recalculate') body.byQuantity = byQuantity.value;
        await costShareApi[op](body);
      }
      if (!valid()) return;
      message.success('成本分摊已保存');
      opened.value = false;
      ready.value = false;
      emit('reloadList');
    } catch (error) {
      if (!valid()) return;
      const { code } = readSaveFailure(error);
      if (code == null || code === 30004) {
        stale.value = true;
        Modal.warning({ title: '保存结果待核对', content: '请关闭详情并重新查询分摊单，核实状态后再操作。' });
      }
    } finally {
      if (token === sequence) busy.value = false;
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
  .projects {
    margin-top: 12px;
  }
</style>
