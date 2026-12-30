<template>
  <a-modal
    :open="true"
    title="选择生产制单"
    width="min(1120px, 96vw)"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '70dvh', overflow: 'auto' }"
    :mask-closable="false"
    @cancel="emit('cancel')"
  >
    <a-alert v-if="!canPickExecution()" type="warning" show-icon message="缺少制单或来源资料查看权限，请核对授权" />
    <section v-else class="picker">
      <a-space wrap>
        <a-input-search
          v-model:value="keyword"
          aria-label="制单号"
          placeholder="搜索制单号"
          allow-clear
          :maxlength="100"
          :loading="loading"
          @search="load"
        />
        <span>仅显示已审核制单。下达量不代表当前可用量。</span>
      </a-space>
      <a-alert v-if="failed" type="error" show-icon message="制单查询失败，请重新查询" />
      <a-spin v-else :spinning="loading">
        <div v-if="orders.length" class="split">
          <section class="orders">
            <span>{{ orders.length === 50 ? '仅显示前 50 张，请按单号缩小范围' : '可选制单 · ' + orders.length }}</span>
            <nav aria-label="可选制单">
              <button v-for="order in orders" :key="order.id" type="button" :aria-pressed="order.id === current?.id" @click="choose(order.id)">
                <strong>{{ order.number }}</strong>
                <span>订单 · {{ order.productionNo }}</span>
                  <span v-for="column in orderReferences" :key="column.key">{{ column.title }} · {{ column.companyDisplay(order) }}</span>
              </button>
            </nav>
          </section>
          <section v-if="current" class="lines">
            <span>{{
              mode === 'order'
                ? '核对款色尺码后带入当前制单'
                : mode === 'single'
                ? '单击选中一行，双击直接带入'
                : '勾选同一张制单下的明细，切换制单会清空勾选'
            }}</span>
            <RecordTable
              @column-visibility="rowAnchors.changed"
              :table-id="TABLE_ID_CONST.MPS_SOURCE[mode]"
              :key="current.id"
              row-key="id"
              :columns="sourceDisplayColumns"
              :data-source="current.lines"
              :custom-row="mode === 'order' ? undefined : list.customRow"
              :row-selection="mode === 'multiple' ? list.table.rowSelection : undefined"
              :pagination="false"
              :scroll="{ x: 'max-content', y: 'min(42dvh,460px)' }"
              size="small"
              bordered
              @rows-change="setRows"
            >
              <template #bodyCell="{ text, column }">{{ column.dataIndex === 'quantity' ? displayDecimal(text) : text || '—' }}</template>
            </RecordTable>
          </section>
        </div>
        <a-empty v-else :description="loading ? '正在查询制单' : '没有符合条件的已审核制单'" />
      </a-spin>
    </section>
    <template #footer>
      <a-space wrap class="actions">
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :disabled="!ready" @click="confirm">带入所选</a-button>
        <span v-if="current && canPickExecution()">{{ current.number }}{{ mode === 'order' ? '' : ' · 已选 ' + list.targets.length + ' 行' }}</span>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { mpsApi } from '/@/api/business/mps/order/order-api';
  import type { Execution, Line } from '/@/api/business/mps/order/order-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { titles, useMpsAccess } from '/@/views/business/mps/order/access';

  const props = defineProps<{ mode: 'order' | 'single' | 'multiple'; productionId?: Id; productionLineId?: Id; mpsId?: Id; fixedOrder?: boolean }>();
  const emit = defineEmits<{ cancel: []; pick: [order: Execution, lines: Line[]] }>();
  const user = useUserStore();
  const session = captureSession();
  const { view, canPickExecution } = useMpsAccess();
  const keyword = ref('');
  const orders = ref<Execution[]>([]);
  const selectedId = ref<Id>();
  const current = computed(() => orders.value.find((order) => order.id === selectedId.value));
  const loading = ref(false);
  const failed = ref(false);
  const visible = ref<Execution['lines']>([]);
  const columns = computed(() =>
    ['itemCode', 'po', 'color', 'sizeName', 'quantity', 'itemName'].filter(view).map((key) => ({
      title: key === 'quantity' ? '下达量' : titles[key],
      dataIndex: key,
      width: key === 'itemCode' || key === 'itemName' ? 168 : 118,
    }))
  );
  const list = useRecordList(() => visible.value, {
    disabled: () => loading.value || !canPickExecution(),
    open: () => {
      if (props.mode === 'single') confirm();
    },
  });
  const ready = computed(() => !loading.value && canPickExecution() && !!current.value && (props.mode === 'order' || list.targets.length > 0));
  let generation = 0;
  function setRows(rows: Execution['lines']) {
    visible.value = rows;
  }
  function choose(id?: Id) {
    if (selectedId.value === id) return;
    selectedId.value = id;
    list.clear();
    list.locate(undefined);
    visible.value = current.value?.lines ?? [];
  }
  async function load() {
    const token = ++generation;
    choose();
    orders.value = [];
    failed.value = false;
    loading.value = false;
    if (!canPickExecution() || !isCurrentSession(session)) return;
    loading.value = true;
    try {
      const { productionId, productionLineId } = props;
      const { data } = await mpsApi.executions({ productionId, productionLineId, keyword: keyword.value.trim() || undefined });
      if (token !== generation || !canPickExecution() || !isCurrentSession(session)) return;
      orders.value = data
        .filter((order) => !props.fixedOrder || order.id === props.mpsId)
        .filter((order) => (!productionId || order.productionId === productionId) && order.lines?.length)
        .map((order) => (productionLineId ? { ...order, lines: order.lines.filter((line) => line.productionLineId === productionLineId) } : order))
        .filter((order) => order.lines.length);
      choose(orders.value.find((row) => row.id === props.mpsId)?.id ?? orders.value[0]?.id);
    } catch {
      if (token === generation && isCurrentSession(session)) failed.value = true;
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function confirm() {
    if (!ready.value || !isCurrentSession(session) || !current.value) return;
    const rows = props.mode === 'order' ? [] : list.targets;
    if (rows.some((line) => !current.value!.lines.includes(line) || (props.productionLineId && line.productionLineId !== props.productionLineId)))
      return;
    emit('pick', current.value, rows);
  }
  watch(
    [
      () => props.productionId,
      () => props.productionLineId,
      () => props.mpsId,
      () => props.fixedOrder,
      () => props.mode,
      () => user.permissionVersion,
      () => user.fieldPermissionMap,
      () => user.loginStamp,
      canPickExecution,
    ],
    () => {
      keyword.value = '';
      void load();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => generation++);

  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences(() => current.value?.lines ?? [], [
    {
      source: 'productItem', label: '款号', slot: 'itemId',
      enabled: () => canPickExecution() && view('itemId') && view('itemCode')
        && !loading.value && !failed.value && rowAnchors.visible('itemCode', 'itemName'), id: row => row.itemId,
    },
  ]);
  const sourceDisplayColumns = computed(() => [...(columns.value), ...sourceReferences.value]);

  const orderReferences = useProductionReferences(() => orders.value, [
    {
      source: 'mpsOrder', label: '制单', slot: 'id',
      enabled: () => canPickExecution(), id: row => row.id,
    },
    {
      source: 'productionOrder', label: '订单', slot: 'productionId',
      enabled: () => canPickExecution() && view('productionId'), id: row => row.productionId,
    },
  ]);
</script>

<style scoped>
  .picker,
  .split,
  .orders,
  .lines {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    min-width: 0;
    align-content: start;
    color: var(--di-secondary);
  }
  .split {
    grid-template-columns: 230px minmax(0, 1fr);
  }
  nav {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: min(46dvh, 500px);
    overflow: auto;
  }
  nav button {
    display: grid;
    gap: 4px;
    text-align: start;
    cursor: pointer;
    background: var(--di-surface);
    color: var(--di-secondary);
    padding: 10px;
    border: 1px solid var(--di-line);
    border-radius: 6px;
    overflow-wrap: anywhere;
  }
  nav strong {
    color: var(--di-text);
  }
  nav button[aria-pressed='true'] {
    border-color: var(--di-link);
    background: color-mix(in srgb, var(--di-link) 8%, var(--di-surface));
  }
  nav button[aria-pressed='true'] strong,
  nav button:hover strong {
    color: var(--di-link);
  }
  .actions {
    width: 100%;
    text-align: left;
    color: var(--di-secondary);
  }
  @media (max-width: 800px) {
    .split {
      grid-template-columns: minmax(0, 1fr);
    }
    nav {
      flex-direction: row;
    }
    nav button {
      flex: 0 0 auto;
    }
  }
</style>
