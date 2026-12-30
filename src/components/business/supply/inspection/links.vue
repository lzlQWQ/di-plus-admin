<template>
  <div v-if="canQuery" class="links">
    <a-space wrap :size="8">
      <a-button v-if="!readonly" :disabled="busy || loading || !canOpen(list.current)" @click="list.open()">查看关联单</a-button>
      <a-button v-for="target in targets" :key="target.kind" :disabled="busy || loading" @click="open(target)">
        {{ target.title }}
      </a-button>
      <a-button :loading="loading" :disabled="busy || loading" :aria-label="refreshText" :aria-busy="loading" @click="refresh">
        {{ refreshText }}
      </a-button>
    </a-space>
    <span class="loading-status" role="status" aria-live="polite">{{ loading ? refreshText : '' }}</span>
    <a-alert v-if="failed" type="error" show-icon :message="failed" />
    <RecordTable
      @column-visibility="rowAnchors.changed"
      :table-id="TABLE_ID_CONST.EMBEDDED.INSPECTION_LINKS"
      v-else
      :columns="[...columns, ...linkReferences]"
      :data-source="rows"
      :loading="loading"
      size="small"
      bordered
      :pagination="false"
      :row-key="keyOf"
      :custom-row="readonly ? undefined : list.customRow"
      :record-view="list.table.recordView"
      :scroll="{ x: 'max-content' }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'kind'"> {{ configs[record.kind]?.title }} <a-tag v-if="isSelf(record)">本单</a-tag> </template>
        <template v-else-if="column.key === 'number'">
          <a-button v-if="canOpen(record)" type="link" size="small" :disabled="busy || loading" @click="list.open(record)">
            {{ record.number || '查看详情' }}
          </a-button>
          <template v-else>{{ record.number || '—' }}</template>
        </template>
        <template v-else-if="column.key === 'status'">{{ states[record.status] || '—' }}</template>
        <template v-else>{{ record[column.key] == null ? '—' : displayDecimal(record[column.key]) }}</template>
      </template>
    </RecordTable>
    <component v-if="child" :is="child" ref="panel" :kind="activeKind" embedded @saved="reloadAfterSave" @reload-list="reloadAfterSave" @close="resetChild" />
  </div>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSupplyColumns } from '../references';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch, type Component } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { supplyApi, type InspectionLink, type SupplyOrigin } from '/@/api/business/supply/supply-api';
  import { configs, states } from '/@/api/business/supply/supply-meta';
  import { inspectionAccess } from '/@/api/business/supply/quality-model';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';

  type Target = { kind: string; id?: string; title?: string; quantity?: string };
  type Embedded = {
    open: (origin: SupplyOrigin) => Promise<void>;
    detail: (id: string) => Promise<void>;
    showModal: (row?: { id: string }, source?: { type: string; id: string }) => Promise<void>;
  };
  const props = defineProps<{ kind: string; id?: string; purchaseId?: string; materialId?: string; readonly?: boolean }>();
  const user = useUserStore();
  const rows = ref<InspectionLink[]>([]);
  const loading = ref(false);
  const refreshText = computed(() => loading.value ? '正在查询关联记录…' : '刷新关联');
  const failed = ref('');
  const busy = ref(false);
  const activeKind = ref('');
  const child = shallowRef<Component>();
  const panel = shallowRef<Embedded>();
  const access = (kind: string, action: string) => user.permissionsReady && user.hasPermission('supply:' + kind.toLowerCase() + ':' + action);
  const canQuery = computed(
    () =>
      access(props.kind, 'query') &&
      !!(props.id || props.materialId || props.purchaseId) &&
      ['number', 'status', ...(props.materialId ? ['materialId'] : []), ...(props.purchaseId ? ['purchaseId'] : [])].every((key) =>
        user.canViewField('supply' + props.kind, key)
      )
  );
  const isSelf = (row: InspectionLink) => row.kind === props.kind && row.id === props.id;
  const current = computed(() => rows.value.find(isSelf));
  const keyOf = (row: InspectionLink) => row.kind + '/' + row.id;
  const canRead = (row: InspectionLink) => access(row.kind, 'query') &&
    ['number', 'status'].every((field) => user.canViewField('supply' + row.kind, field));
  const canOpen = (row?: InspectionLink) => !!row && !props.readonly && canQuery.value && !isSelf(row) && canRead(row);
  const rowAnchors = useReferenceAnchors();
  const linkReferences = useSupplyColumns<InspectionLink>(() => rows.value,
    ['Receipt', 'Quality', 'FabricQuality', 'AccessoryQuality', 'FabricDelivery', 'AccessoryDelivery', 'Inbound', 'Reject', 'Return']
      .map(kind => ({
        source: 'supply' + kind, label: configs[kind].title, slot: 'linked' + kind,
        enabled: () => canQuery.value && !failed.value && !loading.value && rowAnchors.visible('number'),
        id: row => row.kind === kind && canRead(row) ? row.id : undefined,
      })));
  const list = useRecordList<InspectionLink>(() => rows.value, {
    key: keyOf,
    disabled: () => busy.value || loading.value || !!props.readonly || !canQuery.value,
    open: (row) => canOpen(row) ? open({ kind: row.kind, id: row.id }) : undefined,
  });
  const columns = computed(() =>
    [
      { key: 'kind', title: '业务单据', width: 164 },
      { key: 'number', title: '单号', width: 205 },
      { key: 'status', title: '状态', width: 96 },
      ...Object.entries({ quantity: '数量', rejected: '不合格数',
        available: ['FabricDelivery', 'AccessoryDelivery'].includes(props.kind) ? '可收 / 可检' : '可检 / 可入库', returnable: '可退货' })
        .filter(([key]) => rows.value.some((row) => row[key as keyof InspectionLink] != null))
        .map(([key, title]) => ({ key, title, width: 134 })),
    ].map(column => ({
      ...column, dataIndex: column.key,
      ...detailHeader(!['status', 'kind', 'number'].includes(column.key), (row: InspectionLink) => {
        if (column.key === 'kind') return [configs[row.kind]?.title, isSelf(row) && '本单'].filter(Boolean).join(' ');
        if (column.key === 'status') return row.status && states[row.status] || '—';
        if (column.key === 'number') return row.number || (canOpen(row) ? '查看详情' : '—');
        return Reflect.get(row, column.key);
      }),
    }))
  );
  const targets = computed<Target[]>(() => {
    const row = current.value;
    if (!row || props.readonly) return [];
    if (
      row.inspectionKind &&
      ((row.kind === 'Receipt' && row.status === 'APPROVED' && positive(row.available)) || (row.kind === 'Inbound' && row.status === 'POSTED'))
    ) {
      const kind = row.inspectionKind;
      const { can, write, meta } = inspectionAccess(kind);
      const type = row.kind === 'Receipt' ? 'RECEIPT' : 'INBOUND';
      if (
        !can('add') ||
        !can('transfer') ||
        (type === 'INBOUND' && !write('sourceType')) ||
        !meta.required.every((key) => write(key, undefined, type))
      )
        return [];
      return [{ kind, title: type === 'INBOUND' ? '登记复检' : '转' + configs[kind].title }];
    }
    if (row.status !== 'APPROVED' || !['Quality', 'FabricQuality', 'AccessoryQuality'].includes(row.kind)) return [];
    return [
      { kind: 'Inbound', title: '转采购入库', quantity: row.available },
      { kind: 'Reject', title: '转不良退货', quantity: row.returnable },
    ].filter(
      ({ kind, quantity }) =>
        positive(quantity) &&
        ['query', 'transfer', 'add'].every((op) => access(kind, op)) &&
        configs[kind].required.every((key) => user.canViewField('supply' + kind, key) && user.canEditField('supply' + kind + 'Create', key))
    );
  });
  function positive(value?: string) {
    return !!value && /^\d+(\.\d+)?$/.test(value) && /[1-9]/.test(value);
  }
  let ticket = 0;
  const refresh = () => fetchRows(false);
  const reloadAfterSave = (id?: string) => list.refreshAfterSave(() => fetchRows(true), id ? activeKind.value + '/' + id : undefined);
  async function fetchRows(keep: boolean) {
    if (loading.value && !keep) return;
    const token = ++ticket;
    if (!keep) {
      list.clear();
      list.locate(undefined);
      rows.value = [];
    }
    failed.value = '';
    if (!canQuery.value) return;
    const session = captureSession();
    loading.value = true;
    try {
      const api = supplyApi(props.kind);
      const { data } = props.id ? await api.links(props.id) : await api.inspections({ purchaseId: props.purchaseId, materialId: props.materialId });
      if (token !== ticket || !canQuery.value || !isCurrentSession(session)) return;
      rows.value = data.filter(
        (row) => ['Receipt', 'Quality', 'FabricQuality', 'AccessoryQuality', 'FabricDelivery', 'AccessoryDelivery', 'Inbound', 'Reject', 'Return'].includes(row.kind) && canRead(row)
      );
    } catch (error) {
      if (token !== ticket || !canQuery.value || !isCurrentSession(session)) return;
      rows.value = [];
      failed.value = readSaveFailure(error).msg?.trim() || '关联记录加载失败，请刷新重试';
      errorReporter.captureError(error);
    } finally {
      if (token === ticket) loading.value = false;
    }
  }
  function resetChild() {
    child.value = undefined;
    busy.value = false;
    activeKind.value = '';
  }
  async function open(target: Target) {
    function permitted() {
      if (loading.value || props.readonly || !canQuery.value || !access(target.kind, 'query')) return false;
      return target.id
        ? canOpen(rows.value.find((item) => item.kind === target.kind && item.id === target.id))
        : targets.value.some((item) => item.kind === target.kind);
    }
    if (busy.value || !permitted()) return;
    const token = ticket;
    const session = captureSession();
    const row = current.value;
    busy.value = true;
    try {
      const inspection = ['FabricQuality', 'AccessoryQuality'].includes(target.kind);
      const component = inspection ? await import('./form.vue') : await import('../list.vue');
      if (token !== ticket || !isCurrentSession(session) || !permitted()) return;
      activeKind.value = target.kind;
      child.value = component.default;
      await nextTick();
      if (!panel.value || token !== ticket || !isCurrentSession(session) || !permitted()) {
        if (token === ticket) resetChild();
        return;
      }
      if (target.id) {
        if (inspection) await panel.value.showModal({ id: target.id });
        else await panel.value.detail(target.id);
      } else if (row && inspection) {
        await panel.value.showModal(undefined, { id: row.id, type: row.kind === 'Receipt' ? 'RECEIPT' : 'INBOUND' });
      } else if (row) {
        await panel.value.open({ field: 'sourceId', keyword: row.number || '', value: row.id, quantity: target.quantity });
      }
    } catch (error) {
      if (token === ticket && isCurrentSession(session)) {
        errorReporter.captureError(error);
        resetChild();
      }
    } finally {
      if (token === ticket && (!child.value || !panel.value)) resetChild();
    }
  }
  watch(
    () => [props.kind, props.id, props.materialId, props.purchaseId, props.readonly, canQuery.value, user.loginStamp, user.permissionVersion, user.fieldPermissionMap],
    () => {
      resetChild();
      // 目标或权限变化必须重新读取，上一轮请求即使仍在等待也不能沿用。
      loading.value = false;
      void refresh();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => ++ticket);
</script>
<style scoped>
  .links {
    display: grid;
    gap: 12px;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  .loading-status {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    white-space: nowrap;
    clip-path: inset(50%);
  }
</style>
