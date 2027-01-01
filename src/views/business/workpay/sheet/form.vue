<template>
  <RecordPanel
    ref="panel"
    :navigation="original ? navigation : undefined"
    :open="open"
    :initial-dock-width="1090"
    :title="'工票计件与工资月结 · ' + (blocked ? '办理结果' : opening ? '加载中' : original?.number ?? (original ? '详情' : '新建'))"
    :draft="draft"
    :dirty="dirty"
    :change-labels="labels"
    :busy="busy"
    :tracking-ready="open && !opening"
    :save-changes="editable ? save : undefined"
    @close="close"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
    <a-spin v-else-if="opening" class="loading" />
    <section v-else class="salary">
      <a-space wrap>
        <a-tag v-if="draft.status">{{ states[draft.status] }}</a-tag>
        <span v-if="draft.baseAmount != null">工票小计 ¥ {{ displayDecimal(draft.baseAmount) }}</span>
        <span v-if="draft.reward != null">绩效 ¥ {{ displayDecimal(draft.reward) }}</span>
        <strong v-if="draft.amount != null">已保存应结 ¥ {{ displayDecimal(draft.amount) }}</strong>
        <a-button type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开主数据' : '收起主数据' }}</a-button>
      </a-space>
      <div v-show="!collapsed">
        <a-form layout="vertical" class="grid">
          <a-form-item v-if="shown('employeeId')" label="工资归属" data-design-field="employeeId" required>
            <CommonSelect
              v-if="!original && write('employeeId')"
              type="personnelEmployee"
              remote-search
              :value="draft.employeeId"
              placeholder="选择员工"
              :disabled="busy"
              @option-change="employee"
            />
            <template v-else>
              <span>{{ draft.employeeName ?? '—' }}</span>
              <ReferenceValues source="personnelEmployee" label="员工" :id="draft.employeeId"
                :enabled="open && !collapsed && can('query') && user.hasPermission('personnel:employee:query') && user.canViewField('personnelEmployee', 'name')" />
            </template>
          </a-form-item>
          <a-form-item v-if="shown('month')" label="工资月份" data-design-field="month" required>
            <a-date-picker v-if="!original && write('month')" v-model:value="draft.month" picker="month" value-format="YYYY-MM" :disabled="busy" />
            <span v-else>{{ draft.month }}</span>
          </a-form-item>
          <a-form-item v-if="shown('includeReward')" label="月结时计入已审核绩效" data-design-field="includeReward">
            <a-switch v-model:checked="draft.includeReward" :disabled="busy || !write('includeReward')" />
          </a-form-item>
          <a-form-item v-if="shown('remark')" label="备注" data-design-field="remark">
            <a-input v-model:value="draft.remark" :disabled="busy || !write('remark')" :maxlength="500" allow-clear />
          </a-form-item>
        </a-form>
        <InlineFields :disabled="busy || !editable" :unsaved="dirty" />
      </div>
      <template v-if="view('items')">
        <p v-if="appendable">已进入质检的派工请选质检计件，须已签收并完成返修。临时工序按件，计时工资按小时。试算不含绩效，保存时复核原单。保存后可单独调价，选错来源请作废重建。</p>
        <p v-else-if="draft.status === 'VOID'">已作废，工票占用已解除，关联原单的编号、工序和数量不再显示。</p>
        <RecordTable
          @column-visibility="rowAnchors.changed"
          :table-id="TABLE_ID_CONST.BUSINESS.WORKPAY_ITEMS"
          :columns="columns"
          :data-source="draft.items"
          :row-key="rowKey"
          :pagination="false"
          size="small"
          bordered
          :scroll="{ x: 'max-content' }"
        >
          <template #action>
            <a-space wrap>
              <strong>工资工票（{{ draft.items?.length ?? 0 }}）</strong>
              <a-button v-if="appendable" data-design-button="添加工票" :disabled="busy" @click="draft.items?.push({})">添加工票</a-button>
              <RowSettings group="items" :disabled="busy || dirty" />
              <strong v-if="estimated != null">试算工票小计 ¥ {{ displayDecimal(estimated) }}</strong>
            </a-space>
          </template>
          <template #bodyCell="{ column, record }">
            <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="items" :editable="!busy && write('items')" />
            <template v-else-if="column.key === 'controls'">
              <a-button v-if="!record.id && appendable" type="link" danger :disabled="busy" @click="remove(record)">移除</a-button>
              <a-button v-else-if="record.id && record.kind !== 'TIMED' && canAdjust" type="link" :disabled="busy || dirty" @click="startAdjustment(record)">调价</a-button>
            </template>
            <template v-else-if="record.id">{{ cell(record, column.dataIndex) }}</template>
            <a-select
              v-else-if="column.dataIndex === 'kind'"
              :value="record.kind"
              :options="kindOptions"
              :disabled="busy"
              placeholder="选择来源"
              @change="(value: Kind) => chooseKind(record, value)"
            />
            <a-select
              v-else-if="column.dataIndex === 'sourceId' && linked(record.kind)"
              show-search
              :filter-option="false"
              :value="record.sourceId"
              :options="optionsFor(record)"
              :loading="searching && active === record"
              :disabled="busy"
              placeholder="搜索原单"
              @focus="lookup(record)"
              @popup-scroll="(event: Event) => moreTimed(record, event)"
              @search="(value: string) => lookup(record, value)"
              @change="(id: string, option: Choice) => choose(record, id, option)"
            >
              <template #option="{ label, value }">
                {{ label }}
                <small v-if="active === record && sourceNote(value)" style="display: block; white-space: normal; overflow-wrap: anywhere">{{ sourceNote(value) }}</small>
              </template>
            </a-select>
            <a-input
              v-else-if="column.dataIndex === 'processName' && record.kind && !linked(record.kind)"
              v-model:value="record.processName"
              :maxlength="180"
              :disabled="busy"
            />
            <a-input-number
              v-else-if="(column.dataIndex === 'price' && record.kind !== 'TIMED') || (column.dataIndex === 'quantity' && record.kind && !linked(record.kind))"
              v-model:value="record[column.dataIndex]"
              :string-mode="true"
              :disabled="busy"
              :controls="false"
            />
            <template v-else-if="column.dataIndex === 'itemAmount'">{{ displayDecimal(trialAmount(record)) }}</template>
            <template v-else-if="linked(record.kind) && ['quantity', 'processName', 'price'].includes(column.dataIndex)">
              {{ record[column.dataIndex] == null ? '按原单' : cell(record, column.dataIndex) }}
            </template>
            <template v-else>—</template>
          </template>
        </RecordTable>
      </template>
    </section>
    <template #footer>
      <a-space v-if="!opening"
        ><a-button :disabled="busy" @click="requestClose">{{ editable && (!original || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" data-design-button="保存" type="primary" :loading="busy" :disabled="!!original && !dirty" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <a-modal v-if="adjustment" open title="调整工票单价" :closable="!busy" :mask-closable="false" @cancel="!busy && (adjustment = undefined)">
    <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
    <a-alert v-else-if="!adjustedItem" type="warning" show-icon message="已调价，当前工票不可见，请关闭后核对明细" />
    <a-form v-else layout="vertical">
      <p>当前单价 ¥ {{ displayDecimal(adjustedItem.price) }}</p>
      <a-form-item label="核准单价" required
        ><a-input-number v-model:value="adjustment.price" :string-mode="true" :controls="false" :disabled="busy || !canAdjust"
      /></a-form-item>
      <a-form-item label="调价原因" required><a-textarea v-model:value="adjustment.reason" :maxlength="300" :disabled="busy || !canAdjust" /></a-form-item>
    </a-form>
    <template #footer
      ><div class="left">
        <a-space
          ><a-button :disabled="busy" @click="adjustment = undefined">{{ adjustmentDirty ? '取消' : '关闭' }}</a-button
          ><a-button v-if="canAdjust && adjustedItem" type="primary" :loading="busy" :disabled="!canSubmitPrice" @click="adjust">确认调价</a-button></a-space
        >
      </div></template
    >
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { canReferenceSource } from '/@/components/business/design/reference-fields';
  import { mpsSourceVisible } from '/@/components/business/design/modules';
  import { canQueryItem, itemStageAccess } from '/@/api/business/product/item/item-stage';
  import { referenceId, useOptionNotes, useSourceColumns } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { workpayApi as api } from '/@/api/business/workpay/sheet/sheet-api';
  import type { Item, Kind, Saved, Sheet } from '/@/api/business/workpay/sheet/sheet-model';
  import { itemInput, kinds, labels, linked, resource, states, trialAmount, trialBase, qualityQuantity } from '/@/constants/business/workpay/sheet/sheet-const';
  import { workHoursApi } from '/@/api/business/workpay/hours/hours-api';
  import { dispatchApi } from '/@/api/business/dispatch/dispatch-api';
  import { cuttingApi } from '/@/api/business/cutting/plan/plan-api';
  import { workshopApi } from '/@/api/business/quality/workshop/workshop-api';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: string] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const blocked = ref('');
  let session = captureSession();
  let sequence = 0;
  const original = ref<Saved>(),
    draft = ref<Sheet>({});
  const busy = ref(false),
    opening = ref(false),
    open = ref(false),
    collapsed = ref(false);
  const adjustment = ref<{ itemId: string; price: string; reason: string }>();
  const user = useUserStore();
  const can = (action: string) => user.hasPermission('workpay:sheet:' + action);
  const view = (key: string) => user.canViewField(resource, key);
  const estimated = computed(() =>
    ['items', 'quantity', 'price', 'itemAmount', 'baseAmount'].every(view) ? trialBase(draft.value.items ?? []) : undefined
  );
  const editable = computed(
    () => !blocked.value && can('query') && view('status') && (original.value ? original.value.status === 'DRAFT' && can('update') : can('add'))
  );
  const write = (key: string) => editable.value && view(key) && user.canEditField(resource + (original.value ? '' : 'Create'), key);
  const appendable = computed(() => ['items', 'kind', 'quantity', 'price', 'processName'].every(write));
  const canAdjust = computed(
    () =>
      !blocked.value && can('query') && original.value?.status === 'DRAFT' &&
      can('adjust') &&
      ['price', 'reason', 'items'].every((k) => view(k) && user.canEditField(resource, k)) &&
      ['itemAmount', 'quantity', 'amount', 'baseAmount', 'month', 'employeeId'].every(view)
  );
  const adjustedItem = computed(() => adjustment.value && view('items') && view('price')
    ? original.value?.items?.find((row) => row.id === adjustment.value?.itemId && row.kind !== 'TIMED' && row.price != null) : undefined);
  const changedPrice = computed(() => compareNumber(adjustment.value?.price, adjustedItem.value?.price));
  const adjustmentDirty = computed(() => canAdjust.value && !!adjustedItem.value && (changedPrice.value !== 0 || !!adjustment.value?.reason.trim()));
  const canSubmitPrice = computed(() => canAdjust.value && !!adjustedItem.value && !!changedPrice.value && !!adjustment.value?.reason.trim());
  const extra = useInlineFields(resource),
    cols = useRowColumns(extra.design);
  const shown = (key: string) => view(key) && extra.design.shown(key);
  provideRowSheet(
    () => draft.value,
    (group) => group === 'items' && write('items'),
    () => original.value
  );
  const initial = ref('');
  const dirty = computed(() => open.value && !blocked.value && !opening.value && (extra.dirty.value || JSON.stringify(draft.value) !== initial.value));
  // 工票候选和父计划资料分别核权。缺少计划编号权时仍可按原工票权限选择。
  const canSeeSource = () => ['items', 'kind', 'sourceId'].every(view);
  // 无可见扩展时也要复核固定的制单、订单配码与款号授权。不能靠动态引用替代工票的上游权限。
  const stages = computed(() => itemStageAccess(user));
  const canTicket = () => user.permissionsReady && canSeeSource() && user.hasPermission('cutting:plan:query') &&
    user.hasPermission('mps:order:query') && mpsSourceVisible(user) && canQueryItem(user) &&
    ['number', 'status', 'lines', 'productionLineId', 'quantity'].every((key) => user.canViewField('mpsOrder', key)) &&
    user.canViewField('productionOrderLine', 'quantity') &&
    ['mpsLineId', 'tickets', 'ticketNo', 'ticketQty', 'ticketStatus', 'status'].every((key) => user.canViewField('cuttingPlan', key));
  const canPlan = () => canTicket() && user.canViewField('cuttingPlan', 'number') && canReferenceSource('cuttingPlan', user);
  const canTimed = () => canSeeSource() && user.hasPermission('workpay:hours:query') &&
    user.hasPermission('personnel:employee:query') && user.canViewField('personnelEmployee', 'name') &&
    ['number', 'employeeId', 'workDate', 'status', 'taskName', 'hours', 'price', 'amount'].every((key) => user.canViewField('workHours', key));
  const canTransfer = () => canTimed() && user.hasPermission('workpay:hours:pay') && !!draft.value.employeeId && !!draft.value.month &&
    ['employeeId', 'month', 'quantity', 'price', 'processName'].every(view);
  const canLookup = (kind?: Kind) => linked(kind) && write('sourceId') && (
    kind === 'TIMED' ? canTransfer() : kind === 'CUT' ? canTicket() : user.hasPermission(kind === 'QUALITY' ? 'quality:workshop:query' : 'dispatch:job:query')
  );
  const kindOptions = computed(() =>
    (Object.keys(kinds) as Kind[])
      .filter((kind) => !linked(kind) || canLookup(kind))
      .map((value) => ({ value, label: kinds[value] }))
  );
  const widths: Record<string, number> = { kind: 126, sourceId: 206, processName: 152, quantity: 126, price: 116, itemAmount: 112 };
  const columns = computed(() => [
    ...['kind', 'sourceId', 'processName', 'quantity', 'price', 'itemAmount']
      .filter(view)
      .map((dataIndex) => ({ dataIndex, title: labels[dataIndex], width: widths[dataIndex] })),
    ...cols.columns('items'),
    ...sourceFields.value,
    ...(canAdjust.value || appendable.value ? [{ key: 'controls', headerQuery: 'resize' as const, title: '操作', width: 80, fixed: 'right' as const }] : []),
  ]);
  let serial = 0,
    epoch = 0;
  const localKeys = new WeakMap<Item, number>();
  function rowKey(row: Item) {
    if (!localKeys.has(row)) localKeys.set(row, ++serial);
    return row.id ?? localKeys.get(row)!;
  }
  const cell = (row: Item, key: keyof Item) =>
    key === 'kind' && row.kind
      ? kinds[row.kind]
      : key === 'sourceId'
      ? row.sourceNumber ?? '—'
      : key === 'processName'
      ? row.processName ?? '—'
      : displayDecimal(row[key]);
  const employee = (value?: string) => {
    draft.value.employeeId = value;
  };
  function remove(row: Item) {
    if (active.value === row) resetChoices();
    draft.value.items = draft.value.items?.filter((i) => i !== row);
  }
  type Choice = { label: string; value: string; quantity?: string; processName?: string; cuttingPlanId?: string; revision?: number;
    sourceVersion?: number; price?: string; sourceNumber?: string };
  const searching = ref(false);
  const choices = ref<Choice[]>([]);
  const active = ref<Item>();
  let timedPage = 0;
  // 新搜索使用当前配置，滚动续页沿用第一批的页长。
  let timedSize = PAGE_SIZE;
  let timedTotal = 0;
  let timedKeyword = '';
  const optionsFor = (row: Item) => (row === active.value ? choices.value : row.sourceId ? [{ label: row.sourceNumber, value: row.sourceId }] : []);
  function resetChoices() {
    ++epoch;
    timedPage = timedTotal = 0;
    timedKeyword = '';
    active.value = undefined;
    choices.value = [];
    searching.value = false;
  }
  function chooseKind(row: Item, value: Kind) {
    resetChoices();
    if (row.kind === 'TIMED' || value === 'TIMED') row.price = undefined;
    Object.assign(row, { kind: value, sourceId: undefined, sourceVersion: undefined, sourceNumber: undefined, cuttingPlanId: undefined,
      quantity: undefined, processName: undefined });
  }
  function choose(row: Item, value: string, option: Choice) {
    if (busy.value || searching.value || !activeRecord(sequence) || active.value !== row ||
        !draft.value.items?.includes(row) || !canLookup(row.kind) || option?.revision !== epoch || option.value !== value) return;
    // 同一号码可能出现在不同来源和不同批次，只接受本行最近一次可见候选。
    const matches = choices.value.filter((entry) => entry.value === value && entry.revision === epoch);
    if (matches.length !== 1) return;
    const selected = matches[0];
    row.sourceId = value;
    row.sourceNumber = selected.sourceNumber ?? selected.label;
    if (row.kind === 'TIMED') {
      row.sourceVersion = selected.sourceVersion;
      row.price = selected.price;
    }
    row.quantity = selected.quantity;
    row.processName = selected.processName;
    row.cuttingPlanId = row.kind === 'CUT' && canPlan() ? selected.cuttingPlanId : undefined;
    resetChoices();
  }
  // 切换员工或月份时立即失效旧来源和在途请求，不触碰已持久化的工票。
  watch([() => draft.value.employeeId, () => draft.value.month], () => {
    if (active.value?.kind === 'TIMED') resetChoices();
    for (const row of draft.value.items ?? []) {
      if (!row.id && row.kind === 'TIMED') chooseKind(row, 'TIMED');
    }
  }, { flush: 'sync' });

  function moreTimed(row: Item, event: Event) {
    if (row.kind !== 'TIMED' || row !== active.value || searching.value || !timedPage || timedPage * timedSize >= timedTotal) return;
    const target = event.target as HTMLElement;
    if (target && target.scrollTop + target.clientHeight + 32 >= target.scrollHeight) void lookup(row, timedKeyword, true);
  }
  async function lookup(row: Item, keyword?: string, append = false) {
    if (busy.value || !activeRecord(sequence) || !rowAnchors.visible('sourceId') ||
        !draft.value.items?.includes(row) || !canLookup(row.kind)) return;
    const kind = row.kind;
    const token = ++epoch,
      session = captureSession();
    const previous = append ? choices.value : [];
    const pageNum = append ? timedPage + 1 : 1;
    active.value = row;
    if (!append) {
      choices.value = [];
      timedPage = timedTotal = 0;
    }
    searching.value = true;
    try {
      let result: Choice[];
      if (row.kind === 'TIMED') {
        const { employeeId, month } = draft.value;
        if (!employeeId || !month || !canTransfer()) return;
        const pageSize = append ? timedSize : PAGE_SIZE;
        const data = (await workHoursApi.payable({ employeeId, month, keyword: keyword?.trim() || undefined, pageNum, pageSize })).data;
        if (token !== epoch || !isCurrentSession(session) || !canTransfer() || employeeId !== draft.value.employeeId || month !== draft.value.month) return;
        timedPage = pageNum;
        timedSize = pageSize;
        timedTotal = data.list.length ? Number(data.total) : 0;
        timedKeyword = keyword ?? '';
        result = [...previous, ...data.list.flatMap((item) => item.number && item.taskName && item.hours && item.price &&
          item.workDate?.startsWith(month + '-') && Number.isSafeInteger(item.version) ? [{
            value: item.id,
            label: [item.number, item.workDate, item.taskName, displayDecimal(item.hours) + ' 小时'].join(' · '),
            sourceNumber: item.number,
            quantity: item.hours,
            price: item.price,
            sourceVersion: item.version,
            processName: item.taskName,
          }] : [])];
        result = [...new Map(result.map((choice) => [choice.value, choice])).values()];
      } else if (row.kind === 'CUT') {
        result = (await cuttingApi.tickets(keyword)).data.map((item) => ({
          value: item.id,
          label: item.number,
          cuttingPlanId: canPlan() ? referenceId(item.planId) : undefined,
          quantity: view('quantity') && user.canViewField('cuttingPlan', 'ticketQty') ? item.quantity : undefined,
          processName: view('processName') ? '裁床计件' : undefined,
        }));
      } else if (row.kind === 'QUALITY') {
        const page = await workshopApi.page({ project: false, status: 'RESULT', pageNum: 1, pageSize: PAGE_SIZE, keyword });
        const readable = (key: string) => user.canViewField('qualityWorkshop', key);
        result = page.data.list.flatMap((item) => item.number ? [{
          value: item.id,
          label: item.number,
          quantity: view('quantity') && ['acceptedQty', 'repairedQty', 'badQty'].every(readable) ? qualityQuantity(item) : undefined,
          processName: view('processName') && readable('processName') ? item.processName : undefined,
        }] : []);
      } else {
        result = (await dispatchApi.options(keyword)).data.flatMap((item) =>
          typeof item.value === 'string' ? [{ value: item.value, label: item.label }] : []
        );
      }
      if (token === epoch && isCurrentSession(session) && active.value === row && draft.value.items?.includes(row) &&
          row.kind === kind && canLookup(kind)) {
        choices.value = result.filter((entry) => referenceId(entry.value)).map((entry) => ({ ...entry, revision: token }));
      }
    } catch (error) {
      if (token === epoch && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      if (token === epoch) searching.value = false;
    }
  }
  function requestClose() {
    return adjustment.value || busy.value ? false : panel.value?.requestClose() ?? true;
  }
  function close() {
    ++sequence;
    resetChoices();
    blocked.value = initial.value = '';
    open.value = opening.value = busy.value = false;
    draft.value = {};
    original.value = undefined;
    adjustment.value = undefined;
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], close, { flush: 'sync' });
  watch([canTicket, canPlan, () => stages.value.formal, () => stages.value.design],
    ([tickets, plans, formal, design], [hadTickets, hadPlans, hadFormal, hadDesign]) => {
      // 工票回包不附带款号阶段，失去任一原有阶段后须按新范围重选。
      if (open.value && (opening.value || draft.value.items?.some((row) => row.kind === 'CUT')) &&
          ((hadTickets && !tickets) || (hadPlans && !plans) || (hadFormal && !formal) || (hadDesign && !design))) close();
    }, { flush: 'sync' });
  onBeforeUnmount(close);
  const activeRecord = (token: number) => token === sequence && open.value && can('query') && isCurrentSession(session);
  async function fill(row?: Saved, retain = false) {
    resetChoices();
    // 回读时同样裁剪只读父键，不能把失效响应留在草稿里等下次授权复活。
    if (row?.items?.some((item) => item.cuttingPlanId !== undefined)) {
      const allowed = canPlan() && row.status !== 'VOID';
      row = { ...row, items: row.items.map((item) => ({
        ...item,
        cuttingPlanId: allowed && item.kind === 'CUT' && referenceId(item.sourceId) ? referenceId(item.cuttingPlanId) : undefined,
      })) };
    }
    original.value = row;
    draft.value = row ? JSON.parse(JSON.stringify(row)) : { items: [{}] };
    initial.value = JSON.stringify(draft.value);
    await extra.load(row?.id, row?.version, false, row, editable.value, retain);
  }
  async function showModal(id?: string) {
    if (busy.value || open.value || !can('query')) return;
    const token = ++sequence;
    session = captureSession();
    busy.value = opening.value = open.value = true;
    let ready = false;
    try {
      const row = id ? (await api.detail(id)).data : undefined;
      if (!activeRecord(token)) return;
      if (id && (!row || row.id !== id || row.version == null)) {
        message.warning('工资单或版本不可用，请刷新后重新打开');
        return;
      }
      collapsed.value = false;
      await fill(row);
      ready = activeRecord(token);
    } catch (error) {
      if (activeRecord(token)) errorReporter.captureError(error);
    } finally {
      if (token === sequence) {
        if (!ready) close();
        else busy.value = opening.value = false;
      }
    }
  }
  function startAdjustment(row: Item) {
    if (!busy.value && !dirty.value && row.id && row.kind !== 'TIMED' && row.price && canAdjust.value) adjustment.value = { itemId: row.id, price: row.price, reason: '' };
  }
  function writeFailure(error: unknown) {
    errorReporter.captureError(error);
    const { code } = readSaveFailure(error);
    if (!code || [30004, 30005, 30038].includes(code)) {
      adjustment.value = undefined;
      blocked.value = code === 30038 || code === 30005 ? '工资单或权限已变化，请重新打开核对' : '提交结果未知，请刷新列表核对';
      message.warning(blocked.value);
      emit('reloadList');
    }
  }
  async function refreshSaved(id: string | undefined, token: number, restore?: () => Promise<void>) {
    if (!activeRecord(token)) return false;
    emit('reloadList', original.value?.id ?? id);
    try {
      if (typeof id === 'string' && id && (!original.value || original.value.id === id)) {
        const { data: row } = await api.detail(id);
        if (!activeRecord(token)) return false;
        if (row && row.id === id && Number.isSafeInteger(row.version) && row.version >= (original.value?.version ?? 0)) {
          await fill(row, true);
          if (!activeRecord(token)) return false;
          if (adjustment.value) {
            adjustment.value.price = adjustedItem.value?.price ?? '';
            adjustment.value.reason = '';
          }
          if (extra.ready.value && !extra.problem.value) {
            await nextTick();
            if (!activeRecord(token)) return false;
            panel.value?.resetChanges?.();
            await restore?.();
            return true;
          }
        }
      }
    } catch (error) {
      if (!activeRecord(token)) return false;
      errorReporter.captureError(error);
    }
    blocked.value = '工资单已保存，未能读取最新明细，请刷新列表核对';
    message.warning(blocked.value);
    return false;
  }
  async function adjust() {
    if (!canSubmitPrice.value || busy.value || dirty.value || !activeRecord(sequence) || !original.value || !adjustment.value) return;
    const { id, version } = original.value;
    busy.value = true;
    const token = sequence;
    const restore = panel.value?.captureScroll?.();
    try {
      const result = await api.adjust({ id, version, ...adjustment.value });
      if (!activeRecord(token)) return;
      message.success('已调整工价并保留调价前金额');
      return await refreshSaved(result?.data ?? id, token, restore);
    } catch (error) {
      if (activeRecord(token)) writeFailure(error);
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  async function save() {
    if (busy.value || adjustment.value || !activeRecord(sequence) || !editable.value || (original.value && !dirty.value)) return false;
    busy.value = true;
    const token = sequence;
    try {
      const doc = draft.value,
        old = original.value;
      if (!old && (!doc.month || !doc.employeeId)) {
        message.warning('请选择员工和工资月份');
        return false;
      }
      if (!extra.validate()) return false;
      const missing = cols.missing(doc, old, write);
      const issue = mainViolation(extra.design.schema.value?.appearance, doc, old, write);
      if (missing || issue) {
        message.warning(missing?.message ?? issue?.message);
        return false;
      }
      const payload: Sheet = old ? { id: old.id, version: old.version } : { month: doc.month, employeeId: doc.employeeId };
      if (write('remark') && doc.remark !== old?.remark) payload.remark = doc.remark ?? '';
      if (write('includeReward') && doc.includeReward !== old?.includeReward) payload.includeReward = doc.includeReward;
      if (write('items')) {
        const rows = doc.items ?? [];
        if (rows.some((row) => row.kind === 'TIMED') && rows.some((row) => row.kind === 'HOURS')) {
          message.warning('同月不能混用手填工时与计时工单');
          return false;
        }
        const transfers = rows.filter((row) => !row.id && row.kind === 'TIMED');
        if (transfers.some((entry) => !canTransfer() || !entry.sourceId || !Number.isSafeInteger(entry.sourceVersion) ||
            rows.some((other) => other !== entry && other.kind === 'TIMED' && other.sourceId === entry.sourceId))) {
          message.warning('请核对计时工单来源、版本和重复选择');
          return false;
        }
        if (
          !rows.length ||
          rows.some((r) => !r.id && (!r.kind || !r.price || (linked(r.kind) ? !r.sourceId : !r.quantity || !r.processName?.trim())))
        ) {
          message.warning('请完整填写工票来源、数量及工价');
          return false;
        }
        payload.items = rows.map((r) => {
          const row = itemInput(r);
          cols.patch('items', r, old?.items?.find((v) => v.id === r.id), row);
          return row;
        });
      }
      const body = extra.attach(payload);
      const config = extra.design.actionConfig();
      const restore = panel.value?.captureScroll?.();
      let id: string | undefined;
      try {
        const response = await api.save(body, config);
        id = response?.data ?? old?.id;
      } catch (error) {
        if (activeRecord(token)) writeFailure(error);
        return false;
      }
      if (!activeRecord(token)) return false;
      message.success('工资草稿已保存');
      return await refreshSaved(id, token, restore);
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  defineExpose({ showModal, requestClose, dirty, open });

  const showSource = () => open.value && !blocked.value && !opening.value && can('query') && draft.value.status !== 'VOID' &&
    canSeeSource();
  // 工票号和行键都不能代替真实父计划键。候选按计划键去重，明细按各自行的计划键回显。
  const planKey = (row: Item) => row.kind === 'CUT' && referenceId(row.sourceId) ? referenceId(row.cuttingPlanId) : undefined;
  const canDispatch = () => user.hasPermission('dispatch:job:query') && user.canViewField('dispatchJob', 'number');
  const canQuality = () => user.hasPermission('quality:workshop:query') && user.canViewField('qualityWorkshop', 'number');
  const rowAnchors = useReferenceAnchors();
  watch(() => rowAnchors.visible('sourceId'), (shown) => {
    if (!shown && active.value) resetChoices();
  }, { flush: 'sync' });
  const sourceFields = useSourceColumns<Item>(() => draft.value.items ?? [], () => showSource() && rowAnchors.visible('sourceId'), [
    { source: 'cuttingPlan', slot: 'cut', label: '裁剪计划', id: planKey,
      enabled: () => canPlan() && !!draft.value.items?.some((row) => planKey(row)) },
    { source: 'workHours', slot: 'timed', label: '计时工单', id: (row) => row.kind === 'TIMED' ? row.sourceId : undefined,
      enabled: () => canTimed() && !!draft.value.items?.some((row) => row.kind === 'TIMED') },
    { source: 'dispatchJob', slot: 'job', label: '派工单', id: (row) => row.kind === 'DISPATCH' ? row.sourceId : undefined,
      enabled: () => canDispatch() && !!draft.value.items?.some((row) => row.kind === 'DISPATCH') },
    { source: 'qualityWorkshop', slot: 'quality', label: '质检任务', id: (row) => row.kind === 'QUALITY' ? row.sourceId : undefined,
      enabled: () => canQuality() && !!draft.value.items?.some((row) => row.kind === 'QUALITY') },
  ], 'detail');
  const optionNote = useOptionNotes(() => choices.value, () => showSource() && rowAnchors.visible('sourceId') && write('sourceId') &&
    !!active.value && !!draft.value.items?.includes(active.value) && !searching.value, [
    { source: 'cuttingPlan', slot: 'cutChoice', label: '裁剪计划', id: (row) => row.cuttingPlanId,
      enabled: () => active.value?.kind === 'CUT' && canPlan() },
    { source: 'workHours', slot: 'timedChoice', label: '计时工单', id: (row) => row.value,
      enabled: () => active.value?.kind === 'TIMED' && canTransfer() },
    { source: 'dispatchJob', slot: 'jobChoice', label: '派工单', id: (row) => row.value,
      enabled: () => active.value?.kind === 'DISPATCH' && canDispatch() },
    { source: 'qualityWorkshop', slot: 'qualityChoice', label: '质检任务', id: (row) => row.value,
      enabled: () => active.value?.kind === 'QUALITY' && canQuality() },
  ]);
  function sourceNote(value: unknown) {
    const choice = choices.value.find((entry) => entry.value === value);
    if (choice) return optionNote(active.value?.kind === 'CUT' ? choice.cuttingPlanId : choice.value);
  }
</script>
<style scoped>
  .loading {
    display: block;
    padding: 48px 0;
  }
  .salary {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
    min-width: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
    gap: 12px;
  }
  .grid :deep(.ant-picker),
  .salary :deep(.ant-select),
  .salary :deep(.ant-input-number) {
    width: 100%;
  }
  .left {
    text-align: left;
  }
  p {
    margin: 0;
    color: var(--ant-color-text-secondary);
  }
</style>
