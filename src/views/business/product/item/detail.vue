<template>
  <a-spin :spinning="busy">
    <div class="sku-section">
      <div v-if="view('parts') && item.parts?.length" class="sku-line">
        <span>套装组成</span>
        <template v-for="part in item.parts" :key="part.id">
          <a-button v-if="part.childItemId && (!part.ownerSetId || part.ownerSetId === item.id) && canQueryItem(user)"
            :title="referenceText(partsSource.columns.value, part) || undefined" :disabled="locked" @click="emit('navigate', part.childItemId, part.ownerSetId ?? undefined)">
            {{ childName(part) }} × {{ part.quantity }} · {{ part.ownerSetId ? '内建子款' : '独立款' }}
          </a-button>
          <a-tag v-else>{{ childName(part) }} × {{ part.quantity }}</a-tag>
        </template>
      </div>
      <div class="sku-summary" :class="{ compact: compactDimensions }" aria-label="规格概览">
        <div v-for="group in dimensions" :key="group.key" class="sku-line sku-dimension">
          <span>{{ group.label }} · {{ group.items.length }}</span>
          <div class="sku-choices">
            <button
              v-for="option in group.items"
              :key="option.id"
              type="button"
              :aria-pressed="selected[group.key] === option.id"
              :title="[option.title, option.reference].filter(Boolean).join('\u3000')"
              :aria-description="option.reference || undefined"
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
          <a-space wrap :size="[6, 8]">
            <EnableSwitch
              v-if="item.ownerSetId && typeof item.disabledFlag === 'boolean' && statusAllowed('productItem')"
              :value="statusValue(item.disabledFlag)"
              confirm-message="确认变更内建子款启停状态？"
              :disabled="blocked || busy"
              @change="act('itemStatus')"
            />
            <a-button data-design-button="生成规格" v-if="generateAllowed()" type="primary" :disabled="!scopeSupported || locked || blocked" @click="showScope('generate')">生成规格</a-button>
            <a-button v-if="canPrice()" data-design-button="更新未审核价格" :disabled="!scopeSupported || blocked || locked || !item.skus?.length"
              @click="showScope('price')">更新未审核价格</a-button>
            <a-button data-design-button="规格详情" :disabled="!list.single || busy" @click="list.single && list.open(list.single)">规格详情</a-button>
            <a-button v-if="skuSource.failed.value || partsSource.failed.value" :loading="skuSource.loading.value || partsSource.loading.value"
              @click="retrySource">重新读取档案字段</a-button>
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
          <TableOperator
            :key="columnKey"
            :show-fullscreen="false"
            v-model="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_ITEM_SKUS"
            :refresh="refresh"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="!itemEnabled" type="info" show-icon message="款号未启用或无法核对状态，暂不可生成规格、变更规格状态或处理价格。" />
      <a-alert v-if="!scopeSupported && (generateAllowed() || canPrice())" type="warning" show-icon
        message="当前服务尚未确认支持按勾选范围处理。为避免整款写入，暂不能批量生成规格或更新价格，请在服务升级后刷新详情。" />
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
        :columns="tableColumns"
        :pin-leading="skuIdentity"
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
          <span v-else-if="column.dataIndex === 'itemBrandId'" class="sku-value">{{ brandName(text) }}</span>
          <template v-else-if="column.dataIndex === 'disabledFlag' && typeof text === 'boolean'">
            <a-tag :color="text ? 'default' : 'green'">{{ text ? '停用' : '启用' }}</a-tag>
          </template>
          <template v-else-if="amounts.includes(column.dataIndex)">
            <button v-if="priceEntryAllowed && !blocked && !locked" type="button" class="sku-price"
              :title="'打开规格价格 · ' + column.title" :aria-label="'打开规格价格，' + column.title + ' ' + displayDecimal(text)"
              @click.stop="openSku('price', record)" @dblclick.stop>{{ displayDecimal(text) }}</button>
            <span v-else class="sku-value">{{ displayDecimal(text) }}</span>
          </template>
          <template v-else-if="periods.includes(column.dataIndex)">{{ text || '—' }}</template>
          <template v-else-if="(column.dataIndex === 'priceApprovedFlag' || column.dataIndex === 'barcodeApprovedFlag') && typeof text === 'boolean'">
            <a-tag :color="text ? 'green' : 'orange'">{{ text ? '已审核' : '未审核' }}</a-tag>
          </template>
        </template>
      </RecordTable>
      <RecordPreview :list="list" :columns="previewColumns" title="货品规格">
        <template v-if="skuDetail.failed.value" #children>
          <a-button :loading="skuDetail.loading.value" @click="skuDetail.reload()">重新读取档案字段</a-button>
        </template>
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
  <SkuForm v-if="canOpenBarcode" ref="barcodeForm" module="productBarcode" :fixed-item-id="item.id" :sku-rows="item.skus" @reload-list="refreshItemAfterSave" />
  <SkuForm v-if="canOpenPrice" ref="priceForm" module="productPrice" :fixed-item-id="item.id" :sku-rows="item.skus" @reload-list="refreshItemAfterSave" />
  <SkuScope v-if="scopeAction"
    :mode="scopeAction"
    :item="item"
    :initial="list.selected"
    :allowed="scopeAction === 'generate' ? generateAllowed() : canPrice()"
    :blocked="blocked"
    :refresh-saved="refreshItemAfterSave"
    @close="closeScope"
  />
  <RecordPanel
    ref="mappingPanel"
    v-model:open="mapping"
    :draft="mappingDraft"
    :dirty="mappingDirty"
    :change-labels="{ mappings: '子规格对照' }"
    :save-changes="!needsReview && canMap() && mappedSku?.disabledFlag === true ? () => act('mapping', mappedSku) : undefined"
    title="套装规格对照"
    :busy="busy"
  >
    <a-alert v-if="savedUnread" type="warning" message="子规格对照已保存，未能核对最新对照。请关闭后刷新款号再操作。" />
    <a-alert v-else-if="needsReview && !mappedSku" type="warning" message="当前对照操作权限已变化，请关闭后刷新款号核对。" />
    <a-alert v-else-if="needsReview" type="warning" message="保存结果需核对，请保留需要的内容，关闭后刷新规格再操作。" />
    <a-alert v-if="mappedSku && mappedSku.disabledFlag !== true" type="info" message="只允许为停用的套装规格调整对照。" show-icon />
    <a-form v-if="mapping && mappingDraft" data-change-field="mappings" layout="vertical">
      <a-space wrap>
        <a-button v-if="canEditMap && canMatch" :disabled="!matchingRows.length" @click="completeMatches">
          按同色同码补齐空项（{{ matchingRows.length }}）
        </a-button>
        <RowSettings group="mappings" :disabled="busy || loadingChildren || needsReview" />
        <a-button v-if="childFields.failed.value" :loading="childFields.loading.value" @click="childFields.reload()">重新读取子规格档案字段</a-button>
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
          :title="childFields.summary(row.partId, row.childSkuId)"
        >
          <template #option="entry">
            <span class="child-choice" :title="[entry.label, entry.reference].filter(Boolean).join('\u3000')">
              {{ entry.label }}<small v-if="entry.reference">{{ entry.reference }}</small>
            </span>
          </template>
        </a-select>
        <small class="child-reference" v-if="childFields.summary(row.partId, row.childSkuId)">{{ childFields.summary(row.partId, row.childSkuId) }}</small>
        <RowFields group="mappings" :row="row" :editable="canEditMap" />
      </a-form-item>
    </a-form>
    <template #footer="{ close: requestClose }"
      ><a-space style="display: flex">
        <a-button :disabled="busy" @click="requestClose()">{{ mappingDirty ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="canMap() && mappedSku?.disabledFlag === true"
          type="primary"
          :loading="busy"
          :disabled="!canEditMap || !mappingDirty"
          @click="act('mapping', mappedSku)"
          >保存</a-button
        >
      </a-space></template
    >
  </RecordPanel>
</template>

<script setup lang="ts">
  import { canQueryItem, canReadItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { displayDecimal } from '/@/lib/decimal';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { captureRows } from '/@/views/business/product/item/components/saved-position';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import { computed, inject, nextTick, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import SkuForm from '/@/components/business/product/sku/form.vue';
  import SkuScope from './components/sku-scope.vue';
  import { referenceText, useSkuReferences } from './components/variant-reference';
  import { childChoices, useChildChoices } from './components/child-sku-options';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { designKey, extensionLabel } from '/@/components/business/design/page-design';
  import { provideRowSheet, sheetKey, useRowColumns, type DetailRow } from '/@/components/business/design/row-columns';
  import { skuAccess } from '/@/components/business/product/sku/access';
  import { productBarcodeApi } from '/@/api/business/product/barcode/barcode-api';
  import { amounts, barcodeDetails, labels, periods } from '/@/api/business/product/sku-model';
  import { identity, matchingChildSku, skuLabel, type Item, type Sku, type SetPart, type Mapping } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { ENABLE_STATUS_ENUM, PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  const props = withDefaults(defineProps<{
    item: Item; colors: Item['colors']; blocked: boolean; skuDrafts?: Sku[]; editable?: boolean; refreshSaved?: () => Promise<boolean>;
    active?: boolean;
  }>(), { active: true });
  const emit = defineEmits<{ refresh: []; navigate: [id: string, owner?: string] }>();
  const user = useUserStore();
  const view = (key: string, resource = 'productItem') => user.canViewField(resource, key);
  const edit = (key: string, resource = 'productItem') => user.canEditField(resource, key);
  const item = computed(() => props.item);
  const design = inject(designKey, undefined);
  const rowColumns = useRowColumns(design);
  const skuFields = computed(() => new Map(rowColumns.fields('skus').map((entry) => [entry.field.code, entry])));
  const draftRows = computed(() => new Map(props.skuDrafts?.map((row) => [row.id, row])));
  const itemEnabled = computed(() => view('disabledFlag') && item.value.disabledFlag === false);
  const scopeSupported = computed(() => item.value.skuScopeSupported === true && Array.isArray(item.value.skus));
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
  const priceEntryAllowed = computed(() => canOpenPrice.value && !design?.designing.value &&
    !design?.schema.value?.appearance.buttons.includes('详情·规格价格'));
  const canReviewBarcode = (action: 'approve' | 'revoke') => canOpenBarcode.value && itemEnabled.value && barcodeAccess.allowed(action);
  const newBarcode = computed(() => canOpenBarcode.value && itemEnabled.value && barcodeAccess.can('add') && !barcodeAccess.missing().length);
  async function openSku(action: 'barcode' | 'price' | 'add', target?: Sku) {
    if (props.blocked || locked.value) return;
    if (action === 'add') {
      if (newBarcode.value) await barcodeForm.value?.showModal();
      return;
    }
    if (action === 'price' ? !priceEntryAllowed.value : !canOpenBarcode.value) return;
    // 价格单元格始终进入所点规格，保留批量勾选。翻页或刷新后的旧行不能回退到勾选行。
    const row = target ? pageRows.value.find((entry) => entry.id === target.id && entry.version === target.version) : list.single;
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
          reference: key === 'colors' ? skuSource.colorText(row) : skuSource.sizeText(row),
          disabled: view('disabledFlag', key === 'colors' ? 'productItemColor' : 'productItemSize') && row.disabledFlag,
        })),
      }))
  );
  const compactDimensions = computed(() => dimensions.value.every((group) => group.items.length <= 4));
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
  const skuLink = {
    item: () => item.value, axis: (row: Sku) => row, sku: (row: Sku) => row.id,
    barcode: () => barcodeVisible.value, price: () => amounts.some(priceVisible) || priceVisible('priceApprovedFlag'),
  };
  const skuDetail = useSkuReferences<Sku>({
    ...skuLink, rows: () => list.current ? [list.current] : [],
    view: 'detail', enabled: () => props.active && list.previewOpen,
  });
  const partsSource = useReferenceFields<SetPart>({
    source: 'productItem', label: '子款', slot: 'child', rows: () => item.value.parts ?? [],
    id: (row) => !row.ownerSetId || row.ownerSetId === item.value.id ? row.childItemId : undefined,
    enabled: () => props.active && view('parts') && view('skus') && (view('code') || view('name')) &&
      canQueryItem(user) && !!item.value.parts?.length,
  });
  function retrySource() {
    if (skuSource.failed.value) void skuSource.reload();
    if (partsSource.failed.value) void partsSource.reload();
  }
  let afterSave: (() => void) | undefined;
  watch(busy, (active) => {
    if (active || !afterSave) return;
    afterSave();
    afterSave = undefined;
  }, { flush: 'post' });
  function capturePosition() {
    const itemId = item.value.id;
    const restore = captureRows(list, pageRows.value, (row) => row.id, (row) => row.id);
    return () => {
      const apply = () => {
        if (item.value.id === itemId && view('skus')) restore(pageRows.value);
      };
      if (busy.value) afterSave = apply;
      else apply();
    };
  }
  watch(total, (count) => {
    page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize.value)));
  });
  watch(item, (next) => {
    if (!next.colors?.some((row) => row.id === selected.value.colors)) selected.value.colors = undefined;
    if (!next.sizes?.some((row) => row.id === selected.value.sizes)) selected.value.sizes = undefined;
  });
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
  const canPrice = () =>
    itemEnabled.value && view('splitBrandFlag') && typeof item.value.splitBrandFlag === 'boolean' &&
    user.hasPermission('product:item:price') && priceVisible('priceApprovedFlag') && amounts.every(priceVisible) &&
    priceAccess.view('itemColorId') && priceAccess.view('itemSizeId') && (!item.value.splitBrandFlag || priceAccess.view('itemBrandId')) &&
    view('outPrice', 'productItemSize') &&
    amounts.every((key) => view(key) && edit(key, 'productSku') && edit(key, 'productPrice'));
  const canApprove = (approve: boolean) =>
    itemEnabled.value &&
    priceAccess.view('itemColorId') && priceAccess.view('itemSizeId') && (!item.value.splitBrandFlag || priceAccess.view('itemBrandId')) &&
    user.hasPermission('product:item:approve') && user.hasPermission(approve ? 'product:price:approve' : 'product:price:revoke') &&
    edit('priceApprovedFlag', 'productSku') && edit('priceApprovedFlag', 'productPrice') &&
    priceVisible('priceApprovedFlag') && amounts.every(priceVisible) && periods.every(priceAccess.view);
  const statusAllowed = (resource: string) => user.hasPermission('product:item:status') && edit('disabledFlag', resource) &&
    (resource !== 'productSku' || (itemEnabled.value && barcodeAccess.allowed('enable') && (!item.value.splitBrandFlag || barcodeAccess.view('itemBrandId'))));
  const generateAllowed = () =>
    itemEnabled.value && view('splitBrandFlag') && typeof item.value.splitBrandFlag === 'boolean' &&
    user.hasPermission('product:item:generate') && edit('skus') && barcodeAccess.view('subItemCode') &&
    view('disabledFlag', 'productItemColor') && view('disabledFlag', 'productItemSize') &&
    (['itemId', 'itemColorId', 'itemSizeId', 'barcode', ...(item.value.splitBrandFlag ? ['itemBrandId' as const] : [])] as const)
      .every((key) => barcodeAccess.view(key) && edit(key, 'productBarcodeCreate'));
  const canMap = () => user.hasPermission('product:item:mapping') && view('mappings') && edit('mappings') && view('parts') && view('skus');
  // 已有款色图在草稿移除后保留表头，便于用户清除筛选。只有通用款图时不占用规格列。
  const showColorPhoto = computed(() => {
    if (!view('colors')) return false;
    const used = new Set(item.value.skus?.map((sku) => sku.itemColorId));
    return [props.colors, item.value.colors].some((colors) => colors?.some((c) => c.id && used.has(c.id) && (c.garmentFile || c.imageFile)));
  });
  const skuIdentity = ['itemColorId', 'itemSizeId', 'itemBrandId', 'barcode'] as const;
  const showBrand = computed(() => view('brands') && view('name', 'productBrand') && !!item.value?.splitBrandFlag);
  // 八列齐全时保留色码和条码的阅读宽度。品牌及三价收紧后，含勾选、边框及滚动条共 1078px。
  const compactPrices = computed(() => showColorPhoto.value && showBrand.value && view('sizes') && barcodeVisible.value && amounts.every(priceVisible));
  const allowedColumns = computed(() =>
    [
      { dataIndex: 'itemColorId', title: '款色', width: 176, visible: view('colors') },
      { dataIndex: 'itemSizeId', title: '款码', width: 152, visible: view('sizes') },
      {
        dataIndex: 'itemBrandId',
        title: '品牌',
        width: compactPrices.value ? 96 : 120,
        visible: showBrand.value,
      },
      { dataIndex: 'barcode', title: '条码', width: 182, visible: barcodeVisible.value },
      { dataIndex: 'garmentFile', title: '款色图', width: 98, visible: showColorPhoto.value },
      ...amounts.map((key) => ({
        dataIndex: key, title: labels[key], width: compactPrices.value ? 102 : 120, align: 'right' as const, visible: priceVisible(key),
      })),
      { dataIndex: 'disabledFlag', title: '状态', width: 100, visible: view('disabledFlag', 'productSku') },
      { dataIndex: 'priceApprovedFlag', title: '价格审核', width: 128, visible: priceVisible('priceApprovedFlag') },
      { dataIndex: 'barcodeApprovedFlag', title: labels.barcodeApprovedFlag, width: 128, visible: barcodeAccess.view('barcodeApprovedFlag') },
      { dataIndex: 'subItemCode', title: labels.subItemCode, width: 152, visible: barcodeAccess.view('subItemCode') },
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
    get: () => permittedColumns(saved.value || allowedColumns.value, (column) => allowedColumns.value.some((a) => a.dataIndex === column.dataIndex)),
    set: (val) => {
      saved.value = val;
    },
  });
  // 个人偏好只保存来源列的排列与宽度。筛选或回读后不能复用上一批数据的取值函数。
  const { columns: tableColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => combined.value,
  );
  const skuSource = useSkuReferences<Sku>({
    ...skuLink, dimensions: true, rows: () => filtered.value, enabled: () => props.active,
    visible: referenceVisible,
    barcode: () => skuLink.barcode() && referenceVisible('barcode'),
    price: () => skuLink.price() && referenceVisible('priceApprovedFlag', ...amounts),
  });
  const combined = computed(() => {
    const base = columns.value;
    const firstDetail = base.findIndex((column) => !skuIdentity.some((key) => key === column.dataIndex));
    const afterIdentity = firstDetail === -1 ? base.length : firstDetail;
    return [...base.slice(0, afterIdentity), ...skuSource.columns.value, ...base.slice(afterIdentity)];
  });
  const previewColumns = computed(() => [...columns.value, ...skuDetail.columns.value]);
  const needsReview = ref(false);
  const savedUnread = ref(false);
  const mappingPanel = ref<InstanceType<typeof RecordPanel>>();
  const mappingBaseline = ref('');
  const scopeAction = ref<'generate' | 'price'>();
  const mapping = ref(false);
  const mappedSku = shallowRef<Sku>();
  const loadingChildren = ref(false);
  const mappingDraft = ref<{ id: string; ownerSetId?: string | null; skuId: string; mappings: Mapping[] }>();
  const mappingDirty = computed(() => mapping.value && !!mappingDraft.value && !savedUnread.value && draftValue(mappingDraft.value) !== mappingBaseline.value);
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
  const childFields = useChildChoices(() => props.active && mapping.value && !!mappingDraft.value, () => barcodeVisible.value);
  const { options, candidates: childCandidates } = childFields;
  watch(mapping, (open) => { if (!open) childCandidates.value = {}; });
  const session = captureSession();
  async function refreshItemAfterSave() {
    if (!isCurrentSession(session)) return false;
    if (props.refreshSaved) return props.refreshSaved();
    emit('refresh');
    return false;
  }
  function refresh() {
    if (!props.blocked && !busy.value) emit('refresh');
    else if (props.blocked) message.warning('请先保存款号修改再刷新');
  }
  function showScope(mode: 'generate' | 'price') {
    if (!scopeSupported.value || locked.value || props.blocked || !isCurrentSession(session) || !(mode === 'generate' ? generateAllowed() : canPrice())) return;
    scopeAction.value = mode;
  }
  function closeScope(reload: boolean) {
    scopeAction.value = undefined;
    if (reload && isCurrentSession(session)) emit('refresh');
  }
  function fillMapping(current: Item, sku: Sku) {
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
    mappingBaseline.value = draftValue(mappingDraft.value);
    return previous;
  }
  async function openMapping(sku: Sku) {
    const current = item.value;
    if (props.blocked || !current || !view('parts') || !view('mappings') || !view('skus')) return;
    needsReview.value = false;
    savedUnread.value = false;
    const previous = fillMapping(current, sku);
    const draft = mappingDraft.value;
    suggestions.value = {};
    childCandidates.value = {};
    mapping.value = true;
    loadingChildren.value = true;
    const choices: typeof childCandidates.value = {};
    try {
      for (const part of current.parts || []) {
        if (!part.id || !part.childItemId) continue;
        const child = (await itemApi.detail(part.childItemId, part.ownerSetId)).data;
        if (current !== item.value || mappingDraft.value !== draft || !mapping.value || !isCurrentSession(session)) return;
        if (!canReadItem(user, child) || child.id !== part.childItemId || (child.ownerSetId ?? null) !== (part.ownerSetId ?? null)) {
          needsReview.value = true;
          return;
        }
        const suggested = canMatch.value && matchingChildSku(current, sku, child);
        if (suggested) suggestions.value[part.id] = suggested;
        choices[part.id] = childChoices(child, previous.get(part.id)?.childSkuId);
      }
      childCandidates.value = choices;
    } catch (e) {
      if (mappingDraft.value === draft && isCurrentSession(session) && !isStaleSessionError(e)) {
        mapping.value = false;
        errorReporter.captureError(e);
      }
    } finally {
      if (mappingDraft.value === draft) loadingChildren.value = false;
    }
  }
  async function act(action: 'itemStatus' | 'mapping', sku?: Sku) {
    const current = item.value;
    if (
      busy.value ||
      !current ||
      props.blocked ||
      needsReview.value ||
      !isCurrentSession(session) ||
      !canQueryItem(user) ||
      !view('skus') ||
      (sku && !current.skus?.includes(sku))
    )
      return;
    busy.value = true;
    const id = identity(current);
    let mappingSaved = false;
    try {
      if (action === 'itemStatus' && statusAllowed('productItem') && typeof current.disabledFlag === 'boolean') {
        await itemApi.status(id, !current.disabledFlag);
      } else if (action === 'mapping' && canMap() && sku?.disabledFlag === true && !loadingChildren.value) {
        const draft = mappingDraft.value;
        if (!mapping.value || !mappingDirty.value || draft?.skuId !== sku.id || draft.id !== current.id) return false;
        const mappings: Mapping[] = draft.mappings.map(({ id, version, partId, childSkuId }) =>
          ({ ...(id ? { id, version } : {}), partId, childSkuId }));
        if (!mappings.length || mappings.some((m) => !m.childSkuId)) return message.warning('每个组成均需指定子规格');
        const issue = rowColumns.missing(draft, current, (key) => key === 'mappings');
        if (issue) return message.warning(issue.message);
        rowColumns.prepare('mappings', draft, current, mappings);
        const restore = mappingPanel.value?.captureScroll?.();
        await itemApi.map(id, sku.id, mappings);
        if (!isCurrentSession(session) || !mapping.value || mappingDraft.value !== draft || current !== item.value) return false;
        mappingSaved = true;
        const refreshed = await refreshItemAfterSave();
        if (!isCurrentSession(session) || !mapping.value || mappingDraft.value !== draft) return false;
        const latest = item.value;
        const target = latest.skus?.find((row) => row.id === sku.id);
        const links = new Map(latest.mappings?.filter((row) => row.setSkuId === sku.id).map((row) => [row.partId, row]));
        if (!refreshed || !target || latest.id !== id.id || !canMap() || links.size !== mappings.length ||
          mappings.some((row) => {
            const link = links.get(row.partId);
            return !link?.id || !Number.isSafeInteger(link.version) || link.version! < (row.version ?? 0) ||
              (row.id && link.id !== row.id) || link.childSkuId !== row.childSkuId;
          })) {
          savedUnread.value = needsReview.value = true;
          return false;
        }
        fillMapping(latest, target);
        await nextTick();
        mappingPanel.value?.resetChanges?.();
        try {
          await restore?.();
        } catch (error) {
          if (isCurrentSession(session)) errorReporter.captureError(error);
        }
        if (!isCurrentSession(session) || !mapping.value || item.value !== latest) return false;
        message.success('子规格对照已保存');
        return true;
      } else return;
      if (!isCurrentSession(session)) return;
      message.success('已更新');
      busy.value = false;
      emit('refresh');
    } catch (e) {
      if (isCurrentSession(session) && !isStaleSessionError(e)) {
        if (mappingSaved) {
          savedUnread.value = needsReview.value = true;
          return false;
        }
        errorReporter.captureError(e);
        if (action === 'mapping') {
          const { code } = readSaveFailure(e);
          needsReview.value = !code || code === 30038 || code === 30004 || code === 30005;
          if (code === 30005) {
            mappingDraft.value = undefined;
            mappedSku.value = undefined;
            mappingBaseline.value = '';
            suggestions.value = {};
            childCandidates.value = {};
          }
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
          !canReadItem(user, latest) ||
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
  watch(mapping, (open) => {
    if (!open && needsReview.value) emit('refresh');
  });
  const locked = computed(() => !!barcodeForm.value?.open || !!priceForm.value?.open || busy.value || !!scopeAction.value || mapping.value || list.previewOpen);
  defineExpose({ locked, capturePosition });
</script>
<style scoped>
  .child-choice { display: flex; align-items: baseline; gap: 12px; }
  .child-choice small { overflow: hidden; text-overflow: ellipsis; color: var(--ant-color-text-secondary); }
  .child-reference { display: block; overflow-wrap: anywhere; color: var(--ant-color-text-secondary); }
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
  .sku-value,
  .sku-price {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .sku-price {
    display: block;
    width: 100%;
    min-height: 22px;
    padding: 0;
    font: inherit;
    font-variant-numeric: tabular-nums;
    text-align: right;
    color: var(--record-primary);
    background: none;
    border: 0;
    cursor: pointer;
  }
  .sku-price:hover,
  .sku-price:focus-visible {
    text-decoration: underline;
  }
  .sku-section .table-operate-block {
    flex: 1 1 220px;
    min-width: 0;
  }
  .sku-section .table-operate-block :deep(.ant-btn) {
    padding-inline: 8px;
    margin: 0;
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
</style>
