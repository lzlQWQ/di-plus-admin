<template>
  <a-modal
    open
    centered
    :title="'批量引价 · ' + titles[stage]"
    :width="1220"
    :mask-closable="false"
    :keyboard="!saving"
    :closable="!saving"
    :body-style="{ maxHeight: 'calc(100dvh - 156px)', overflowY: 'auto' }"
    @cancel="close"
  >
    <a-form layout="inline" class="import-fields" :disabled="!!busy">
      <a-form-item label="来源类型" required>
        <a-select :value="kind" :options="sources" :disabled="!!busy || stage !== 'orders'" style="width: 165px" @change="changeKind" />
      </a-form-item>
      <a-form-item label="报价供应商" required>
        <div class="supplier">
          <PartnerSelect
            kind="supplier"
            :value="supplier?.id"
            :label="supplier?.name"
            :disabled="!!busy || stage === 'review'"
            placeholder="选择报价供应商"
            @pick="pickSupplier"
          />
        </div>
      </a-form-item>
      <a-form-item label="生效日" required>
        <a-date-picker v-model:value="validFrom" :disabled="!!busy || stage === 'review'" value-format="YYYY-MM-DD" />
      </a-form-item>
    </a-form>
    <a-alert v-if="error" class="problem" show-icon type="error" :message="error" />
    <a-spin :spinning="!!busy" :tip="busy">
      <template v-if="stage === 'orders'">
        <a-form layout="inline" class="import-fields" :disabled="!!busy" @finish="search">
          <a-form-item>
            <a-input v-model:value="query.keyword" placeholder="搜索原单号" allow-clear :maxlength="120" />
          </a-form-item>
          <a-form-item>
            <EnumSelect v-model:value="query.status" :options="statuses" placeholder="全部状态" width="128px" @change="search" />
          </a-form-item>
          <a-form-item>
            <a-space wrap>
              <a-button type="primary" html-type="submit"><SearchOutlined />查询</a-button>
              <a-button @click="reset"><ReloadOutlined />重置</a-button>
              <a-button @click="pasteOpen = !pasteOpen">{{ pasteOpen ? '收起单号' : '粘贴单号' }}</a-button>
            </a-space>
          </a-form-item>
        </a-form>
        <div v-if="pasteOpen" class="paste">
          <a-textarea v-model:value="pasted" :disabled="!!busy" :rows="2" placeholder="每行一张，或用逗号分隔。最多 20 张原单。" />
          <a-button :disabled="!!busy || !pasted.trim()" @click="locate">查找并勾选</a-button>
        </div>
        <RecordTable
          @column-visibility="orderAnchors.changed"
          :key="kind + '-' + onlyOrders"
          :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_PRICING_SOURCE_ORDERS"
          :columns="orderColumns"
          :data-source="displayOrders"
          :pagination="false"
          :scroll="scroll"
          :custom-row="navigation.customRow"
          :row-selection="orderSelection"
          :query="onlyOrders ? undefined : query"
          row-key="id"
          size="small"
          bordered
          empty-hint="未找到原单，请调整条件重新查询"
          @query-change="!onlyOrders && search()"
        >
          <template #action>
            <a-checkbox v-model:checked="onlyOrders" :disabled="!!busy">仅看已选（{{ orders.length }}/20）</a-checkbox>
            <a-button :disabled="!!busy || !orders.length" @click="clearOrders">清空已选</a-button>
            <span>可勾选多张已审原单，双击原单查看明细。</span>
          </template>
          <template #bodyCell="{ column, record, text }">
            <a v-if="column.dataIndex === 'orderNo' && !issue(record)" @click.stop="navigation.open(record)" @dblclick.stop>{{ text }}</a>
            <span v-else-if="column.dataIndex === 'status'">{{ stateNames[text] ?? text }}</span>
            <span v-else-if="column.dataIndex === 'issue'" class="issue">{{ issue(record) }}</span>
          </template>
        </RecordTable>
      </template>
      <RecordTable
        @column-visibility="lineAnchors.changed"
        v-else
        :key="stage"
        :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_PRICING_SOURCE_LINES"
        :columns="lineColumns"
        :data-source="displayLines"
        :pagination="false"
        :scroll="scroll"
        :local-page="stage === 'lines' ? linePage : undefined"
        :row-selection="stage === 'lines' ? lineSelection : undefined"
        row-key="id"
        size="small"
        bordered
        empty-hint="未找到符合条件的明细"
        @local-total="lineTotal = $event"
        @local-rows="checkReviewScope"
        @query-change="linePage.current = 1"
      >
        <template #action>
          <template v-if="stage === 'lines'">
            <a-input v-model:value="term" allow-clear :disabled="!!busy" style="width: 235px" placeholder="单号、物料、规格、色号" />
            <a-checkbox v-model:checked="onlyLines" :disabled="!!busy">仅看已选（{{ selected.length }}/100）</a-checkbox>
            <a-button :disabled="!!busy || !selected.length" @click="clearLines">清空已选</a-button>
            <span>只引入勾选的明细，同一档位同价合并。</span>
          </template>
          <template v-else>
            <span>{{ completed ? completed + '。生成前核对结果' : '已核对 ' + selected.length + ' 行，按原单价格生成零起点草稿。' }}</span>
            <a-tag v-for="stat in counts" :key="stat.key" :color="stat.color">{{ stat.text }} {{ stat.count }} 行</a-tag>
          </template>
        </template>
        <template #bodyCell="{ column, record, text }">
          <span v-if="column.dataIndex === 'price'">{{ displayDecimal(text) }}</span>
          <span v-else-if="column.dataIndex === 'issue'" class="issue">{{ text }}</span>
          <a-tag v-else-if="column.dataIndex === 'decision'" :color="verdict(record).color">{{ verdict(record).text }}</a-tag>
        </template>
      </RecordTable>
      <div v-if="showPages" class="query-table-page">
        <span class="record-count">已选 {{ stage === 'orders' ? orders.length + ' 张' : selected.length + ' 行' }}</span>
        <a-pagination
          :current="stage === 'orders' ? query.pageNum : linePage.current"
          :page-size="stage === 'orders' ? query.pageSize : linePage.pageSize"
          :total="stage === 'orders' ? total : lineTotal"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :disabled="!!busy"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="page"
        />
      </div>
      <a-alert
        v-if="stage === 'review' && blocked"
        type="warning"
        show-icon
        message="本批有冲突或不可引入的行。请返回调整勾选或生效日，已有报价不会被覆盖。"
      />
      <a-alert v-else-if="stage === 'review' && filteredReview" type="warning" show-icon message="筛选隐藏了部分已选明细，请清除表头筛选后再确认。" />
    </a-spin>
    <template #footer>
      <div class="import-footer">
        <a-space wrap>
          <a-button :disabled="saving" @click="close">{{ completed ? '关闭' : '取消' }}</a-button>
          <a-button v-if="stage === 'orders'" type="primary" :disabled="!!busy || !orders.length" @click="readLines()">
            查看明细（{{ orders.length }} 张）
          </a-button>
          <template v-else-if="stage === 'lines'">
            <a-button :disabled="!!busy" @click="backToOrders">返回选单</a-button>
            <a-button type="primary" :disabled="!!busy || !selected.length" @click="review">核对报价（{{ selected.length }} 行）</a-button>
          </template>
          <template v-else>
            <a-button :disabled="!!busy" @click="backToLines">返回勾选</a-button>
            <a-button v-if="!completed" type="primary" :disabled="!!busy || blocked || filteredReview || !addCount" :loading="saving" @click="submit">
              {{ !blocked && !addCount ? '报价已存在' : '确认生成 ' + addCount + ' 条草稿' }}
            </a-button>
          </template>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch, type ShallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal, compareNumber } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { pricingSources } from '/@/constants/business/material/pricing/pricing-const';
  import { pricingAccess } from '/@/components/business/material/pricing/rules';
  import { usePricingReferences } from '/@/components/business/material/pricing/references';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { materialPricingApi as api } from '/@/api/business/material/pricing/pricing-api';
  import { orderApi, workflow, type Kind, type Order } from '/@/api/business/order/order-api';
  import type { PricingDecision, PricingSelection, PricingSource } from '/@/api/business/material/pricing/pricing-model';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import type { Id } from '/@/types/id';
  import { decisions, loadSources, orderIssue, selectedPrices, sourceLines, type SourceLine } from './pricing-import';

  const props = defineProps<{ sources: { value: PricingSource; label: string }[] }>();
  const emit = defineEmits<{ close: []; saved: [] }>();
  const titles = { orders: '选择原单', lines: '勾选明细', review: '核对报价' };
  const stage = ref<keyof typeof titles>('orders');
  const user = useUserStore();
  const { canImport, view } = pricingAccess(user);
  const kind = ref(props.sources[0].value);
  const resource = computed(() => pricingSources[kind.value].resource as Kind);
  const stateNames = computed(() => workflow(resource.value).statusNames);
  const statuses = computed(() => ['APPROVED', 'FINANCED', 'CLOSED'].map((value) => ({ value, desc: stateNames.value[value] })));
  const bom = computed(() => kind.value === 'PRODUCTION_ORDER');
  const lineView = (field: string) => user.canViewField(resource.value + (bom.value ? 'Bom' : 'Line'), field);
  const scroll = { x: 'max-content', y: 'clamp(150px, calc(100dvh - 415px), 510px)' };
  const supplier = ref<{ id: Id; name: string }>();
  const validFrom = ref(dayjs().format('YYYY-MM-DD'));
  const saveLabel = '正在生成草稿';
  const busy = ref('');
  const saving = computed(() => busy.value === saveLabel);
  const error = ref('');
  const session = captureSession();
  let alive = true;
  const current = () => alive && isCurrentSession(session) && canImport(kind.value);
  onBeforeUnmount(() => {
    alive = false;
  });
  function close() {
    if (saving.value) return;
    alive = false;
    emit('close');
  }
  async function run(label: string, action: () => Promise<void>) {
    if (!current() || busy.value) return;
    error.value = '';
    busy.value = label;
    try {
      await action();
    } catch (cause) {
      if (!current() || isStaleSessionError(cause)) return;
      if (saving.value) {
        backToLines();
        error.value = '未确认生成结果，请核对已有草稿后重新核价。';
      } else {
        error.value = label + '失败，请核对原单、供应商与访问权限后重试。';
      }
      errorReporter.captureError(cause);
    } finally {
      busy.value = '';
    }
  }

  const query = reactive<PageParamModel & { keyword?: string; status?: string }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const pageOrders = shallowRef<Order[]>([]);
  const orders = shallowRef<Order[]>([]);
  const onlyOrders = ref(false);
  const total = ref(0);
  const pasteOpen = ref(false);
  const pasted = ref('');
  const displayOrders = computed(() => (onlyOrders.value ? orders.value : pageOrders.value));
  const sourceSupplier = computed(() => (bom.value ? undefined : orders.value.find((row) => row.partyId)?.partyId));
  const issue = (row: Order) => orderIssue(row, kind.value, supplier.value?.id ?? sourceSupplier.value);
  const showingOrders = () => stage.value === 'orders' && current();
  const orderAnchors = useReferenceAnchors();
  const lineAnchors = useReferenceAnchors();
  const orderRefs = useReferenceFields<Order>({
    source: () => resource.value, slot: 'order', label: '当前原单', view: 'list',
    rows: () => displayOrders.value, id: (row) => row.id,
    enabled: () => showingOrders() && user.canViewField(resource.value, 'orderNo') && orderAnchors.visible('orderNo'),
  });
  const supplierRefs = useReferenceFields<Order>({
    source: 'partnerSupplier', slot: 'supplier', label: '当前原单供应商', view: 'list',
    rows: () => displayOrders.value, id: (row) => row.partyId,
    enabled: () => showingOrders() && !bom.value && view('supplierId') && user.canViewField(resource.value, 'partyId') && orderAnchors.visible('partyName'),
  });
  const currencyRefs = useReferenceFields<Order>({
    source: 'basicCurrency', slot: 'currency', label: '当前币种', view: 'list',
    rows: () => displayOrders.value, id: (row) => row.currencyId,
    enabled: () => showingOrders() && view('currencyId') && user.canViewField(resource.value, 'currencyId') && orderAnchors.visible('currencyName'),
  });
  const orderColumns = computed(() => [
    { dataIndex: 'orderNo', title: '原单号', width: 216, fixed: 'left' },
    { dataIndex: 'status', title: '状态', width: 118, headerQuery: 'resize', headerValue: (row: Order) => stateNames.value[row.status ?? ''] },
    ...(user.canViewField(resource.value, 'orderDate') ? [{ dataIndex: 'orderDate', title: '开单日期', width: 150 }] : []),
    ...(!bom.value ? [{ dataIndex: 'partyName', title: '供应商', width: 214, headerQuery: 'resize', ellipsis: true }] : []),
    { dataIndex: 'currencyName', title: '币种', width: 118, headerQuery: 'resize' },
    ...[...orderRefs.columns.value, ...supplierRefs.columns.value, ...currencyRefs.columns.value]
      .map((column) => ({ ...column, headerQuery: 'resize' })),
    ...(displayOrders.value.some(issue)
      ? [{ dataIndex: 'issue', title: '不可引入原因', width: 265, headerQuery: 'resize', headerValue: issue, configurable: false }]
      : []),
  ]);
  const navigation = useRecordList<Order>(() => displayOrders.value, {
    disabled: () => !!busy.value,
    open: (row) => readLines(row),
  });

  // 选单与选行都有明确的跨页清单。全选仅作用于当前页，不在清空后回退到当前行。
  function selection<T extends { id?: Id }>(picked: ShallowRef<T[]>, limit: number, reason: (row: T) => string, allowed?: (rows: T[]) => boolean) {
    function update(added: boolean, rows: T[]) {
      if (busy.value) return;
      const next = new Map(picked.value.map((row) => [row.id, row]));
      for (const row of rows) {
        if (added && row.id && !reason(row)) next.set(row.id, row);
        if (!added) next.delete(row.id);
      }
      if (next.size > limit) return message.warning('本批最多选择 ' + limit + ' 条，请分批办理');
      const rowsToKeep = [...next.values()];
      if (!allowed || allowed(rowsToKeep)) picked.value = rowsToKeep;
    }
    return computed(() => ({
      selectedRowKeys: picked.value.map((row) => row.id),
      preserveSelectedRowKeys: true,
      getCheckboxProps: (row: T) => ({ disabled: !!busy.value || !!reason(row), title: reason(row) }),
      onSelect: (row: T, selected: boolean) => update(selected, [row]),
      onSelectAll: (selected: boolean, _rows: T[], changed: T[]) => update(selected, changed),
    }));
  }
  function sameSupplier(rows: Order[]) {
    if (bom.value || new Set(rows.map((row) => row.partyId).filter(Boolean)).size <= 1) return true;
    message.warning('请选择同一供应商的原单');
    return false;
  }
  const orderSelection = selection(orders, 20, issue, sameSupplier);
  const lines = shallowRef<SourceLine[]>([]);
  const selected = shallowRef<SourceLine[]>([]);
  const lineSelection = selection(selected, 100, (row) => row.issue);
  const linePage = reactive({ current: 1, pageSize: PAGE_SIZE });
  const lineTotal = ref(0);
  const onlyLines = ref(false);
  const term = ref('');
  const showPages = computed(() => (stage.value === 'orders' ? !onlyOrders.value : stage.value === 'lines'));
  const displayLines = computed(() => {
    if (stage.value === 'review') return selected.value;
    const value = term.value.trim().toLowerCase();
    const rows = onlyLines.value ? selected.value : lines.value;
    return value ? rows.filter((row) => [row.orderNo, row.code, row.name, row.color, row.spec].some((x) => x?.toLowerCase().includes(value))) : rows;
  });
  watch([onlyLines, term], () => {
    linePage.current = 1;
  });
  watch(lineTotal, (size) => {
    if ((linePage.current - 1) * linePage.pageSize >= size) linePage.current = 1;
  });
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(linePage.pageSize))) Object.assign(linePage, { current: 1, pageSize: PAGE_SIZE });
    }
  );

  function clearLines() {
    onlyLines.value = false;
    selected.value = [];
  }
  function clearOrders() {
    clearLines();
    orders.value = [];
    onlyOrders.value = false;
  }
  function pickSupplier(row?: { id: Id; name: string }) {
    if (busy.value || stage.value === 'review') return;
    if (row && orders.value.some((order) => orderIssue(order, kind.value, row.id))) {
      return message.warning('已选原单与该供应商不符，请先取消不匹配的原单');
    }
    supplier.value = row;
  }
  function changeKind(next: PricingSource) {
    if (busy.value || stage.value !== 'orders' || !canImport(next)) return;
    kind.value = next;
    pasted.value = '';
    clearOrders();
    reset();
  }
  function reset() {
    Object.assign(query, { keyword: undefined, status: undefined, headerFilters: undefined, headerSort: undefined });
    search();
  }
  function search() {
    onlyOrders.value = false;
    page(1, query.pageSize);
  }
  function page(pageNum: number, pageSize: number) {
    if (busy.value) return;
    if (stage.value === 'lines') {
      Object.assign(linePage, { current: pageSize === linePage.pageSize ? pageNum : 1, pageSize });
      return;
    }
    Object.assign(query, { pageNum: pageSize === query.pageSize ? pageNum : 1, pageSize });
    void run('查询原单', async () => {
      pageOrders.value = [];
      total.value = 0;
      navigation.locate(undefined);
      const { data } = await orderApi(resource.value).page({ ...query, keyword: query.keyword?.trim() || undefined });
      if (!current()) return;
      pageOrders.value = data.list;
      total.value = Number(data.total);
    });
  }
  onMounted(search);
  async function locate() {
    const numbers = pasted.value
      .split(/[\r\n,，]+/)
      .map((value) => value.trim())
      .filter(Boolean);
    if (!numbers.length || numbers.length > 20 || numbers.some((value) => value.length > 64) || new Set(numbers).size !== numbers.length) {
      return message.warning('请填写 1 至 20 个不重复的单号，每个不超过 64 个字符');
    }
    await run('查找单号', async () => {
      const source = orderApi(resource.value);
      const pageSize = query.pageSize;
      const matches = await loadSources(
        numbers,
        async (value) => {
          // 表头筛选是包含匹配。只接受精确单号，不能误把相似单号当成目标。
          for (let pageNum = 1; current(); pageNum++) {
            const { data } = await source.page({ pageNum, pageSize, headerFilters: [{ field: 'orderNo', value }] });
            const row = data.list.find((item) => item.orderNo === value);
            if (row || !data.list.length || pageNum * pageSize >= Number(data.total)) return row;
          }
        },
        current
      );
      if (!current()) return;
      const found = new Map(orders.value.map((row) => [row.id, row]));
      for (const [index, row] of matches.entries()) {
        if (!row || issue(row)) {
          error.value = numbers[index] + ' · ' + (row ? issue(row) : '没有找到可访问的原单，请核对完整单号');
          return;
        }
        found.set(row.id, row);
      }
      if (found.size > 20) return void message.warning('加上已选原单超过 20 张，请分批办理');
      const batch = [...found.values()];
      if (!sameSupplier(batch)) return;
      orders.value = batch;
      onlyOrders.value = true;
      pasteOpen.value = false;
      pasted.value = '';
    });
  }

  async function readLines(row?: Order) {
    if (stage.value !== 'orders' || busy.value) return;
    if (row && issue(row)) return void message.warning(issue(row));
    const batch = [...orders.value];
    if (row && !batch.some((order) => order.id === row.id)) batch.push(row);
    if (!batch.length || batch.length > 20 || batch.some(issue)) return void message.warning('请选择 1 至 20 张可引入的原单');
    if (!sameSupplier(batch)) return;
    await run('读取原单明细', async () => {
      const source = orderApi(resource.value);
      const details = await loadSources(batch, async (order) => (await source.detail(order.id!)).data, current);
      if (!current()) return;
      if (
        details.some(
          (detail, i) => detail.id !== batch[i].id || detail.orderNo !== batch[i].orderNo || detail.version !== batch[i].version || issue(detail)
        )
      ) {
        error.value = '原单已变化，请清空已选并重新查询。';
        return;
      }
      const groups = details.map((detail) => sourceLines(detail, kind.value, lineView));
      const empty = details.filter((_, index) => !groups[index].length);
      if (empty.length) {
        error.value = empty.map((order) => order.orderNo).join('、') + ' 没有可查看的明细，请取消勾选或核对原单。';
        return;
      }
      const party = bom.value ? undefined : details.find((order) => order.partyId);
      if (!supplier.value && party?.partyId && party.partyName) supplier.value = { id: party.partyId, name: party.partyName };
      orders.value = batch;
      lines.value = groups.flat();
      // 返回补选原单时仅保留同一单据、同一版本且仍可选的行。
      const previous = new Map(selected.value.map((line) => [line.id, line]));
      selected.value = lines.value.filter((line) => {
        const prior = previous.get(line.id);
        return !line.issue && prior?.orderId === line.orderId && prior.version === line.version;
      });
      onlyLines.value = false;
      term.value = '';
      linePage.current = 1;
      stage.value = 'lines';
    });
  }
  function backToOrders() {
    lines.value = [];
    stage.value = 'orders';
    error.value = '';
  }
  const reviewed = shallowRef<PricingSelection>();
  const completed = ref('');
  const filteredReview = ref(false);
  function checkReviewScope(rows: SourceLine[]) {
    if (stage.value === 'review') filteredReview.value = rows.length !== selected.value.length;
  }
  const results = shallowRef<Map<Id, PricingDecision>>(new Map());
  const verdict = (row: SourceLine) => decisions[results.value.get(row.id)!];
  const counts = computed(() =>
    (Object.keys(decisions) as PricingDecision[])
      .map((key) => ({
        key,
        ...decisions[key],
        count: [...results.value.values()].filter((value) => value === key).length,
      }))
      .filter((stat) => stat.count)
  );
  const blocked = computed(() => counts.value.some((stat) => stat.blocked));
  const addCount = computed(() => counts.value.find((stat) => stat.key === 'ADD')?.count ?? 0);
  const showingLines = () => stage.value !== 'orders' && current() && user.canViewField(resource.value, bom.value ? 'productionBom' : 'lines');
  const lineOrderRefs = useReferenceFields<SourceLine>({
    source: () => resource.value, slot: 'order', label: '当前原单', view: 'detail',
    rows: () => displayLines.value, id: (row) => row.orderId,
    enabled: () => showingLines() && user.canViewField(resource.value, 'orderNo') && lineAnchors.visible('orderNo'),
  });
  const lineRefs = usePricingReferences<SourceLine>({
    rows: () => displayLines.value,
    accessory: (row) => row.accessoryFlag,
    scope: () => bom.value ? undefined : kind.value === 'ACCESSORY_REQUISITION' || kind.value === 'ACCESSORY_PURCHASE',
    visible: (key) => {
      if (!showingLines()) return false;
      if (key === 'supplierId') return !bom.value && lineAnchors.visible('orderNo') && user.canViewField(resource.value, 'partyId');
      if (key === 'currencyId') return lineAnchors.visible('currency') && user.canViewField(resource.value, 'currencyId');
      if (!lineAnchors.visible('code', 'name')) return false;
      return bom.value ? lineView('materialId') && lineView('accessoryFlag') : lineView('itemId');
    },
    view: 'detail',
  });
  const lineColumns = computed(() => [
    { dataIndex: 'orderNo', title: '原单号', width: 204, fixed: 'left' },
    { dataIndex: 'position', title: '原行', width: 82, headerCompare: compareNumber },
    ...(stage.value === 'review'
      ? [{ dataIndex: 'decision', title: '核对结果', width: 185, configurable: false, headerValue: (row: SourceLine) => verdict(row).text }]
      : lines.value.some((row) => row.issue)
      ? [{ dataIndex: 'issue', title: '不可引入原因', width: 158, configurable: false }]
      : []),
    ...(lineView(bom.value ? 'materialCode' : 'itemCode') ? [{ dataIndex: 'code', title: '物料编码', width: 195 }] : []),
    ...(lineView(bom.value ? 'materialName' : 'itemName') ? [{ dataIndex: 'name', title: '物料名称', width: 174 }] : []),
    { dataIndex: 'price', title: '原单单价', width: 132, align: 'right', configurable: false, headerCompare: compareNumber },
    { dataIndex: 'currency', title: '币种', width: 100 },
    { dataIndex: 'unit', title: '单位', width: 96 },
    { dataIndex: 'spec', title: '规格', width: 160 },
    { dataIndex: 'color', title: '色号', width: 124 },
    ...lineOrderRefs.columns.value,
    ...lineRefs.value,
  ]);

  async function review() {
    if (stage.value !== 'lines' || !selected.value.length) return;
    if (!supplier.value || !validFrom.value) return message.warning('请选择报价供应商和生效日');
    const input = selectedPrices(kind.value, supplier.value.id, validFrom.value, selected.value);
    if (!input) return message.warning('请重新勾选 1 至 100 条有效明细');
    await run('核对报价', async () => {
      const { data } = await api.previewImports(input);
      if (!current()) return;
      if (data.length !== input.rows.length || data.some((item) => !Object.hasOwn(decisions, item))) {
        error.value = '核价结果不完整，请重新核对。';
        return;
      }
      results.value = new Map(input.rows.map((row, index) => [row.lineId, data[index]]));
      reviewed.value = input;
      filteredReview.value = false;
      stage.value = 'review';
    });
  }
  function backToLines() {
    completed.value = '';
    stage.value = 'lines';
    reviewed.value = undefined;
    results.value = new Map();
    onlyLines.value = true;
    term.value = '';
    linePage.current = 1;
    error.value = '';
  }
  async function submit() {
    const input = reviewed.value;
    if (stage.value !== 'review' || !input || blocked.value || filteredReview.value || !addCount.value || !current()) return;
    await run(saveLabel, async () => {
      const { data } = await api.importPrices(input);
      if (!current()) return;
      // 批量引价仅返回生成数量。保留原核对页与勾选，下一批必须重新核价。
      reviewed.value = undefined;
      completed.value = data ? `已新增 ${data} 条报价草稿` : '同档报价已存在，本次没有重复创建';
      message.success(completed.value);
      emit('saved');
    });
  }
</script>
<style scoped>
  .import-fields,
  .paste {
    gap: 8px 0;
    margin-bottom: 12px;
  }
  .supplier {
    width: min(285px, 60vw);
  }
  .paste {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .problem {
    margin-bottom: 12px;
  }
  .issue {
    color: var(--ant-color-error-text, #bd331f);
  }
  .import-footer {
    text-align: left;
  }
</style>
