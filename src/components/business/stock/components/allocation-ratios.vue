<template>
  <a-button v-if="readable" :disabled="!ready" :loading="busy && !visible" @click="open">配货配比</a-button>
  <RecordPanel
    ref="panel"
    :open="visible"
    :initial-dock-width="1060"
    title="配货配比"
    :busy="busy"
    :before-close="cancelConfirm"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="{ groups: '配比组、每箱件数与尾包' }"
    :save-changes="editable && canSave ? save : undefined"
    save-label="保存配比"
    @close="reset"
  >
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
    <div v-else-if="source && allowed" class="ratio-sheet" data-change-field="groups">
      <RecordSection title="配货单">
        <template #meta><a-tag>{{ states[source.status] }}</a-tag></template>
        <div class="origin">
          <strong>{{ source.number }}</strong><span>客户 {{ source.customerName }}</span><span>仓库 {{ source.warehouseName }}</span>
        </div>
        <ReferenceValues source="customer" label="客户" :id="source.customerId" :enabled="allowed" />
        <ReferenceValues source="basicWarehouse" label="仓库" :id="source.warehouseId" :enabled="allowed" />
      </RecordSection>
      <RecordSection title="分箱方案">
        <template #meta><strong>共 {{ plan.boxes }} 箱</strong></template>
        <p v-if="editable">逐组填写相同箱数和每箱件数，不装入该组的行留空。草稿可保留余量，审核前须逐行分完。修改配货原行前请先清空已保存的配比。</p>
        <p v-else-if="source.status === 'POSTED'">每箱生成一张销售出库草稿。已有有效出库占用时，请核对下游或使用原来的按余量转出。</p>
        <p v-else>当前配货单只读。已保存的配比按配货原行保留。</p>
        <a-space v-if="editable" wrap class="generators">
          <a-button :disabled="locked || tail || !!plan.issue || !plan.remaining || plan.boxes >= 100" @click="add">新增配比组</a-button>
          <DecimalNumber v-model:value="capacity" aria-label="分箱容量" placeholder="每箱件数" :disabled="locked || tail" :controls="false" class="amount" />
          <a-button :disabled="locked || !!hidden || !!groups.length || !ratioInteger(capacity)" @click="generate(false)">单色装箱和尾包</a-button>
          <a-button
            :disabled="locked || !!hidden || tail || !groups.length || !ratioInteger(capacity) || !!plan.issue || !plan.remaining"
            @click="generate(true)"
          >余件生成尾包</a-button>
          <a-button v-if="tail" :disabled="locked" @click="removeTail">移除尾包</a-button>
        </a-space>
        <div v-if="groups.length" class="ratio-tabs" role="group" aria-label="选择配比组">
          <a-button v-for="(group, index) in groups" :key="index" size="small" :disabled="locked" :aria-pressed="selected === index"
            :type="selected === index ? 'primary' : 'default'" @click="select(index)"
          >{{ group.tail ? '尾包' : '第 ' + (index + 1) + ' 组' }} · {{ group.count || '—' }} 箱</a-button>
        </div>
        <p v-else>尚无分箱方案。未保存配比时可继续按原流程审核和发货。</p>
        <a-space v-if="active" wrap>
          <span>第 {{ selected + 1 }} 组</span>
          <template v-if="editable && !tail">
            <span>相同箱数</span>
            <DecimalNumber v-model:value="active.count" aria-label="相同箱数" :disabled="locked" :controls="false" class="amount" />
            <a-button :disabled="locked" @click="remove">移除本组</a-button>
          </template>
          <span v-else>{{ active.count }} 箱{{ active.tail ? '（尾包）' : '' }}</span>
          <span>每箱共 {{ units }} {{ unit }}</span>
          <span v-if="editable && tail">修改配比前请先移除尾包。</span>
        </a-space>
      </RecordSection>
      <RecordTable
        ref="detailTable"
        :table-id="TABLE_ID_CONST.BUSINESS.STOCK_ALLOCATION_RATIOS"
        row-key="id"
        :columns="columns"
        :data-source="rowsForTable"
        :local-page="localPage"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'clamp(155px, 32dvh, 410px)' }"
        size="small"
        bordered
        @column-visibility="anchors.changed"
        @local-rows="syncRows"
        @query-change="queryChanged"
      >
        <template #action>
          <strong>配货原行 {{ rowsForTable.length }} 条</strong>
          <a-button v-if="detailTable?.hasQuery" :disabled="locked" @click="detailTable.reset()">重置筛选</a-button>
        </template>
        <template #bodyCell="{ record, column }">
          <DecimalNumber
            v-if="column.dataIndex === 'perBox' && active && editable && !tail"
            :value="record.perBox"
            :aria-label="'原第 ' + record.position + ' 行每箱件数'"
            :data-record-cell="'groups.' + selected + '.' + record.position"
            :disabled="locked"
            :controls="false"
            :status="(record.perBox && !ratioInteger(record.perBox)) || record.left < 0 ? 'error' : undefined"
            class="amount"
            @update:value="change(record.id, $event)"
          />
          <strong v-else-if="column.dataIndex === 'left'" :class="{ warning: record.left < 0 }">{{ record.left }}</strong>
          <span v-else>{{ record[column.dataIndex] ?? '—' }}</span>
        </template>
        <template #emptyText>没有匹配的配货行，请重置筛选。</template>
      </RecordTable>
      <div v-if="hasPages" class="query-table-page">
        <a-pagination
          :current="page"
          :page-size="size"
          :total="matched.length"
          :show-total="showTableTotal"
          :page-size-options="PAGE_SIZE_OPTIONS"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="switchPage"
        />
      </div>
      <p v-if="hidden" class="warning" role="status">有 {{ hidden }} 条原行未显示。请重置筛选后核对整单。</p>
      <p v-else-if="plan.issue" class="warning" role="status">{{ plan.issue }}</p>
      <p v-else-if="dispatchCount" role="status">本次已生成 {{ dispatchCount }} 张销售出库草稿，请在销售出库页核对。</p>
      <p v-else-if="plan.complete" role="status">所有原行均已分完。</p>
    </div>
    <template #footer="{ close }">
      <div class="ratio-footer">
        <a-space v-if="confirming && !notice" wrap>
          <strong>{{ confirming === 'clear' ? '确认清空已保存的配比？' : '确认生成 ' + plan.boxes + ' 张销售出库草稿？' }}</strong>
          <a-button :disabled="busy" @click="confirming = undefined">取消</a-button>
          <a-button type="primary" :loading="busy" :disabled="busy" @click="submit(confirming)">确认</a-button>
        </a-space>
        <a-space v-else wrap>
          <a-button :disabled="busy" @click="close">关闭</a-button>
          <a-button v-if="editable" type="primary" :loading="busy" :disabled="!canSave" @click="save">保存配比</a-button>
          <a-button v-if="editable && source?.groups.length" danger :disabled="locked || !!hidden" @click="confirming = 'clear'">清空已保存配比</a-button>
          <a-button v-if="dispatchable" type="primary" :disabled="locked || !plan.complete || !!hidden" @click="confirming = 'dispatch'">按配比转出</a-button>
        </a-space>
        <strong v-if="source && !notice && !plan.issue">未分 {{ plan.remaining }} {{ unit }}</strong>
      </div>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { can, canView, canWrite, states, type DocumentRow } from '/@/api/business/stock/stock-api';
  import { stockRatioApi } from '/@/api/business/stock/stock-ratio-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { canDispatch } from '/@/components/business/stock/document-permissions';
  import {
    generateRatios, ratioDispatchReceipt, ratioDocument, ratioId, ratioIdentity, ratioInteger, ratioPlan, ratioReadback, ratioVersion,
    type RatioDocument, type RatioDraft, type RatioRow,
  } from '/@/components/business/stock/components/allocation-ratios';

  const props = defineProps<{ rows: DocumentRow[]; disabled: boolean }>();
  const emit = defineEmits<{ saved: [id?: string] }>();
  const user = useUserStore();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const visible = ref(false);
  const busy = ref(false);
  const source = ref<RatioDocument>();
  const groups = ref<RatioDraft[]>([]);
  const selected = ref(0);
  const capacity = ref<string | null>(null);
  const notice = ref('');
  const confirming = ref<'dispatch' | 'clear'>();
  const dispatchCount = ref(0);
  const locked = computed(() => busy.value || !!confirming.value);
  const target = computed(() => props.rows.length === 1 ? props.rows[0] : undefined);
  const readable = computed(() => can('allocate', 'query') && user.canViewField('stockAllocate', 'ratios') &&
    ['number', 'status', 'warehouseId', 'customerId', 'lines', 'lotId', 'quantity', 'styleId', 'color', 'size', 'unit']
      .every((field) => canView('allocate', field)));
  const ready = computed(() => readable.value && !props.disabled && !busy.value && !visible.value &&
    ratioId(target.value?.id) && ratioVersion(target.value?.version) && !!target.value?.status);
  let generation = 0;
  const session = ref<ReturnType<typeof captureSession>>();
  function lineAccess(value: RatioDocument) {
    return value.lines.every((row) => (!row.po || canView('allocate', 'po')) &&
      (!row.skuName || canView('allocate', 'skuId')) && (!row.salesLineName || canView('allocate', 'salesLineId')));
  }
  const allowed = computed(() => readable.value && !!session.value && isCurrentSession(session.value) &&
    (!source.value || lineAccess(source.value)));
  const editable = computed(() => allowed.value && source.value?.status === 'DRAFT' && !notice.value &&
    can('allocate', 'update') && can('allocate', 'ratio') && user.canEditField('stockAllocate', 'ratios'));
  const dispatchable = computed(() => allowed.value && source.value?.status === 'POSTED' && !notice.value && !dispatchCount.value &&
    can('allocate', 'ratioDispatch') && canDispatch('allocate', 'pack') &&
    (!source.value.lines.some((row) => !!row.salesLineName) || canWrite('sale', 'price', true)));
  const active = computed(() => groups.value[selected.value]);
  const tail = computed(() => groups.value.some((group) => group.tail));
  const unit = computed(() => source.value?.lines[0]?.unit || '');
  const plan = computed(() => ratioPlan(source.value?.lines || [], groups.value, selected.value));
  const rowsForTable = computed(() => allowed.value ? plan.value.rows : []);
  const units = computed(() => rowsForTable.value.reduce((sum, row) => sum + ratioInteger(row.perBox), 0));
  const { detailTable, page, size, matched, hasPages, localPage, switchPage, queryChanged, syncRows } = useDetailPage(rowsForTable);
  const hidden = computed(() => Math.max(0, rowsForTable.value.length - matched.value.length));
  const dirty = computed(() => !!source.value && !notice.value &&
    (!!plan.value.issue || ratioIdentity(plan.value.groups) !== ratioIdentity(source.value.groups)));
  const tracked = computed(() => ({ groups: groups.value.map((group) => ({
    count: group.count, tail: group.tail, parts: [...group.parts].sort(([a], [b]) => a.localeCompare(b)),
  })) }));
  const canSave = computed(() => editable.value && !locked.value && !hidden.value && dirty.value &&
    !!groups.value.length && !plan.value.issue);

  // 动态列只取原款号与销售单头的真实主键，个人隐藏来源时不加载关联字段。
  const anchors = useReferenceAnchors();
  const styleColumns = useReferenceFields<RatioRow>({
    source: 'productItem', label: '款号', slot: 'styleId', view: 'detail',
    enabled: () => visible.value && allowed.value && anchors.visible('styleName'),
    rows: () => rowsForTable.value, id: (row) => row.styleId, refreshKey: () => source.value?.version,
  }).columns;
  const salesColumns = useReferenceFields<RatioRow>({
    source: 'salesOrder', label: '销售订单', slot: 'salesLineId', view: 'detail',
    enabled: () => visible.value && allowed.value && anchors.visible('salesLineName') &&
      canView('allocate', 'salesLineId') && rowsForTable.value.some((row) => !!row.salesOrderId),
    rows: () => rowsForTable.value, id: (row) => row.salesOrderId, refreshKey: () => source.value?.version,
  }).columns;
  function column(key: keyof RatioRow, title: string, width: number, numeric = false, fixed = false) {
    return {
      dataIndex: key, title, width, align: numeric ? 'right' : 'left', configurable: !fixed,
      ...detailHeader(numeric, (row: RatioRow) => row[key]),
    };
  }
  const columns = computed(() => [
    { ...column('position', '原行号', 80, true, true), fixed: 'left' },
    column('styleName', '款号', 145),
    column('color', '颜色', 104), column('size', '尺码', 90),
    column('quantity', '配货件数', 115, true, true), column('perBox', '本组每箱', 125, true, true),
    column('assigned', '已分件数', 110, true), column('left', '未分件数', 110, true, true),
    column('lotName', '来源批次', 180),
    ...(rowsForTable.value.some((row) => row.skuName) ? [column('skuName', '货品规格', 164)] : []),
    ...(rowsForTable.value.some((row) => row.po) ? [column('po', 'PO', 119)] : []),
    ...(rowsForTable.value.some((row) => row.salesLineName) ? [column('salesLineName', '销售订单明细', 188)] : []),
    ...styleColumns.value, ...salesColumns.value,
  ]);

  function select(index: number) {
    if (!locked.value && groups.value[index]) selected.value = index;
  }
  function add() {
    if (!editable.value || locked.value || tail.value || plan.value.issue || !plan.value.remaining || plan.value.boxes >= 100) return;
    selected.value = groups.value.push({ count: '1', tail: false, parts: new Map() }) - 1;
  }
  function remove() {
    if (!editable.value || locked.value || tail.value || !active.value) return;
    groups.value.splice(selected.value, 1);
    selected.value = Math.max(0, Math.min(selected.value, groups.value.length - 1));
  }
  function removeTail() {
    if (!editable.value || locked.value) return;
    groups.value = groups.value.filter((group) => !group.tail);
    selected.value = Math.max(0, groups.value.length - 1);
  }
  function change(id: string, value: string | null) {
    if (!editable.value || locked.value || tail.value || !active.value || !source.value?.lines.some((row) => row.id === id)) return;
    if (value) active.value.parts.set(id, value);
    else active.value.parts.delete(id);
  }
  function generate(tailOnly: boolean) {
    if (!editable.value || locked.value || hidden.value) return;
    try {
      const next = generateRatios(plan.value, capacity.value, tailOnly);
      selected.value = tailOnly ? groups.value.length : 0;
      groups.value = next;
    } catch (error) {
      message.warning(error instanceof Error ? error.message : '请核对箱容和原行件数');
    }
  }

  function reset() {
    generation++;
    source.value = undefined;
    groups.value = [];
    capacity.value = null;
    selected.value = 0;
    dispatchCount.value = 0;
    confirming.value = undefined;
    notice.value = '';
    visible.value = false;
    busy.value = false;
    session.value = undefined;
  }
  function cancelConfirm() {
    if (busy.value) return false;
    if (!confirming.value) return true;
    confirming.value = undefined;
    return false;
  }
  async function requestClose() {
    if (busy.value) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  function current(token: number) {
    return token === generation && !!session.value && isCurrentSession(session.value) && readable.value;
  }
  async function open() {
    const selectedRow = target.value;
    if (!ready.value || !selectedRow || !ratioId(selectedRow.id) || !ratioVersion(selectedRow.version) || !selectedRow.status) return;
    const expected = { id: selectedRow.id, version: selectedRow.version, status: selectedRow.status };
    const token = ++generation;
    session.value = captureSession();
    busy.value = true;
    try {
      const { data } = await stockRatioApi.detail(expected.id);
      if (!current(token) || target.value?.id !== expected.id || target.value.version !== expected.version ||
        target.value.status !== expected.status) return;
      const drafts = ratioDocument(data, expected);
      if (!lineAccess(data)) throw new Error();
      source.value = data;
      groups.value = drafts;
      selected.value = 0;
      visible.value = true;
      await nextTick();
      if (current(token)) panel.value?.resetChanges();
    } catch {
      if (current(token)) {
        message.warning('请刷新核对配货单版本、原行权限和件数。仅同一计量单位的整件配货可分箱。');
        emit('saved', expected.id);
      }
    } finally {
      if (token === generation) busy.value = false;
    }
  }

  function save() {
    return submit('save');
  }
  async function submit(action: 'save' | 'clear' | 'dispatch' | undefined) {
    if (!action || busy.value || !visible.value || !source.value || !allowed.value || hidden.value || notice.value) return false;
    if (action === 'save' ? !canSave.value : confirming.value !== action) return false;
    if (action === 'clear' && (!editable.value || !source.value.groups.length)) return false;
    if (action === 'dispatch' && (!dispatchable.value || !plan.value.complete || dirty.value)) return false;
    const prior = source.value;
    const token = generation;
    const count = plan.value.boxes;
    const expected = action === 'clear' ? [] : plan.value.groups;
    const key = { id: prior.id, version: prior.version };
    const restore = panel.value?.captureScroll();
    let sent = false;
    let acknowledged = false;
    let received = false;
    busy.value = true;
    try {
      // 发送和回读之间冻结同一单据与会话。网络中断不能把旧版当成可重试的新操作。
      if (!current(token) || !allowed.value || (action === 'dispatch' ? !dispatchable.value : !editable.value)) return false;
      sent = true;
      if (action === 'dispatch') {
        const { data } = await stockRatioApi.dispatch(key);
        received = true;
        acknowledged = ratioDispatchReceipt(data, count);
      } else {
        const { data } = await stockRatioApi.save({ ...key, clear: action === 'clear', groups: expected });
        received = true;
        acknowledged = data === key.id;
      }
      if (!current(token)) return false;
      if (!acknowledged || !allowed.value) throw new Error();
      const { data } = await stockRatioApi.detail(prior.id);
      if (!current(token)) return false;
      const draft = ratioReadback(prior, data, expected);
      if (!lineAccess(data)) throw new Error();
      source.value = data;
      groups.value = draft;
      selected.value = Math.max(0, Math.min(selected.value, draft.length - 1));
      if (action === 'dispatch') dispatchCount.value = count;
      await nextTick();
      if (!current(token) || !allowed.value) return false;
      panel.value?.resetChanges();
      await restore?.();
      if (!current(token)) return false;
      message.success(action === 'dispatch' ? '已生成 ' + count + ' 张销售出库草稿' : action === 'clear' ? '配比已清空' : '配比已保存');
      emit('saved', prior.id);
      return true;
    } catch (error) {
      if (!sent || !current(token)) return false;
      const failure = error as { data?: { code?: number }; response?: { status?: number } };
      const code = failure?.data?.code;
      // 服务端明确拒绝普通校验时保留编辑内容，权限或版本改变时不可盲目再写。
      if (!received && typeof code === 'number' && code !== 30038 && code !== 30004 &&
          failure?.response?.status !== 403 && code !== 403 && code !== 401 && allowed.value) return false;
      notice.value = acknowledged
        ? action === 'dispatch' ? '出库草稿已生成，但原单回读失败。请关闭后核对配货和销售出库，勿重复转出。'
          : '配比已保存，但原单回读失败。请关闭后重新查询配货配比。'
        : '本次操作结果暂未确认。请关闭后先核对原单及销售出库，勿重复提交。';
      source.value = undefined;
      groups.value = [];
      emit('saved', prior.id);
      return false;
    } finally {
      if (generation === token) {
        confirming.value = undefined;
        busy.value = false;
      }
    }
  }

  // 当前授权降级立即移除旧明细，不让旧响应重建编辑页。
  watch(allowed, (value) => { if (!value && (visible.value || busy.value)) reset(); }, { flush: 'sync' });
  watch(editable, (value, previous) => {
    if (previous && !value && visible.value && source.value?.status === 'DRAFT' && !notice.value) reset();
  });
  watch(dispatchable, (value) => { if (!value && !busy.value && confirming.value === 'dispatch') confirming.value = undefined; });
  onBeforeUnmount(reset);
  defineExpose({ visible, busy, requestClose });
</script>

<style scoped lang="less">
  .ratio-sheet {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
    p { margin: 0 0 8px; color: var(--di-secondary); }
    .warning { color: var(--di-danger, #b42318); }
  }
  .origin, .ratio-tabs, .ratio-footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 14px;
    min-width: 0;
  }
  .ratio-tabs { max-height: 112px; overflow-y: auto; padding: 5px 1px; }
  .generators, .ratio-tabs { margin-bottom: 8px; }
  .amount { width: 108px; max-width: 100%; }
  .ratio-footer { width: 100%; justify-content: space-between; }
</style>
