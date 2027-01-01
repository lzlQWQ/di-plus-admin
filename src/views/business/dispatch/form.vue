<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="savedIssue ? '保存结果' : title"
    :navigation="savedIssue ? undefined : original && (navigation?.recordKey == null || navigation.recordKey === original.id) && !operation ? navigation : undefined"
    :busy="busy"
    :dirty="!savedIssue && dirty"
    :draft="tracked"
    :change-labels="labels"
    :tracking-ready="!savedIssue && extra.ready.value"
    :save-changes="!savedIssue && !operation && editable ? save : undefined"
    :save-label="saveLabel"
    @close="close"
  >
    <a-alert v-if="savedIssue" type="warning" show-icon :message="savedIssue" />
    <div v-else class="sheet">
      <RecordSection :title="original ? '派工信息' : '工序日计划'">
        <template #meta>
          <a-tag v-if="original?.status && view('status')">{{ statuses[original.status] }}</a-tag>
          <span v-if="original && view('number')">{{ original.number }}</span>
        </template>
        <a-form v-if="!operation" :model="draft" class="grid" layout="vertical">
          <a-form-item
            v-for="key in main"
            :key="key"
            :name="key"
            :label="labels[key]"
            :required="writable(key) && required(key)"
            :class="{ wide: key === 'ticketId' || key === 'remark' || (key === 'processId' && writable(key)) }"
            :data-design-field="key"
          >
            <template v-if="!writable(key)">
              <span>{{ shownValue(key) }}</span>
              <span v-if="editable && !(original && ['ticketId', 'processId'].includes(key))" class="denied">无修改权限</span>
            </template>
            <div v-else-if="key === 'ticketId'">
              <a-input-search
                v-model:value.trim="ticketSearch"
                aria-label="工票号"
                placeholder="扫描或输入工票号，查询已扫码工票"
                enter-button="查询工票"
                :loading="finding"
                :disabled="busy"
                :maxlength="100"
                @search="findTickets"
              />
              <a-radio-group v-if="tickets.length" :key="ticketRevision" :value="draft.ticketId" class="tickets" :disabled="busy" @update:value="pickTicket">
                <a-radio v-for="ticket in tickets" :key="ticket.id" :value="ticket.id"
                  >{{ ticket.number }} · {{ displayDecimal(ticket.quantity) }} 件
                  <ReferenceValues inline source="cuttingPlan" label="裁剪计划" view="list" :id="ticket.planId" :enabled="view('ticketId') && sources() && planNumber()" />
                  <ReferenceValues inline source="mpsOrder" label="制单" view="list" :id="ticket.mpsId" :enabled="view('ticketId') && sources()" />
                  </a-radio
                >
              </a-radio-group>
              <span v-else-if="searched" class="help">没有匹配的可用工票，请确认裁剪计划已审核并完成工票扫码。</span>
            </div>
            <TicketProcessPicker
              v-else-if="key === 'processId'"
              v-model:value="draft.processId"
              :ticket-id="draft.ticketId"
              :disabled="busy"
            />
            <CommonSelect
              v-else-if="key === 'employeeId'"
              v-model:value="draft.employeeId"
              type="personnelEmployee"
              remote-search
              :historical-labels="original?.employeeId && original.employeeName ? { [original.employeeId]: original.employeeName } : {}"
              :disabled="busy"
              placeholder="选择在职员工"
            />
            <a-date-picker v-else-if="key === 'planDate'" v-model:value="draft.planDate" value-format="YYYY-MM-DD" :disabled="busy" />
            <DecimalNumber v-else-if="key === 'planQuantity'" v-model:value="draft.planQuantity" :disabled="busy" :min="1" :precision="0" />
            <a-textarea v-else v-model:value="draft.remark" :maxlength="255" :disabled="busy" :auto-size="{ minRows: 2, maxRows: 4 }" />
          </a-form-item>
        </a-form>
        <a-descriptions v-else size="small" :column="{ xs: 1, sm: 2 }">
          <a-descriptions-item v-for="key in main" :key="key" :label="labels[key]">{{ shownValue(key) }}</a-descriptions-item>
        </a-descriptions>
        <ReferenceValues v-if="original?.planId" source="cuttingPlan" label="裁剪计划" :id="original.planId" :enabled="main.includes('ticketId') && sources() && planNumber()" />
        <ReferenceValues v-if="original?.mpsId" source="mpsOrder" label="制单" :id="original.mpsId" :enabled="main.includes('ticketId') && sources() && planNumber()" />
        <ReferenceValues v-if="original?.processId && (operation || !writable('processId'))" source="processOperation" label="生产工序" :id="original.processId" :enabled="main.includes('processId') && sources()" />
        <ReferenceValues v-if="original?.employeeId && (operation || !writable('employeeId'))" source="personnelEmployee" label="派工员工" :id="original.employeeId" :enabled="main.includes('employeeId') && sources()" />
        <ReferenceValues v-if="original?.receiverId" source="personnelEmployee" label="接收员工" :id="original.receiverId" :enabled="facts.includes('receiverName') && sources()" />
        <Workstation v-if="!operation && stationAllowed" v-model:active="stationActive" v-model:picked="stationPicked"
          v-model:pending="stationPending" :disabled="busy" :authorized="stationAllowed" :dispatch-id="original?.id"
          :ticket-id="draft.ticketId" :operation-id="draft.processId" :employee-id="draft.employeeId" />
        <InlineFields v-if="!operation" :disabled="!editable || busy" :unsaved="dirty || busy" />
      </RecordSection>
      <RecordSection v-if="original && facts.length" title="执行与交接">
        <a-descriptions size="small" :column="{ xs: 1, sm: 2 }">
          <a-descriptions-item v-for="key in facts" :key="key" :label="labels[key]">{{ shownValue(key) }}</a-descriptions-item>
        </a-descriptions>
        <template v-for="field in handoverFields" :key="field.key">
          <ReferenceValues
            v-if="original[field.key] && facts.includes(field.name)"
            :source="field.source"
            :label="field.label"
            :id="original[field.key]"
            :enabled="sources()"
          />
        </template>
      </RecordSection>
      <RecordSection v-if="operation" :title="actions[operation]">
        <a-alert v-if="operation === 'reverse'" type="warning" show-icon :message="reverseHint" />
        <a-alert v-else-if="batch" type="info" show-icon :message="batchHint" />
        <a-alert v-else-if="!inputs.length" type="info" show-icon :message="'确认对当前派工执行“' + actions[operation] + '”？'" />
        <a-form layout="vertical" class="grid" :model="draft">
          <a-form-item v-if="batch && writable(batch.field)" :name="batch.key" :label="labels[batch.key]">
            <DecimalNumber
              v-model:value="draft[batch.key]"
              :min="1"
              :precision="0"
              :disabled="busy"
              :placeholder="'留空办理剩余 ' + batch.remaining + ' 件'"
            />
          </a-form-item>
          <a-form-item
            v-for="key in inputs"
            :key="key"
            :name="key"
            required
            :label="key === 'quantity' && operation === 'adjust' ? '调整后件数' : labels[key]"
            :class="{ wide: key === 'reason' }"
          >
            <a-input
              v-if="key === 'scanCode'"
              v-model:value="draft.scanCode"
              :maxlength="100"
              :disabled="busy"
              placeholder="扫描本单工票或派工单号"
            />
            <DecimalNumber
              v-else-if="key === 'quantity' || key === 'reworkQuantity'"
              v-model:value="draft[key]"
              :min="1"
              :precision="0"
              :disabled="busy"
            />
            <CommonSelect
              v-else-if="key === 'receiverId'"
              v-model:value="draft.receiverId"
              type="personnelEmployee"
              remote-search
              :disabled="busy"
              placeholder="选择接收员工"
            />
            <a-date-picker
              v-else-if="key === 'onlineAt' || key === 'offlineAt'"
              v-model:value="draft[key]"
              show-time
              value-format="YYYY-MM-DD HH:mm:ss"
              :disabled="busy"
            />
            <a-textarea v-else v-model:value.trim="draft.reason" :maxlength="255" :disabled="busy" :auto-size="{ minRows: 2, maxRows: 4 }" />
          </a-form-item>
          <HandoverFields
            v-if="original && (operation === 'handover' || operation === 'receive')"
            :row="original"
            :action="operation"
            :draft="draft"
            :writable="handoverWritable"
            :disabled="busy"
            @pick="pickHandover"
            @pending="handoverPending = $event"
          />
        </a-form>
      </RecordSection>
    </div>
    <template #footer>
      <a-button v-if="savedIssue" @click="requestClose">关闭</a-button>
      <a-space v-else>
        <a-button :disabled="busy" @click="requestClose">取消</a-button>
        <a-button
          v-if="editable"
          type="primary"
          :danger="operation === 'reverse' || operation === 'cancel'"
          :loading="busy"
          :disabled="finding || handoverPending || (!!original && !operation && !dirty)"
          @click="save"
          >{{ saveLabel }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { referenceId } from '/@/components/business/workforce/references';
  import { nextTick, computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { dispatchApi } from '/@/api/business/dispatch/dispatch-api';
  import { planApi as workstationApi } from '/@/api/business/workstation/plan/plan-api';
  import type { Selection } from '/@/api/business/workstation/plan/plan-model';
  import Workstation from '/@/views/business/workstation/plan/dispatch.vue';
  import { cuttingApi } from '/@/api/business/cutting/plan/plan-api';
  import type { CuttingTicket } from '/@/api/business/cutting/plan/plan-model';
  import type { Action, Dispatch } from '/@/api/business/dispatch/dispatch-model';
  import {
    actionKeys,
    actions,
    batchProgress,
    columns,
    createKeys,
    labels,
    payload,
    resource,
    statuses,
    useDispatchAccess,
  } from '/@/constants/business/dispatch/dispatch-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import HandoverFields from './handover-fields.vue';
  import { clearedKeys, handoverFields, type HandoverKey } from '/@/constants/business/dispatch/handover';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import TicketProcessPicker from './ticket-process-picker.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';

  defineProps<{ navigation: RecordNavigation }>();
  const emit = defineEmits(['reloadList']);
  const { user, can, sources, sourceKey, planNumber, view, write, allowed } = useDispatchAccess();
  const stationActive = ref(false);
  const stationPending = ref(false);
  const handoverPending = ref(false);
  const stationPicked = ref<Selection>();
  function resetStation() {
    stationActive.value = false;
    stationPending.value = false;
    stationPicked.value = undefined;
  }
  const savedIssue = ref('');
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(resource);
  const original = ref<Dispatch>();
  const operation = ref<Action>();
  const draft = ref<Record<string, string | undefined>>({});
  const initial = ref('');
  const visible = ref(false);
  const busy = ref(false);
  const finding = ref(false);
  const ticketSearch = ref('');
  const ticketRevision = ref(0);
  const tickets = ref<CuttingTicket[]>([]);
  const searched = ref(false);
  const title = computed(() => (operation.value ? actions[operation.value] : original.value ? '派工详情' : '新建工序派工'));
  const saveLabel = computed(() => (operation.value ? '确认' + actions[operation.value] : '保存'));
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && (stationActive.value || extra.dirty.value || draftValue(draft.value) !== initial.value));
  const inputs = computed(() => (operation.value ? actionKeys[operation.value] ?? [] : []));
  const editable = computed(
    () =>
      can('query') &&
      sources() &&
      (original.value
        ? operation.value
          ? allowed(original.value, operation.value)
          : original.value.status === 'DRAFT' && view('status') && can('update')
        : can('add'))
  );
  const writable = (key: string) =>
    editable.value && (!original.value || !!operation.value || !['ticketId', 'processId'].includes(key)) && write(key, !original.value);
  const handoverWritable = (key: string) => writable(key) && extra.design.shown(key);
  function pickHandover(key: HandoverKey, id?: Id) {
    if (busy.value || !handoverWritable(key)) return;
    if (id) draft.value[key] = id;
    else delete draft.value[key];
  }
  for (const parent of ['receiverId', 'warehouseId'] as const) {
    watch(() => draft.value[parent], () => {
      for (const key of clearedKeys(parent)) delete draft.value[key];
    }, { flush: 'sync' });
  }
  const stationAllowed = computed(() => visible.value && !operation.value && sources() && can('query') &&
    user.hasPermission('workstation:plan:query') && user.canViewField('cuttingPlan', 'mpsLineId') &&
    ['number', 'mode', 'status', 'mpsId', 'stepId', 'lines', 'teamId', 'employeeId', 'borrowed'].every((key) =>
      user.canViewField('workstationPlan', key)) &&
    user.hasPermission('mps:order:query') && user.hasPermission('personnel:team:query') &&
    user.canViewField('personnelTeam', 'name') && user.canViewField('personnelEmployee', 'teamId') &&
    ['name', 'status', 'checkState'].every((key) => user.canViewField('processOperation', key)) &&
    ['number', 'status', 'steps', 'operationId'].every((key) => user.canViewField('mpsOrder', key)) &&
    ['ticketId', 'employeeId', 'processId'].every((key) => view(key) && (!!original.value || writable(key))) &&
    (original.value ? user.canViewField('cuttingPlan', 'ticketQty') && ['quantity', 'number', 'status'].every(view)
      : user.hasPermission('workstation:plan:dispatch')));
  // 切换派工来源或身份后不允许沿用旧分配，也不能悄悄回退成普通派工。
  watch(() => [draft.value.ticketId, draft.value.processId, draft.value.employeeId, user.permissionVersion, user.sessionGeneration],
    () => { stationPicked.value = undefined; }, { flush: 'sync' });
  const batch = computed(() => (editable.value ? batchProgress(original.value, operation.value) : undefined));
  const batchHint = computed(() => {
    const item = batch.value;
    if (!item) return '';
    const next = operation.value === 'receive' ? '全部签收后才能计件或入库。' : '全部修复后才能交接。';
    return '剩余 ' + item.remaining + ' 件。' + (writable(item.field) ? '可分批填写，留空办理全部余量。' : '确认将办理全部余量。') + next;
  });
  const required = (key: string) => key !== 'remark' || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const main = computed(() => createKeys.filter((key) => view(key) && (required(key) || extra.design.shown(key))));
  const facts = computed(() =>
    ['quantity', 'onlineAt', 'offlineAt', 'receiverName', ...handoverFields.map((item) => item.name), 'sentAt', 'receivedQuantity', 'receivedAt', 'reworkQuantity', 'repairedQuantity', 'reason', 'createTime', 'updateTime'].filter(
      (key) => {
        const field = handoverFields.find((item) => item.name === key);
        return view(key) && (!field || extra.design.shown(field.key)) && original.value?.[key as keyof Dispatch] != null;
      }
    )
  );
  const reverseHint = computed(() => {
    switch (original.value?.status) {
      case 'RECEIVED':
        return '冲销签收后恢复为交接待收。已计件或入库时请先撤销下游引用。';
      case 'PENDING':
        if (view('quantity') && original.value.receivedQuantity) return '将冲销本次交接的全部已签收件数，恢复为待收，接收员工保持不变。';
        return '冲销交接后会清除接收员工和本轮登记的班组、仓库、库位，恢复为已下线。';
      case 'REWORK':
        return '冲销本次手工返工，恢复原下线数量。质检发起的返工须从原任务撤销。';
      case 'OFFLINE':
        return '冲销下线后清除实际件数，恢复为生产中。';
      default:
        return '冲销上线后恢复为待上线。';
    }
  });
  function shownValue(key: string) {
    const refs: Record<string, string> = { ticketId: 'ticketNumber', processId: 'processName', employeeId: 'employeeName' };
    const value = original.value?.[(refs[key] || key) as keyof Dispatch];
    if (typeof value !== 'string') return '—';
    return key.toLowerCase().endsWith('quantity') ? displayDecimal(value) : value;
  }
  let epoch = 0;
  let session = captureSession();
  function valid(token: number) {
    return token === epoch && isCurrentSession(session) && can('query') && sources();
  }
  function close() {
    resetStation();
    savedIssue.value = '';
    handoverPending.value = false;
    epoch++;
    visible.value = false;
    original.value = undefined;
    operation.value = undefined;
    draft.value = {};
    ticketRevision.value++;
    ticketSearch.value = '';
    tickets.value = [];
    finding.value = false;
    searched.value = false;
    busy.value = false;
  }
  async function requestClose() {
    if (busy.value) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(id?: Id, action?: Action, expected?: number) {
    if (busy.value || !can('query') || !sources() || (visible.value && !(await requestClose()))) return;
    if (!id) {
      if (!can('add')) return;
      const absent = createKeys.filter((key) => key !== 'remark' && !write(key, true));
      if (absent.length) {
        message.warning('缺少新增权限的字段有' + absent.map((key) => labels[key]).join('、'));
        return;
      }
    }
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const row = id ? (await dispatchApi.detail(id)).data : undefined;
      if (!valid(token)) return;
      if (id && (!row || row.id !== id || row.version == null || (action && (row.version !== expected || !allowed(row, action))))) {
        message.warning('派工状态或权限已变化，请重新核对');
        emit('reloadList');
        return;
      }
      resetStation();
      original.value = row;
      operation.value = action;
      await extra.load(row?.id, row?.version, false, row, !action && editable.value);
      if (!valid(token)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '请重新加载公司字段设置');
        return;
      }
      draft.value = {};
      if (row && !action) {
        for (const key of createKeys) {
          const value = row[key as keyof Dispatch];
          if (view(key) && typeof value === 'string') draft.value[key] = value;
        }
      }
      initial.value = draftValue(draft.value);
      visible.value = true;
    } catch {
      if (valid(token)) close();
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function clearTickets() {
    ticketRevision.value++;
    finding.value = false;
    searched.value = false;
    tickets.value = [];
    draft.value.ticketId = undefined;
    draft.value.processId = undefined;
  }
  function canPickTicket(token: number) {
    return visible.value && !busy.value && !original.value && valid(token) && writable('ticketId');
  }
  const pickTicket = computed(() => {
    const revision = ticketRevision.value;
    const token = epoch;
    return (id: Id) => {
      if (revision !== ticketRevision.value || finding.value || !canPickTicket(token)) return;
      if (tickets.value.some((ticket) => ticket.id === id)) draft.value.ticketId = id;
    };
  });
  async function findTickets() {
    const token = epoch;
    if (finding.value || !canPickTicket(token)) return;
    const keyword = ticketSearch.value;
    clearTickets();
    // 同一工票号可以被连续扫码。离开再输回原号也不得沿用旧查询或旧候选点击。
    const revision = ticketRevision.value;
    const current = () => revision === ticketRevision.value && canPickTicket(token) && keyword === ticketSearch.value;
    finding.value = true;
    try {
      const { data } = await cuttingApi.tickets(keyword || undefined);
      if (!current()) return;
      if (!Array.isArray(data) || data.some((row) => !referenceId(row?.id) || !referenceId(row.mpsId) ||
        typeof row.number !== 'string' || !row.number.trim() || compareNumber(row.quantity, '0') !== 1) ||
        new Set(data.map((row) => row.id)).size !== data.length) throw new Error('工票资料无效');
      tickets.value = data.map((row) => ({ ...row, planId: planNumber() ? referenceId(row.planId) : undefined }));
      searched.value = true;
      if (data.length === 1 && data[0].number === keyword) draft.value.ticketId = data[0].id;
    } catch {
      if (current()) message.warning('工票查询失败，请核对来源权限后重试');
    } finally {
      if (revision === ticketRevision.value) finding.value = false;
    }
  }
  async function save() {
    const token = epoch;
    if (savedIssue.value || !visible.value || busy.value || finding.value || handoverPending.value || !valid(token) || !editable.value) return;
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      const row = original.value;
      const action = operation.value;
      const item = batch.value;
      if (action === 'receive' || action === 'repair') {
        if (!item) {
          message.warning('请刷新核对待办理件数和权限');
          return;
        }
        const value = draft.value[item.key];
        if (value && (!writable(item.field) || !/^[1-9]\d*$/.test(value) || compareNumber(value, item.remaining) === 1)) {
          message.warning('请核对数量修改权，本批须为正整数且不能超过剩余件数');
          return;
        }
      }
      const missing = (action ? inputs.value : main.value.filter((key) => writable(key) && required(key))).find((key) => !draft.value[key]?.trim());
      if (missing) {
        message.warning('请填写' + labels[missing]);
        return;
      }
      const body = payload(draft.value, row, action, (key) =>
        handoverFields.some((item) => item.key === key) ? handoverWritable(key) : writable(key));
      if (handoverFields.some(({ key }) => draft.value[key] && body[key] !== draft.value[key])) {
        message.warning('所选班组或仓位已不可用，请核对后再提交');
        return;
      }
      if (!action) {
        if (row && !dirty.value) return;
        const violation = mainViolation(extra.design.schema.value?.appearance, draft.value, row, writable);
        if (violation) {
          message.warning(violation.message);
          return;
        }
        if (!extra.validate()) return;
      }
      if (!valid(token) || !editable.value) return;
      if (action) {
        await dispatchApi.act(action, body);
        if (!valid(token)) return false;
        const selected = handoverFields.filter(({ key }) => body[key] != null);
        if (row && selected.length) {
          try {
            const saved = (await dispatchApi.detail(row.id)).data;
            if (!valid(token)) return false;
            if (saved?.id !== row.id || saved.version !== row.version + 1 ||
              (action === 'handover' ? saved.status !== 'PENDING' : !['PENDING', 'RECEIVED'].includes(saved.status || '')) ||
              selected.some(({ key }) => saved[key] !== body[key])) throw new Error();
          } catch {
            if (valid(token)) {
              savedIssue.value = '已提交，未能核对本轮登记的班组或仓位。请关闭后重新查看，勿重复提交。';
              emit('reloadList', row.id);
            }
            return false;
          }
        }
        if (!valid(token)) return false;
        message.success(action === 'receive' ? '已登记签收' : '已' + actions[action]);
        close();
        emit('reloadList');
        return true;
      }
      let id = row?.id;
      if (row) await dispatchApi.update(extra.attach(body));
      else if (stationActive.value) {
        if (stationPending.value || !stationAllowed.value || !stationPicked.value) {
          message.warning('请先核对已审工位方案的人员分配，或取消依方案派工');
          return false;
        }
        id = (await workstationApi.dispatch(stationPicked.value, extra.attach(body))).data;
      } else id = (await dispatchApi.create(extra.attach(body))).data;
      if (!valid(token)) return false;
      message.success('已保存派工');
      const current = () => token === epoch && isCurrentSession(session) && visible.value && valid(token);
      try {
        if (!id || !current()) throw new Error('无法回读已保存记录');
        const record = (await dispatchApi.detail(id)).data;
        if (!current()) return false;
        if (!record || record.id !== id || record.version == null) throw new Error('最新记录版本不可用');
        await extra.load(record.id, record.version, false, record, view('status') && record.status === 'DRAFT' && can('update'), true);
        if (!current()) return false;
        if (!extra.ready.value || extra.problem.value) throw new Error('扩展资料不可用');
        resetStation();
        original.value = record;
        draft.value = {};
        for (const key of createKeys) {
          const value = record[key as keyof Dispatch];
          if (view(key) && typeof value === 'string') draft.value[key] = value;
        }
        tickets.value = [];
        initial.value = draftValue(draft.value);
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        return current();
      } catch {
        if (token === epoch && isCurrentSession(session)) savedIssue.value = '已保存，暂时无法读取最新记录。请关闭后从列表重新打开。';
        return false;
      } finally {
        if (token === epoch && isCurrentSession(session)) emit('reloadList', id);
      }
    } catch (error) {
      if (!valid(token)) return;
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      const code = e?.data?.code;
      if (code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403)) {
        if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
        if (operation.value) close();
        else savedIssue.value = '保存结果或版本待核对。请关闭后从列表重新打开，确认后再操作。';
        emit('reloadList');
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  // 换票或重新查询时旧工序不再代表新制单。已有派工的只读来源保持不变。
  watch(() => draft.value.ticketId, () => {
    if (visible.value && !original.value) draft.value.processId = undefined;
  }, { flush: 'sync' });
  watch(ticketSearch, () => {
    if (!original.value && visible.value) clearTickets();
  }, { flush: 'sync' });
  // 角色在原对象内收回权限时，清空来源、回读详情及待提交的交接或返工数据。
  const accessKey = () => [
    ...['steps', 'operationId'].map((key) => user.canViewField('mpsOrder', key)),
    ...['status', 'checkState'].map((key) => user.canViewField('processOperation', key)),
    ...columns.map(view), ...createKeys.map((key) => write(key, true)), ...createKeys.map((key) => write(key)),
    ...handoverFields.map(({ key }) => write(key)),
    ...['add', 'update', ...Object.keys(actions)].map(can),
    ...['quantity', 'receiverId', 'reworkQuantity', 'onlineAt', 'offlineAt', 'reason'].map((key) => write(key)),
  ].join(',');
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, sourceKey, accessKey], close, { flush: 'sync' });
  onBeforeUnmount(close);
  defineExpose({ visible, busy, showModal, requestClose });
</script>

<style scoped>
  .sheet {
    display: grid;
    gap: var(--record-section-gap);
    min-width: 0;
  }
  .grid {
    display: grid;
    gap: 0 16px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  }
  .wide {
    grid-column: 1 / -1;
  }
  .tickets {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    max-height: 174px;
    overflow: auto;
    margin-top: 8px;
  }
  .help,
  .denied {
    display: block;
    margin-block-start: 6px;
    color: var(--di-secondary);
  }
  .denied {
    color: var(--ant-color-error, #c23c42);
  }
  .grid :deep(.ant-input-number),
  .grid :deep(.ant-picker) {
    width: 100%;
  }
</style>
