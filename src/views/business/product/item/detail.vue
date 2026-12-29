<template>
  <a-spin :spinning="busy">
    <div class="sku-section">
      <div v-if="view('parts') && item.parts?.length" class="sku-line">
        <span>套装组成</span>
        <template v-for="part in item.parts" :key="part.id">
          <a-button v-if="part.childItemId && (!part.ownerSetId || part.ownerSetId === item.id) && user.hasPermission('product:item:query')" :disabled="locked" @click="emit('navigate', part.childItemId, part.ownerSetId ?? undefined)">
            {{ childName(part) }} × {{ part.quantity }} · {{ part.ownerSetId ? '内建子款' : '独立款' }}
          </a-button>
          <a-tag v-else>{{ childName(part) }} × {{ part.quantity }}</a-tag>
        </template>
      </div>
      <div class="sku-summary" :class="{ compact: dimensions.every((group) => group.items.length <= 4) }" aria-label="规格概览">
        <div v-for="group in dimensions" :key="group.key" class="sku-line sku-dimension">
          <span>{{ group.label }} · {{ group.items.length }}</span>
          <div class="sku-choices">
            <button
              v-for="option in group.items"
              :key="option.id"
              type="button"
              :aria-pressed="selected[group.key] === option.id"
              :title="option.title"
              @click="toggle(group.key, option.id)"
            >
              {{ option.text }}<small v-if="option.disabled">停用</small>
            </button>
            <span v-if="!group.items.length">未维护</span>
          </div>
        </div>
        <div class="sku-line">
          <span>规格状态</span>
          <div class="sku-choices">
            <button
              v-for="entry in stats"
              :key="entry.key"
              type="button"
              :aria-pressed="state === entry.key"
              @click="
                state = entry.key;
                page = 1;
              "
            >
              {{ entry.text }} <b>{{ entry.count }}</b>
            </button>
          </div>
          <a-input-search v-model:value="keyword" allow-clear :placeholder="searchHint" @change="page = 1" />
          <a-button type="link" @click="resetFilters">重置</a-button>
        </div>
      </div>
      <div class="table-btn-block sku-actions">
        <div class="table-operate-block">
          <a-space wrap :size="8">
            <EnableSwitch
              v-if="item.ownerSetId && typeof item.disabledFlag === 'boolean' && statusAllowed('productItem')"
              :value="statusValue(item.disabledFlag)"
              confirm-message="确认变更内建子款启停状态？"
              :disabled="blocked || busy"
              @change="act('itemStatus')"
            />
            <a-button data-design-button="生成规格" v-if="generateAllowed()" type="primary" :disabled="busy || blocked" @click="showGeneration">生成规格</a-button>
            <a-popconfirm v-if="canPrice()" title="按款号及款码价格更新原款未审核规格？子款价格保留。" @confirm="act('price')">
              <a-button data-design-button="更新未审核价格" :disabled="blocked || busy || !item.skus?.length">更新未审核价格</a-button>
            </a-popconfirm>
            <a-button data-design-button="规格详情" :disabled="!list.current || busy" @click="list.open()">规格详情</a-button>
            <a-button v-if="newBarcode" data-design-button="新增条码" :disabled="blocked || locked" @click="openSku('add')">新增条码</a-button>
            <a-button v-if="canOpenBarcode" data-design-button="条码详情" :disabled="blocked || locked || !list.single" @click="openSku('barcode')">条码详情</a-button>
            <a-button v-if="canOpenPrice" data-design-button="规格价格" :disabled="blocked || locked || !list.single" @click="openSku('price')">规格价格</a-button>
            <template v-if="statusAllowed('productSku') && view('disabledFlag', 'productSku')">
              <a-button data-design-button="货品规格·启用" :disabled="blocked || !eligible('disabledFlag', false).length" @click="batch('disabledFlag', false)">启用</a-button>
              <a-button data-design-button="货品规格·停用" :disabled="blocked || !eligible('disabledFlag', true).length" @click="batch('disabledFlag', true)">停用</a-button>
            </template>
            <a-button v-if="canReviewBarcode('approve')" data-design-button="审核条码"
              :disabled="blocked || locked || !eligible('barcodeApprovedFlag', true).length" @click="batch('barcodeApprovedFlag', true)">审核条码</a-button>
            <a-button v-if="canReviewBarcode('revoke')" data-design-button="撤审条码"
              :disabled="blocked || locked || !eligible('barcodeApprovedFlag', false).length" @click="batch('barcodeApprovedFlag', false)">撤审条码</a-button>
            <template v-if="priceVisible('priceApprovedFlag')">
              <a-button v-if="canApprove(true)" data-design-button="审核价格" :disabled="blocked || !eligible('priceApprovedFlag', true).length" @click="batch('priceApprovedFlag', true)"
                >审核价格</a-button
              >
              <a-button v-if="canApprove(false)" data-design-button="撤审价格" :disabled="blocked || !eligible('priceApprovedFlag', false).length" @click="batch('priceApprovedFlag', false)"
                >撤审价格</a-button
              >
            </template>
            <a-button data-design-button="套装对照"
              v-if="item.setFlag && view('mappings') && view('parts')"
              :disabled="blocked || !list.single"
              @click="list.single && openMapping(list.single)"
              >套装对照</a-button
            >
            <RowSettings v-if="!mapping" group="skus" :disabled="locked" />
          </a-space>
        </div>
        <div class="table-setting-block">
          <TableOperator :key="columnKey" :show-fullscreen="false" v-model="columns" :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_ITEM_SKUS" :refresh="refresh" />
        </div>
      </div>
      <a-alert v-if="!itemEnabled" type="info" show-icon message="款号未启用或无法核对状态，暂不可生成规格、变更规格状态或处理价格。" />
      <a-alert v-if="blocked" type="warning" show-icon message="款号有未保存的修改，保存后再处理规格。" />
      <RecordTable
        data-change-field="skus"
        ref="table"
        v-bind="list.table"
        :local-page="{ current: page, pageSize }"
        @rows-change="pageRows = $event"
        @local-total="total = $event"
        @query-change="page = 1"
        :local-value="skuValue"
        :columns="columns"
        :data-source="filtered"
        size="small"
        bordered
        :pagination="false"
        row-key="id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, text, record }">
          <div v-if="skuFields.has(column.dataIndex)" @click.stop @dblclick.stop>
            <RowCell v-if="draftRows.has(record.id) && editable && skuFields.get(column.dataIndex)?.edit"
              :rows="[draftRows.get(record.id)!]" group="skus" :item="skuFields.get(column.dataIndex)!" :editable="editable" />
            <span v-else>{{ skuValue(record, column.dataIndex) }}</span>
          </div>
          <ProductPhoto v-else-if="column.dataIndex === 'garmentFile'" :file="skuPhoto(record)" />
          <template v-else-if="column.dataIndex === 'itemColorId'">{{ colorName(text) }}</template>
          <template v-else-if="column.dataIndex === 'itemSizeId'">{{ sizeName(text) }}</template>
          <template v-else-if="column.dataIndex === 'itemBrandId'">{{ brandName(text) }}</template>
          <template v-else-if="column.dataIndex === 'disabledFlag' && typeof text === 'boolean'">
            <a-tag :color="text ? 'default' : 'green'">{{ text ? '停用' : '启用' }}</a-tag>
          </template>
          <template v-else-if="column.dataIndex?.endsWith('Price')">{{ displayDecimal(text) }}</template>
          <template v-else-if="periods.includes(column.dataIndex)">{{ text || '—' }}</template>
          <template v-else-if="(column.dataIndex === 'priceApprovedFlag' || column.dataIndex === 'barcodeApprovedFlag') && typeof text === 'boolean'">
            <a-tag :color="text ? 'green' : 'orange'">{{ text ? '已审核' : '未审核' }}</a-tag>
          </template>
        </template>
      </RecordTable>
      <RecordPreview :list="list" :columns="columns" title="货品规格">
        <template #value="{ record, column }">
          <ProductPhoto v-if="column.dataIndex === 'garmentFile'" :file="skuPhoto(record as Sku)" :width="140" />
          <span v-else>{{ skuValue(record as Sku, column.dataIndex!) ?? '—' }}</span>
        </template>
      </RecordPreview>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          v-model:current="page"
          v-model:page-size="pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-quick-jumper
        />
      </div>
    </div>
  </a-spin>
  <SkuForm v-if="canOpenBarcode" ref="barcodeForm" module="productBarcode" :fixed-item-id="item.id" :sku-rows="item.skus" @reload-list="refresh" />
  <SkuForm v-if="canOpenPrice" ref="priceForm" module="productPrice" :fixed-item-id="item.id" :sku-rows="item.skus" @reload-list="refresh" />
  <RecordPanel
    v-model:open="generating"
    :draft="{ manual, itemBrandIds, rowExtensions: defaults.rowExtensions }"
    :change-labels="{ manual: '外部条码', itemBrandIds: '生成品牌', rowExtensions: '新增规格动态列' }"
    :save-changes="!needsReview && generateAllowed() ? () => act('generate') : undefined"
    title="按组合补齐规格"
    save-label="生成规格"
    :busy="busy"
  >
    <a-alert v-if="needsReview" type="warning" message="保存结果需核对，请保留需要的内容，关闭后刷新规格再操作。" />
    <a-alert type="info" show-icon message="只补齐原款启用款色、款码与可用品牌的组合。新增规格默认停用，已有资料保留。子款请用「新增条码」单独维护。" />
    <p>未指定的条码由系统分配。仅复制可查看且有新增填写权限的价格。</p>
    <a-form-item v-if="canSelectBrands" label="生成品牌" data-change-field="itemBrandIds">
      <a-select v-model:value="itemBrandIds" mode="multiple" allow-clear show-search option-filter-prop="label"
        :options="brandOptions" :disabled="busy || needsReview" placeholder="不选则补齐全部可用品牌" />
    </a-form-item>
    <CreateFields v-if="generating" ref="createFields" :row="defaults" :editable="!busy && !needsReview" batch />
    <a-button data-design-button="指定外部条码" v-if="manualAllowed" @click="manual.push({ itemColorId: '', itemSizeId: '' })">指定外部条码</a-button>
    <a-button data-design-button="货品规格·移除所选" danger :disabled="!manualSelection.some(Boolean)" @click="removeManual">移除所选</a-button>
    <a-row v-for="(row, i) in manual" :key="i" data-change-field="manual" class="barcode-line" :gutter="[10, 8]">
      <a-col :xs="12" :md="5"
        ><a-select v-model:value="row.itemColorId" placeholder="款色"
          ><a-select-option v-for="c in item?.colors?.filter((c) => c.disabledFlag === false)" :key="c.id" :value="c.id"
            >{{ c.code }} {{ c.name }}</a-select-option
          ></a-select
        ></a-col
      >
      <a-col :xs="12" :md="5"
        ><a-select v-model:value="row.itemSizeId" placeholder="款码"
          ><a-select-option v-for="s in item?.sizes?.filter((s) => s.disabledFlag === false)" :key="s.id" :value="s.id"
            >{{ s.code }} {{ s.name }}</a-select-option
          ></a-select
        ></a-col
      >
      <a-col v-if="item?.splitBrandFlag" :xs="12" :md="5"
        ><a-select v-model:value="row.itemBrandId" placeholder="品牌" :options="manualBrands" /></a-col
      >
      <a-col :xs="12" :md="6"><a-input v-model:value.trim="row.barcode" placeholder="条码" :maxlength="64" /></a-col>
      <a-col><a-checkbox v-model:checked="manualSelection[i]" /></a-col>
    </a-row>
    <template #footer="{ close: requestClose }"
      ><a-space style="display: flex"
        ><a-button :disabled="busy" @click="requestClose()">取消</a-button
        ><a-button type="primary" :loading="busy" :disabled="needsReview" @click="act('generate')">确认生成</a-button></a-space
      ></template
    >
  </RecordPanel>
  <RecordPanel
    v-model:open="mapping"
    :draft="mappingDraft"
    :change-labels="{ mappings: '子规格对照' }"
    :save-changes="!needsReview && canMap() && mappedSku?.disabledFlag === true ? () => act('mapping', mappedSku) : undefined"
    title="套装规格对照"
    :busy="busy"
  >
    <a-alert v-if="needsReview" type="warning" message="保存结果需核对，请保留需要的内容，关闭后刷新规格再操作。" />
    <a-alert v-if="mappedSku?.disabledFlag !== true" type="info" message="只允许为停用的套装规格调整对照。" show-icon />
    <a-form v-if="mapping && mappingDraft" data-change-field="mappings" layout="vertical">
      <a-space wrap>
        <a-button v-if="canEditMap && canMatch" :disabled="!matchingRows.length" @click="completeMatches">
          按同色同码补齐空项（{{ matchingRows.length }}）
        </a-button>
        <RowSettings group="mappings" :disabled="busy || loadingChildren || needsReview" />
      </a-space>
      <a-form-item v-for="row in mappingDraft.mappings" :key="row.partId" :label="partLabels.get(row.partId)">
        <a-select
          v-model:value="row.childSkuId"
          :loading="loadingChildren"
          :disabled="!canEditMap"
          :options="options[row.partId]"
          show-search
          option-filter-prop="label"
          placeholder="选择已启用的子规格"
        />
        <RowFields group="mappings" :row="row" :editable="canEditMap" />
      </a-form-item>
    </a-form>
    <template #footer="{ close: requestClose }"
      ><a-space style="display: flex">
        <a-button :disabled="busy" @click="requestClose()">取消</a-button>
        <a-button
          v-if="canMap() && mappedSku?.disabledFlag === true"
          type="primary"
          :loading="busy"
          :disabled="loadingChildren || needsReview"
          @click="act('mapping', mappedSku)"
          >保存</a-button
        >
      </a-space></template
    >
  </RecordPanel>
</template>

<script setup lang="ts">
  import { displayDecimal } from '/@/lib/decimal';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import { computed, inject, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import SkuForm from '/@/components/business/product/sku/form.vue';
  import CreateFields from '/@/components/business/product/sku/create-fields.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { extensionLabel } from '/@/components/business/design/page-design';
  import { provideRowSheet, sheetKey, useRowColumns, type DetailRow } from '/@/components/business/design/row-columns';
  import { skuAccess } from '/@/components/business/product/sku/access';
  import { productBarcodeApi } from '/@/api/business/product/barcode/barcode-api';
  import { amounts, barcodeDetails, labels, periods } from '/@/api/business/product/sku-model';
  import { identity, matchingChildSku, skuLabel, type Item, type Sku, type SetPart, type Combination, type Mapping } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { ENABLE_STATUS_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  const props = defineProps<{ item: Item; colors: Item['colors']; blocked: boolean; skuDrafts?: Sku[]; editable?: boolean }>();
  const emit = defineEmits<{ refresh: []; navigate: [id: string, owner?: string] }>();
  const user = useUserStore();
  const view = (key: string, resource = 'productItem') => user.canViewField(resource, key);
  const edit = (key: string, resource = 'productItem') => user.canEditField(resource, key);
  const item = computed(() => props.item);
  const rowColumns = useRowColumns();
  const skuFields = computed(() => new Map(rowColumns.fields('skus').map((entry) => [entry.field.code, entry])));
  const draftRows = computed(() => new Map(props.skuDrafts?.map((row) => [row.id, row])));
  const itemEnabled = computed(() => view('disabledFlag') && item.value.disabledFlag === false);
  const barcodeAccess = skuAccess('productBarcode', user);
  const barcodeVisible = computed(() => barcodeAccess.view('barcode'));
  const priceAccess = skuAccess('productPrice', user);
  const priceVisible = (key: (typeof amounts)[number] | 'priceApprovedFlag') => priceAccess.view(key) && view(key, 'productSku');
  const visibleDetails = computed(() => barcodeDetails.filter(barcodeAccess.view));
  const searchHint = computed(() => [visibleDetails.value.includes('subItemCode') && '子款号', barcodeVisible.value && '条码', '色号或尺码'].filter(Boolean).join('、'));
  const barcodeForm = shallowRef<InstanceType<typeof SkuForm>>();
  const priceForm = shallowRef<InstanceType<typeof SkuForm>>();
  const canOpenBarcode = computed(() => !item.value.ownerSetId && barcodeAccess.view('itemId'));
  const canOpenPrice = computed(() => !item.value.ownerSetId && priceAccess.view('itemId'));
  const canReviewBarcode = (action: 'approve' | 'revoke') => canOpenBarcode.value && itemEnabled.value && barcodeAccess.allowed(action);
  const newBarcode = computed(() => canOpenBarcode.value && itemEnabled.value && barcodeAccess.can('add') && !barcodeAccess.missing().length);
  async function openSku(action: 'barcode' | 'price' | 'add') {
    if (props.blocked || locked.value) return;
    if (action === 'add') {
      if (newBarcode.value) await barcodeForm.value?.showModal();
      return;
    }
    const row = list.single;
    if (!row || !item.value.skus?.includes(row)) return;
    if (action === 'barcode') await barcodeForm.value?.showModal(row);
    else await priceForm.value?.showModal(row);
  }
  const visibleLabel = (current: Item, sku: Sku) => skuLabel(current, barcodeVisible.value ? sku : { ...sku, barcode: undefined });
  const busy = ref(false);
  const keyword = ref('');
  const pageSize = ref(PAGE_SIZE);
  const page = ref(1);
  const table = ref<{ reset: () => void }>();
  const selected = ref<{ colors?: string; sizes?: string }>({});
  const dimensions = computed(() =>
    (['colors', 'sizes'] as const)
      .filter((key) => view(key))
      .map((key) => ({
        key,
        label: key === 'colors' ? '款色' : '款码',
        items: (item.value[key] || []).map((row) => ({
          id: row.id,
          text: variantName(row),
          title: [row.code, row.name].filter(Boolean).join(' · '),
          disabled: view('disabledFlag', key === 'colors' ? 'productItemColor' : 'productItemSize') && row.disabledFlag,
        })),
      }))
  );
  function toggle(key: 'colors' | 'sizes', id?: string) {
    selected.value[key] = selected.value[key] === id ? undefined : id;
    page.value = 1;
  }
  const state = ref('all');
  function resetFilters() {
    selected.value = {};
    state.value = 'all';
    keyword.value = '';
    page.value = 1;
    table.value?.reset();
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(pageSize.value))) {
        pageSize.value = PAGE_SIZE;
        page.value = 1;
      }
    }
  );
  const candidates = computed(() => {
    const current = item.value;
    if (!view('skus')) return [];
    const term = keyword.value.trim().toLowerCase();
    return (current.skus || []).filter((row) => {
      if (view('colors') && selected.value.colors && row.itemColorId !== selected.value.colors) return false;
      if (view('sizes') && selected.value.sizes && row.itemSizeId !== selected.value.sizes) return false;
      return (
        !term ||
        [
          barcodeVisible.value && row.barcode,
          ...visibleDetails.value.map((field) => row[field]),
          view('colors') && colorName(row.itemColorId),
          view('sizes') && sizeName(row.itemSizeId),
          view('brands') && row.itemBrandId && brandName(row.itemBrandId),
          ...rowColumns.fields('skus').filter((entry) => entry.field.searchable).map((entry) => skuValue(row, entry.field.code)),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(term)
      );
    });
  });
  const stats = computed(() => {
    const tests = [{ key: 'all', text: '全部', match: (_row: Sku) => true }];
    if (view('disabledFlag', 'productSku'))
      tests.push(
        { key: 'enabled', text: '启用', match: (row) => row.disabledFlag === false },
        { key: 'disabled', text: '停用', match: (row) => row.disabledFlag === true }
      );
    if (barcodeAccess.view('barcodeApprovedFlag')) tests.push({ key: 'barcodePending', text: '条码待审', match: (row) => row.barcodeApprovedFlag === false });
    if (priceVisible('priceApprovedFlag')) tests.push({ key: 'pending', text: '价格待审', match: (row) => row.priceApprovedFlag === false });
    return tests.map((entry) => ({ ...entry, count: candidates.value.filter(entry.match).length }));
  });
  const filtered = computed(() => candidates.value.filter((stats.value.find((entry) => entry.key === state.value) || stats.value[0]).match));
  const total = ref(0);
  const pageRows = shallowRef<Sku[]>([]);
  const list = useRecordList(() => pageRows.value, { disabled: () => busy.value });
  function skuPhoto(row: Sku) {
    const color = row.itemColorId && view('colors') ? props.colors?.find((c) => c.id === row.itemColorId) : undefined;
    return color?.garmentFile || color?.imageFile;
  }
  function skuValue(row: Sku, field: string) {
    const entry = skuFields.value.get(field);
    if (entry) {
      const values = (draftRows.value.get(row.id) ?? row).rowExtensions;
      return extensionLabel(entry, values) || '—';
    }
    if (field === 'garmentFile') return skuPhoto(row) ? '有图' : '无图';
    const value = row[field as keyof Sku];
    if (field.endsWith('Price') && typeof value === 'string') return displayDecimal(value);
    if (field === 'itemColorId') return colorName(String(value));
    if (field === 'itemSizeId') return sizeName(String(value));
    if (field === 'itemBrandId') return brandName(String(value || ''));
    if (typeof value === 'boolean') return field === 'disabledFlag' ? (value ? '停用' : '启用') : value ? '已审核' : '未审核';
    return value;
  }
  function variantName(row?: { code: string; name: string }) {
    return row ? [...new Set([row.code, row.name].filter(Boolean))].join(' · ') : '—';
  }
  const colorName = (id: string) => variantName(item.value.colors?.find((c) => c.id === id));
  const sizeName = (id: string) => variantName(item.value.sizes?.find((c) => c.id === id));
  const brandName = (id: string) => (view('name', 'productBrand') ? item.value.brands?.find((c) => c.id === id)?.brandName || '—' : '—');
  const childName = (p: SetPart) => [view('code') && p.childCode, view('name') && p.childName].filter(Boolean).join(' · ') || '子款';
  const statusValue = (off: boolean) => (off ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value);
  const canInitialize = computed(() => {
    const prices = item.value;
    const bySize = new Map(prices.sizes?.map((size) => [size.id, size.outPrice]));
    return prices.skus?.every((sku) => {
      if (sku.subItemCode || sku.priceApprovedFlag || amounts.some((key) => sku[key] != null)) return true;
      return amounts.every((key) => {
        const value = key === 'outPrice' ? bySize.get(sku.itemSizeId) ?? prices.outPrice : prices[key];
        return value == null || edit(key, 'productPriceCreate');
      });
    }) ?? true;
  });
  const canPrice = () =>
    itemEnabled.value &&
    user.hasPermission('product:item:price') && priceVisible('priceApprovedFlag') && amounts.every(priceVisible) &&
    view('sizes') &&
    view('outPrice', 'productItemSize') &&
    amounts.every((k) => view(k) && edit(k, 'productSku') && edit(k, 'productPrice')) && canInitialize.value;
  const canApprove = (approve: boolean) =>
    itemEnabled.value &&
    priceAccess.view('itemColorId') && priceAccess.view('itemSizeId') && (!item.value.splitBrandFlag || priceAccess.view('itemBrandId')) &&
    user.hasPermission('product:item:approve') && user.hasPermission(approve ? 'product:price:approve' : 'product:price:revoke') &&
    edit('priceApprovedFlag', 'productSku') && edit('priceApprovedFlag', 'productPrice') &&
    priceVisible('priceApprovedFlag') && amounts.every(priceVisible) && periods.every(priceAccess.view);
  const statusAllowed = (resource: string) => user.hasPermission('product:item:status') && edit('disabledFlag', resource) &&
    (resource !== 'productSku' || (itemEnabled.value && barcodeAccess.allowed('enable') && (!item.value.splitBrandFlag || barcodeAccess.view('itemBrandId'))));
  const generateAllowed = () =>
    itemEnabled.value &&
    user.hasPermission('product:item:generate') && edit('skus') && view('colors') && view('sizes') && (!item.value?.splitBrandFlag || view('brands')) &&
    ['itemId', 'itemColorId', 'itemSizeId', 'barcode', ...(item.value?.splitBrandFlag ? ['itemBrandId'] : [])]
      .every((key) => view(key, 'productBarcode') && edit(key, 'productBarcodeCreate'));
  const canMap = () => user.hasPermission('product:item:mapping') && view('mappings') && edit('mappings') && view('parts') && view('skus');
  // 已有款色图在草稿移除后保留表头，便于用户清除筛选。只有通用款图时不占用规格列。
  const showColorPhoto = computed(() => {
    if (!view('colors')) return false;
    const used = new Set(item.value.skus?.map((sku) => sku.itemColorId));
    return [props.colors, item.value.colors].some((colors) => colors?.some((c) => c.id && used.has(c.id) && (c.garmentFile || c.imageFile)));
  });
  const allowedColumns = computed(() =>
    [
      { dataIndex: 'garmentFile', title: '款色图', width: 96, visible: showColorPhoto.value },
      { dataIndex: 'barcode', title: '条码', width: 168, visible: barcodeVisible.value },
      { dataIndex: 'subItemCode', title: labels.subItemCode, width: 152, visible: barcodeAccess.view('subItemCode') },
      { dataIndex: 'itemColorId', title: '款色', width: 120, visible: view('colors') },
      { dataIndex: 'itemSizeId', title: '款码', width: 100, visible: view('sizes') },
      {
        dataIndex: 'itemBrandId',
        title: '品牌',
        width: 120,
        visible: view('brands') && view('name', 'productBrand') && !!item.value?.splitBrandFlag,
      },
      { dataIndex: 'barcodeApprovedFlag', title: labels.barcodeApprovedFlag, width: 128, visible: barcodeAccess.view('barcodeApprovedFlag') },
      { dataIndex: 'priceApprovedFlag', title: '价格审核', width: 142, visible: priceVisible('priceApprovedFlag') },
      { dataIndex: 'disabledFlag', title: '状态', width: 100, visible: view('disabledFlag', 'productSku') },
      { dataIndex: 'tagPrice', title: '吊牌价', width: 115, visible: priceVisible('tagPrice') },
      { dataIndex: 'outPrice', title: '出货价', width: 115, visible: priceVisible('outPrice') },
      { dataIndex: 'costPrice', title: '成本价', width: 115, visible: priceVisible('costPrice') },
      { dataIndex: 'effectiveFrom', title: '生效日期', width: 138, visible: priceAccess.view('effectiveFrom') },
      { dataIndex: 'effectiveTo', title: '失效日期（含）', width: 154, visible: priceAccess.view('effectiveTo') },
      ...visibleDetails.value.filter((key) => key !== 'subItemCode').map((key) => ({ dataIndex: key, title: labels[key], width: 168, visible: true })),
      ...rowColumns.columns('skus').map((column) => ({
        ...column, visible: true,
        headerValue: column.headerValue && ((row: DetailRow) => column.headerValue!(row.id && draftRows.value.get(row.id) || row)),
      })),
    ].filter((c) => c.visible)
  );
  // 款号、可见字段或公司列变更后，按新的授权列集重新合并个人设置。
  const columnKey = computed(() => JSON.stringify(allowedColumns.value.map(({ dataIndex, title }) => [dataIndex, title])));
  const saved = ref<typeof allowedColumns.value>();
  watch(columnKey, () => { saved.value = undefined; }, { flush: 'sync' });
  const columns = computed({
    get: () => (saved.value || allowedColumns.value).filter((c) => allowedColumns.value.some((a) => a.dataIndex === c.dataIndex)),
    set: (val) => {
      saved.value = val;
    },
  });
  const needsReview = ref(false);
  const generating = ref(false);
  const defaults = ref<DetailRow>({});
  const createFields = shallowRef<InstanceType<typeof CreateFields>>();
  const manual = ref<Combination[]>([]);
  const itemBrandIds = ref<string[]>([]);
  const canSelectBrands = computed(() => !!item.value.splitBrandFlag && view('splitBrandFlag') && view('brands') &&
    view('name', 'productBrand') && user.hasPermission('product:brand:query') &&
    view('itemBrandId', 'productBarcode') && edit('itemBrandId', 'productBarcodeCreate'));
  const brandOptions = computed(() => canSelectBrands.value
    ? (item.value.brands ?? []).flatMap((brand) => brand.id && brand.brandName ? [{ value: brand.id, label: brand.brandName }] : [])
    : []);
  const manualBrands = computed(() => brandOptions.value.filter(({ value }) => !itemBrandIds.value.length || itemBrandIds.value.includes(value)));
  watch(itemBrandIds, () => {
    for (const row of manual.value) {
      if (row.itemBrandId && !manualBrands.value.some((option) => option.value === row.itemBrandId)) row.itemBrandId = undefined;
    }
  });
  const manualSelection = ref<boolean[]>([]);
  function removeManual() {
    manual.value = manual.value.filter((_, i) => !manualSelection.value[i]);
    manualSelection.value = [];
  }
  const manualAllowed = computed(() => view('disabledFlag', 'productItemColor') && view('disabledFlag', 'productItemSize') &&
    view('splitBrandFlag') && (!item.value.splitBrandFlag || canSelectBrands.value));
  const mapping = ref(false);
  const mappedSku = shallowRef<Sku>();
  const loadingChildren = ref(false);
  const mappingDraft = ref<{ id: string; ownerSetId?: string | null; skuId: string; mappings: Mapping[] }>();
  const partLabels = computed(() => new Map(item.value.parts?.map((part) => [part.id, childName(part) + ' × ' + part.quantity])));
  const canEditMap = computed(() => mapping.value && !props.blocked && !busy.value && !needsReview.value &&
    !loadingChildren.value && mappedSku.value?.disabledFlag === true && canMap());
  const canMatch = computed(() => view('colors') && view('sizes') && view('splitBrandFlag') && view('disabledFlag', 'productSku') &&
    (!item.value.splitBrandFlag || (view('brands') && view('name', 'productBrand') && user.hasPermission('product:brand:query'))));
  const suggestions = ref<Record<string, string>>({});
  const matchingRows = computed(() => mappingDraft.value?.mappings.filter((row) => !row.childSkuId && suggestions.value[row.partId]) ?? []);
  function completeMatches() {
    if (!canEditMap.value || !canMatch.value) return;
    for (const row of matchingRows.value) row.childSkuId = suggestions.value[row.partId];
  }
  const parentSheet = inject(sheetKey, undefined);
  provideRowSheet(
    () => mapping.value && mappingDraft.value ? mappingDraft.value : parentSheet?.current() ?? item.value,
    (key) => key === 'mappings' ? canEditMap.value : !mapping.value && !!parentSheet?.writable(key),
    () => item.value
  );
  const options = ref<Record<string, { value: string; label: string }[]>>({});
  const session = captureSession();
  function refresh() {
    if (!props.blocked && !busy.value) emit('refresh');
    else if (props.blocked) message.warning('请先保存款号修改再刷新');
  }
  function showGeneration() {
    if (props.blocked || !generateAllowed()) return;
    manual.value = [];
    itemBrandIds.value = [];
    defaults.value = {};
    manualSelection.value = [];
    generating.value = true;
  }
  async function openMapping(sku: Sku) {
    const current = item.value;
    if (props.blocked || !current || !view('parts') || !view('mappings') || !view('skus')) return;
    mappedSku.value = sku;
    const previous = new Map(current.mappings?.filter((row) => row.setSkuId === sku.id).map((row) => [row.partId, row]));
    mappingDraft.value = {
      id: current.id, ownerSetId: current.ownerSetId, skuId: sku.id,
      mappings: (current.parts ?? []).flatMap(({ id }) => {
        if (!id) return [];
        const before = previous.get(id);
        return [{ ...before, partId: id, childSkuId: before?.childSkuId ?? '', rowExtensions: { ...before?.rowExtensions } }];
      }),
    };
    const draft = mappingDraft.value;
    suggestions.value = {};
    options.value = {};
    mapping.value = true;
    loadingChildren.value = true;
    try {
      for (const part of current.parts || []) {
        if (!part.id || !part.childItemId) continue;
        const child = (await itemApi.detail(part.childItemId, part.ownerSetId)).data;
        if (current !== item.value || mappingDraft.value !== draft || !mapping.value || !isCurrentSession(session)) return;
        const suggested = canMatch.value && matchingChildSku(current, sku, child);
        if (suggested) suggestions.value[part.id] = suggested;
        options.value[part.id] = (child.skus || [])
          .filter((s) => s.disabledFlag === false || previous.get(part.id!)?.childSkuId === s.id)
          .map((s) => ({ value: s.id, label: visibleLabel(child, s) }));
      }
    } catch (e) {
      if (mappingDraft.value === draft && isCurrentSession(session) && !isStaleSessionError(e)) {
        mapping.value = false;
        errorReporter.captureError(e);
      }
    } finally {
      if (mappingDraft.value === draft) loadingChildren.value = false;
    }
  }
  async function act(action: 'price' | 'itemStatus' | 'generate' | 'mapping', sku?: Sku) {
    const current = item.value;
    if (
      busy.value ||
      !current ||
      props.blocked ||
      needsReview.value ||
      !isCurrentSession(session) ||
      !user.hasPermission('product:item:query') ||
      !view('skus') ||
      (sku && !current.skus?.includes(sku))
    )
      return;
    busy.value = true;
    const id = identity(current);
    let notice = '已更新';
    try {
      if (action === 'generate' && generateAllowed()) {
        if (itemBrandIds.value.some((id) => !brandOptions.value.some((option) => option.value === id)))
          return message.warning('生成品牌已变化，请重新选择');
        if (manual.value.some((m) => !m.itemColorId || !m.itemSizeId || !m.barcode || (current.splitBrandFlag && !m.itemBrandId)))
          return message.warning('请完整填写外部条码和组合');
        if (manual.value.length && (!manualAllowed.value || (current.splitBrandFlag &&
          manual.value.some((m) => !manualBrands.value.some((option) => option.value === m.itemBrandId)))))
          return message.warning('外部条码的组合须属于本次生成范围');
        const extra = createFields.value?.validate();
        if (!extra) return;
        const { data } = await itemApi.generate(id, manual.value.length ? manual.value : undefined, extra.rowExtensions,
          itemBrandIds.value.length ? [...itemBrandIds.value] : undefined);
        notice = data ? '已新增 ' + data + ' 个规格' : '现有组合已齐全';
      } else if (action === 'price' && canPrice()) {
        const { data } = await itemApi.prices(id);
        notice = '已更新 ' + data + ' 个规格的价格';
      } else if (action === 'itemStatus' && statusAllowed('productItem') && typeof current.disabledFlag === 'boolean') {
        await itemApi.status(id, !current.disabledFlag);
      } else if (action === 'mapping' && canMap() && sku?.disabledFlag === true && !loadingChildren.value) {
        const draft = mappingDraft.value;
        if (!mapping.value || draft?.skuId !== sku.id || draft.id !== current.id) return;
        const mappings: Mapping[] = draft.mappings.map(({ id, version, partId, childSkuId }) =>
          ({ ...(id ? { id, version } : {}), partId, childSkuId }));
        if (!mappings.length || mappings.some((m) => !m.childSkuId)) return message.warning('每个组成均需指定子规格');
        const issue = rowColumns.missing(draft, current, (key) => key === 'mappings');
        if (issue) return message.warning(issue.message);
        rowColumns.prepare('mappings', draft, current, mappings);
        await itemApi.map(id, sku.id, mappings);
      } else return;
      if (!isCurrentSession(session)) return;
      generating.value = mapping.value = false;
      message.success(notice);
      busy.value = false;
      emit('refresh');
    } catch (e) {
      if (isCurrentSession(session) && !isStaleSessionError(e)) {
        errorReporter.captureError(e);
        if (action === 'generate' || action === 'mapping') {
          const { code } = readSaveFailure(e);
          needsReview.value = !code || code === 30038 || code === 30004;
        } else {
          busy.value = false;
          emit('refresh');
        }
      }
    } finally {
      busy.value = false;
    }
  }
  type SkuFlag = 'disabledFlag' | 'priceApprovedFlag' | 'barcodeApprovedFlag';
  const eligible = (key: SkuFlag, next: boolean) => list.targets.filter((row) =>
    row[key] === !next && (!row.subItemCode || (key === 'priceApprovedFlag' ? priceAccess : barcodeAccess).view('subItemCode')));
  async function batch(key: SkuFlag, next: boolean) {
    const current = item.value;
    if (!current || busy.value || props.blocked) return;
    const status = key === 'disabledFlag';
    const barcode = key === 'barcodeApprovedFlag';
    let reload = false;
    let version = current.version;
    await runRecordBatch({
      rows: eligible(key, next),
      busy,
      action: status ? (next ? '停用' : '启用') : (next ? '审核' : '撤审') + (barcode ? '条码' : '价格'),
      label: (row) => visibleLabel(current, row),
      async execute(row) {
        // 上一条写入会推进聚合版本。重读并校验下一行，遇到外部并发写立即停止。
        const latest = version === current.version ? current : (await itemApi.detail(current.id, current.ownerSetId)).data;
        const sku = latest.skus?.find((s) => s.id === row.id);
        if (
          !isCurrentSession(session) ||
          current !== item.value ||
          !user.hasPermission('product:item:query') ||
          !view('skus') ||
          (barcode ? !barcodeAccess.view(key) : !view(key, 'productSku')) ||
          latest.version !== version ||
          !sku ||
          sku.version !== row.version ||
          sku[key] !== !next
        )
          throw new Error('规格已变化');
        if (barcode) {
          const action = next ? 'approve' : 'revoke';
          if (!canReviewBarcode(action)) throw new Error('审码权限已变化');
          await productBarcodeApi[action]({ id: sku.id, itemId: current.id, version: sku.version });
        } else if (status && statusAllowed('productSku')) await itemApi.skuStatus(identity(latest), row.id, next);
        else if (!status && canApprove(next)) await itemApi.approval(identity(latest), row.id, next);
        else throw new Error('操作权限已变化');
        version++;
      },
      refresh() { reload = true; },
    });
    if (reload && isCurrentSession(session) && current === item.value) refresh();
  }
  watch([generating, mapping], ([gen, map]) => {
    if (!gen && !map && needsReview.value) emit('refresh');
  });
  const locked = computed(() => !!barcodeForm.value?.open || !!priceForm.value?.open || busy.value || generating.value || mapping.value || list.previewOpen);
  defineExpose({ locked });
</script>
<style scoped>
  .sku-summary {
    padding: 6px 12px;
    background: color-mix(in srgb, var(--record-primary) 4%, var(--record-panel-bg));
    border-radius: 6px;
    margin-bottom: 12px;
  }
  .sku-line,
  .sku-choices {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }
  .sku-line {
    padding: 4px 0;
  }
  .sku-line > span:first-child {
    min-width: 68px;
    opacity: 0.75;
    font-size: 13px;
  }
  .sku-choices {
    flex: 1;
    max-height: 96px;
    overflow: auto;
  }
  .sku-choices button {
    background: var(--record-panel-bg);
    color: inherit;
    font-size: 13px;
    padding: 3px 9px;
    min-height: 26px;
    border: 1px solid var(--record-border);
    border-radius: 4px;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .sku-choices small {
    margin-left: 6px;
    color: var(--record-danger);
  }
  .sku-choices button:hover,
  .sku-choices button[aria-pressed='true'] {
    border-color: var(--record-primary);
    color: var(--record-primary);
  }
  .sku-choices b {
    margin-left: 4px;
  }
  .sku-line :deep(.ant-input-search) {
    width: 190px;
  }
  .sku-line :deep(.ant-btn-link) {
    padding: 0;
  }
  .sku-section .table-btn-block.sku-actions {
    flex-wrap: nowrap;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
  }
  .sku-section .table-operate-block {
    flex: 1;
    min-width: 0;
  }
  .sku-section .table-operate-block :deep(.ant-btn) {
    padding-inline: 10px;
    margin: 0;
  }
  .sku-section .table-setting-block {
    flex: none;
  }
  @container (min-width: 610px) {
    .sku-summary.compact {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: 12px;
    }
    .sku-summary.compact > :not(.sku-dimension) {
      grid-column: 1/-1;
    }
    .sku-summary.compact .sku-dimension:only-of-type {
      grid-column: 1/-1;
    }
  }
  @container (max-width: 680px) {
    .sku-line .sku-choices {
      flex-basis: calc(100% - 80px);
    }
    .sku-line :deep(.ant-input-search) {
      flex: 1;
    }
  }
  .barcode-line {
    margin-top: 12px;
  }
  .barcode-line .ant-select {
    width: 100%;
  }
</style>
