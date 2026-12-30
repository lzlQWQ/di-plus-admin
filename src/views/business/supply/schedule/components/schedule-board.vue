<template>
  <RecordPanel
    ref="panel"
    title="排产甘特"
    :open="visible"
    :dirty="!!target"
    :busy="saving"
    :draft="target ?? {}"
    :save-changes="target ? save : undefined"
    @close="close"
  >
    <a-alert v-if="problem" type="warning" show-icon :message="problem" />
    <template v-else-if="visible && chart()">
      <a-space wrap>
        <a-button :disabled="saving" @click="navigate(-7)">前七天</a-button>
        <a-date-picker v-model:value="start" :disabled="saving" value-format="YYYY-MM-DD" :allow-clear="false" />
        <a-button :disabled="saving" @click="navigate(7)">后七天</a-button>
        <strong>本页 · {{ lanes.length }} 条线 · 所选七天已排 {{ total }} 件</strong>
      </a-space>
      <p>仅展示本页有权查看的草稿、已审单。拖动未锁定草稿，或先点单号再点目标空位。保存时按全公司占用校验。</p>
      <div class="viewport">
        <div class="row">
          <strong>工厂 / 生产线</strong>
          <strong v-for="day in dates" :key="day">{{ dayjs(day).format('MM/DD') }} · {{ subtotal(day) }} 件</strong>
        </div>
        <div v-for="lane in lanes" :key="lane.lineId" class="row">
          <div class="label">
            {{ lane.label }}<br />已排 {{ subtotal(undefined, lane.lineId) }} 件
            <small v-if="factoryReferences.length">{{ referenceText(factoryReferences, lane) }}</small>
          </div>
          <div
            v-for="day in dates"
            :key="day"
            class="slot"
            :class="{ destination: target?.bizDate === day && target.lineId === lane.lineId }"
            @dragover.prevent
            @drop.prevent="choose(lane, day)"
          >
            <button
              v-for="row in cells.get(lane.lineId + day)"
              :key="row.id"
              type="button"
              :disabled="!move(row) || saving"
              :draggable="move(row) && !saving"
              :class="{ chosen: selected?.id === row.id }"
              @dragstart="pick(row)"
              @click="pick(row)"
            >
              {{ row.number }}<br />{{ display(row, 'quantity') }} 件 · {{ row.scheduleLocked ? '锁排' : display(row, 'status') }}
              <small v-if="planReferences.length">{{ referenceText(planReferences, row) }}</small>
            </button>
            <button v-if="selected && allowed(lane, day)" class="drop" type="button" :disabled="saving" @click="choose(lane, day)">移至此处</button>
          </div>
        </div>
      </div>
      <p v-if="selected">已选 {{ selected.number }} · {{ display(selected, 'productionId') }} · {{ display(selected, 'quantity') }} 件</p>
      <a-alert v-if="target" show-icon type="warning" :message="'确认移至 ' + destination + ' · ' + target.bizDate + '，保存后释放原占用。'" />
    </template>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="saving" @click="leave">{{ target ? '取消' : '关闭' }}</a-button>
        <a-button v-if="selected" :disabled="saving" @click="reset">撤回选择</a-button>
        <a-button v-if="!problem" type="primary" :loading="saving" :disabled="!target" @click="save">确认调整</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { referenceText, supplyReference, useSupplyColumns } from '/@/components/business/supply/references';
  import { computed, nextTick, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { readBackIssue, unknownIssue } from '/@/components/business/supply/saved-record';
  import dayjs from 'dayjs';
  import Decimal from 'decimal.js';
  import { message } from 'ant-design-vue';
  import type { SupplyRow } from '/@/api/business/supply/supply-api';
  import type { Move } from '/@/api/business/supply/schedule/schedule-model';
  import type { Id } from '/@/types/id';
  import { scheduleApi } from '/@/api/business/supply/schedule/schedule-api';
  import { display, scheduleAccess, uncertain } from '/@/views/business/supply/schedule/access';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  type Lane = Pick<Move, 'factoryId' | 'lineId'> & { label: string };
  const props = defineProps<{ rows: SupplyRow[]; refresh: (id: Id) => Promise<unknown> }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const problem = ref('');
  let epoch = 0;
  const user = useUserStore();
  const { chart, move, writable } = scheduleAccess(user);
  const visible = ref(false);
  const saving = ref(false);
  const start = ref('');
  const selected = shallowRef<SupplyRow>();
  const target = ref<Move>();
  let session = captureSession();
  const dates = computed(() => Array.from({ length: 7 }, (_, i) => dayjs(start.value).add(i, 'day').format('YYYY-MM-DD')));
  const lanes = computed(() => {
    const seen = new Map<Id, Lane>();
    for (const row of props.rows) {
      if (typeof row.factoryId !== 'string' || typeof row.lineId !== 'string') continue;
      seen.set(row.lineId, { factoryId: row.factoryId, lineId: row.lineId, label: display(row, 'factoryId') + ' / ' + display(row, 'lineId') });
    }
    return [...seen.values()];
  });
  const destination = computed(() => lanes.value.find((lane) => lane.lineId === target.value?.lineId)?.label);
  const showBoard = () => visible.value && chart() && !problem.value;
  const factoryReferences = useSupplyColumns<Lane>(() => lanes.value, [{
    source: 'partnerFactory', label: '加工厂', slot: 'factoryId', enabled: showBoard, id: lane => lane.factoryId,
  }]);
  const planReferences = useSupplyColumns<SupplyRow>(
    () => props.rows.filter(row => dates.value.includes(String(row.bizDate)) && !!row.lineId && !!row.factoryId), [
      { source: 'supplySchedule', label: '排产单', slot: 'plan', enabled: showBoard, id: row => row.id },
      { source: 'productionOrder', label: '生产订单', slot: 'productionId', enabled: showBoard,
        id: row => supplyReference('Schedule', 'productionId', row.productionId, row)?.id },
    ]);
  const cells = computed(() => {
    const result = new Map<string, SupplyRow[]>();
    for (const row of props.rows) {
      const key = `${row.lineId}${row.bizDate}`;
      if (!result.has(key)) result.set(key, []);
      result.get(key)!.push(row);
    }
    return result;
  });
  const Units = Decimal.clone({ precision: 48 });
  function subtotal(day?: string, line?: Id) {
    return props.rows
      .filter((row) => dates.value.includes(row.bizDate as string) && (!day || row.bizDate === day) && (!line || row.lineId === line))
      .reduce((sum, row) => sum.plus(row.quantity as string), new Units(0))
      .toFixed();
  }
  const total = computed(() => subtotal());
  function navigate(delta: number) {
    const date = dayjs(start.value).add(delta, 'day');
    if (date.year() >= 1000 && date.year() < 10000) start.value = date.format('YYYY-MM-DD');
  }
  function allowed(lane: Lane, day: string) {
    const row = selected.value;
    return (
      row &&
      move(row) &&
      (day !== row.bizDate || lane.lineId !== row.lineId) &&
      (day === row.bizDate || writable('bizDate', false)) &&
      (lane.factoryId === row.factoryId || writable('factoryId', false)) &&
      (lane.lineId === row.lineId || writable('lineId', false))
    );
  }
  function reset() {
    selected.value = undefined;
    target.value = undefined;
  }
  function pick(row: SupplyRow) {
    if (!move(row) || saving.value || !isCurrentSession(session)) return;
    selected.value = row;
    target.value = undefined;
  }
  function choose(lane: Lane, day: string) {
    const row = selected.value;
    if (!row || saving.value || !allowed(lane, day) || !isCurrentSession(session)) return;
    target.value = { id: row.id, version: row.version, factoryId: lane.factoryId, lineId: lane.lineId, bizDate: day };
  }
  function showModal() {
    if (visible.value || !chart() || !props.rows.length) return;
    session = captureSession();
    start.value = props.rows.map((row) => row.bizDate as string).sort()[0];
    visible.value = true;
  }
  function close() {
    ++epoch;
    problem.value = '';
    saving.value = false;
    reset();
    visible.value = false;
  }
  async function save() {
    const body = target.value;
    const lane = lanes.value.find((item) => item.lineId === body?.lineId && item.factoryId === body?.factoryId);
    if (saving.value || problem.value || !visible.value || !isCurrentSession(session) || !body || !lane || !allowed(lane, body.bizDate)) return false;
    const token = epoch;
    const active = () => token === epoch && visible.value && chart() && isCurrentSession(session);
    const restore = panel.value?.captureScroll?.();
    let confirmed = false;
    saving.value = true;
    try {
      const result = await scheduleApi.move(body);
      if (!active()) return false;
      confirmed = true;
      const refreshed = await props.refresh(body.id);
      if (!active()) return false;
      const updated = props.rows.find(row => row.id === body.id);
      if (!refreshed || result?.data !== body.id || !updated || !Number.isSafeInteger(updated.version) || updated.version <= body.version ||
        updated.lineId !== body.lineId || updated.factoryId !== body.factoryId || updated.bizDate !== body.bizDate) {
        problem.value = readBackIssue;
      } else {
        selected.value = updated;
        message.success('排产已调整');
      }
    } catch (error) {
      if (!active() || (!confirmed && !uncertain(error))) return false;
      problem.value = confirmed ? readBackIssue : unknownIssue;
      if (!confirmed) await props.refresh(body.id);
    } finally {
      if (token === epoch) saving.value = false;
    }
    if (!active()) return false;
    target.value = undefined;
    if (problem.value) selected.value = undefined;
    await nextTick();
    if (!active()) return false;
    panel.value?.resetChanges?.();
    await restore?.();
    return !problem.value;
  }
  watch(() => [user.loginStamp, user.permissionVersion, user.fieldPermissionMap, chart()], close);
  onBeforeUnmount(close);
  defineExpose({ visible, showModal });
</script>
<style scoped>
  .viewport {
    overflow: auto;
    max-height: 58dvh;
    margin: 12px 0;
  }
  .row {
    display: grid;
    grid-template-columns: 190px repeat(7, minmax(165px, 1fr));
    min-width: 1345px;
  }
  .row > * {
    padding: 8px;
    border-bottom: 1px solid var(--di-border);
    border-right: 1px solid var(--di-border);
    overflow-wrap: anywhere;
  }
  .label {
    font-weight: 500;
  }
  .slot {
    min-height: 78px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .slot button {
    color: var(--di-link);
    background: color-mix(in srgb, currentColor 8%, transparent);
    border: 1px solid transparent;
    border-radius: 5px;
    padding: 6px;
    cursor: grab;
  }
  .row small:not(:empty) {
    display: block;
    margin-top: 4px;
    overflow-wrap: anywhere;
    font-size: 12px;
    line-height: 1.5;
  }
  .slot button:disabled {
    color: var(--di-text-secondary);
    cursor: default;
  }
  .slot .chosen,
  .destination {
    outline: 2px solid var(--di-link);
    outline-offset: -2px;
  }
  .slot .drop {
    cursor: pointer;
    border: 1px dashed currentColor;
    background: transparent;
  }
</style>
