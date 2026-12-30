<template>
  <RecordPanel
    ref="panel"
    :open="true"
    :title="generating ? '按组合补齐规格' : '更新未审核价格'"
    :dialog-width="1120"
    :busy="busy"
    :draft="{ manual, rowExtensions: defaults.rowExtensions }"
    :dirty="savedWithoutReadback || !current ? false : undefined"
    :change-labels="{ manual: '外部条码', rowExtensions: '新增规格动态列' }"
    :save-changes="canSubmit ? submit : undefined"
    :save-label="generating ? '生成所选规格' : '更新所选价格'"
    @update:open="close"
  >
    <div class="scope-body">
      <a-alert v-if="savedWithoutReadback" type="warning" show-icon message="已保存，但未能核对最新规格。请关闭后刷新款号，避免重复提交。" />
      <a-alert v-else-if="needsReview" type="warning" show-icon message="保存结果需要核对，请保留需要的内容，关闭后刷新规格再操作。" />
      <a-alert v-else-if="!current" type="warning" show-icon message="款号或权限已变更，请关闭后重新打开。" />
      <a-alert v-else-if="failed" type="warning" show-icon message="未能核对本款可用品牌，暂不能提交。">
        <template #action><a-button size="small" @click="loadBrands">重新读取</a-button></template>
      </a-alert>
      <template v-if="current">
        <div class="scope-note">
          <strong v-if="generating">待生成 {{ eligible.length }} 个组合</strong>
          <strong v-else>{{ initial.size ? '来自主表勾选' : '本款' }} {{ rows.length }} 条，可更新 {{ eligible.length }} 条</strong>
          <a-tag v-if="completed.size" color="success">{{ generating ? '已生成' : '已更新' }} {{ completed.size }} 条</a-tag>
          <span v-if="generating">只生成勾选的原款组合，新增规格默认停用。外部条码留空时由系统分配。</span>
          <span v-else>仅更新原款未审价格。出货价优先取款码价，缺价保留原值，零价会生效。</span>
        </div>
        <CreateFields v-if="generating" ref="createFields" :row="defaults" :editable="!locked" batch />
        <div class="scope-filters">
          <a-input v-model:value="keyword" aria-label="查找规格" allow-clear :disabled="locked"
            :placeholder="(!generating || completed.size) && showBarcode ? '款色、款码或条码' : '款色或款码'" />
          <a-select v-if="item.splitBrandFlag" v-model:value="filterBrand" allow-clear show-search option-filter-prop="label"
            aria-label="按品牌筛选" placeholder="全部可用品牌" :options="brandOptions" :disabled="locked"
            :dropdown-style="brandOptions.some((option) => option.reference) ? optionWidth : undefined"
            :title="filterBrand ? skuSource.brandText(filterBrand) : undefined">
            <template #option="entry">
              <span class="brand-option" :title="[entry.label, entry.reference].filter(Boolean).join('\u3000')">
                {{ entry.label }}<small v-if="entry.reference">{{ entry.reference }}</small>
              </span>
            </template>
          </a-select>
          <a-button v-if="keyword || filterBrand || detailTable?.hasQuery" :disabled="locked" @click="clearFilters">清除筛选与排序</a-button>
          <a-button :disabled="locked || (!reviewing && !selected.size)" @click="toggleReview">
            {{ reviewing ? '返回全部' : '查看已选（' + selected.size + '）' }}
          </a-button>
        </div>
        <RecordTable
          @column-visibility="rowAnchors.changed"
          ref="detailTable"
          :columns="columns"
          :table-id="generating ? TABLE_ID_CONST.BUSINESS.PRODUCT_ITEM_SKU_GENERATION : TABLE_ID_CONST.BUSINESS.PRODUCT_ITEM_SKU_PRICE_REFRESH"
          :data-source="visible"
          :local-page="localPage"
          :row-selection="selection"
          :custom-row="rowEvents"
          :scroll="{ x: 'max-content', y: 'min(42vh, 420px)' }"
          :loading="loading"
          :pagination="false"
          row-key="id"
          size="small"
          bordered
          @query-change="queryChanged"
          @local-rows="syncRows"
        >
          <template #action>
            <a-button v-if="skuSource.failed.value" :disabled="locked" :loading="skuSource.loading.value" @click="skuSource.reload()">重新读取档案字段</a-button>
            <a-button v-if="!reviewing" type="link" size="small" :disabled="locked || !unselected.length" @click="addVisible">
              全选当前结果（{{ available.length }}）
            </a-button>
            <a-button type="link" size="small" :disabled="locked || !checked.length" @click="clearSelection">清空选择</a-button>
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'external'">
              <span v-if="record.condition" class="generated-barcode">已生成{{ record.barcode ? ' · ' + record.barcode : '' }}</span>
              <a-input v-else :value="manual[record.id]" :disabled="locked || !selected.has(record.id)"
                :aria-label="record.color + ' ' + record.size + ' ' + record.brand + ' 外部条码'"
                :status="duplicates.has(record.id) ? 'error' : undefined" :maxlength="64" allow-clear
                :placeholder="selected.has(record.id) ? '留空自动发号' : '勾选后可填写'"
                @update:value="editBarcode(record.id, $event)" />
            </template>
            <div v-else-if="record.prices[column.dataIndex]" class="price-cell">
              <template v-if="record.condition">
                <span>{{ record.prices[column.dataIndex].before }}</span>
                <small>{{ completed.has(record.id) ? '已保存' : '保留原值' }}</small>
              </template>
              <template v-else>
                <span v-if="!generating && record.prices[column.dataIndex].changed">
                  <span class="previous">{{ record.prices[column.dataIndex].before }} → </span><b>{{ record.prices[column.dataIndex].after }}</b>
                </span>
                <span v-else>{{ record.prices[column.dataIndex].after }}</span>
                <small>{{ record.prices[column.dataIndex].source }}</small>
              </template>
            </div>
            <template v-else-if="column.dataIndex === 'condition'">
              <span v-if="record.condition" class="previous">{{ record.condition }}</span>
              <span v-else>可更新</span>
            </template>
            <template v-else>{{ record[column.dataIndex] || '—' }}</template>
          </template>
          <template #emptyText><a-empty :description="emptyHint" /></template>
        </RecordTable>
        <div v-if="hasPages" class="query-table-page">
          <a-pagination :total="matched.length" :current="page" :page-size="size" :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal" show-size-changer show-less-items show-quick-jumper @change="switchPage" />
        </div>
        <a-alert v-if="warning" type="warning" show-icon :message="warning">
          <template #action>
            <a-button v-if="problemId" size="small" :disabled="locked" @click="locateBarcode">定位外码</a-button>
          </template>
        </a-alert>
      </template>
    </div>
    <template #footer="{ close: requestClose }">
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose()">{{ completed.size || savedWithoutReadback ? '关闭' : '取消' }}</a-button>
        <a-button type="primary" :loading="busy" :disabled="!canSubmit" @click="submit">
          {{ generating ? '确认生成' : '确认更新' }}（{{ chosen.length }}）
        </a-button>
        <span v-if="current && chosen.length" role="status">
          <template v-if="generating">自动发号 {{ chosen.length - manualCount }} 条，外部条码 {{ manualCount }} 条</template>
          <template v-else>将更新 {{ changedCount }} 项，其中覆盖已有价格 {{ replacedCount }} 项，缺价保留 {{ missingCount }} 项</template>
        </span>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { productBrandApi } from '/@/api/business/product/brand/brand-api';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { identity, type Item, type Sku } from '/@/api/business/product/item/item-model';
  import { amounts, labels } from '/@/api/business/product/sku-model';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import type { DetailRow } from '/@/components/business/design/row-columns';
  import CreateFields from '/@/components/business/product/sku/create-fields.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { toId } from '/@/types/id';
  import { missingCombinations, priceCandidates, type Amount, type ScopeRow } from './sku-scope-rows';
  import { useSkuReferences } from './variant-reference';

  const props = defineProps<{
    mode: 'generate' | 'price';
    item: Item;
    initial: readonly Sku[];
    allowed: boolean;
    blocked: boolean;
    refreshSaved: () => Promise<boolean>;
  }>();
  const emit = defineEmits<{ close: [reload: boolean] }>();
  const user = useUserStore();
  const session = captureSession();
  const generating = props.mode === 'generate';
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const original = shallowRef(props.item);
  const parent = shallowRef(identity(props.item));
  const initial = new Map(props.initial.map(({ id, version }) => [id, version]));
  const completed = shallowRef(new Map<string, Sku>());
  const permissionVersion = user.permissionVersion;
  const reloading = ref(false);
  const invalidated = ref(false);
  const sameTarget = () => generating === (props.mode === 'generate') && parent.value.id === props.item.id &&
    (parent.value.ownerSetId ?? null) === (props.item.ownerSetId ?? null);
  const current = computed(() => !invalidated.value && props.allowed && sameTarget() && user.permissionVersion === permissionVersion &&
    isCurrentSession(session) && props.item.skuScopeSupported === true && Array.isArray(props.item.skus) &&
    (reloading.value || (props.item === original.value && parent.value.version === props.item.version)));
  const savedWithoutReadback = ref(false);
  const needsReview = ref(false);
  const busy = ref(false);
  const loading = ref(!!original.value.splitBrandFlag);
  const failed = ref(false);
  const locked = computed(() => busy.value || props.blocked || loading.value || failed.value || needsReview.value || !current.value);
  const active = () => !disposed && current.value && isCurrentSession(session);
  let disposed = false;
  onBeforeUnmount(() => { disposed = true; });
  const defaults = ref<DetailRow>({});
  const createFields = shallowRef<InstanceType<typeof CreateFields>>();
  const brands = shallowRef(new Map<string, string>());
  const optionWidth = { minWidth: 'min(440px, calc(100vw - 24px))', maxWidth: 'calc(100vw - 24px)' };
  const brandOptions = computed(() => [...brands.value].map(([value, label]) => ({
    value, label, reference: skuSource.brandText(value),
  })));
  const showBarcode = computed(() => user.hasPermission('product:barcode:query') && user.canViewField('productBarcode', 'barcode'));
  const canInitialize = (key: Amount) => user.canEditField('productPriceCreate', key);
  const priceFields = computed(() => amounts.filter((key) => !generating ||
    (user.hasPermission('product:price:query') && user.canViewField('productItem', key) && user.canViewField('productSku', key) &&
      user.canViewField('productPrice', key) && canInitialize(key) && (key !== 'outPrice' || user.canViewField('productItemSize', key)))));
  // 完成的行留在原组合位置供核对。只以服务端实际返回的规格主键识别，永不重新加入待提交范围。
  const rows = computed(() => {
    if (!current.value || failed.value || loading.value) return [];
    const item = original.value;
    if (!generating) {
      return priceCandidates(item, brands.value, initial, canInitialize, showBarcode.value)
        .map(row => completed.value.has(row.id) ? { ...row, condition: '已更新' } : row);
    }
    if (!completed.value.size) return missingCombinations(item, brands.value, priceFields.value);
    const created = new Set([...completed.value.values()].map(sku => sku.id));
    const scope = { ...item, skus: item.skus?.filter(sku => !created.has(sku.id)) };
    return missingCombinations(scope, brands.value, priceFields.value).map(row => {
      const saved = completed.value.get(row.id);
      if (!saved) return row;
      const prices: ScopeRow['prices'] = {};
      for (const key of priceFields.value) {
        const value = displayDecimal(saved[key]);
        prices[key] = { before: value, after: value, changed: false, missing: saved[key] == null, source: '已保存' };
      }
      return { ...row, prices, condition: '已生成', barcode: showBarcode.value ? saved.barcode : undefined };
    });
  });
  const eligible = computed(() => rows.value.filter((row) => !row.condition));
  const checked = ref<string[]>([]);
  const selected = computed(() => new Set(checked.value));
  const chosen = computed(() => eligible.value.filter((row) => selected.value.has(row.id)));
  const manual = ref<Record<string, string>>({});
  const columns = computed(() => [
    { title: '款色', dataIndex: 'color', width: 146 },
    { title: '款码', dataIndex: 'size', width: 120 },
    ...skuSource.columns.value,
    ...(original.value.splitBrandFlag ? [{ title: '品牌', dataIndex: 'brand', width: 148 }] : []),
    ...(generating ? [{ title: '条码（选填外码）', dataIndex: 'external', width: 210, headerQuery: false, configurable: false }]
      : [...(showBarcode.value ? [{ title: '条码', dataIndex: 'barcode', width: 152 }] : []),
        { title: '更新状态', dataIndex: 'condition', width: 130, headerValue: (row: ScopeRow) => row.condition || '可更新' }]),
    ...priceFields.value.map((key) => ({
      title: labels[key], dataIndex: key, width: generating ? 120 : 174, align: 'right',
      headerValue: (row: ScopeRow) => row.prices[key]?.[row.condition ? 'before' : 'after'] ?? '', headerCompare: compareNumber,
    })),
  ]);
  const keyword = ref('');
  const filterBrand = ref<string>();
  const reviewing = ref(false);
  const visible = computed(() => {
    const term = keyword.value.trim().toLowerCase();
    return (reviewing.value ? rows.value.filter(row => selected.value.has(row.id)) : rows.value).filter((row) =>
      (!filterBrand.value || row.combination.itemBrandId === filterBrand.value) &&
      (!term || [row.color, row.size, row.barcode].some((value) => value?.toLowerCase().includes(term))));
  });
  const rowAnchors = useReferenceAnchors();
  const skuSource = useSkuReferences<ScopeRow>({
    item: () => original.value, rows: () => visible.value, axis: (row) => row.combination, enabled: () => current.value, brands: () => brands.value,
    sku: (row) => row.target?.id,
    visible: key => rowAnchors.visible(key === 'itemColorId' ? 'color' : key === 'itemSizeId' ? 'size' : 'brand'),
    barcode: () => !generating && showBarcode.value && rowAnchors.visible('barcode'),
    price: () => !generating && rowAnchors.visible(...priceFields.value),
  });
  const { detailTable, localPage, page, size, matched, hasPages, syncRows, queryChanged, switchPage, reveal } = useDetailPage(visible);
  const available = computed(() => matched.value.filter((row) => !row.condition));
  const unselected = computed(() => available.value.filter((row) => !selected.value.has(row.id)));
  const emptyHint = computed(() => {
    if (loading.value) return '正在核对可用品牌';
    if (failed.value) return '暂时无法读取品牌';
    if (reviewing.value && !selected.value.size) return '没有已选行';
    if (rows.value.length) return '没有符合筛选条件的规格';
    if (original.value.splitBrandFlag && !brands.value.size) return '没有可用品牌，请先维护本款品牌';
    if (!generating) return '本次没有可核对的规格';
    if (!original.value.colors?.some((row) => row.disabledFlag === false) || !original.value.sizes?.some((row) => row.disabledFlag === false))
      return '请先保存启用的款色和款码';
    return '有效组合已有原款规格，无需补发';
  });
  watch([keyword, filterBrand], () => { page.value = 1; }, { flush: 'sync' });
  function clearFilters() {
    keyword.value = '';
    filterBrand.value = undefined;
    reveal(0);
  }
  function toggleReview() {
    reviewing.value = !reviewing.value;
    clearFilters();
  }
  function addVisible() {
    if (locked.value || !active()) return;
    checked.value = [...checked.value, ...unselected.value.map((row) => row.id)];
  }
  function clearSelection() {
    checked.value = [];
    reviewing.value = false;
  }
  const selection = computed(() => ({
    fixed: true,
    columnWidth: 44,
    selectedRowKeys: checked.value,
    preserveSelectedRowKeys: true,
    getCheckboxProps: (row: ScopeRow) => ({ disabled: locked.value || !!row.condition, title: row.condition || undefined }),
    onChange(ids: string[]) {
      if (locked.value || !active()) return;
      const wanted = new Set(ids);
      const allowed = new Set(available.value.map((row) => row.id));
      checked.value = rows.value.filter((row) => allowed.has(row.id) ? wanted.has(row.id) : selected.value.has(row.id)).map((row) => row.id);
    },
  }));
  function rowEvents(row: ScopeRow) {
    return {
      class: row.condition ? 'scope-disabled' : 'scope-selectable',
      onClick(event: MouseEvent) {
        if (locked.value || row.condition || !active() || event.detail > 1 ||
          (event.target as HTMLElement).closest('input,button,label,.ant-table-selection-column,.ant-input-affix-wrapper')) return;
        checked.value = selected.value.has(row.id) ? checked.value.filter((id) => id !== row.id) : [...checked.value, row.id];
      },
    };
  }

  async function readBrands(item: Item) {
    const allowed = new Map<string, string>();
    if (!item.splitBrandFlag) return allowed;
    const { data } = await productBrandApi.queryOptions();
    const enabled = new Map(data.map((option) => [toId(option.value), option.label]));
    for (const brand of item.brands ?? []) {
      const label = brand.brandId && enabled.get(brand.brandId);
      if (brand.id && label) allowed.set(brand.id, label);
    }
    return allowed;
  }
  async function loadBrands() {
    if (!active()) return;
    failed.value = false;
    if (original.value.splitBrandFlag) {
      loading.value = true;
      try {
        const allowed = await readBrands(original.value);
        if (!active()) return;
        brands.value = allowed;
      } catch (error) {
        if (active() && !isStaleSessionError(error)) {
          failed.value = true;
          errorReporter.captureError(error);
        }
      } finally {
        if (!disposed) loading.value = false;
      }
    }
    if (active() && !generating && initial.size) checked.value = eligible.value.map((row) => row.id);
  }
  onMounted(loadBrands);

  function editBarcode(id: string, value?: string) {
    if (locked.value || !generating || !selected.value.has(id)) return;
    if (value) manual.value[id] = value;
    else delete manual.value[id];
  }
  const manualCount = computed(() => chosen.value.filter((row) => manual.value[row.id]?.trim()).length);
  const selectedPrices = computed(() => chosen.value.flatMap((row) => Object.values(row.prices)));
  const changed = computed(() => selectedPrices.value.filter((value) => value.changed));
  const changedCount = computed(() => changed.value.length);
  const replacedCount = computed(() => changed.value.filter((value) => value.before !== '—').length);
  const missingCount = computed(() => selectedPrices.value.filter((value) => value.missing).length);
  const duplicates = computed(() => {
    const invalid = new Set<string>();
    if (!generating || !manualCount.value) return invalid;
    const existing = new Set(original.value.skus?.map((sku) => sku.barcode?.toLowerCase()));
    const seen = new Map<string, string>();
    for (const row of chosen.value) {
      const value = manual.value[row.id]?.trim().toLowerCase();
      if (!value) continue;
      const duplicate = seen.get(value);
      if (duplicate) invalid.add(duplicate);
      if (duplicate || existing.has(value)) invalid.add(row.id);
      seen.set(value, row.id);
    }
    return invalid;
  });
  const problemId = computed(() => [...duplicates.value][0] ??
    Object.keys(manual.value).find((id) => !selected.value.has(id) && manual.value[id].trim()));
  function locateBarcode() {
    const index = rows.value.findIndex((row) => row.id === problemId.value);
    if (index < 0) return;
    reviewing.value = false;
    keyword.value = '';
    filterBrand.value = undefined;
    reveal(index);
  }
  const warning = computed(() => {
    if (chosen.value.length !== checked.value.filter(id => !completed.value.has(id)).length) return '可操作范围已变化，请清空后重新勾选。';
    const outside = chosen.value.length - available.value.filter((row) => selected.value.has(row.id)).length;
    if (outside > 0) return '有 ' + outside + ' 条勾选不在当前筛选内，请查看已选或清除筛选后再确认。';
    if (duplicates.value.size) return '所选外部条码存在重复或已被本款占用，请检查标红的输入框。';
    if (problemId.value) return '有手填外码的组合未勾选，请重新勾选。若无需生成该行，先清空外码再取消勾选。';
    return '';
  });
  const canSubmit = computed(() => !locked.value && !!chosen.value.length && !warning.value);
  watch(current, (valid) => {
    if (valid) return;
    invalidated.value = true;
    manual.value = {};
    defaults.value = {};
    brands.value.clear();
    completed.value.clear();
    clearSelection();
  }, { flush: 'sync' });
  function close() {
    if (!busy.value) emit('close', needsReview.value);
  }
  function savedButUnverified() {
    if (disposed || !sameTarget() || !isCurrentSession(session)) return;
    // 回读期间撤权时，仅保留写入已经成功的提示，不重新请求已无权读取的数据。
    savedWithoutReadback.value = true;
    needsReview.value = current.value;
  }
  const combinationKey = (row: ScopeRow['combination']) => JSON.stringify([row.itemColorId, row.itemSizeId, row.itemBrandId ?? null]);
  async function refill(submitted: ScopeRow[]) {
    // 父档与子行在同一事务更新。送出期间沿用原表格，直至身份、版本及可用品牌均已核对。
    reloading.value = true;
    const refreshed = await props.refreshSaved();
    await nextTick();
    const item = props.item;
    if (!refreshed || !active() || props.blocked || !item.skus || !Number.isInteger(item.version) || item.version <= parent.value.version) return false;
    const target = identity(item);
    const skus = item.skus.filter(sku => !sku.subItemCode && sku.id && Number.isInteger(sku.version));
    const byId = new Map(skus.map(sku => [sku.id, sku]));
    const byCombination = new Map(skus.map(sku => [combinationKey(sku), sku]));
    if (byId.size !== skus.length || (generating && byCombination.size !== skus.length)) return false;
    const confirmed = new Map<string, Sku>();
    for (const [key, before] of completed.value) {
      const latest = byId.get(before.id);
      if (latest && combinationKey(latest) === combinationKey(before)) confirmed.set(key, latest);
    }
    for (const row of submitted) {
      const latest = row.target ? byId.get(row.target.id) : byCombination.get(combinationKey(row.combination));
      if (!latest || combinationKey(latest) !== combinationKey(row.combination) || (row.target && latest.version <= row.target.version)) return false;
      confirmed.set(row.id, latest);
    }
    const allowed = await readBrands(item);
    if (!active() || props.blocked || item !== props.item || target.version !== props.item.version) return false;
    original.value = item;
    parent.value = target;
    for (const sku of confirmed.values()) if (initial.has(sku.id)) initial.set(sku.id, sku.version);
    brands.value = allowed;
    completed.value = confirmed;
    checked.value = rows.value.filter(row => selected.value.has(row.id) && confirmed.has(row.id)).map(row => row.id);
    manual.value = {};
    defaults.value = {};
    await nextTick();
    if (!active() || props.item !== item || props.item.version !== target.version) return false;
    panel.value?.resetChanges?.();
    return true;
  }
  async function submit() {
    if (!active() || !canSubmit.value) return false;
    busy.value = true;
    try {
      const extra: Pick<Sku, 'rowExtensions'> | undefined = generating ? createFields.value?.validate() : {};
      if (!extra || !active() || props.blocked) return false;
      const selectedRows = chosen.value;
      const restore = panel.value?.captureScroll?.();
      let count: number;
      if (generating) {
        const skuCombinations = selectedRows.map((row) => row.combination);
        const barcodes = selectedRows.flatMap((row) => {
          const barcode = manual.value[row.id]?.trim();
          return barcode ? [{ ...row.combination, barcode }] : [];
        });
        const brandIds = original.value.splitBrandFlag ? [...new Set(skuCombinations.map((row) => row.itemBrandId!))] : undefined;
        const result = await itemApi.generate({ ...parent.value, skuCombinations }, barcodes.length ? barcodes : undefined, extra.rowExtensions, brandIds);
        count = result.data;
      } else {
        const priceTargets = selectedRows.map((row) => row.target!);
        const result = await itemApi.prices({ ...parent.value, priceTargets });
        count = result.data;
      }
      if (!active()) {
        savedButUnverified();
        return false;
      }
      message.success(Number.isInteger(count) ? generating ? '已新增 ' + count + ' 个规格' : '已更新 ' + count + ' 个规格的价格' : '规格已保存');
      const confirmed = await refill(selectedRows);
      if (!confirmed || !active()) {
        savedButUnverified();
        return false;
      }
      reloading.value = false;
      await restore?.();
      return active();
    } catch (error) {
      if (isStaleSessionError(error)) return false;
      if (reloading.value) savedButUnverified();
      else if (active()) {
        errorReporter.captureError(error);
        const { code } = readSaveFailure(error);
        needsReview.value = !code || code === 30038 || code === 30004;
      }
      return false;
    } finally {
      reloading.value = false;
      busy.value = false;
    }
  }
</script>

<style scoped>
  .scope-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .brand-option { display: flex; gap: 12px; align-items: baseline; }
  .brand-option small { overflow: hidden; text-overflow: ellipsis; color: var(--ant-color-text-secondary); }
  .scope-note, .scope-filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .scope-filters > .ant-input-affix-wrapper { flex: 1 1 190px; max-width: 320px; }
  .scope-filters .ant-select { flex: 0 1 210px; min-width: 145px; }
  .generated-barcode { overflow-wrap: anywhere; }
  .scope-note > span, .previous, .price-cell small { color: var(--di-secondary); }
  .price-cell { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .price-cell b { color: var(--ant-primary-color, var(--di-primary)); }
  .price-cell small { display: block; font-size: 12px; }
  .scope-body :deep(.scope-selectable) { cursor: pointer; }
  .scope-body :deep(.scope-disabled) { color: var(--di-secondary); }
</style>
