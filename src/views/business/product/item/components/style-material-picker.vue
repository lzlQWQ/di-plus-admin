<template>
  <a-modal
    :open="open"
    :title="accessory ? '选择辅料' : '选择面料'"
    :width="920"
    :mask-closable="false"
    :body-style="{ display: 'flex', flexDirection: 'column' }"
    @cancel="cancel"
  >
    <div class="material-picker" @input.stop @change.stop>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-input-search
            v-model:value="keyword"
            class="picker-search"
            :placeholder="view('code') ? '编码或名称' : '物料名称'"
            :aria-label="view('code') ? '按编码或名称搜索' : '按名称搜索'"
            allow-clear
            enter-button="查询"
            :disabled="adding"
            :loading="loading"
            @search="search(1, query.pageSize, keyword.trim())"
          />
          <a-button :disabled="adding" @click="reset">重置</a-button>
          <a-button v-if="reference.failed.value" :loading="reference.loading.value" @click="reference.reload()">重新读取档案字段</a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_MATERIAL_PICKER"
            :show-fullscreen="false"
            :refresh="() => search(query.pageNum)"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <div aria-live="polite">
        <a-alert v-if="warning" class="picker-warning" type="warning" show-icon :message="warning" />
      </div>
      <!-- 表格和分页共用独立的剩余空间，弹窗入场缩放时无需量取查询栏的偏移。 -->
      <div ref="results" class="record-panel-body picker-results">
        <a-alert v-if="failed" type="error" show-icon message="物料查询失败，请重试">
          <template #action><a-button size="small" @click="retry">重试</a-button></template>
        </a-alert>
        <div v-else-if="!dataColumns.length" role="status">所有列已隐藏，请在列设置中重新勾选</div>
        <RecordTable
          v-else
          :columns="tableColumns"
          :data-source="rows"
          :query="query"
          :pagination="false"
          :loading="busy"
          :row-selection="selection"
          :custom-row="list.table.customRow"
          :scroll="{ y: '40dvh' }"
          row-key="id"
          size="small"
          bordered
          empty-hint="可调整关键词或重置筛选"
          @query-change="search(1)"
        >
          <template #bodyCell="{ column, text, record }">
            <a-button v-if="column.dataIndex === 'take'" type="link" size="small" :disabled="blocked(record)" @click.stop="choose(record)">{{
              !picked.size ? '选用' : picked.has(record.id) ? '移除' : '加入'
            }}</a-button>
            <template v-else-if="column.dataIndex === 'code'">
              {{ text || '—' }}
              <span v-if="showName" class="mobile-name">{{ record.name }}</span>
            </template>
            <span v-else-if="column.dataIndex === 'specifications'">{{ text?.join('、') || '—' }}</span>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <div class="record-count" aria-live="polite">
            <a-popover v-if="picked.size" placement="topLeft" trigger="click" title="已选物料（按引用顺序）">
              <template #content>
                <ol class="picked-list">
                  <li v-for="[id, item] in picked" :key="id">
                    <div class="picked-item">
                      <span>
                        {{ item.label }}
                        <span v-for="column in reference.columns.value" :key="column.key" class="picked-field">
                          {{ column.title }} {{ column.companyDisplay({ id }) }}
                        </span>
                      </span>
                      <a-button type="link" size="small" :disabled="busy" :aria-label="'移除 ' + item.label" @click="remove(id)">移除</a-button>
                    </div>
                  </li>
                </ol>
              </template>
              <a-button type="link" size="small">已选 {{ picked.size }} 项</a-button>
            </a-popover>
            <span v-else>已选 0 项</span>
            <span>{{ picked.size >= remaining ? '已达上限' : '还可选 ' + (remaining - picked.size) + ' 项' }}</span>
            <a-button v-if="picked.size" type="link" size="small" :disabled="busy" @click="clear">清空已选</a-button>
          </div>
          <a-pagination
            v-if="!failed"
            :total="total"
            :page-size="query.pageSize"
            :current="query.pageNum"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            :disabled="busy"
            show-size-changer
            show-less-items
            show-quick-jumper
            @change="search"
          />
        </div>
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="cancel">取消</a-button>
        <a-button
          type="primary"
          :loading="adding"
          :disabled="!adding && (loading || !targets.length || targets.length > remaining)"
          @click="add(targets)"
        >
          {{ adding ? '正在读取 ' + completed + ' / ' + requested : picked.size ? '引用已选（' + picked.size + '）' : '选用当前行' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import type { Id } from '/@/types/id';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import type { StyleMaterial } from '/@/api/business/product/item/item-model';
  import { materialColorLabel, type MaterialItemVO, type MaterialSpec } from '/@/api/business/material/item/item-model';
  import { materialAccessoryApi, materialItemApi } from '/@/api/business/material/item/item-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_YEAR, MATERIAL_SEASON, MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';

  const props = defineProps<{ accessory: boolean; remaining: number; readonly: boolean }>();
  const emit = defineEmits<{ add: [rows: StyleMaterial[]]; cancel: [] }>();
  const user = useUserStore();
  const dict = useDictStore();
  const session = captureSession();
  const api = props.accessory ? materialAccessoryApi : materialItemApi;
  const resource = props.accessory ? 'materialAccessory' : 'materialItem';
  const view = (field: string) => user.canViewField(resource, field);
  const allowed = computed(
    () =>
      !props.readonly &&
      props.remaining > 0 &&
      user.canViewField('productItem', 'materials') &&
      user.canEditField('productItem', 'materials') &&
      user.hasPermission(props.accessory ? 'material:accessory:query' : 'material:item:query') &&
      view('name')
  );
  const open = ref(true);
  const keyword = ref('');
  const query = reactive<PageParamModel>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const results = ref<HTMLElement>();
  const rows = shallowRef<MaterialItemVO[]>([]);
  const loading = ref(false);
  const failed = ref<{ page: number; size: number; term: string }>();
  const warning = ref('');
  const adding = ref(false);
  const requested = ref(0);
  const completed = ref(0);
  const busy = computed(() => loading.value || adding.value);
  type PickedItem = { label: string; version: number };
  const picked = reactive(new Map<Id, PickedItem>());
  let appliedKeyword = '';
  let seq = 0;

  function cancel() {
    if (!open.value) return;
    open.value = false;
    emit('cancel');
  }
  function current(ticket = seq) {
    if (ticket !== seq || !open.value) return false;
    if (!allowed.value || !isCurrentSession(session)) cancel();
    return open.value;
  }
  onBeforeUnmount(() => {
    open.value = false;
  });
  onMounted(() => search(1));
  watch([allowed, () => props.accessory, () => user.permissionVersion, () => isCurrentSession(session)], cancel, { flush: 'sync' });
  // 外置分页不会触发 Ant 表格的回顶，翻页和检索后从新结果的第一行开始。
  watch(
    rows,
    () => {
      const body = results.value?.querySelector?.('.ant-table-body');
      if (body) body.scrollTop = 0;
    },
    { flush: 'post' }
  );

  const source = computed(() =>
    [
      { title: '物料编码', dataIndex: 'code', width: 174 },
      { title: '物料名称', dataIndex: 'name', width: 230 },
      { title: '规格', dataIndex: 'specifications', width: 280 },
    ].filter((column) => view(column.dataIndex))
  );
  const columns = ref<TableColumn[]>(source.value);
  const { columns: dataColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...(showSource.value ? reference.columns.value : [])],
  );
  // 当前页与跨页已选项共用一次批读。隐藏当前页的标识列不影响已选项的独立核对。
  const showSource = computed(() => referenceVisible('code', 'name'));
  const reference = useReferenceFields<Pick<MaterialItemVO, 'id'>>({
    source: resource, slot: resource, label: props.accessory ? '辅料' : '面料',
    enabled: () => open.value && allowed.value && isCurrentSession(session) && (showSource.value || !!picked.size),
    rows: () => [...(showSource.value ? rows.value : []), ...Array.from(picked.keys(), (id) => ({ id }))],
    refreshKey: () => rows.value, id: (row) => row.id,
  });
  const showName = computed(() => dataColumns.value.some((col) => col.dataIndex === 'name'));
  watch(() => source.value.map((column) => column.dataIndex).join(','), cancel, { flush: 'sync' });
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (item) => source.value.some((col) => col.dataIndex === item.dataIndex));
  }
  const tableColumns = computed(() => [...dataColumns.value, { title: '操作', dataIndex: 'take', fixed: 'right', width: 66, headerQuery: false }]);

  async function search(page: number, size = query.pageSize, term = appliedKeyword) {
    if (!current() || adding.value) return;
    const ticket = ++seq;
    const pageNum = query.pageSize === size ? page : 1;
    loading.value = true;
    failed.value = undefined;
    warning.value = '';
    try {
      const { data } = await api.queryPage({
        ...query,
        pageNum,
        pageSize: size,
        keyword: term,
        disabledFlag: view('disabledFlag') ? false : undefined,
      });
      if (!current(ticket)) return;
      rows.value = data.list;
      total.value = data.total;
      query.pageNum = pageNum;
      query.pageSize = size;
      appliedKeyword = term;
    } catch (error) {
      if (!current(ticket)) return;
      rows.value = [];
      total.value = 0;
      failed.value = { page: pageNum, size, term };
      errorReporter.captureError(error);
    } finally {
      if (ticket === seq) loading.value = false;
    }
  }
  function reset() {
    if (adding.value) return;
    keyword.value = '';
    query.headerFilters = [];
    query.headerSort = undefined;
    return search(1, query.pageSize, '');
  }
  function retry() {
    if (failed.value) return search(failed.value.page, failed.value.size, failed.value.term);
  }

  const blocked = (row: MaterialItemVO) => busy.value || !!row.disabledFlag || (!picked.has(row.id) && picked.size >= props.remaining);
  // 定位和键盘导航沿用业务列表，勾选单独按 ID 跨页保留。
  const list = useRecordList(() => rows.value, {
    disabled: () => busy.value || !open.value,
    open: (row) => {
      void choose(row);
    },
  });
  const targets = computed(() => {
    if (picked.size) return [...picked];
    return dataColumns.value.length && list.current && !list.current.disabledFlag ? [choice(list.current)] : [];
  });
  const selection = computed(() => ({
    selectedRowKeys: [...picked.keys()],
    preserveSelectedRowKeys: true,
    columnWidth: 48,
    fixed: true,
    getCheckboxProps: (row: MaterialItemVO) => ({ disabled: blocked(row) }),
    onChange: (keys: Id[]) => {
      if (!current() || busy.value) return;
      // 表头全选只作用于当前页，取消本页勾选不丢失其他页的记录。
      const selected = new Set(keys);
      const page = new Map(rows.value.map((row) => [row.id, row]));
      const added = [...selected].map((id) => page.get(id)).filter((row): row is MaterialItemVO => !!row && !picked.has(row.id) && !row.disabledFlag);
      const removed = rows.value.filter((row) => picked.has(row.id) && !selected.has(row.id));
      if (added.length && picked.size - removed.length + added.length > props.remaining) {
        warning.value = '所选物料超过可用行数，请逐项勾选。';
        return;
      }
      for (const row of removed) picked.delete(row.id);
      for (const row of added) picked.set(...choice(row));
      warning.value = '';
    },
  }));
  // 翻页或刷新后仍保留勾选当时看到的版本，只有取消后重选才接受新版本。
  function choice(row: MaterialItemVO): [Id, PickedItem] {
    const label = [view('code') && row.code, row.name].filter(Boolean).join(' · ');
    return [row.id, { label, version: row.version }];
  }
  function remove(id: Id) {
    if (busy.value) return;
    picked.delete(id);
    warning.value = '';
  }
  function clear() {
    if (busy.value) return;
    picked.clear();
    warning.value = '';
  }
  function choose(row: MaterialItemVO) {
    if (!current() || blocked(row)) return;
    if (!picked.size) return add([choice(row)]);
    if (picked.has(row.id)) remove(row.id);
    else picked.set(...choice(row));
    warning.value = '';
  }

  type Option = { id: Id; dataLabel: string };
  const labels = (code: string) =>
    computed(() => new Map((dict.getDictData(code) as Option[]).map((item) => [item.id, item.dataLabel])));
  const units = labels(MATERIAL_UNIT);
  const years = labels(MATERIAL_YEAR);
  const seasons = labels(MATERIAL_SEASON);
  const specFields = [
    'defaultSpec',
    'specPrice',
    'specWeight',
    'specLength',
    'specWidth',
    'specHeight',
    'specDiameter',
    'specThickness',
    'innerDiameter',
    'holeDiameter',
    'webbingHole',
    'specNameJa',
  ] as const;
  const visibleSpecFields = computed(() => specFields.filter(view));
  function visibleSpec(spec: MaterialSpec): MaterialSpec {
    const { id, name, code, remark } = spec;
    return { id, name, code, remark, ...Object.fromEntries(visibleSpecFields.value.map((key) => [key, spec[key]])) };
  }
  function toLine(r: MaterialItemVO): StyleMaterial {
    const purchaseUnit = view('purchaseUnitId') && r.purchaseUnitId ? units.value.get(r.purchaseUnitId) : undefined;
    const specs = view('specifications') ? r.specs?.map(visibleSpec) : undefined;
    return {
      materialId: r.id,
      sourceVersion: r.version,
      specName: specs?.find((spec) => spec.defaultSpec)?.name,
      snapshot: {
        accessory: props.accessory,
        code: view('code') ? r.code ?? undefined : undefined,
        name: r.name ?? undefined,
        specs,
        composition: view('composition') ? r.composition ?? undefined : undefined,
        gramWeight: view('gramWeight') ? r.gramWeight ?? undefined : undefined,
        fabricWidth: view('fabricWidth') ? r.fabricWidth ?? undefined : undefined,
        colors: view('colors') ? r.colors?.map(materialColorLabel) : undefined,
        purchaseUnit,
        purchasePrice: view('purchasePrice') ? r.purchasePrice ?? undefined : undefined,
        processUnit: view('processUnitId') && r.processUnitId ? units.value.get(r.processUnitId) : undefined,
        units:
          purchaseUnit && view('units')
            ? r.units?.map(
                (u) => displayDecimal(u.purchaseQty) + purchaseUnit + ' = ' + displayDecimal(u.unitQty) + (units.value.get(u.unitId ?? '') ?? '—')
              )
            : undefined,
        seasons: view('seasons')
          ? r.seasons?.map((s) => [years.value.get(s.yearId ?? ''), seasons.value.get(s.seasonId ?? '')].filter(Boolean).join(' '))
          : undefined,
      },
    };
  }

  // 详情按勾选顺序回填。任何一项失败都停止派发，已读行不会写入款号草稿。
  async function add(items: [Id, PickedItem][]) {
    if (!current() || busy.value || !items.length || items.length > props.remaining) return;
    const ticket = ++seq;
    adding.value = true;
    warning.value = '';
    requested.value = items.length;
    completed.value = 0;
    const lines: StyleMaterial[] = [];
    let next = 0;
    function itemLabel(index: number) {
      const name = items[index][1].label;
      if (!name) return '所选物料';
      const label = name.length > 36 ? name.slice(0, 36) + '…' : name;
      return picked.size ? '第 ' + (index + 1) + ' 项（' + label + '）' : '物料（' + label + '）';
    }
    async function read() {
      while (!warning.value && next < items.length && current(ticket)) {
        const index = next++;
        const [id, { version }] = items[index];
        try {
          const { data } = await api.queryDetail(id);
          if (!current(ticket) || warning.value) return;
          if (data?.id !== id || !Number.isInteger(data.version) || !Number.isInteger(version) || version < 0) {
            warning.value = itemLabel(index) + '与返回的物料不匹配，本次未引用，请刷新后重选。';
            return;
          }
          if (data.disabledFlag) {
            warning.value = itemLabel(index) + '已停用，本次未引用，请重新选择。';
            return;
          }
          if (data.version !== version) {
            const action = picked.size ? '请刷新列表，取消该项勾选后重新选择。' : '请刷新列表后重新选择。';
            warning.value = itemLabel(index) + '资料已变更，本次未引用。' + action;
            return;
          }
          lines[index] = toLine(data);
          completed.value++;
        } catch (error) {
          if (!current(ticket) || warning.value) return;
          warning.value = itemLabel(index) + '读取失败，本次未引用，请重试。';
          errorReporter.captureError(error);
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(4, items.length) }, read));
      if (!current(ticket) || warning.value || completed.value !== items.length) return;
      if (items.length > props.remaining) {
        warning.value = '可用行数已变化，请减少已选物料。';
        return;
      }
      open.value = false;
      emit('add', lines);
    } finally {
      adding.value = false;
    }
  }
</script>

<style scoped>
  .material-picker {
    display: flex;
    flex-direction: column;
    height: min(72dvh, 40em);
    min-height: 0;
    min-width: 0;
  }
  .picker-results {
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }
  /* 手机横屏时通用表格的两行最小高度可能挤掉分页。先给分页和表头留出实际高度，表体使用余量。 */
  @media (max-height: 560px) {
    .material-picker .table-btn-block {
      margin-bottom: 6px;
    }
    .picker-results:has(.record-table) {
      display: grid;
      grid-template: minmax(6rem, 1fr) auto / minmax(0, 1fr);
      padding-bottom: 4px;
    }
    .picker-results .query-table-page {
      gap: 4px;
      padding-top: 4px;
    }
    .picker-results :deep(.record-table) {
      container-type: size;
    }
    .picker-results :deep(.ant-table-container) {
      display: grid;
      grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
      height: 100cqh;
    }
    .picker-results :deep(.ant-table-body) {
      height: auto;
    }
  }
  /* 保留表头、表体相同的滚动槽宽。短表只隐藏空轨道，固定操作列不会右移。 */
  .picker-results :deep(.ant-table-body::-webkit-scrollbar) {
    background: transparent;
  }
  .picker-results :deep(.ant-table-body::-webkit-scrollbar-thumb) {
    border-radius: 8px;
    border: 3px solid transparent;
    background: color-mix(in srgb, var(--record-ink) 50%, var(--record-surface)) content-box;
  }
  .picker-search {
    flex: 1 1 160px;
    min-width: 0;
    max-width: 320px;
  }
  .picker-warning {
    margin-bottom: 8px;
    overflow-wrap: anywhere;
  }
  .mobile-name {
    display: none;
  }
  @media (max-width: 600px) {
    .mobile-name {
      display: block;
      color: var(--di-secondary);
      overflow-wrap: anywhere;
    }
  }
  .record-count {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .picked-list {
    margin: 0;
    max-height: min(34dvh, 320px);
    width: min(320px, 75vw);
    padding-inline-start: 30px;
    overflow: auto;
    overflow-wrap: anywhere;
  }
  .picked-list li + li {
    margin-block-start: 6px;
  }
  .picked-field {
    display: block;
    color: var(--di-secondary);
    font-size: 0.93em;
  }
  .picked-item {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 8px;
  }
</style>
