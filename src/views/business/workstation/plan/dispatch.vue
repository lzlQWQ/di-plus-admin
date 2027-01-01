<template>
  <div class="workstation">
    <template v-if="dispatchId">
      <a-button :disabled="disabled" :loading="busy" @click="trace">查看工位方案来源</a-button>
      <span v-if="queried && !history.length">此派工没有关联工位方案</span>
      <div v-for="item in history" :key="item.id" class="origin">
        <span>{{ item.mode === 'PERSON' ? '人员方案' : '机台方案' }} · {{ item.number }} · {{ item.label }}</span>
        <ReferenceValues source="workstationPlan" :label="item.mode === 'PERSON' ? '人员方案' : '机台方案'"
          :id="item.id" :enabled="authorized" />
      </div>
    </template>
    <template v-else>
      <a-checkbox :checked="active" :disabled="disabled" @change="toggle">依已审核工位方案派工</a-checkbox>
      <template v-if="active">
        <span v-if="!ready">请先选择工票、工序和派工员工</span>
        <template v-else>
          <a-button :disabled="disabled || busy" :loading="busy && !personId" @click="findPeople">查询人员分配</a-button>
          <a-select :value="personId" :options="peopleOptions" placeholder="选择人员方案与工序" allow-clear
            class="choice" :disabled="disabled || busy || !people.length" @change="choosePerson" />
          <template v-if="person && machinesAllowed">
            <a-button :disabled="disabled || busy" :loading="busy && !!person" @click="findMachines">查询配套机台</a-button>
            <a-select :value="machineId" :options="machineOptions" placeholder="选择配套机台（可选）" allow-clear
              class="choice" :disabled="disabled || busy || !machines.length" @change="chooseMachine" />
          </template>
        </template>
      </template>
    </template>
    <span v-if="feedback">{{ feedback }}</span>
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import type { Choice, Selection, Trace } from '/@/api/business/workstation/plan/plan-model';
  import { planApi } from '/@/api/business/workstation/plan/plan-api';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { selection } from './rules';

  const props = defineProps<{
    dispatchId?: Id;
    ticketId?: Id;
    operationId?: Id;
    employeeId?: Id;
    disabled: boolean;
    authorized: boolean;
    active: boolean;
  }>();
  const emit = defineEmits<{
    'update:active': [active: boolean];
    'update:picked': [item?: Selection];
    'update:pending': [pending: boolean];
  }>();
  const user = useUserStore();
  const busy = ref(false);
  const feedback = ref('');
  const people = ref<Choice[]>([]);
  const machines = ref<Choice[]>([]);
  const history = ref<Trace[]>([]);
  const queried = ref(false);
  const personId = ref<Id>();
  const machineId = ref<Id>();
  const ready = computed(() => !!props.ticketId && !!props.operationId && !!props.employeeId);
  const person = computed(() => people.value.find((row) => row.lineId === personId.value));
  const peopleOptions = computed(() => people.value.map((row) => ({ value: row.lineId, label: row.label })));
  const machineOptions = computed(() => machines.value.map((row) => ({ value: row.lineId, label: row.label })));
  const machinesAllowed = computed(() => user.hasPermission('workstation:equipment:query') &&
    ['equipmentId', 'groupId'].every((key) => user.canViewField('workstationPlan', key)) &&
    ['parentId', 'name', 'status'].every((key) => user.canViewField('workstationEquipment', key)));
  let revision = 0;
  function reset() {
    revision++;
    busy.value = false;
    people.value = [];
    machines.value = [];
    history.value = [];
    queried.value = false;
    personId.value = undefined;
    machineId.value = undefined;
    feedback.value = '';
    emit('update:picked', undefined);
    emit('update:pending', false);
  }
  watch(() => [props.dispatchId, props.ticketId, props.operationId, props.employeeId, props.authorized,
    user.permissionVersion, user.sessionGeneration], reset, { flush: 'sync' });
  onBeforeUnmount(() => { revision++; emit('update:pending', false); });
  function toggle() {
    if (props.disabled || !props.authorized) return;
    reset();
    emit('update:active', !props.active);
  }
  async function query<T>(fetch: () => Promise<{ data: T[] }>, use: (result: T[]) => void) {
    if (busy.value || props.disabled || !props.authorized) return;
    const token = ++revision, session = captureSession();
    const valid = () => token === revision && isCurrentSession(session) && props.authorized;
    busy.value = true;
    emit('update:pending', true);
    try {
      const result = await fetch();
      if (valid()) use(result.data);
    } catch (error) {
      if (valid()) {
        feedback.value = '来源未能核对，请检查授权或重新查询';
        errorReporter.captureError(error);
      }
    } finally {
      if (token === revision) {
        busy.value = false;
        emit('update:pending', false);
      }
    }
  }
  function trace() {
    const id = props.dispatchId;
    if (!id || busy.value) return;
    reset();
    return query(() => planApi.trace(id), (list) => {
      history.value = list;
      queried.value = true;
    });
  }
  function findPeople() {
    const { ticketId, operationId, employeeId } = props;
    if (!ticketId || !operationId || !employeeId || !props.active || busy.value) return;
    reset();
    return query(() => planApi.choices(ticketId, operationId, { employeeId }), (list) => {
      people.value = list;
      if (!list.length) feedback.value = '没有匹配的已审人员分配';
    });
  }
  function choosePerson(id?: Id) {
    if (busy.value || props.disabled) return;
    feedback.value = '';
    personId.value = id;
    machineId.value = undefined;
    machines.value = [];
    emit('update:picked', selection(person.value));
  }
  function findMachines() {
    const { ticketId, operationId } = props;
    const stepId = person.value?.stepId;
    if (!ticketId || !operationId || !stepId || !machinesAllowed.value || busy.value) return;
    choosePerson(personId.value);
    return query(() => planApi.choices(ticketId, operationId, { stepId }), (list) => {
      machines.value = list.filter((row) => row.stepId === stepId);
      if (!machines.value.length) feedback.value = '没有匹配的已审机台分配';
    });
  }
  function chooseMachine(id?: Id) {
    if (busy.value || props.disabled || !machinesAllowed.value) return;
    machineId.value = id;
    const machine = machines.value.find((row) => row.lineId === id);
    emit('update:picked', id && !machine ? undefined : selection(person.value, machine));
  }
</script>

<style scoped>
  .workstation { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 16px; }
  .origin { flex-basis: 100%; overflow-wrap: anywhere; }
  .choice { width: min(100%, 310px); }
</style>
