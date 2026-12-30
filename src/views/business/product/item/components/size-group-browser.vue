<template>
  <a-modal
    :open="true"
    title="选择组内尺码"
    :width="968"
    :mask-closable="false"
    :body-style="{ paddingBlock: '4px', display: 'flex', flexDirection: 'column' }"
    @cancel="cancel"
  >
    <div ref="host" class="size-browser" :aria-busy="loading || checking" @input.stop @change.stop>
      <div class="browser-tools">
        <a-input v-model:value="keyword" allow-clear aria-label="查找尺码" placeholder="尺码编码、名称或号型" :disabled="checking" />
        <label v-if="modelOptions.length && (modelOptions.length > 1 || !sourceView('sizeSpec'))">
          带入号型
          <a-select v-model:value="modelField" aria-label="带入号型" placeholder="不带号型" allow-clear :options="modelOptions" :disabled="checking" />
        </label>
        <a-button v-if="keyword || detailTable?.hasQuery" :disabled="checking" @click="clearSearch">清除筛选与排序</a-button>
        <a-button v-if="sizeSource.failed.value" :disabled="checking" :loading="sizeSource.loading.value" @click="sizeSource.reload()">重新读取尺码档案字段</a-button>
      </div>
      <a-alert v-if="error" type="warning" show-icon :message="error">
        <template #action><a-button size="small" :disabled="loading || checking" @click="load">重新读取</a-button></template>
      </a-alert>
      <div class="browser-grid">
        <RecordTable
          @column-visibility="rowAnchors.changed"
          ref="detailTable"
          :columns="columns"
          :data-source="results"
          :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_SIZE_GROUP_PICKER"
          :loading="loading"
          :row-selection="selection"
          :custom-row="rowEvents"
          :scroll="{ x: 'max-content', y: maxBody }"
          :local-page="localPage"
          :pagination="false"
          row-key="id"
          size="small"
          bordered
          @query-change="queryChanged"
          @local-rows="syncRows"
        >
          <template #action>
            <span class="size-count">组内 {{ all.length }} 项，已在款码中 {{ existing }} 项</span>
            <a-button size="small" type="link" @click="chooseVisible" :disabled="!canAddVisible || checking">全选当前结果（{{ available.length }}）</a-button>
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'code'">
              <span class="size-code">{{ record.code || '—' }}</span>
              <a-tag v-if="record.condition" class="size-condition">{{ record.condition }}</a-tag>
            </template>
            <span v-else-if="column.dataIndex === 'spec'" :title="record.spec">{{ record.spec || '—' }}</span>
            <template v-else>{{ record[column.dataIndex] || '—' }}</template>
          </template>
          <template #emptyText>
            <a-empty :description="loading ? '正在读取组内尺码' : source.length ? '没有符合条件的尺码' : error ? '暂时无法显示尺码' : '该组没有启用的尺码'" />
          </template>
        </RecordTable>
        <div v-if="hasPages" class="size-browser-page">
          <a-pagination :total="matched.length" :current="page" :page-size="size" :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal" :show-size-changer="!narrow" show-less-items :show-quick-jumper="!narrow" :simple="narrow" @change="switchPage" />
        </div>
      </div>
      <div v-if="checked.length" class="chosen-sizes">
        <span>已选 {{ checked.length }} 项</span>
        <span v-for="row in selected" :key="row.id">
          <a-tag :closable="!checking" @close.prevent="toggle(row)">{{ row.code }}{{ row.code === row.name ? '' : ' · ' + row.name }}</a-tag>
        </span>
        <a-button type="link" size="small" :disabled="checking" @click="checked = []">清空选择</a-button>
      </div>
      <span v-if="!loading && source.length && !all.some((row) => !row.condition)" class="size-status" role="status">
        组内没有可新增的尺码，已在款码中的行将保留原值。
      </span>
    </div>
    <template #footer>
      <a-button @click="cancel">取消</a-button>
      <a-button type="primary" :disabled="!selected.length || loading || !!error" :loading="checking" @click="confirm">
        {{ checking ? '正在核对尺码' : '带入所选（' + selected.length + '）' }}
      </a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { productSizeApi } from '/@/api/business/product/size-group/size-group-api';
  import type { ProductSizeVO } from '/@/api/business/product/size-group/size-group-model';
  import type { Draft, ItemSize } from '/@/api/business/product/item/item-model';
  import { useItemSizes } from './variant-reference';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  type ModelField = 'sizeSpec' | 'model1' | 'model2' | 'model3' | 'model4';
  type Candidate = Pick<ProductSizeVO, 'id' | 'version'> & {
    code: string; name: string; spec?: string; cupModel?: string; customerCode?: string; customerProductName?: string; condition: string;
  };
  const props = defineProps<{ draft: Draft; readonly: boolean }>();
  const emit = defineEmits<{ cancel: []; add: [rows: ItemSize[]] }>();
  const user = useUserStore();
  const target = props.draft;
  const groupId = target.sizeGroupId;
  const session = captureSession();
  const sourceView = (key: string) => user.canViewField('productSize', key);
  const allowed = computed(() => !props.readonly && !!groupId && props.draft === target && props.draft.sizeGroupId === groupId &&
    user.hasPermission('product:sizeGroup:query') && user.canViewField('productItem', 'sizeGroupId') &&
    user.canViewField('productItem', 'sizes') && user.canEditField('productItem', 'sizes'));
  const modelOptions = computed(() => (['sizeSpec', 'model1', 'model2', 'model3', 'model4'] as const)
    .map((value, index) => ({ value, label: index === 0 ? '号型' : '型号 ' + index }))
    .filter((option) => sourceView(option.value)));
  const modelField = ref<ModelField | undefined>(sourceView('sizeSpec') ? 'sizeSpec' : undefined);
  const host = ref<HTMLElement>();
  const narrow = ref(false);
  const maxBody = ref(330);
  const customerAllowed = (key: 'customerCode' | 'customerProductName') =>
    sourceView(key) && user.canViewField('productItemSize', key) && user.canEditField('productItemSize', key);
  const columns = computed(() => [
    { dataIndex: 'code', title: '尺码编码', width: narrow.value ? 116 : 164, fixed: narrow.value ? undefined : 'left', configurable: false },
    { dataIndex: 'name', title: '尺码名称', width: 120, configurable: false },
    ...sizeSource.columns.value,
    ...(modelOptions.value.length ? [{ dataIndex: 'spec', title: modelOptions.value.find((option) => option.value === modelField.value)?.label || '号型', width: 134 }] : []),
    ...(sourceView('cupModel') ? [{ dataIndex: 'cupModel', title: '杯型', width: 112 }] : []),
    ...(customerAllowed('customerCode') ? [{ dataIndex: 'customerCode', title: '客户编码', width: 125 }] : []),
    ...(customerAllowed('customerProductName') ? [{ dataIndex: 'customerProductName', title: '客户产品名称', width: 156 }] : []),
  ]);
  const source = shallowRef<ProductSizeVO[]>([]);
  const checked = ref<string[]>([]);
  const keyword = ref('');
  const loading = ref(false);
  const checking = ref(false);
  const error = ref('');
  let version = 0;
  const active = (seq: number) => seq === version && allowed.value && isCurrentSession(session);

  // 查询只加载候选。编码、来源及选用的号型都按本次权限和当前草稿复核。
  function candidates(rows: readonly ProductSizeVO[]): Candidate[] {
    const byId = new Set(target.sizes.map((row) => row.sizeId).filter(Boolean));
    const byCode = new Set(target.sizes.map((row) => row.code.trim()).filter(Boolean));
    const repeated = new Set<string>();
    const found = new Set<string>();
    for (const row of rows) {
      const code = row.code?.trim();
      if (code && found.has(code)) repeated.add(code);
      if (code) found.add(code);
    }
    const model = modelField.value;
    return rows.filter((row) => row.disabledFlag !== true && (!row.groupId || row.groupId === groupId)).map((row) => {
      const code = sourceView('code') ? row.code?.trim() || '' : '';
      const name = sourceView('name') ? row.name?.trim() || '' : '';
      const condition = byId.has(row.id) ? '已在款码中' : !code || !name ? '缺少编码或名称'
        : byCode.has(code) ? '款码编码已存在' : repeated.has(code) ? '组内编码重复' : '';
      return {
        id: row.id, version: row.version, code, name, condition,
        spec: model && sourceView(model) ? row[model] ?? undefined : undefined,
        cupModel: sourceView('cupModel') ? row.cupModel ?? undefined : undefined,
        customerCode: customerAllowed('customerCode') ? row.customerCode ?? undefined : undefined,
        customerProductName: customerAllowed('customerProductName') ? row.customerProductName ?? undefined : undefined,
      };
    });
  }
  const all = computed(() => candidates(source.value));
  const rowAnchors = useReferenceAnchors();
  const sizeSource = useItemSizes<Candidate>({
    rows: () => all.value, id: (row) => row.id,
    enabled: () => allowed.value && sourceView('code') && sourceView('name') && rowAnchors.visible('code', 'name'),
  });
  const existing = computed(() => all.value.filter((row) => row.condition === '已在款码中').length);
  const results = computed(() => {
    const term = keyword.value.trim().toLowerCase();
    return term ? all.value.filter((row) => [row.code, row.name, row.spec].some((value) => value?.toLowerCase().includes(term))) : all.value;
  });
  const { detailTable, page, size, matched, localPage, hasPages, syncRows, queryChanged, switchPage, reveal } = useDetailPage(results);
  const available = computed(() => matched.value.filter((row) => !row.condition));
  const canAddVisible = computed(() => available.value.some((row) => !checked.value.includes(row.id)));
  const selected = computed(() => {
    const ids = new Set(checked.value);
    return all.value.filter((row) => ids.has(row.id) && !row.condition);
  });
  function clearSearch() {
    keyword.value = '';
    reveal(0);
  }
  function chooseVisible() {
    if (!active(version) || checking.value || loading.value) return;
    checked.value = [...new Set([...checked.value, ...available.value.map((row) => row.id)])];
  }
  function toggle(row: Candidate) {
    if (!active(version) || row.condition || checking.value || loading.value) return;
    checked.value = checked.value.includes(row.id) ? checked.value.filter((id) => id !== row.id) : [...checked.value, row.id];
  }
  const selection = computed(() => ({
    selectedRowKeys: checked.value,
    preserveSelectedRowKeys: true,
    columnWidth: 48,
    getCheckboxProps: (row: Candidate) => ({ disabled: !!row.condition || checking.value, 'aria-label': '选择尺码 ' + row.code }),
    onChange(keys: string[]) {
      if (!active(version) || checking.value || loading.value) return;
      const ids = new Set(all.value.filter((row) => !row.condition).map((row) => row.id));
      checked.value = keys.filter((key) => ids.has(key));
    },
  }));
  const rowEvents = (row: Candidate) => ({
    class: row.condition ? 'size-existing' : 'size-available',
    onClick(event: MouseEvent) {
      if (event.detail > 1 || (event.target as HTMLElement)?.closest?.('button,label,input,a,.ant-table-selection-column')) return;
      toggle(row);
    },
    onDblclick(event: MouseEvent) {
      if (row.condition || !active(version) || loading.value || checking.value ||
          (event.target as HTMLElement)?.closest?.('button,label,input,a,.ant-table-selection-column')) return;
      // 双击同一行的第二次 click 不抵消首次勾选。已有选择保留，仍按当前版本重新读取来源。
      if (!checked.value.includes(row.id)) toggle(row);
      if (checked.value.includes(row.id)) void confirm();
    },
  });

  function cancel() {
    version++;
    emit('cancel');
  }
  const fetchGroup = () => productSizeApi.queryList({ groupId, disabledFlag: false });
  async function load() {
    if (!allowed.value || !isCurrentSession(session)) return cancel();
    if (!sourceView('code') || !sourceView('name')) {
      error.value = '带入尺码需要尺码编码和名称的查看权限';
      return;
    }
    const seq = ++version;
    loading.value = true;
    error.value = '';
    checked.value = [];
    clearSearch();
    try {
      const { data } = await fetchGroup();
      if (active(seq)) source.value = data;
    } catch (reason) {
      if (active(seq) && !isStaleSessionError(reason)) {
        error.value = '暂时无法读取尺码，原款码未更改';
        errorReporter.captureError(reason);
      }
    } finally {
      if (seq === version) loading.value = false;
    }
  }
  async function confirm() {
    if (!active(version) || !selected.value.length || error.value || loading.value || checking.value) return;
    const before = selected.value;
    const seq = ++version;
    checking.value = true;
    try {
      const { data } = await fetchGroup();
      if (!active(seq)) return;
      const fresh = new Map(candidates(data).map((item) => [item.id, item]));
      if (before.some((row) => {
        const now = fresh.get(row.id);
        return !now || now.condition || now.version !== row.version || now.code !== row.code || now.name !== row.name ||
          now.spec !== row.spec || now.cupModel !== row.cupModel || now.customerCode !== row.customerCode ||
          now.customerProductName !== row.customerProductName;
      })) {
        source.value = data;
        checked.value = [];
        error.value = '所选尺码或当前款码已变化，未带入任何行。请重新读取后选择。';
        return;
      }
      emit('add', before.map((row, index) => ({
        sizeId: row.id, code: row.code, name: row.name, sizeSpec: row.spec, cupModel: row.cupModel,
        customerCode: row.customerCode, customerProductName: row.customerProductName, sortOrder: target.sizes.length + index + 1,
      })));
    } catch (reason) {
      if (active(seq) && !isStaleSessionError(reason)) {
        error.value = '未能核对选择，未带入任何尺码';
        errorReporter.captureError(reason);
      }
    } finally {
      if (seq === version) checking.value = false;
    }
  }
  watch(allowed, (value) => { if (!value) cancel(); });
  watch(keyword, () => { page.value = 1; });
  watch(modelOptions, (next) => {
    if (!next.some((option) => option.value === modelField.value)) modelField.value = undefined;
  });
  // 直接量取未缩放的布局高度，给搜索、分页与已选项保留空间。矮屏只滚动候选行。
  function measure() {
    const el = host.value;
    if (!el?.closest) return;
    const modal = el.closest<HTMLElement>('.ant-modal-content');
    const body = el.querySelector<HTMLElement>('.ant-table-body');
    if (!modal || !body) return;
    narrow.value = el.clientWidth < 620;
    const maximum = parseFloat(getComputedStyle(modal).maxHeight);
    const used = modal.offsetHeight - body.offsetHeight + Math.max(0, el.scrollHeight - el.clientHeight);
    if (Number.isFinite(maximum)) maxBody.value = Math.max(112, Math.min(435, Math.floor(maximum - used - 6)));
  }
  watch([checked, results, hasPages, error, narrow, maxBody], () => void nextTick(measure), { flush: 'post' });
  watch(page, () => {
    const body = host.value?.querySelector?.('.ant-table-body');
    if (body) body.scrollTop = 0;
  });
  watch(host, (el, _, cleanup) => {
    if (!el?.closest || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    window.addEventListener('resize', measure);
    cleanup(() => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    });
  }, { flush: 'post' });
  onMounted(load);
  onBeforeUnmount(() => { version++; });
</script>

<style scoped>
  .size-browser { display: flex; flex-direction: column; gap: 10px; min-height: 0; min-width: 0; }
  .size-browser > * { flex: none; }
  .size-browser-page { display: flex; justify-content: flex-end; padding: 8px 0 0; }
  .size-code { margin-inline-end: 6px; }
  .size-condition { margin: 0; max-width: 100%; white-space: normal; }
  .browser-tools, .browser-tools label, .chosen-sizes { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .browser-tools > .ant-input-affix-wrapper { flex: 1 1 190px; }
  .browser-tools .ant-select { min-width: 110px; }
  .size-count, .size-status { color: var(--di-secondary); }
  .browser-grid { min-width: 0; }
  .browser-grid :deep(.size-available) { cursor: pointer; }
  .browser-grid :deep(.size-existing) { color: var(--di-secondary); }
  .chosen-sizes { max-height: min(10dvh, 76px); overflow: auto; }
  .chosen-sizes :deep(.ant-tag) { margin: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
</style>
