<template>
  <RecordPanel v-model:open="open" :dirty="false" :dialog-width="960" :title="price ? '选择未定价规格' : '选择未占用组合'" @close="cancel">
    <a-form class="query-form" :model="query" :disabled="loading" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="!original && !fixedItemId" label="款号" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" placeholder="输入款号" allow-clear :maxlength="160" />
        </a-form-item>
        <a-form-item v-if="price && view('subItemCode')" label="子款号" class="query-form-item">
          <a-input v-model:value.trim="query.subItemCode" placeholder="输入子款号" :maxlength="64" allow-clear />
        </a-form-item>
        <a-form-item v-if="price && view('barcode')" label="条码" class="query-form-item">
          <a-input v-model:value.trim="query.barcode" placeholder="扫描或输入条码" allow-clear :maxlength="barcodeMaxLength.barcode" />
        </a-form-item>
        <a-form-item v-for="key in conditions" :key="key" :label="labels[key]" class="query-form-item">
          <a-input v-model:value.trim="query[key]" allow-clear :maxlength="160" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">查询</a-button>
            <a-button @click="reset">重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <div class="table-btn-block">
      <div class="table-operate-block">
          <a-tag v-if="!price && subItemCode && view('subItemCode')" color="processing">子款号 {{ subItemCode }}</a-tag>
          {{ original ? '仅可更换同款中有修改权限的维度' : price ? '仅显示尚未填写价格的规格' : '仅显示尚未分配条码的组合' }}
        </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :show-fullscreen="false"
          @columns-state="referenceSettingsChanged"
          :table-id="price ? TABLE_ID_CONST.BUSINESS.PRODUCT_PRICE_PICKER : TABLE_ID_CONST.BUSINESS.PRODUCT_BARCODE_PICKER" :refresh="refresh" />
      </div>
    </div>
    <a-alert v-if="failed" type="error" message="候选加载失败，请刷新重试" show-icon />
    <RecordTable v-else-if="open" :columns="personalListColumns" :data-source="rows" :query="query" :custom-row="list.customRow"
      :loading="loading" size="small" bordered :pagination="false" row-key="key" :scroll="{ x: 'max-content' }" @query-change="search" />
    <div v-if="!failed" class="query-table-page">
      <span class="record-count">已选 {{ list.current ? 1 : 0 }} 条</span>
      <a-pagination :current="query.pageNum" :page-size="query.pageSize" :page-size-options="PAGE_SIZE_OPTIONS" :total="total"
        :show-total="showTableTotal" show-size-changer show-quick-jumper show-less-items @change="pageChange" />
    </div>
    <template #footer>
      <a-space style="margin-right: auto">
        <a-button @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="!list.current || loading" @click="choose(list.current)">确定</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useStandardSources } from '/@/components/business/product/sku/standard-sources';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { productBarcodeApi } from '/@/api/business/product/barcode/barcode-api';
  import { productPriceApi } from '/@/api/business/product/price/price-api';
  import { barcodeMaxLength, filters, labels, type CandidateQuery, type SkuModule, type SkuOption } from '/@/api/business/product/sku-model';
  import { canChoose, skuAccess } from '/@/components/business/product/sku/access';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ module: SkuModule; original?: SkuOption; subItemCode?: string | null; fixedItemId?: SkuOption['itemId'] }>();
  const emit = defineEmits<{ choose: [option: SkuOption] }>();
  const { can, price, view, write, missing, locked } = skuAccess(props.module, useUserStore());
  const open = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  const total = ref(0);
  const rows = shallowRef<(SkuOption & { key: string })[]>([]);
  const available = () => can('query') && (props.original ? !price && props.original.combinationEditable === true && can('update') && !locked(props.original) : can('add') && !missing().length);
  const list = useRecordList(() => rows.value, { key: (row) => row.key, disabled: () => loading.value, open: choose });
  const conditions = computed(() => (['colorName', 'sizeName', 'brandName'] as const).filter(view));
  const columns = ref([...filters, ...(price ? ['subItemCode', 'subItemName'] as const : [])].filter((key) => view(key) && (price || key !== 'barcode')).map((key) => ({
    dataIndex: key, title: labels[key], width: key === 'barcode' || key.startsWith('item') ? 172 : 122, ellipsis: true,
  })));
  const query = ref<CandidateQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  let applied = { ...query.value };
  let sequence = 0;
  function cancel() {
    sequence++;
    loading.value = false;
    open.value = false;
    rows.value = [];
    list.locate(undefined);
  }
  function choose(row?: SkuOption) {
    if (!row || !available() || !open.value || loading.value) return;
    if (!price && !canChoose(row, props.original, (field) => write(field, !props.original))) {
      return message.warning('该组合涉及无权填写的款色、尺码或品牌，请选择其他组合');
    }
    emit('choose', row);
    cancel();
  }
  function showModal() {
    if (!available()) return;
    open.value = true;
    reset();
  }
  function reset() {
    query.value = { pageNum: 1, pageSize: query.value.pageSize, itemId: props.original?.itemId ?? props.fixedItemId,
      ...(!price && view('subItemCode') && props.subItemCode?.trim() ? { subItemCode: props.subItemCode.trim() } : {}) };
    search();
  }
  function search() {
    query.value.pageNum = 1;
    applied = { ...query.value };
    void refresh();
  }
  function pageChange(page: number, pageSize: number) {
    const pageNum = pageSize === applied.pageSize ? page : 1;
    Object.assign(query.value, { pageNum, pageSize });
    applied = { ...applied, pageNum, pageSize };
    void refresh();
  }
  async function refresh() {
    if (!available() || !open.value) return;
    list.locate(undefined);
    const token = ++sequence;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await (price ? productPriceApi : productBarcodeApi).candidates(applied);
      if (token !== sequence || !isCurrentSession(session) || !available()) return;
      rows.value = data.list.map((row) => ({
        ...row, key: row.id ?? [row.itemId, row.itemColorId, row.itemSizeId, row.itemBrandId].join('/'),
      }));
      total.value = data.total;
    } catch (error) {
      if (token !== sequence || !isCurrentSession(session) || isStaleSessionError(error)) return;
      rows.value = [];
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  onBeforeUnmount(cancel);
  defineExpose({ showModal });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...sourceFields.value, ...standardFields.value],
  );
  const { columns: sourceFields } = useReferenceFields({
    source: 'productItem', label: '款号', slot: 'itemId',
    rows: () => rows.value, refreshKey: () => rows.value, id: (row) => row.itemId,
    enabled: () => open.value && available() && view('itemId') && referenceVisible('itemCode', 'itemName') && !loading.value && !failed.value,
  });

  const { columns: standardFields } = useStandardSources<SkuOption>({
    rows: () => rows.value, read: field => view(field) && referenceVisible(field), ids: (row) => row,
    refreshKey: () => rows.value,
    enabled: () => open.value && available() && view('itemId') && !loading.value && !failed.value,
  });
</script>
<style scoped>
  .query-form-item :deep(.ant-input-affix-wrapper) { width: 140px; max-width: 100%; }
</style>
