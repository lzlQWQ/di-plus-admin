<template>
  <a-button v-if="can('count', 'collect')" :disabled="disabled || loading" @click="show(false)">按条件建盘</a-button>
  <a-button v-if="modes.length" :disabled="disabled || loading" @click="show(true)">PDA 扫码</a-button>
  <a-modal
    v-model:open="open"
    :title="scanning ? '扫码盘点' : '按条件建盘'"
    :width="scanning ? 580 : 'min(1280px, 96vw)'"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    :mask-closable="false"
    :closable="!scanning || !loading"
    :keyboard="!scanning || !loading"
    :destroy-on-close="true"
    @cancel="reset"
  >
    <a-form v-if="scanning" layout="vertical" :disabled="loading">
      <a-form-item label="扫码方式">
        <a-radio-group v-model:value="mode" :options="modes" :disabled="loading || !!code.trim()" @change="clearCode" />
      </a-form-item>
      <a-form-item label="录入方式">
        <a-radio-group v-model:value="batch" button-style="solid" :disabled="loading || !!code.trim()" @change="clearCode">
          <a-radio-button :value="false">逐个扫码</a-radio-button>
          <a-radio-button :value="true">粘贴扫码清单</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item v-if="batch" :label="mode === 'scan' ? '条码和实盘数量' : '框码清单'">
        <a-textarea
          ref="scanner"
          v-model:value="code"
          :rows="6"
          :placeholder="mode === 'scan' ? '每行一个条码。可从表格复制条码、实盘数量两列，数量可留空或填 0。' : '每行一个框码，每次最多 50 框。'"
          allow-clear
          @change="feedback = ''"
        />
      </a-form-item>
      <a-form-item v-if="!batch && mode === 'scan'" label="实盘数量（可留空后在明细填写）">
        <a-input v-model:value="quantity" inputmode="decimal" allow-clear :maxlength="37" placeholder="可填 0" />
      </a-form-item>
      <a-form-item v-if="!batch" label="条码">
        <a-input
          ref="scanner"
          v-model:value="code"
          placeholder="扫码后回车，可连续扫不同批次"
          allow-clear
          @paste="pasteCodes"
          @press-enter.prevent="request"
        />
      </a-form-item>
      <p v-if="mode === 'scanFrame'">整框带入全部批次，逐行填写实盘数量。已在明细中的批次会阻止重复扫码。</p>
      <p v-if="batch">本单还可带入 {{ capacity }} 行。清单有误时整批不带入。</p>
      <span role="status">{{ feedback }}</span>
    </a-form>
    <div v-else-if="open" class="collection">
      <a-form layout="vertical" class="filters" :disabled="loading" @submit="request">
        <a-form-item label="商品类别">
          <a-select v-model:value="filters.goods" :options="categories" allow-clear placeholder="全部有权类别" @change="clearResults" />
        </a-form-item>
        <a-form-item label="批号、物料或款号">
          <a-input v-model:value="filters.keyword" :maxlength="255" allow-clear placeholder="包含关键词" @change="clearResults" />
        </a-form-item>
        <a-form-item v-for="[key, title] in extraFilters" :key="key" :label="title">
          <a-input v-model:value="filters[key]" :maxlength="255" allow-clear placeholder="精确匹配" @change="clearResults" />
        </a-form-item>
        <a-space>
          <a-button html-type="submit" type="primary" :loading="loading" :disabled="disabled">查询</a-button>
          <a-button :disabled="loading" @click="resetFilters">重置</a-button>
        </a-space>
      </a-form>
      <a-alert v-if="feedback" type="error" :message="feedback" show-icon />
      <div v-if="results" class="hint" role="status">
        符合条件 {{ results.length }} 批，已排除本单已有 {{ results.length - available.length }} 批，剩余 {{ available.length }} 批。
        本单还可带入 {{ capacity }} 批。
      </div>
      <div v-else class="hint">条件留空可查当前仓库全部有权批次。勾选后带入，实盘数在盘点明细填写。</div>
      <span v-if="referenceFailed" class="hint" role="status">
        部分引用字段未加载 <a-button type="link" size="small" @click="retryReferences">重试</a-button>
      </span>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        ref="detailTable"
        :table-id="TABLE_ID_CONST.EMBEDDED.STOCK_COUNT_COLLECTION"
        :loading="loading"
        row-key="value"
        :columns="columns"
        :data-source="segment"
        :row-selection="{ selectedRowKeys: checked, preserveSelectedRowKeys: true, onChange: select }"
        :local-page="localPage"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'min(36dvh, 380px)' }"
        :empty-hint="!results ? '请先查询库存批次' : results.length && !available.length ? '所有批次已在本单明细中' : '可调整查询条件或核对仓库和权限'"
        size="small"
        bordered
        @local-rows="syncRows"
        @query-change="page = 1"
      >
        <template #action>
          <a-select
            v-if="groups.length > 1"
            :value="part"
            :options="[{ label: '全部批次', value: -1 }, ...groups]"
            aria-label="选择批次范围"
            style="width: 180px"
            @change="switchPart"
          />
          <a-button :disabled="disabled || loading || !matched.length || matched.length > capacity" @click="selectAll">
            {{ matched.length < segment.length ? '全选筛选结果' : part < 0 ? '全部勾选' : '全选本段' }}（{{ matched.length }}）
          </a-button>
          <a-button :disabled="!checked.length" @click="checked = []">清空勾选</a-button>
          <span v-if="matched.length > capacity" class="hint">超过本单容量，请逐行勾选或缩小范围。</span>
        </template>
        <template #bodyCell="{ record, column }">
          <template v-if="column.dataIndex === 'product'">
            <strong class="cell">{{ productName(record) }}</strong>
            <span class="cell hint">{{ variants(record) }}</span>
          </template>
          <span v-else class="cell">{{ column.headerValue(record) || '—' }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ checked.length }} 批</span>
        <a-pagination
          v-if="hasPages"
          :total="matched.length"
          :current="page"
          :page-size="size"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-less-items
          show-quick-jumper
          @change="switchPage"
        />
      </div>
    </div>
    <template #footer>
      <a-space wrap class="actions">
        <a-button :disabled="scanning && loading" @click="reset">{{ scanning ? '完成' : '取消' }}</a-button>
        <a-button v-if="scanning" :loading="loading" :disabled="disabled" type="primary" @click="request">
          {{ batch ? '核对并整批带入' : '扫码带入' }}
        </a-button>
        <a-button v-else type="primary" :disabled="disabled || !checked.length || loading || checked.length > capacity" @click="collect">
          带入所选（{{ checked.length }}）
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { countApi, type Selection } from '/@/api/business/stock/count-api';
  import { useBatchReferences } from './batch-references';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { can, canReadFrame, canView, captions, previewStockScans, type Line, type Option } from '/@/api/business/stock/stock-api';
  import { numberIssue, parseCountCodes, type LotChoice } from '/@/components/business/stock/components/detail-lines';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ warehouse?: Id; lines: Line[]; disabled: boolean }>();
  const emit = defineEmits<{ append: [rows: LotChoice[]] }>();
  const user = useUserStore();
  const modes = computed(() => {
    if (!canView('count', 'materialId')) return [];
    const options = [];
    if (can('count', 'scan')) options.push({ value: 'scan', label: '按匹或唯一码' });
    if (can('count', 'scanFrame') && can('count', 'accessory') && canReadFrame()) {
      options.push({ value: 'scanFrame', label: '按框' });
    }
    return options;
  });
  const categories = computed(() =>
    [
      { value: 'fabric', label: '面料' },
      { value: 'accessory', label: '辅料' },
      { value: 'finished', label: '成品' },
    ].filter((item) => can('count', item.value) && canView('count', item.value === 'finished' ? 'styleId' : 'materialId'))
  );
  const extraFilters = computed(() =>
    (
      [
        ['bin', '货位'],
        ['color', '颜色'],
        ['po', 'PO'],
      ] as const
    ).filter(([key]) => canView('count', key === 'bin' ? 'binId' : key))
  );
  const filters = ref<Omit<Selection, 'warehouseId'>>({});
  const open = ref(false),
    scanning = ref(false),
    batch = ref(false),
    loading = ref(false);
  const mode = ref(''),
    quantity = ref(''),
    code = ref(''),
    feedback = ref('');
  const scanner = ref<{ focus(): void }>();
  const results = ref<Option[]>();
  const part = ref(0);
  const available = computed(() => {
    const inUse = new Set(props.lines.map((row) => row.lotId));
    return (results.value ?? []).filter((row) => !inUse.has(row.value));
  });
  const capacity = computed(() => Math.max(0, 500 - props.lines.length));
  const groups = computed(() => {
    const size = capacity.value;
    return size
      ? Array.from({ length: Math.ceil(available.value.length / size) }, (_, index) => ({
          value: index,
          label: '第 ' + (index * size + 1) + ' 至 ' + Math.min((index + 1) * size, available.value.length) + ' 批',
        }))
      : [];
  });
  const segment = computed(() =>
    part.value < 0 ? available.value : available.value.slice(part.value * capacity.value, (part.value + 1) * capacity.value)
  );
  const checked = ref<string[]>([]);
  const { detailTable, page, size, matched, hasPages, localPage, switchPage, syncRows, reveal } =
    useDetailPage(segment, checked, (row) => row.value);
  function productName(row: Option) {
    const key = row.styleId ? 'styleId' : 'materialId';
    return canView('count', key, row) ? row[key.replace(/Id$/, 'Name')] || '—' : '—';
  }
  function variants(row: Option) {
    const sku = row.skuId && canView('count', 'skuId', row) ? String(row.skuName ?? '') : '';
    const parts = sku.split(' · ');
    const extra = ['color', 'size', 'spec'].filter((key) =>
      canView('count', key, row) && row[key] != null && row[key] !== '' && (key === 'spec' || !parts.includes(String(row[key])))
    );
    return [sku, ...extra.map((key) => captions[key] + ' ' + row[key])].filter(Boolean).join(' · ');
  }
  // 仅对当前分页和筛选范围批读，跨页已选项在核对清单中按实际可见行加载。
  const rowAnchors = useReferenceAnchors();
  const { columns: referenceColumns, failed: referenceFailed, retry: retryReferences } = useBatchReferences({
    shown: rowAnchors.visible,
    kind: 'count',
    active: () => open.value && !scanning.value && !loading.value && !props.disabled &&
      can('count', 'collect') && canView('count', 'lotId'),
    rows: () => matched.value.slice((page.value - 1) * size.value, page.value * size.value),
  });
  const columns = computed(() => [
    {
      title: captions.lotId, dataIndex: 'lotName', width: 168, configurable: false,
      ...detailHeader(false, (row: Option) => canView('count', 'lotId', row) ? row.lotName : ''),
    },
    {
      title: '商品与规格', dataIndex: 'product', width: 278,
      ...detailHeader(false, (row: Option) => [productName(row), variants(row)].filter(Boolean).join(' ')),
    },
    ...['binId', 'mpsLineId', 'po', 'unit', 'balance', 'available']
      .filter((key) => canView('count', key) && (key !== 'mpsLineId' || results.value?.some((row) => row.mpsLineName)))
      .map((key) => {
        const dataIndex = key.replace(/Id$/, 'Name');
        const numeric = key === 'balance' || key === 'available';
        return {
          title: captions[key], dataIndex, width: key === 'binId' ? 136 : key === 'mpsLineId' ? 150 : key === 'unit' ? 96 : 108,
          ...detailHeader(numeric, (row: Option) => canView('count', key, row) ? row[dataIndex] : undefined),
        };
      }),
    ...referenceColumns.value,
  ]);
  function switchPart(value: number) {
    part.value = value;
    checked.value = [];
    reveal(0);
  }
  function select(keys: string[]) {
    if (props.disabled || loading.value) return;
    const ids = new Set(keys);
    const next = matched.value.filter((row) => ids.has(row.value));
    if (next.length > capacity.value) return message.warning('本单还可带入 ' + capacity.value + ' 批，请缩小选择范围');
    checked.value = next.map((row) => row.value);
  }
  function selectAll() {
    select(matched.value.map((row) => row.value));
  }
  let resultSession: ReturnType<typeof captureSession> | undefined;
  let generation = 0;
  function clearCode() {
    code.value = quantity.value = feedback.value = '';
    void nextTick(() => scanner.value?.focus());
  }
  // 浏览器会把多行粘贴压成一条码。明确切到清单模式，不能把单行实盘量套给全部批次。
  function pasteCodes(event: ClipboardEvent) {
    const raw = event.clipboardData?.getData('text/plain');
    if (!raw || !/[\t\r\n]/.test(raw)) return;
    event.preventDefault();
    if (loading.value || props.disabled) return;
    if (code.value.trim() || quantity.value.trim()) return message.warning('请先处理当前条码和实盘量，再粘贴清单');
    batch.value = true;
    feedback.value = '';
    code.value = raw;
    void nextTick(() => scanner.value?.focus());
  }
  function clearResults() {
    resultSession = undefined;
    results.value = undefined;
    feedback.value = '';
    switchPart(0);
  }
  function resetFilters() {
    filters.value = {};
    clearResults();
  }
  function reset() {
    generation++;
    open.value = loading.value = false;
    resetFilters();
    clearCode();
  }
  function show(scan: boolean) {
    if (props.disabled || loading.value) return;
    if (!capacity.value) return message.warning('本单已满 500 行，请新建盘点单');
    scanning.value = scan;
    batch.value = false;
    mode.value = modes.value[0]?.value ?? '';
    open.value = true;
    clearCode();
  }
  watch(() => [props.warehouse, user.permissionVersion], reset);
  watch(
    () => props.lines.map((row) => row.lotId),
    () => {
      // 本单变化会重排范围，不能把分段中恰好还可见的部分作为原来的整组选择。
      if (!open.value || scanning.value || !results.value) return;
      clearResults();
      feedback.value = '盘点明细已变化，请重新查询并勾选批次';
    }
  );
  onBeforeUnmount(reset);
  function collect() {
    if (!open.value || scanning.value || props.disabled || loading.value || !checked.value.length) return;
    if (!resultSession || !isCurrentSession(resultSession) || !can('count', 'collect') || !canView('count', 'lotId')) return reset();
    // 确认时按当前单据重新排除已有批次。容量或批次变化时整次拒绝，不能悄悄少带几行。
    const ids = new Set(checked.value);
    const selected = segment.value.filter((row) => ids.has(row.value));
    if (selected.length !== checked.value.length || selected.length > capacity.value) {
      clearResults();
      return message.warning('盘点明细已变化，请重新查询并勾选批次');
    }
    emit('append', selected);
    reset();
  }
  async function request() {
    if (loading.value || props.disabled || !open.value || !props.warehouse) return;
    const frame = mode.value === 'scanFrame';
    const take = quantity.value.trim();
    const token = ++generation;
    const session = captureSession();
    const current = () => token === generation && isCurrentSession(session) && open.value && !props.disabled;
    loading.value = true;
    try {
      if (!scanning.value) {
        if (!can('count', 'collect') || !canView('count', 'lotId')) return;
        const query: Selection = { warehouseId: props.warehouse, goods: filters.value.goods, keyword: filters.value.keyword?.trim() || undefined };
        for (const [key] of extraFilters.value) query[key] = filters.value[key]?.trim() || undefined;
        clearResults();
        const rows = await countApi.collect(query);
        if (!current()) return;
        if (new Set(rows.map((row) => row.value)).size !== rows.length ||
            rows.some((row) => !row.value || row.eventMark == null || row.eventMark === '')) {
          feedback.value = '批次重复或缺少账面快照，请重新查询';
          return;
        }
        resultSession = session;
        results.value = rows;
        return;
      }
      if (!modes.value.some((item) => item.value === mode.value)) return;
      feedback.value = '';
      let rows: LotChoice[];
      if (batch.value) {
        const { issue, entries } = parseCountCodes(code.value, frame, capacity.value);
        if (issue) return message.warning(issue);
        const groups = await previewStockScans('count', props.warehouse, entries.map((entry) => entry.barcode), frame);
        if (!current()) return;
        if (groups.length !== entries.length || groups.some((group) => !group.length || (!frame && group.length !== 1))) {
          return message.warning('条码与批次未全部对应，请核对清单');
        }
        rows = groups.flatMap((group, index) => group.map((row) => ({ ...row, take: entries[index].quantity })));
      } else {
        if (!code.value.trim()) return message.warning('请扫描条码');
        if (code.value.trim().length > (frame ? 100 : 160)) return message.warning(frame ? '框码最多 100 字' : '条码最多 160 字');
        if (!frame && take) {
          const issue = numberIssue('count', 'quantity', take);
          if (issue) return message.warning('实盘数量' + issue);
        }
        const result = await countApi.scan(props.warehouse, code.value.trim(), frame);
        if (!current()) return;
        if (!result.length || (!frame && result.length !== 1)) return message.warning('未找到唯一有效条码，请核对仓库、条码及权限');
        rows = result.map((row) => ({ ...row, take: frame ? undefined : take || undefined }));
      }
      if (rows.length > capacity.value) return message.warning('超过每单 500 行，请分单盘点');
      const existing = new Set(props.lines.map((row) => row.lotId));
      if (rows.some((row) => existing.has(row.value)) || new Set(rows.map((row) => row.value)).size !== rows.length) {
        return message.warning('批次已在明细中，本次没有重复带入');
      }
      emit('append', rows);
      feedback.value = '已带入 ' + rows.length + ' 批，请在明细核对实盘数量';
      code.value = quantity.value = '';
    } catch {
      if (current()) feedback.value = '取批失败，请核对权限和来源';
    } finally {
      if (token === generation) {
        loading.value = false;
        void nextTick(() => scanner.value?.focus());
      }
    }
  }
</script>
<style scoped>
  .collection {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px 12px;
  }
  .filters :deep(.ant-form-item) {
    flex: 1 1 128px;
    min-width: 0;
    margin-bottom: 0;
  }
  .filters :deep(.ant-form-item:nth-child(2)) {
    flex: 1.75 1 222px;
  }
  .hint {
    color: var(--di-secondary);
  }
  .cell {
    display: block;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    justify-content: flex-start;
  }
</style>
