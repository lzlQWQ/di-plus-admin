<template>
  <template v-for="item in teamFields" :key="item.key">
    <a-form-item v-if="eligible(item.key)" :label="item.label" :name="item.key" :data-change-field="item.key">
      <a-space wrap>
        <span v-if="draft[item.key] && selected[item.key]">{{ selected[item.key]?.label }}</span>
        <a-button v-if="draft[item.key]" type="link" :disabled="disabled" @click="clearTeam(item.key)">清除</a-button>
        <a-button v-else :disabled="disabled || !personOf(item.key)" :loading="loadingTeam[item.key]" @click="loadTeam(item.key)">
          带入员工所属班组
        </a-button>
        <span v-if="!personOf(item.key)" class="hint">先选择接收员工</span>
      </a-space>
      <ReferenceValues v-if="draft[item.key]" source="personnelTeam" :label="item.label" :id="draft[item.key]"
        :enabled="eligible(item.key)" />
    </a-form-item>
  </template>
  <a-form-item v-if="eligible('warehouseId')" label="交接仓库" name="warehouseId" data-change-field="warehouseId">
    <a-tree-select
      :value="draft.warehouseId"
      aria-label="交接仓库"
      :disabled="disabled"
      :tree-data="warehouses"
      :loading="loadingWarehouses"
      v-bind="treeScrollProps(warehouses, 'collapsed')"
      allow-clear
      show-search
      tree-node-filter-prop="title"
      tree-node-label-prop="title"
      placeholder="可选，仅登记地点"
      @dropdown-visible-change="openWarehouse"
      @update:value="pickWarehouse"
    >
      <template #title="item">
        <span>{{ item.title }}</span>
        <span v-if="warehouseNotes(item.value)" class="hint"> · {{ warehouseNotes(item.value) }}</span>
      </template>
    </a-tree-select>
    <ReferenceValues v-if="draft.warehouseId" source="basicWarehouse" label="交接仓库" :id="draft.warehouseId"
      :enabled="eligible('warehouseId')" />
    <div class="hint">只记录交接地点，不增减库存。</div>
  </a-form-item>
  <a-form-item v-if="eligible('locationId')" label="交接库位" name="locationId" data-change-field="locationId">
    <a-select
      :value="draft.locationId"
      aria-label="交接库位"
      :disabled="disabled || !draft.warehouseId"
      :loading="loadingLocations"
      :options="locations"
      :filter-option="false"
      allow-clear
      show-search
      placeholder="先选择仓库，再按库位名称搜索"
      @dropdown-visible-change="openLocation"
      @search="searchLocations"
      @popup-scroll="nextLocations"
      @update:value="pickLocation"
    >
      <template #option="item">
        <span>{{ item.label }}</span>
        <span v-if="locationNotes(item.value)" class="hint"> · {{ locationNotes(item.value) }}</span>
      </template>
    </a-select>
    <ReferenceValues v-if="draft.locationId" source="basicLocation" label="交接库位" :id="draft.locationId"
      :enabled="eligible('locationId')" />
  </a-form-item>
</template>

<script setup lang="ts">
  import { onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { employeeApi } from '/@/api/business/personnel/employee/employee-api';
  import { teamApi } from '/@/api/business/personnel/team/team-api';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import { locationApi } from '/@/api/business/basic/location/location-api';
  import type { Id } from '/@/types/id';
  import type { Action, Dispatch } from '/@/api/business/dispatch/dispatch-model';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { confirmedTeam, handoverFields, locationOptions, mayRecord, type HandoverKey, type HandoverTeam } from '/@/constants/business/dispatch/handover';

  const props = defineProps<{
    row: Dispatch;
    action: Action;
    draft: Record<string, string | undefined>;
    writable: (key: string) => boolean;
    disabled: boolean;
  }>();
  const emit = defineEmits<{
    pick: [key: HandoverKey, id?: Id];
    pending: [busy: boolean];
  }>();

  const eligible = (key: HandoverKey) => mayRecord(props.row, props.action, key) && props.writable(key) &&
    (key !== 'locationId' || props.writable('warehouseId'));
  const teamFields = [handoverFields[0], handoverFields[1]] as const;
  const personOf = (key: HandoverTeam) => key === 'sendTeamId' ? props.row.employeeId : props.draft.receiverId;
  type Option = { value: Id; label: string };
  const selected = reactive<Partial<Record<HandoverTeam, Option>>>({});
  const loadingTeam = reactive<Record<HandoverTeam, boolean>>({ sendTeamId: false, receiveTeamId: false });
  const teamRequest = { sendTeamId: 0, receiveTeamId: 0 };
  function clearTeam(key: HandoverTeam) {
    teamRequest[key]++;
    loadingTeam[key] = false;
    delete selected[key];
    if (props.draft[key]) emit('pick', key, undefined);
  }
  watch(() => props.draft.receiverId, () => clearTeam('receiveTeamId'), { flush: 'sync' });
  watch(() => loadingTeam.sendTeamId || loadingTeam.receiveTeamId, (pending) => emit('pending', pending), { flush: 'sync' });

  // 只在用户要求登记时回读已选员工的真实班组。没有班组或来源失权仍可不登记该侧。
  async function loadTeam(key: HandoverTeam) {
    const employeeId = personOf(key);
    if (!employeeId || props.disabled || loadingTeam[key] || !eligible(key)) return;
    const request = ++teamRequest[key], session = captureSession();
    const current = () => request === teamRequest[key] && isCurrentSession(session) && personOf(key) === employeeId && eligible(key);
    loadingTeam[key] = true;
    try {
      const person = (await employeeApi.queryDetail(employeeId)).data;
      if (!current()) return;
      if (!person?.teamId || person.id !== employeeId) {
        message.warning('员工没有可用的所属班组，可以不登记该侧班组');
        return;
      }
      const team = (await teamApi.queryDetail(person.teamId)).data;
      if (!current()) return;
      const option = team && confirmedTeam(person, team, employeeId);
      if (!option) {
        message.warning('请核对员工所属的在用生产班组，也可以不登记该侧班组');
        return;
      }
      selected[key] = option;
      emit('pick', key, option.value);
    } catch {
      if (current()) message.warning('未能读取员工所属班组，请核对来源权限');
    } finally {
      if (request === teamRequest[key]) loadingTeam[key] = false;
    }
  }

  const warehouses = ref<{ value: Id; title: string }[]>([]);
  const locations = ref<Option[]>([]);
  const warehouseOpen = ref(false), locationOpen = ref(false);
  const loadingWarehouses = ref(false), loadingLocations = ref(false);
  let warehouseRequest = 0, locationRequest = 0, pageNum = 0, search = '', more = false;
  // 每轮搜索固定页长，避免滚动期间公司设置变更导致跳行。
  let locationSize = PAGE_SIZE;
  const warehouseNotes = useReferenceOptions({
    source: 'basicWarehouse', label: '交接仓库', rows: () => warehouses.value,
    enabled: () => warehouseOpen.value && eligible('warehouseId'),
  });
  const locationNotes = useReferenceOptions({
    source: 'basicLocation', label: '交接库位', rows: () => locations.value,
    enabled: () => locationOpen.value && eligible('locationId') && !!props.draft.warehouseId,
  });

  async function openWarehouse(open: boolean) {
    warehouseOpen.value = open;
    if (!open || props.disabled || !eligible('warehouseId') || loadingWarehouses.value) return;
    const request = ++warehouseRequest, session = captureSession();
    const current = () => request === warehouseRequest && isCurrentSession(session) && eligible('warehouseId');
    loadingWarehouses.value = true;
    try {
      // 原档树的 locationTarget 仅给出启用、非根且在操作范围内的仓库。
      const { data } = await warehouseApi.queryTree({ purpose: 'locationTarget' });
      if (!current()) return;
      warehouses.value = data.flatMap((item) => item.id && item.root === false && item.name ?
        [{ value: item.id, title: item.code ? item.code + ' · ' + item.name : item.name }] : []);
      if (props.draft.warehouseId && !warehouses.value.some((item) => item.value === props.draft.warehouseId)) {
        pickWarehouse();
        message.warning('原选仓库已不可用，请重新核对交接地点');
      }
    } catch {
      if (current()) message.warning('未能读取可操作仓库，请核对权限');
    } finally {
      if (request === warehouseRequest) loadingWarehouses.value = false;
    }
  }

  function pickWarehouse(value?: Id) {
    if (props.disabled || !eligible('warehouseId') || (value && !warehouses.value.some((row) => row.value === value))) return;
    emit('pick', 'warehouseId', value || undefined);
  }
  watch(() => props.draft.warehouseId, () => {
    locationRequest++;
    loadingLocations.value = false;
    locations.value = [];
    search = '';
    pageNum = 0;
    more = false;
  }, { flush: 'sync' });

  function pickLocation(value?: Id) {
    if (props.disabled || !eligible('locationId') || !props.draft.warehouseId ||
      (value && !locations.value.some((row) => row.value === value))) return;
    emit('pick', 'locationId', value || undefined);
  }
  function openLocation(open: boolean) {
    locationOpen.value = open;
    if (open) void searchLocations();
  }
  async function searchLocations(keyword = '', append = false) {
    const parent = props.draft.warehouseId;
    if (!parent || props.disabled || !eligible('locationId') || (append && (!more || loadingLocations.value))) return;
    const request = ++locationRequest, session = captureSession(), page = append ? pageNum + 1 : 1;
    const pageSize = append ? locationSize : PAGE_SIZE;
    const current = () => request === locationRequest && isCurrentSession(session) && parent === props.draft.warehouseId &&
      eligible('locationId');
    search = keyword;
    loadingLocations.value = true;
    if (!append) {
      more = false;
      locations.value = locations.value.filter((row) => row.value === props.draft.locationId);
    }
    try {
      const { data } = await locationApi.queryPage({ warehouseId: parent, pageNum: page, pageSize,
        name: keyword.trim() || undefined, enabled: true, order: 'code' });
      if (!current()) return;
      const entries = new Map(locations.value.map((row) => [row.value, row]));
      for (const row of locationOptions(data.list, parent)) entries.set(row.value, row);
      locations.value = [...entries.values()];
      pageNum = page;
      locationSize = pageSize;
      more = data.list.length > 0 && pageNum * pageSize < data.total;
    } catch {
      if (current()) message.warning('未能读取库位，请核对仓库及库位范围');
    } finally {
      if (request === locationRequest) loadingLocations.value = false;
    }
  }
  function nextLocations(event: Event) {
    const target = event.target as HTMLElement;
    if (target && target.scrollTop + target.clientHeight + 32 >= target.scrollHeight) void searchLocations(search, true);
  }
  onBeforeUnmount(() => {
    warehouseRequest++;
    locationRequest++;
    teamRequest.sendTeamId++;
    teamRequest.receiveTeamId++;
    emit('pending', false);
  });
</script>

<style scoped>
  .hint {
    color: var(--di-secondary);
  }
  .ant-select {
    width: 100%;
  }
</style>
