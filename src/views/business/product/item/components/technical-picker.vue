<template>
  <a-button v-if="allowed" :data-design-button="title" :disabled="remaining <= 0" data-design-trigger="saved" @click="show">{{ title }}</a-button>
  <a-modal
    v-if="visible"
    :open="visible"
    :mask-closable="false"
    :width="860"
    :title="title"
    :ok-text="'追加所选（' + picked.size + '）'"
    :ok-button-props="{ disabled: loading || !!failed || !picked.size || !allowed || picked.size > remaining }"
    @ok="apply"
    @cancel="close"
  >
    <div class="picker">
      <div v-if="!reviewing" class="picker-search">
        <a-select
          v-if="measurement"
          v-model:value="category"
          show-search
          option-filter-prop="label"
          :options="categoryOptions"
          :dropdown-style="categorySource.columns.value.length ? optionWidth : undefined"
          :disabled="!categories.length"
          :placeholder="categories.length ? '选择尺寸部位分类' : '当前尺码组没有可用的尺寸分类'"
          @change="search"
        >
          <template #option="entry">
            <span class="category-option" :title="[entry.label, entry.reference].filter(Boolean).join('\u3000')">
              {{ entry.label }}<small v-if="entry.reference">{{ entry.reference }}</small>
            </span>
          </template>
        </a-select>
        <a-input-search v-else v-model:value="keyword" allow-clear placeholder="按工艺名称查询" enter-button="查询" @search="search" />
        <a-button @click="reset">重置</a-button>
      </div>
      <ReferenceValues v-if="measurement && !reviewing && category" source="productSizePartCategory" label="尺寸分类"
        :id="category" :enabled="visible && allowed && categories.some((entry) => entry.value === category)" inline />
      <span class="note" v-if="reviewing">已选清单按勾选顺序追加，取消勾选可移出清单。</span>
      <span class="note" v-else-if="measurement">仅可带入已关联款码的厘米尺寸。重复、停用和超出精度的尺寸自动跳过。</span>
      <span class="note" v-else>工艺名称带入部位，描述带入制作要求。重复、空白或超长内容自动跳过。</span>
      <a-alert v-if="failed && !reviewing" type="error" :message="failed">
        <template #action><a-button @click="retry">重试</a-button></template>
      </a-alert>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        ref="detailTable"
        :key="reviewing ? 'review' : 'source'"
        :table-id="measurement ? TABLE_ID_CONST.ITEM_TECH.measurementPicker : TABLE_ID_CONST.ITEM_TECH.craftPicker"
        :columns="columns"
        :data-source="displayed"
        :row-key="keyOf"
        :row-selection="selection"
        :query="remote ? query : undefined"
        :local-page="remote ? undefined : localPage"
        :loading="loading"
        :pagination="false"
        :scroll="{ y: 'clamp(158px, 38dvh, 425px)' }"
        size="small"
        bordered
        @rows-change="pageRows = $event"
        @query-change="headersChanged"
        @local-rows="syncRows"
      >
        <template #action>
          <a-button v-if="sizeSource.failed.value || source.failed.value || categorySource.failed.value"
            :loading="sizeSource.loading.value || source.loading.value || categorySource.loading.value"
            @click="retryFields">重新读取档案字段</a-button>
          <a-button :disabled="loading || (!reviewing && !picked.size)" @click="toggleReview">
            {{ reviewing ? '返回候选' : '查看已选（' + picked.size + '）' }}
          </a-button>
          <a-button v-if="cleared" :disabled="loading || cleared.size > remaining" @click="undoClear">撤销清空（{{ cleared.size }}）</a-button>
          <a-button v-else :disabled="loading || !picked.size" @click="clearPicked">清空已选（{{ picked.size }}）</a-button>
          <a-button v-if="reviewing && detailTable?.hasQuery" @click="reveal(0)">清除筛选与排序</a-button>
          <span class="note" role="status">已选 {{ picked.size }} 行，可追加 {{ remaining }} 行</span>
        </template>
        <template #bodyCell="{ column, record }">
          <div class="option-text">{{ cell(record, column.dataIndex) || '—' }}</div>
          <span v-if="column.dataIndex === 'position' && conflict(record)" class="note">相同部位和款码已选其他分类，请在已选清单核对。</span>
        </template>
        <template #emptyText>
          <span v-if="!failed || reviewing">{{ emptyHint }}</span>
        </template>
      </RecordTable>
      <div v-if="remote || hasPages" class="query-table-page">
        <a-pagination
          :total="remote ? total : matched.length"
          :current="remote ? query.pageNum : page"
          :page-size="remote ? query.pageSize : size"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="remote ? libraryTotal : showTableTotal"
          show-size-changer
          show-less-items
          show-quick-jumper
          @change="changePage"
        />
      </div>
    </div>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, toRaw, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import type { Draft } from '/@/api/business/product/item/item-model';
  import { productSizePartApi, productSizePartCategoryApi } from '/@/api/business/product/size-part/size-part-api';
  import type { ProductSizePartCategoryVO } from '/@/api/business/product/size-part/size-part-model';
  import { productCraftApi } from '/@/api/business/product/craft/craft-api';
  import type { ProductCraftQueryDTO } from '/@/api/business/product/craft/craft-model';
  import { missingCrafts, missingSizes, type Suggestion, type SuggestionOrigins } from './technical-snapshot';
  import { referenceText, useItemSizes } from './variant-reference';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';

  const props = defineProps<{ draft: Draft; measurement?: boolean }>();
  const emit = defineEmits<{ append: [items: Suggestion[]] }>();
  const title = computed(() => (props.measurement ? '带入尺寸矩阵' : '带入工艺说明'));
  const group = computed(() => (props.measurement ? 'measurements' : 'crafts'));
  const remaining = computed(() => Math.max(0, 500 - props.draft[group.value].length));
  const user = useUserStore();
  const can = (mod: string, key: string) => user.canViewField(mod, key);
  const allowed = computed(
    () =>
      user.permissionsReady &&
      can('productItem', group.value) &&
      user.canEditField('productItem', group.value) &&
      (props.measurement
        ? ['sizePart', 'sizePartCategory', 'sizeGroup'].every((kind) => user.hasPermission('product:' + kind + ':query')) &&
          ['sizeGroupId', 'sizes'].every((key) => can('productItem', key)) &&
          ['name', 'sizeGroupId'].every((key) => can('productSizePartCategory', key)) &&
          ['name', 'unit', 'status', 'sizeValues'].every((key) => can('productSizePart', key))
        : user.hasPermission('product:craft:query') && can('productCraft', 'name') && can('productCraft', 'description'))
  );
  const visible = ref(false);
  const loading = ref(false);
  const failed = ref('');
  const keyword = ref('');
  const category = ref<string>();
  const categories = ref<{ value: string; label: string }[]>([]);
  const rows = shallowRef<Suggestion[]>([]);
  const pageRows = shallowRef<Suggestion[]>([]);
  const reviewing = ref(false);
  const remote = computed(() => !props.measurement && !reviewing.value);
  const query = reactive<ProductCraftQueryDTO>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const libraryTotal = (value: number) => '工艺库共 ' + value + ' 条';
  const picked = reactive(new Map<string, Suggestion>());
  const cleared = shallowRef<Map<string, Suggestion>>();
  function clearPicked() {
    cleared.value = new Map(picked);
    picked.clear();
  }
  function undoClear() {
    if (!cleared.value || !visible.value || !allowed.value || !isCurrentSession(session) || cleared.value.size > remaining.value) return;
    cleared.value.forEach((row, key) => picked.set(key, row));
    cleared.value = undefined;
  }
  const displayed = computed(() => (reviewing.value ? [...picked.values()] : rows.value));
  const optionWidth = { minWidth: 'min(440px, calc(100vw - 24px))', maxWidth: 'calc(100vw - 24px)' };
  const categorySource = useReferenceFields({
    source: 'productSizePartCategory', label: '尺寸分类', slot: 'sizePartCategory',
    rows: () => categories.value, id: (row) => row.value,
    enabled: () => visible.value && !!props.measurement && !reviewing.value && allowed.value && !!categories.value.length,
  });
  const categoryOptions = computed(() => categories.value.map((row) => ({ ...row, reference: referenceText(categorySource.columns.value, row) })));
  const origins: SuggestionOrigins = new WeakMap();
  const rowAnchors = useReferenceAnchors();
  const sizeSource = useItemSizes<Suggestion>({
    rows: () => displayed.value, id: (row) => origins.get(toRaw(row))?.sizeId,
    enabled: () => visible.value && allowed.value && !!props.measurement && rowAnchors.visible('sizeCode'),
  });
  const source = useReferenceFields<Suggestion>({
    source: props.measurement ? 'productSizePart' : 'productCraft', slot: props.measurement ? 'sizePart' : 'craft',
    label: props.measurement ? '尺寸部位' : '工艺', rows: () => displayed.value, id: (row) => origins.get(toRaw(row))?.recordId,
    enabled: () => visible.value && allowed.value && rowAnchors.visible(props.measurement ? 'position' : 'name'),
  });
  function retryFields() {
    if (categorySource.failed.value) void categorySource.reload();
    if (sizeSource.failed.value) void sizeSource.reload();
    if (source.failed.value) void source.reload();
  }
  const { detailTable, page, size, localPage, matched, hasPages, queryChanged, syncRows, reveal, switchPage } = useDetailPage(displayed);
  const method = computed(() => !!props.measurement && can('productSizePart', 'measureMethod'));
  const emptyHint = computed(() => {
    if (displayed.value.length) return '没有符合筛选条件的行';
    if (reviewing.value) return '已选清单为空';
    return props.measurement ? '暂无可追加尺寸，请检查分类、尺码组和款码关联' : '本页没有可追加的工艺说明';
  });

  function cell(row: Suggestion, key: string) {
    if (key === 'name') return row.position;
    if (key === 'description') return row.instruction;
    if (key === 'length') return displayDecimal(row.length);
    return Reflect.get(row, key);
  }
  const columns = computed(() => {
    function field(dataIndex: string, title: string, width: number, configurable = true) {
      return { dataIndex, title, width, configurable, ...detailHeader(dataIndex === 'length', (row: Suggestion) => cell(row, dataIndex)) };
    }
    if (!props.measurement) return [
      field('name', '工艺名称', 195, false), field('description', '制作要求与注意事项', 420), ...source.columns.value,
    ];
    return [
      field('position', '测量部位', 194, false),
      field('sizeCode', '款码', 144),
      field('length', '尺寸（厘米）', 144),
      ...sizeSource.columns.value,
      ...source.columns.value,
      ...(method.value ? [field('remark', '量法说明', 242)] : []),
    ];
  });
  // 同一部位、款码在多个分类里可能重复。键不依赖表中位置，也不把工艺原文放到 DOM。
  const keys = new Map<string, string>();
  const signature = (row: Partial<Suggestion>) => JSON.stringify([row.position?.trim(), props.measurement ? row.sizeCode : row.instruction?.trim()]);
  function keyOf(row: Suggestion) {
    const key = signature(row);
    if (!keys.has(key)) keys.set(key, 'option-' + keys.size);
    return keys.get(key)!;
  }
  const conflict = (row: Suggestion) => {
    const existing = picked.get(keyOf(row));
    return props.measurement && !reviewing.value && !!existing && (existing.length !== row.length || existing.remark !== row.remark);
  };
  const selection = computed(() => ({
    fixed: true,
    columnWidth: 44,
    selectedRowKeys: pageRows.value.filter((row) => picked.has(keyOf(row)) && !conflict(row)).map(keyOf),
    getCheckboxProps: (row: Suggestion) => ({
      disabled: loading.value || conflict(row) || (!picked.has(keyOf(row)) && picked.size >= remaining.value),
      title: conflict(row) ? '已选择另一分类的相同部位和款码，请先在已选清单移除' : undefined,
      'aria-label': '选择' + row.position + (row.sizeCode ? ' ' + row.sizeCode : ''),
    }),
    onChange(next: string[]) {
      if (!visible.value || !allowed.value || loading.value || !isCurrentSession(session)) return;
      const wanted = new Set(next);
      const current = pageRows.value.filter((row) => !conflict(row));
      const additions = current.filter((row) => wanted.has(keyOf(row)) && !picked.has(keyOf(row)));
      const removals = current.filter((row) => !wanted.has(keyOf(row)) && picked.has(keyOf(row)));
      if (additions.length && picked.size - removals.length + additions.length > remaining.value) {
        return message.warning('最多还可追加 ' + remaining.value + ' 行，请减少选择');
      }
      if (additions.length) cleared.value = undefined;
      for (const row of removals) picked.delete(keyOf(row));
      for (const row of additions) picked.set(keyOf(row), row);
    },
  }));

  let seq = 0;
  let session = captureSession();
  const current = (token: number) => visible.value && token === seq && allowed.value && isCurrentSession(session);
  function close() {
    ++seq;
    visible.value = false;
    loading.value = false;
    failed.value = '';
    rows.value = [];
    pageRows.value = [];
    picked.clear();
    cleared.value = undefined;
    categories.value = [];
    keys.clear();
    reviewing.value = false;
  }
  watch([() => props.draft, group, allowed, method, () => user.permissionVersion, () => isCurrentSession(session)], close);
  watch(
    () =>
      props.measurement &&
      allowed.value &&
      JSON.stringify([props.draft.sizeGroupId, props.draft.sizes.map(({ code, sizeId, disabledFlag }) => [code, sizeId, disabledFlag])]),
    close
  );
  onBeforeUnmount(close);
  function toggleReview() {
    if (loading.value) return;
    pageRows.value = [];
    reviewing.value = !reviewing.value;
    reveal(0);
  }
  function headersChanged() {
    if (!remote.value) return queryChanged();
    void load(1, query.pageSize);
  }
  function changePage(at: number, limit: number) {
    if (!remote.value) return switchPage(at, limit);
    void load(limit === query.pageSize ? at : 1, limit);
  }
  function reset() {
    keyword.value = '';
    query.headerFilters = [];
    query.headerSort = undefined;
    reveal(0);
    search();
  }
  function search() {
    query.name = keyword.value.trim() || undefined;
    reveal(0);
    void load(1, query.pageSize);
  }
  function flatten(list: ProductSizePartCategoryVO[], path = '') {
    for (const item of list) {
      const label = path + (item.name || '');
      if (item.name && item.sizeGroupId === props.draft.sizeGroupId) categories.value.push({ value: item.id, label });
      flatten(item.children ?? [], label + ' / ');
    }
  }
  function retry() {
    void load(query.pageNum, query.pageSize);
  }
  async function show() {
    if (!allowed.value || !remaining.value) return;
    if (props.measurement && (!props.draft.sizeGroupId || !props.draft.sizes.some((s) => s.sizeId && !s.disabledFlag)))
      return message.info('请先选择尺码组并带入组内尺码');
    close();
    session = captureSession();
    visible.value = true;
    total.value = 0;
    if (!PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) query.pageSize = PAGE_SIZE;
    category.value = undefined;
    reset();
  }
  async function load(at: number, limit: number) {
    if (!visible.value || !allowed.value || reviewing.value || !isCurrentSession(session)) return;
    const token = ++seq;
    pageRows.value = [];
    rows.value = [];
    failed.value = '';
    loading.value = true;
    query.pageNum = at;
    query.pageSize = limit;
    try {
      if (props.measurement) {
        if (!categories.value.length) {
          const { data } = await productSizePartCategoryApi.queryTree();
          if (!current(token)) return;
          flatten(data);
          category.value = categories.value[0]?.value;
        }
        if (!category.value) return;
        const { data } = await productSizePartApi.queryMatrix({ categoryId: category.value, status: 1 });
        if (!current(token)) return;
        if (data.category.id !== category.value || data.category.sizeGroupId !== props.draft.sizeGroupId) {
          failed.value = '尺寸分类或尺码组已变化，请重新选择';
          return;
        }
        rows.value = missingSizes(props.draft, data, method.value, origins);
      } else {
        const { data } = await productCraftApi.queryPage({ ...query });
        if (!current(token)) return;
        rows.value = missingCrafts(props.draft, data.list ?? [], origins);
        total.value = Number(data.total);
      }
    } catch (error) {
      if (!current(token)) return;
      failed.value = '候选资料加载失败，请重试';
      errorReporter.captureError(error);
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  function apply() {
    if (!visible.value || !allowed.value || !isCurrentSession(session) || !picked.size || loading.value || failed.value) return;
    if (picked.size > remaining.value) return message.warning('每组最多 500 行，请减少选择');
    const used = new Set(props.draft[group.value].map(signature));
    const items = [...picked.values()];
    if (items.some((row) => used.has(signature(row)))) return message.warning('原明细已变化，请重新选择');
    emit(
      'append',
      items.map((row) => ({ ...row }))
    );
    close();
  }
</script>
<style scoped>
  .category-option { display: flex; align-items: baseline; gap: 12px; }
  .category-option small { overflow: hidden; text-overflow: ellipsis; color: var(--ant-color-text-secondary); }
  .picker {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }
  .picker-search {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .picker-search > :first-child {
    flex: 1 1 180px;
    min-width: 0;
    max-width: 100%;
  }
  .picker :deep(.table-btn-block) {
    margin: 0;
  }
  .option-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    max-height: 6.3em;
    overflow-y: auto;
  }
  .note {
    color: var(--di-secondary);
  }
</style>
