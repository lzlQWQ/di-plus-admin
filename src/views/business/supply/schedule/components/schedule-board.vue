<template>
  <RecordPanel
    title="排产甘特"
    :open="visible"
    :dirty="!!target"
    :busy="saving"
    :draft="target ?? {}"
    :save-changes="target ? save : undefined"
    @close="close"
  >
    <template v-if="visible && chart()">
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
          <div class="label">{{ lane.label }}<br />已排 {{ subtotal(undefined, lane.lineId) }} 件</div>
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
        <a-button :disabled="saving" @click="leave">取消</a-button>
        <a-button v-if="selected" :disabled="saving" @click="reset">撤回选择</a-button>
        <a-button type="primary" :loading="saving" :disabled="!target" @click="save">确认调整</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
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
  const props = defineProps<{ rows: SupplyRow[] }>();
  const emit = defineEmits<{ saved: [] }>();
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
    reset();
    visible.value = false;
  }
  async function save() {
    const body = target.value;
    const lane = lanes.value.find((item) => item.lineId === body?.lineId && item.factoryId === body?.factoryId);
    if (saving.value || !visible.value || !isCurrentSession(session) || !body || !lane || !allowed(lane, body.bizDate)) return;
    saving.value = true;
    try {
      await scheduleApi.move(body);
      if (!visible.value || !isCurrentSession(session)) return;
      message.success('排产已调整');
      close();
      emit('saved');
    } catch (error) {
      if (visible.value && isCurrentSession(session) && uncertain(error)) {
        message.warning('请刷新核对排产位置后再操作');
        close();
        emit('saved');
      }
    } finally {
      saving.value = false;
    }
  }
  watch(() => [user.permissionVersion, user.fieldPermissionMap], close);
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
