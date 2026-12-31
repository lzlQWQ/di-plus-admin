<template>
  <a-modal open title="选择来源明细" width="min(1080px, 96vw)" :mask-closable="false" @cancel="close">
    <div v-if="isPlan" class="find">
      <span>{{ draft.sourceIdLabel }}</span>
      <CommonSelect
        v-if="canChangeBatch"
        type="notice"
        remote-search
        aria-label="按生产制单导入需求"
        placeholder="按生产制单导入需求"
        :params="batchParams"
        :value="batchId"
        :disabled="confirming"
        :historical-labels="batchLabels"
        @option-change="chooseBatch"
      />
      <span v-else-if="batchId && view('mpsId')">{{ batchLabel }}</span>
      <span>{{ batchId ? '制单需求按订单和本制单剩余量取小值' : '按订单用料和配码列出待领物料' }}</span>
    </div>
    <div v-if="independent(draft.sourceType)" class="find">
      {{ draft.sourceType === 'stock' ? '仅列本仓可用的普通物料批次。' : '仅列本仓有匹配库存的款号用料，按实际需要填写数量。' }}
      已扣除其他单据预占，转出前将重新核对。
    </div>
    <div class="find">
      <a-input-search
        v-model:value="keyword"
        placeholder="搜索物料或来源明细"
        allow-clear
        :disabled="confirming"
        :maxlength="100"
        aria-label="搜索来源明细"
        enter-button="查询"
        @search="load"
      />
      <a-button :disabled="busy || !available.length" @click="addVisible(false)">勾选当前待领</a-button>
      <a-button v-if="isPlan" :disabled="busy || !sameBom.length" @click="addVisible(true)">补选同一 BOM</a-button>
      <span>批量勾选仅限当前筛选结果，双击可带入一行。</span>
    </div>
    <RecordTable
      @rows-change="showRows"
      @column-visibility="rowAnchors.changed"
      :table-id="TABLE_ID_CONST.NOTICE_DEMAND[kind]"
      row-key="value"
      size="small"
      bordered
      :columns="sourceDisplayColumns"
      :loading="busy"
      :custom-row="customRow"
      :data-source="choices"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'max(180px, 48dvh)' }"
      :row-selection="{ selectedRowKeys: keys, onChange: select, preserveSelectedRowKeys: true, getCheckboxProps: checkbox }"
    >
      <template #bodyCell="{ column, text }">
        <strong v-if="column.dataIndex === 'remaining'">{{ displayDecimal(text) }}</strong>
        <template v-else>{{ text || '—' }}</template>
      </template>
      <template #emptyText>{{ failed ? '读取失败，请重新查询' : '没有可选明细，请核对来源、剩余数量和权限' }}</template>
    </RecordTable>
    <template #footer>
      <div class="toolbar">
        <a-space wrap>
          <a-button @click="close">取消</a-button>
          <a-button type="primary" :disabled="busy || failed || !keys.length" :loading="confirming" @click="confirm">带入所选</a-button>
          <a-button v-if="keys.length" type="link" :disabled="busy" @click="chosen.clear()">清空选择</a-button>
        </a-space>
        <span>已选 {{ keys.length }} 行<span v-if="draft.sourceType === 'style'"> · 领用量请逐行填写</span><span v-else-if="view('remaining')"> · 默认带入可通知数量，可逐行调整</span></span>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useMpsAccess } from '/@/views/business/mps/order/access';
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import type { Id } from '/@/types/id';
  import { message } from 'ant-design-vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { noticeApi } from '/@/api/business/notice/notice-api';
  import type { Kind, Notice, NoticeOption, Line } from '/@/api/business/notice/notice-model';
  import { useAccess, titles, labelKey, independent } from './access';
  import { fromDemand } from './lines';
  const props = defineProps<{ kind: Kind; draft: Partial<Notice> }>();
  const emit = defineEmits<{ close: []; add: [rows: Line[], batch?: { id?: Id; label?: string }] }>();
  const { view, mayUseDemand, write } = useAccess(props.kind);
  const user = useUserStore();
  const mps = useMpsAccess();
  const isPlan = computed(() => props.draft.sourceType === 'plan');
  const batchId = ref<Id | undefined>(props.draft.mpsId);
  const batchLabel = ref(props.draft.mpsIdLabel);
  const batchParams = computed(() => ({
    kind: props.kind, field: 'mpsId' as const, sourceType: 'plan' as const, sourceId: props.draft.sourceId, id: props.draft.id,
  }));
  const batchLabels = computed(() => batchId.value && batchLabel.value ? { [batchId.value]: batchLabel.value } : {});
  const batchVisible = computed(() => isPlan.value && view('mpsId') && ['number', 'status', 'productionLineId'].every(mps.view) &&
    mps.snapshotView('materials', 'requiredQty'));
  const canChangeBatch = computed(() => batchVisible.value && !props.draft.lines?.length && write('mpsId', !props.draft.id));
  const api = noticeApi(props.kind);
  const session = captureSession();
  const keyword = ref(''),
    loading = ref(false),
    failed = ref(false);
  const confirming = ref(false);
  const busy = computed(() => loading.value || confirming.value);
  const choices = ref<NoticeOption[]>([]);
  const visible = ref<NoticeOption[]>([]);
  const chosen = reactive(new Map<string, NoticeOption>());
  const keys = computed(() => [...chosen.keys()]);
  const used = computed(() => new Set(props.draft.lines?.map((row) => row.demand)));
  const columns = computed(() =>
    ['demand', 'materialId', 'spec', 'color', 'unit', 'remaining'].filter(view).map((key) => ({
      dataIndex: key === 'demand' ? 'label' : labelKey(key),
      title: titles[key],
      width: key === 'demand' ? 300 : key === 'materialId' ? 225 : 136,
      ...detailHeader(key === 'remaining', (row: NoticeOption) => Reflect.get(row, key === 'demand' ? 'label' : labelKey(key))),
    }))
  );
  const allowed = computed(() => !!props.draft.sourceId && mayUseDemand(props.draft.sourceType) &&
    (!isPlan.value || canQueryItem(user)) && (!batchId.value || batchVisible.value) &&
    (!independent(props.draft.sourceType) || (!!props.draft.warehouseId && !props.draft.mpsId &&
      (props.draft.sourceType !== 'stock' || props.draft.warehouseId === props.draft.sourceId))) &&
    (batchId.value === props.draft.mpsId || canChangeBatch.value) &&
    ['lines', 'demand', 'quantity'].every((key) => write(key, !props.draft.id)));
  const context = computed(() => JSON.stringify([
    props.kind, props.draft.id, props.draft.version, props.draft.sourceType, props.draft.sourceId,
    props.draft.mpsId, props.draft.warehouseId, [...used.value], ['spec', 'color', 'unit'].map(view),
  ]));
  let generation = 0;
  let active = true;
  function clear() {
    generation++;
    keyword.value = '';
    choices.value = visible.value = [];
    chosen.clear();
    loading.value = confirming.value = failed.value = false;
  }
  function close() {
    if (!active) return;
    active = false;
    clear();
    emit('close');
  }
  watch([context, allowed, () => user.permissionVersion, () => user.loginStamp, () => user.fieldPermissionMap], close, { flush: 'sync' });
  function valid(token = generation) {
    return active && token === generation && isCurrentSession(session) && allowed.value;
  }
  function chooseBatch(id?: Id, label?: string) {
    if (confirming.value || !valid() || !canChangeBatch.value || id === batchId.value || (id && !label)) return;
    clear();
    batchLabel.value = label;
    batchId.value = id;
    void load();
  }
  function showRows(rows: NoticeOption[]) {
    const ids = new Set(rows.map(row => row.value));
    visible.value = choices.value.filter(row => ids.has(row.value));
  }
  function unavailable(row: NoticeOption) {
    // 额度可能超过单据单行上限，此时允许选择后手工填写较小数量。
    const remaining = displayDecimal(row.remaining);
    if (used.value.has(row.value) || !row.label || !row.materialId || !row.materialIdLabel ||
      !/^\d+(?:\.\d+)?$/.test(remaining) || !/[1-9]/.test(remaining)) return true;
    const parts = row.value.split('/');
    if (independent(props.draft.sourceType)) {
      return parts.length !== 3 || parts[0] !== props.draft.sourceType || !/^[1-9]\d{0,18}$/.test(parts[1]) ||
        !/^(?:0|[1-9]\d{0,9})$/.test(parts[2]);
    }
    return parts.length !== (isPlan.value ? 3 : 1) || (isPlan.value && parts[0] !== props.draft.sourceId) ||
      parts.some(part => !/^[1-9]\d{0,18}$/.test(part));
  }
  function checkbox(row: NoticeOption) {
    return { disabled: busy.value || failed.value || !allowed.value || unavailable(row) };
  }
  const available = computed(() => visible.value.filter(row => !chosen.has(row.value) && !unavailable(row)));
  const sameBom = computed(() => {
    const boms = new Set(keys.value.map(key => key.split('/')[1]));
    return isPlan.value ? available.value.filter(row => boms.has(row.value.split('/')[1])) : [];
  });
  function fits(count: number) {
    if ((props.draft.lines?.length ?? 0) + count <= 500) return true;
    message.warning('每单最多 500 行，请缩小筛选范围或分单通知');
    return false;
  }
  function select(ids: (string | number)[]) {
    if (busy.value || failed.value || !valid()) return;
    const selected = new Set(ids);
    // 只更新当前查询批次，切换搜索词后保留其他批次已经明确勾选的行。
    const next = new Map(chosen);
    for (const row of choices.value) {
      if (selected.has(row.value) && !unavailable(row)) next.set(row.value, row);
      else next.delete(row.value);
    }
    if (!fits(next.size)) return;
    chosen.clear();
    next.forEach((row, key) => chosen.set(key, row));
  }
  function addVisible(group: boolean) {
    if (busy.value || failed.value || !valid()) return;
    const rows = group ? sameBom.value : available.value;
    if (!fits(chosen.size + rows.length)) return;
    for (const row of rows) chosen.set(row.value, row);
  }
  function customRow(row: NoticeOption) {
    return {
      onDblclick: () => {
        const item = choices.value.find(choice => choice.value === row.value);
        if (!item || !valid() || checkbox(item).disabled) return;
        if (keys.value.some(key => key !== item.value)) return message.info('已有其他勾选，请使用带入所选或先清空选择');
        if (!fits(1)) return;
        chosen.set(item.value, item);
        void confirm();
      },
    };
  }
  function query(keyword?: string) {
    const { id, sourceType, sourceId, warehouseId } = props.draft;
    return api.options({ field: 'demand', id, sourceType, sourceId, warehouseId, mpsId: batchId.value, keyword });
  }
  async function load() {
    if (!valid() || confirming.value) return;
    const token = ++generation;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await query(keyword.value.trim() || undefined);
      if (!valid(token)) return;
      visible.value = [];
      choices.value = data;
    } catch {
      if (token === generation) {
        failed.value = true;
        choices.value = visible.value = [];
      }
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function unchanged(before: NoticeOption, row: NoticeOption) {
    return !unavailable(row) && before.label === row.label && before.materialId === row.materialId &&
      before.materialIdLabel === row.materialIdLabel && displayDecimal(before.remaining) === displayDecimal(row.remaining) &&
      (['spec', 'color', 'unit'] as const).every(key => !view(key) || before[key] === row[key]);
  }
  async function confirm() {
    if (!valid() || busy.value || failed.value || !chosen.size || !fits(chosen.size)) return;
    const token = ++generation;
    confirming.value = true;
    const changed = batchId.value !== props.draft.mpsId;
    try {
      // 一次重查当前单据的完整可领集合，不能将跨关键字保留的旧行或旧余额直接带入。
      const [{ data }, batches] = await Promise.all([
        query(),
        changed && batchId.value ? api.options({ field: 'mpsId', id: props.draft.id, sourceType: 'plan', sourceId: props.draft.sourceId }) : undefined,
      ]);
      if (!valid(token)) return;
      if (batches) {
        const matched = batches.data.filter(row => row.value === batchId.value);
        if (matched.length !== 1 || !matched[0].label || matched[0].label !== batchLabel.value) {
          message.warning('制单已变化或不可选，请重新选择');
          return close();
        }
      }
      const fresh = new Map<string, NoticeOption>();
      for (const row of data) {
        if (!chosen.has(row.value)) continue;
        if (fresh.has(row.value) || !unchanged(chosen.get(row.value)!, row)) {
          fresh.clear();
          break;
        }
        fresh.set(row.value, row);
      }
      if (fresh.size !== chosen.size) {
        chosen.clear();
        visible.value = [];
        choices.value = data;
        keyword.value = '';
        message.warning('需求、物料或可领量已变化，请重新核对后勾选');
        return;
      }
      const rows = keys.value.map((key) => {
        const row = fromDemand(fresh.get(key)!, view);
        // 款号单耗不等于本次领用量，不能把整仓可用库存默认领走。
        if (props.draft.sourceType === 'style') delete row.quantity;
        return row;
      });
      active = false;
      emit('add', rows, changed ? { id: batchId.value, label: batchLabel.value } : undefined);
    } catch {
      if (token === generation) {
        failed.value = true;
        choices.value = visible.value = [];
        chosen.clear();
      }
    } finally {
      if (token === generation) confirming.value = false;
    }
  }
  onMounted(() => {
    if (valid()) void load();
    else close();
  });
  onBeforeUnmount(() => {
    active = false;
    generation++;
  });

  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences(() => choices.value, [
    {
      source: () => props.kind === 'fabric' ? 'materialItem' : 'materialAccessory', label: '物料', slot: 'materialId',
      enabled: () => view('materialId') && view('demand') && allowed.value
        && !busy.value && !failed.value && rowAnchors.visible('materialIdLabel'), id: row => row.materialId,
    },
  ]);
  const sourceDisplayColumns = computed(() => [...(columns.value), ...sourceReferences.value]);
</script>
<style scoped>
  .find,
  .toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
    color: var(--di-secondary);
  }
  .find {
    margin-bottom: 14px;
  }
  .find :deep(.ant-select),
  .find :deep(.ant-input-search) {
    width: min(100%, 360px);
  }
  .toolbar {
    justify-content: space-between;
  }
</style>
