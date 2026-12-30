<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="moving ? '顺延排产' : '拆分排期'"
    :busy="busy || picking"
    :draft="draft"
    :dirty="dirty"
    :change-labels="scheduleLabels"
    :save-changes="!outcome && (moving ? mayShift : days.length) ? save : undefined"
    :save-label="moving ? '确认顺延' : '生成草稿'"
    @close="close"
  >
    <template v-if="visible && moving && !outcome">
      <a-descriptions size="small" bordered :column="2">
        <a-descriptions-item v-for="key in shiftFields.filter(view)" :key="key" :label="scheduleLabels[key]">
          {{ display(moving, key) }}
          <ReferenceValues v-if="shiftReferences[key]" v-bind="shiftReferences[key]" :label="scheduleLabels[key]" :enabled="visible && view(key)" inline />
        </a-descriptions-item>
      </a-descriptions>
      <a-form layout="vertical" :disabled="busy || !mayShift" :model="draft">
        <a-form-item label="最早排产日期" name="bizDate" required extra="原排产数量不变，从所选日期起寻找整单可排的首个工作日。">
          <a-date-picker v-model:value="draft.bizDate" :disabled-date="beforeOriginal" value-format="YYYY-MM-DD" :allow-clear="false" />
        </a-form-item>
      </a-form>
    </template>
    <template v-else-if="visible && !moving && split()">
      <a-form :inert="outcome ? '' : undefined" :disabled="busy || !!outcome" layout="vertical" class="plan-inputs" :model="draft">
        <a-form-item class="wide" label="生产明细" name="productionId" required extra="× 后为订单行原数量。关联制单时，还需核对制单行可排余量。">
          <CommonSelect
            v-model:value="draft.productionId"
            type="schedule"
            :params="{ scheduleField: 'productionId' }"
            placeholder="搜索生产订单号、选择明细"
            :disabled="busy || !!origin"
            remote-search
            @change="clearMps"
          />
        </a-form-item>
        <a-form-item v-if="canMps() && shown('mpsLineId')" name="mpsLineId" label="生产制单" :required="required('mpsLineId')">
          <a-space wrap>
            <a-button :disabled="busy || !draft.productionId" @click="picking = true">{{ mpsLabel || '选择制单' }}</a-button>
            <a-button v-if="draft.mpsLineId" type="link" @click="clearMps">清除</a-button>
          </a-space>
          <ReferenceValues v-if="draft.mpsLineId && mpsOrderId" source="mpsOrder" label="生产制单"
            :id="mpsOrderId" :enabled="visible && canMps() && !outcome" inline />
        </a-form-item>
        <a-form-item label="加工厂" name="factoryId" required>
          <CommonSelect
            v-model:value="draft.factoryId"
            type="schedule"
            :params="{ scheduleField: 'factoryId' }"
            placeholder="选择加工厂"
            remote-search
            :disabled="busy"
            @change="draft.lineId = undefined"
          />
        </a-form-item>
        <a-form-item label="生产线" name="lineId" required>
          <CommonSelect
            v-model:value="draft.lineId"
            type="schedule"
            :params="{ scheduleField: 'lineId', scheduleFactoryId: draft.factoryId }"
            :placeholder="draft.factoryId ? '选择生产线' : '请先选择加工厂'"
            remote-search
            :disabled="busy || !draft.factoryId"
          />
        </a-form-item>
        <a-form-item label="起排日期" name="bizDate" required>
          <a-date-picker v-model:value="draft.bizDate" value-format="YYYY-MM-DD" :allow-clear="false" />
          <template #extra><WorkdaySuggestion :date="draft.bizDate" :disabled="busy" @choose="draft.bizDate = $event" /></template>
        </a-form-item>
        <a-form-item label="本次排产总量" name="quantity" required>
          <DecimalNumber v-model:value="draft.quantity" placeholder="可分多次排产" :min="0" />
        </a-form-item>
        <a-form-item label="默认日产能" name="capacity" required>
          <DecimalNumber v-model:value="draft.capacity" placeholder="未配置的日期适用" :min="0" />
        </a-form-item>
        <a-form-item
          v-if="can('optimize')"
          class="wide"
          label="跨线优化"
          name="alternatives"
          extra="优先排入最早可生产的日期。同日先用空余产能较大的线，余量相同时主线优先。"
        >
          <a-button :disabled="busy || (draft.alternatives?.length ?? 0) >= 9" @click="addLine">增加候选线</a-button>
          <div v-for="(item, index) in draft.alternatives" :key="index" class="candidate">
            <strong>候选 {{ index + 1 }}</strong>
            <CommonSelect
              v-model:value="item.factoryId"
              type="schedule"
              :params="{ scheduleField: 'factoryId' }"
              placeholder="加工厂"
              remote-search
              :disabled="busy"
              @change="item.lineId = undefined"
            />
            <CommonSelect
              v-model:value="item.lineId"
              type="schedule"
              :params="{ scheduleField: 'lineId', scheduleFactoryId: item.factoryId }"
              placeholder="生产线"
              remote-search
              :disabled="busy || !item.factoryId"
            />
            <DecimalNumber v-model:value="item.capacity" placeholder="默认日产能" :min="0" :disabled="busy" />
            <a-button danger :disabled="busy" @click="draft.alternatives?.splice(index, 1)">移除</a-button>
          </div>
        </a-form-item>
        <a-form-item v-if="writable('remark', true) && shown('remark')" label="备注" name="remark" :required="required('remark')">
          <a-input v-model:value.trim="draft.remark" allow-clear :maxlength="1000" placeholder="写入每张排产草稿" />
        </a-form-item>
      </a-form>
      <InlineFields :disabled="busy || !!outcome" :unsaved="dirty" />
      <section class="preview">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <strong>逐日试排</strong>
            <span v-if="days.length">{{ days.length }} 张草稿 · 合计 {{ totalQty(days) }} · 预计 {{ days[days.length - 1].bizDate }} 排完</span>
          </div>
        </div>
        <RecordTable
          @column-visibility="rowAnchors.changed"
          :table-id="TABLE_ID_CONST.EMBEDDED.CAPACITY_DAYS"
          v-if="days.length"
          :columns="[...columns, ...previewReferences]"
          :data-source="previewRows"
          :pagination="false"
          size="small"
          bordered
          row-key="slotKey"
          :scroll="{ x: 'max-content', y: '34vh' }"
        >
          <template #bodyCell="{ column, text }">{{ ['bizDate', 'route'].includes(column.dataIndex) ? text : displayDecimal(text) }}</template>
        </RecordTable>
        <a-alert v-else type="info" show-icon message="按工作日分配，跳过休息日及已满日期。试排不占产能，确认后按天生成草稿。" />
      </section>
      <MpsSourcePicker v-if="picking && canMps()" mode="single" :production-line-id="draft.productionId" @pick="pickMps" @cancel="picking = false" />
    </template>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">{{ outcome || (!dirty && moving) ? '关闭' : '取消' }}</a-button>
        <SavedBatchResult v-if="outcome" kind="Schedule" :result="outcome" @saved="emit('saved', $event)" />
        <a-button v-if="!outcome && !moving" :type="days.length ? 'default' : 'primary'" :disabled="busy" :loading="testing" @click="preview">试排</a-button>
        <a-button v-if="!outcome" type="primary" :loading="saving" :disabled="busy || (moving ? !mayShift || draft.bizDate === moving.bizDate : !days.length)" @click="save">{{
          moving ? '确认顺延' : days.length ? '生成 ' + days.length + ' 张草稿' : '生成草稿'
        }}</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { supplyReference, useSupplyColumns, type SupplyReference } from '/@/components/business/supply/references';
  import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue';
  import SavedBatchResult from '/@/components/business/supply/saved-batch.vue';
  import { readBackIssue, savedBatch, unknownIssue, type SavedBatch } from '/@/components/business/supply/saved-record';
  import { message } from 'ant-design-vue';
  import dayjs, { type Dayjs } from 'dayjs';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import MpsSourcePicker from '/@/components/business/mps/source-picker.vue';
  import { useMpsAccess } from '/@/views/business/mps/order/access';
  import WorkdaySuggestion from '/@/components/business/workday/suggestion.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { Execution, Line } from '/@/api/business/mps/order/order-model';
  import { supplyApi, type SupplyRow } from '/@/api/business/supply/supply-api';
  import type { ScheduleSplit, DayPlan, Placement, PlanLine } from '/@/api/business/supply/schedule/schedule-model';
  import { scheduleApi } from '/@/api/business/supply/schedule/schedule-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import { amountValid, display, eligible, scheduleLabels, scheduleAccess, resource, totalQty, uncertain } from './access';

  const emit = defineEmits<{ saved: [id?: Id]; close: [] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const outcome = ref<SavedBatch>();
  const user = useUserStore();
  const { split, shift, view, writable, can } = scheduleAccess(user);
  const { canPickExecution } = useMpsAccess();
  const extra = useInlineFields(resource);
  const visible = ref(false),
    testing = ref(false),
    saving = ref(false),
    picking = ref(false),
    mpsLabel = ref('');
  const moving = ref<SupplyRow>(),
    origin = ref<Id>();
  const mayShift = computed(() => !!moving.value && shift(moving.value) && eligible(moving.value, 'shift'));
  const busy = computed(() => testing.value || saving.value);
  const days = ref<DayPlan[] | Placement[]>([]);
  type Candidate = Partial<Omit<PlanLine, 'capacity'>> & { capacity?: string | null };
  const draft = ref<
    Partial<Omit<ScheduleSplit, 'capacity' | 'quantity'>> & {
      quantity?: string | null;
      capacity?: string | null;
      alternatives?: Candidate[];
    }
  >({});
  const cross = computed(() => !!draft.value.alternatives?.length);
  function addLine() {
    if (!can('optimize') || busy.value || (draft.value.alternatives?.length ?? 0) >= 9) return;
    (draft.value.alternatives ??= []).push({ factoryId: draft.value.factoryId, capacity: draft.value.capacity });
  }
  const previewRows = computed(() =>
    days.value.map((row) => {
      const line = (row as Partial<Placement>).lineId;
      const route = line === draft.value.lineId ? '主线' : '候选 ' + ((draft.value.alternatives?.findIndex((v) => v.lineId === line) ?? -1) + 1);
      return { ...row, route: line ? route : '主线', slotKey: row.bizDate + '-' + line };
    })
  );
  const shiftFields = ['number', 'bizDate', 'factoryId', 'lineId', 'productionId', 'quantity'];
  const mpsOrderId = ref<Id>();
  const shiftReferences = computed(() => {
    const links: Record<string, SupplyReference> = {};
    const row = moving.value;
    if (!visible.value || !row || !can('query') || outcome.value) return links;
    if (view('number')) links.number = { source: 'supplySchedule', id: row.id };
    for (const key of ['factoryId', 'productionId']) {
      const link = view(key) && supplyReference('Schedule', key, row[key], row);
      if (link) links[key] = link;
    }
    return links;
  });
  const rowAnchors = useReferenceAnchors();
  const previewReferences = useSupplyColumns(() => previewRows.value, [{
    source: 'partnerFactory', label: '加工厂', slot: 'factoryId',
    enabled: () => visible.value && !moving.value && !outcome.value && split() && cross.value && view('factoryId') && rowAnchors.visible('route'),
    id: row => 'factoryId' in row ? row.factoryId : undefined,
  }]);
  const columns = computed(() =>
    ['bizDate', 'route', 'capacity', ...(cross.value ? ['occupied'] : []), 'quantity'].map((dataIndex) => ({
      dataIndex,
      title: dataIndex === 'route' ? '排入产线' : dataIndex === 'occupied' ? '当日已排' : scheduleLabels[dataIndex],
      width: 152,
    }))
  );
  const canMps = () => writable('mpsLineId', true) && canPickExecution();
  const required = (key: string) => extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => required(key) || extra.design.shown(key);
  let session = captureSession(),
    seq = 0;
  const initial = ref('');
  const snapshot = computed(() => JSON.stringify(draft.value));
  let changeCount = 0;
  const dirty = computed(() => visible.value && !outcome.value && (snapshot.value !== initial.value || (!moving.value && extra.dirty.value)));
  watch(
    [snapshot, () => JSON.stringify(extra.patch.value)],
    () => {
      ++changeCount;
      days.value = [];
    },
    { flush: 'sync' }
  );
  function beforeOriginal(date: Dayjs) {
    return !date.isAfter(dayjs(String(moving.value?.bizDate)), 'day');
  }
  function clearMps() {
    mpsOrderId.value = undefined;
    delete draft.value.mpsLineId;
    mpsLabel.value = '';
    picking.value = false;
  }
  function pickMps(order: Execution, lines: Line[]) {
    const line = lines[0];
    if (!picking.value || !canMps() || !line?.id || line.productionLineId !== draft.value.productionId || !isCurrentSession(session)) return;
    draft.value.mpsLineId = line.id;
    mpsOrderId.value = order.id;
    mpsLabel.value = order.number;
    picking.value = false;
  }
  function close() {
    mpsOrderId.value = undefined;
    ++seq;
    visible.value = false;
    outcome.value = undefined;
    moving.value = undefined;
    origin.value = undefined;
    days.value = [];
    draft.value = {};
    mpsLabel.value = '';
    testing.value = saving.value = picking.value = false;
    emit('close');
  }
  async function showModal(row?: SupplyRow, productionId?: Id) {
    if (visible.value || busy.value || (row ? !shift(row) || !eligible(row, 'shift') || !row.bizDate : !split())) return false;
    const token = ++seq;
    session = captureSession();
    moving.value = row;
    origin.value = productionId;
    draft.value = row
      ? { bizDate: dayjs(String(row.bizDate)).add(1, 'day').format('YYYY-MM-DD') }
      : { bizDate: dayjs().format('YYYY-MM-DD'), productionId };
    initial.value = snapshot.value;
    days.value = [];
    mpsLabel.value = '';
    visible.value = true;
    if (!row) await extra.load();
    return token === seq && isCurrentSession(session) && visible.value;
  }
  function command() {
    if (!split() || !extra.validate()) return;
    const { factoryId, lineId, productionId, bizDate, capacity, quantity, remark, mpsLineId } = draft.value;
    if (!productionId || !factoryId || !lineId || !bizDate) {
      message.warning('请先选择生产明细、加工厂、生产线和起排日期');
      return;
    }
    if (!amountValid(quantity) || !amountValid(capacity)) {
      message.warning('排产总量和默认日产能须为正数，最多14位整数和10位小数');
      return;
    }
    if (mpsLineId && (!canMps() || !shown('mpsLineId'))) {
      message.warning('请重新核对制单权限');
      return;
    }
    if ((required('remark') && writable('remark', true) && !remark) || (required('mpsLineId') && canMps() && !mpsLineId)) {
      message.warning('请检查必填的备注或制单');
      return;
    }
    const payload: ScheduleSplit = { factoryId, lineId, productionId, bizDate, capacity: capacity!, quantity: quantity! };
    if (cross.value) {
      const lines = new Set([lineId]);
      if (!can('optimize')) return;
      for (const item of draft.value.alternatives ?? []) {
        if (!item.factoryId || !item.lineId || lines.has(item.lineId) || !amountValid(item.capacity)) {
          message.warning('请补全各候选线的工厂、生产线和日产能，生产线不能重复');
          return;
        }
        lines.add(item.lineId);
      }
    }
    if (remark && writable('remark', true) && shown('remark')) payload.remark = remark;
    if (mpsLineId) payload.mpsLineId = mpsLineId;
    const issue = mainViolation(extra.design.schema.value?.appearance, payload, undefined, (key) => writable(key, true));
    if (issue) {
      message.warning(scheduleLabels[issue.key] + '，' + issue.message);
      return;
    }
    return extra.attach(payload);
  }
  async function preview() {
    if (busy.value || outcome.value || moving.value || !visible.value || !isCurrentSession(session)) return;
    const token = seq;
    testing.value = true;
    days.value = [];
    try {
      const request = command();
      if (!request) return;
      const stamp = changeCount;
      const { data } = cross.value
        ? await scheduleApi.previewCross({ plan: request, alternatives: draft.value.alternatives as PlanLine[] })
        : await scheduleApi.preview(request);
      if (stamp === changeCount && token === seq && isCurrentSession(session) && split()) days.value = data;
    } catch {
      /* 接口已提示，保留原输入供修正。 */
    } finally {
      if (token === seq) testing.value = false;
    }
  }
  async function save() {
    if (busy.value || picking.value || outcome.value || !visible.value || !isCurrentSession(session)) return false;
    saving.value = true;
    const token = seq;
    const active = () => token === seq && visible.value && isCurrentSession(session) && can('query');
    const restore = panel.value?.captureScroll?.();
    const row = moving.value;
    let confirmed = false;
    try {
      if (row) {
        const date = draft.value.bizDate;
        if (!shift(row) || !eligible(row, 'shift')) return;
        if (!date || beforeOriginal(dayjs(date))) {
          message.warning('顺延日期须晚于原排产日期');
          return;
        }
        const { data } = await scheduleApi.shift({ id: row.id, version: row.version, bizDate: date });
        if (!active()) return false;
        confirmed = true;
        const detail = (await supplyApi('Schedule').detail(row.id)).data;
        if (!active()) return false;
        if (detail?.id !== row.id || !Number.isSafeInteger(detail.version) || detail.version <= row.version ||
          !view('bizDate') || typeof detail.bizDate !== 'string' || detail.bizDate !== data) {
          outcome.value = { ids: [], issue: readBackIssue };
        } else {
          moving.value = detail;
          draft.value = { bizDate: detail.bizDate };
          initial.value = snapshot.value;
          message.success('已顺延至 ' + data);
        }
      } else {
        if (!days.value.length) return;
        const request = command();
        if (!request) return;
        extra.design.queue('拆分排期');
        const size = days.value.length;
        const result = cross.value
          ? await scheduleApi.splitCross(
              { plan: request, alternatives: draft.value.alternatives as PlanLine[], days: days.value as Placement[] },
              extra.design.actionConfig()
            )
          : await scheduleApi.split({ ...request, days: days.value }, extra.design.actionConfig());
        if (!active()) return false;
        confirmed = true;
        outcome.value = savedBatch(result?.data, size);
        if (!outcome.value.issue) message.success('已生成 ' + size + ' 张排产草稿');
      }
    } catch (error) {
      if (!active()) return false;
      if (!confirmed && !uncertain(error)) {
        days.value = [];
        return false;
      }
      outcome.value = { ids: [], issue: confirmed ? readBackIssue : unknownIssue };
    } finally {
      if (token === seq) saving.value = false;
    }
    await nextTick();
    if (!active()) return false;
    panel.value?.resetChanges?.();
    emit('saved', row?.id);
    await restore?.();
    return !outcome.value?.issue;
  }
  watch(
    () => [user.loginStamp, user.permissionVersion, user.fieldPermissionMap, can('query')],
    () => {
      if (visible.value) close();
    }
  );
  onBeforeUnmount(() => {
    ++seq;
  });
  defineExpose({ visible, showModal });
</script>
<style scoped>
  .plan-inputs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(218px, 100%), 1fr));
    gap: 12px 16px;
    container-type: inline-size;
  }
  .plan-inputs :deep(.ant-form-item) {
    min-width: 0;
    margin: 0;
  }
  .plan-inputs :deep(.ant-input-number),
  .plan-inputs :deep(.ant-picker) {
    width: 100%;
  }
  @container (min-width:460px) {
    .wide {
      grid-column: span 2;
    }
  }
  .preview {
    min-width: 0;
  }
  .candidate {
    display: grid;
    margin-top: 8px;
    grid-template-columns: repeat(auto-fit, minmax(min(115px, 100%), 1fr));
    align-items: center;
    gap: 8px;
  }
</style>
