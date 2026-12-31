<template>
  <RecordPanel ref="panel" :open="open" :title="title" :busy="saving" :navigation="loading || original ? navigation : undefined"
    :draft="tracked" :change-labels="changeLabels" :dirty="dirty" :tracking-ready="!loading && !savedWithoutDetail" :save-changes="editable && !blocked ? save : undefined" @close="close">
    <a-spin :spinning="loading">
      <a-alert v-if="savedWithoutDetail" type="warning" show-icon message="已保存，暂时无法核对最新资料。请关闭后刷新列表查看，无需重复提交。" />
      <div v-else-if="open && !loading" class="basic-form">
        <a-alert v-if="blocked || lockReason" :message="blocked || lockReason" :type="blocked ? 'warning' : 'info'" show-icon />
        <div v-if="canPick" class="combination" data-change-field="selection">
          <a-button :type="draft.itemId ? 'default' : 'primary'" :disabled="saving || !!blocked" @click="picker?.showModal()">
            {{ draft.itemId ? '重新选择' : '选择' }}{{ price ? '规格' : '款色码组合' }}
          </a-button>
          <span v-if="!original">{{ price ? '请选择未定价的规格' : '保存后规格默认为停用' }}</span>
          <span v-else>仅可选择同款未占用组合</span>
          <span v-if="!price && write('subItemCode')">同色同码另建子款时，先填子款号再选组合。</span>
        </div>
        <ArchiveSummary v-if="context.length" :fields="context" />
        <StandardValues :sources="sources" :read="view" :enabled="can('query') && view('itemId')" />
        <SourceFields v-if="original && view('itemId')" :key="'source-' + original.version" :module="module" :id="original.id" />
        <ReferenceValues v-else-if="!original && draft.itemId && view('itemId')" source="productItem" label="款号"
          :id="draft.itemId" :enabled="can('query')" />
        <a-form v-if="price || barcodeKeys.length" class="basic-grid" layout="vertical" :model="draft" :disabled="saving || !!blocked">
          <template v-if="price">
            <a-form-item v-for="key in priceKeys" :key="key" :label="labels[key]" :name="key">
              <DecimalNumber v-model:value="draft[key]" :disabled="saving || !!blocked || !write(key)" :controls="false" placeholder="非负数，最多 4 位小数" />
              <div v-if="!right(key)" class="denied">{{ denied }}</div>
            </a-form-item>
            <a-form-item v-for="key in dateKeys" :key="key" :label="labels[key]" :name="key">
              <a-date-picker v-model:value="draft[key]" :disabled="saving || !!blocked || !write(key)" value-format="YYYY-MM-DD"
                :placeholder="key === 'effectiveFrom' ? '不限起始日期' : '不限结束日期'" />
              <div v-if="!right(key)" class="denied">{{ denied }}</div>
            </a-form-item>
          </template>
          <template v-else>
            <a-form-item v-for="key in barcodeKeys" :key="key" :label="labels[key]" :name="key"
              :required="write(key) && (key === 'barcode' || (key === 'subItemCode' && !!draft.subItemName?.trim()))">
              <a-input v-model:value="draft[key]" :disabled="saving || !!blocked || !write(key)" :maxlength="barcodeMaxLength[key]" allow-clear
                :placeholder="key === 'barcode' ? '扫描或输入条码' : '输入' + labels[key]" />
              <div v-if="!right(key)" class="denied">{{ denied }}</div>
              <div v-else-if="key === 'subItemCode' && !write(key) && !lockReason" class="period-hint">已有价格或引用，组合不可调整</div>
            </a-form-item>
          </template>
        </a-form>
        <div v-if="price && editable" class="period-hint">至少填写一项价格。生效和失效日期均包含当日。</div>
        <CreateFields v-if="!original && !price" ref="createFields" :row="draft" :editable="editable && !saving && !blocked" />
        <section v-if="linkedSku && skuFields.length">
          <strong>货品规格动态列</strong>
          <div v-if="linkedSku.version !== draft.version" class="period-hint">规格版本已变化，请刷新款号后核对动态列。</div>
          <RowFields v-else group="skus" :row="linkedSku" :editable="false" />
        </section>
        <details v-if="price && original?.previousPrices?.length && view('updateTime') && priceKeys.length">
          <summary>改价前原值（最近 {{ original.previousPrices.length }} 条）</summary>
          <div v-for="(entry, index) in original.previousPrices" :key="index">
            <a-space wrap>
              <span>{{ entry.changeTime }}</span>
              <span v-for="key in priceKeys" :key="key">{{ labels[key] }} {{ displayDecimal(entry[key]) || '—' }}</span>
              <span v-for="key in dateKeys" :key="key">{{ labels[key] }} {{ entry[key] || '不限' }}</span>
            </a-space>
          </div>
        </details>
        <ArchiveSummary :fields="summary" />
        <VariantPicker v-if="canPick" ref="picker" :module="module" :original="original" :sub-item-code="draft.subItemCode" :fixed-item-id="fixedItemId" @choose="choose" />
      </div>
    </a-spin>
    <template #footer="{ close: requestClose }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving" @click="requestClose()">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="saving" :disabled="loading || !!blocked || !dirty" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import StandardValues from '/@/components/business/product/sku/standard-values.vue';
  import { useSelectedSources } from '/@/components/business/product/sku/standard-sources';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import '/@/components/business/product/catalog.less';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { productBarcodeApi } from '/@/api/business/product/barcode/barcode-api';
  import { productPriceApi } from '/@/api/business/product/price/price-api';
  import { barcodeMaxLength, amounts, barcodeDetails, barcodeFields, dimensions, filters, labels, periods, type SkuField, type SkuModule, type SkuOption, type SkuRecord } from '/@/api/business/product/sku-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import SourceFields from '/@/components/business/design/source-fields.vue';
  import CreateFields from './create-fields.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { canChoose, changes, invalidPrice, skuAccess } from '/@/components/business/product/sku/access';
  import VariantPicker from '/@/components/business/product/sku/components/variant-picker.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ module: SkuModule; fixedItemId?: Id; skuRows?: SkuRecord[]; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const { can, price, view, write: writable, missing, locked } = skuAccess(props.module, user);
  const api = price ? productPriceApi : productBarcodeApi;
  const open = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const savedWithoutDetail = ref(false);
  const blocked = ref('');
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const picker = shallowRef<InstanceType<typeof VariantPicker>>();
  const original = shallowRef<SkuRecord>();
  const draft = ref<SkuOption>({});
  const { sources, select: selectSources, reset: resetSources } = useSelectedSources();
  const columns = useRowColumns();
  const skuFields = computed(() => columns.fields('skus'));
  const linkedSku = computed(() => props.fixedItemId && draft.value.itemId === props.fixedItemId && can('query')
    ? props.skuRows?.find((row) => row.id === draft.value.id)
    : undefined);
  const createFields = shallowRef<InstanceType<typeof CreateFields>>();
  const title = computed(() => {
    const name = price ? '价格' : '条码';
    if (savedWithoutDetail.value) return name + '已保存';
    if (loading.value || !original.value) return loading.value ? name + '详情' : '新建' + name;
    const item = view('itemCode') && original.value.itemCode;
    return name + '详情' + (item ? ' · ' + item : '');
  });
  const barcodeKeys = computed(() => barcodeFields.filter(view));
  const priceKeys = computed(() => amounts.filter(view));
  const dateKeys = computed(() => periods.filter(view));
  const lockReason = computed(() => original.value && can('update') ? locked(original.value) : '');
  const denied = computed(() => original.value ? '【无修改权限】' : '【无新增填写权限】');
  const right = (key: SkuField) => writable(key, !original.value);
  const write = (key: SkuField) => !lockReason.value && right(key) &&
    (!original.value || (key !== 'subItemCode' && !dimensions.some((field) => field === key)) || original.value.combinationEditable === true);
  const canPick = computed(() => !original.value ? can('add') && !missing().length : !price && dimensions.some(write));
  const editable = computed(() => open.value && !loading.value && !savedWithoutDetail.value && can('query') &&
    (price ? [...amounts, ...periods].some(write) : barcodeFields.some(write) || canPick.value));
  const patch = computed(() => changes(price, draft.value, original.value, write));
  const dirty = computed(() => editable.value && (Object.keys(patch.value).length > 0 ||
    (!original.value && (!!draft.value.itemId || !!Object.keys(draft.value.rowExtensions ?? {}).length))));
  const changeLabels = { ...labels, selection: price ? '规格' : '款色码组合', rowExtensions: '规格动态列' };
  const tracked = computed(() => ({
    ...Object.fromEntries((price ? [...amounts, ...periods] : [...barcodeFields, ...dimensions] as const)
      .filter(write).map((key) => [key, draft.value[key]])),
    selection: !original.value ? draft.value.id || draft.value.itemId : undefined,
    rowExtensions: !original.value && !price ? draft.value.rowExtensions : undefined,
  }));
  const context = computed(() => !draft.value.itemId && !original.value ? [] :
    [...filters, ...(price ? barcodeDetails : [])].filter((key) => view(key) && (price || key !== 'barcode')).map((key) => ({ key, title: labels[key], text: draft.value[key] || '—' })));
  const summary = computed(() => {
    const row = original.value;
    if (!row) return [];
    const state = (['barcodeApprovedFlag', 'priceApprovedFlag'] as const).filter(view).map((key) => ({
      key, title: labels[key], text: typeof row[key] !== 'boolean' ? '—' : row[key] ? '已审核' : '未审核',
    }));
    const audit = price ? [] : (['barcodeApproverName', 'barcodeApproveTime'] as const)
      .filter(view).map((key) => ({ key, title: labels[key], text: row[key] || '—' }));
    const { disabledFlag, createTime, updateTime } = row;
    return [...state, ...audit, ...archiveSummaryFields({ disabledFlag, createTime, updateTime },
      (key) => (key === 'disabledFlag' || key === 'createTime' || key === 'updateTime') && view(key), false)];
  });

  let session = captureSession();
  let epoch = 0;
  const current = (token: number) => token === epoch && open.value && isCurrentSession(session) && can('query');
  function close() {
    epoch++;
    open.value = false;
    savedWithoutDetail.value = false;
    original.value = undefined;
    resetSources();
    draft.value = {};
    blocked.value = '';
    loading.value = false;
    saving.value = false;
  }
  function requestClose() {
    return panel.value?.requestClose() ?? Promise.resolve(!open.value);
  }
  function hasVisiblePrice(row: SkuRecord) {
    // 与 ProductSkuDao.queryPrices 的正式行条件一致。候选只含三价全空且未审核的规格。
    const visible = (key: (typeof amounts)[number] | 'priceApprovedFlag') => view(key) && user.canViewField('productSku', key);
    return amounts.some((key) => visible(key) && row[key] != null && row[key] !== '') ||
      (visible('priceApprovedFlag') && row.priceApprovedFlag === true);
  }
  async function loadRecord(token: number, id: Id, itemId?: Id, previous?: number) {
    const { data } = await api.detail(id);
    if (!current(token)) return;
    if (!data || data.id !== id || !Number.isInteger(data.version) || data.version < 0 ||
      (previous != null && data.version <= previous) || (itemId && itemId !== data.itemId) ||
      (props.fixedItemId && props.fixedItemId !== data.itemId)) throw new Error('规格已变化，请刷新后重试');
    original.value = data;
    draft.value = selectSources(data);
  }
  async function showModal(row?: SkuRecord) {
    if (!can('query') || open.value || (!row && (!can('add') || missing().length))) return;
    session = captureSession();
    const token = ++epoch;
    open.value = true;
    if (!row) return;
    loading.value = true;
    try {
      // 已能确认正式定价（含零价）时直接读最新详情。信息不足仍按精确主键核对首次定价。
      if (price && props.fixedItemId && can('add') && !missing().length && !hasVisiblePrice(row)) {
        const result = await productPriceApi.candidates({ id: row.id, itemId: props.fixedItemId, pageNum: 1, pageSize: PAGE_SIZE });
        if (!current(token)) return;
        const candidate = result.data.list.find((option) => option.id === row.id && option.itemId === props.fixedItemId);
        if (candidate) {
          choose(candidate);
          return;
        }
      }
      await loadRecord(token, row.id);
    } catch (error) {
      if (!current(token) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      close();
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function choose(row: SkuOption) {
    if (!current(epoch) || savedWithoutDetail.value || !canPick.value || saving.value || blocked.value) return;
    if (props.fixedItemId && props.fixedItemId !== row.itemId) return;
    if (!price && !canChoose(row, original.value, write)) return;
    const { itemId, itemVersion, itemCode, itemName, itemColorId, colorName, itemSizeId, sizeName, itemBrandId, brandName } = row;
    selectSources(row);
    Object.assign(draft.value, { itemId, itemVersion, itemCode, itemName, itemColorId, colorName, itemSizeId, sizeName, itemBrandId, brandName });
    if (price) {
      Object.assign(draft.value, { id: row.id, version: row.version, barcode: row.barcode });
      for (const key of barcodeDetails) if (view(key)) draft.value[key] = row[key];
    }
  }
  async function save() {
    const token = epoch;
    if (!current(token) || !editable.value || !dirty.value || saving.value || blocked.value) return;
    saving.value = true;
    try {
      const old = original.value;
      const row = draft.value;
      if (!old && missing().length) return message.warning('新增权限已变化，请重新打开');
      if (!row.itemId || (!old && price && (!row.id || row.version == null))) return message.warning('请先选择规格');
      if (price) {
        const issue = invalidPrice(row, write, !old || amounts.every(view));
        if (issue) return message.warning(issue);
      } else {
        if (write('barcode') && !row.barcode?.trim()) return message.warning('请填写条码');
        if (view('subItemCode') && row.subItemName?.trim() && !row.subItemCode?.trim() &&
          ('subItemCode' in patch.value || 'subItemName' in patch.value)) return message.warning('填写子款名时必须填写子款号');
        if (!old && (row.itemVersion == null || !canChoose(row, undefined, write))) return message.warning('请先选择款色码组合');
      }
      const restore = panel.value?.captureScroll?.();
      let savedId: Id | undefined;
      if (old) {
        if (!old.itemId || row.itemId !== old.itemId) return message.warning('款号已变化，请重新打开');
        const { id, version, itemId } = old;
        await api.update({ ...patch.value, id, version, itemId });
        savedId = id;
      } else if (price && row.id && row.version != null) {
        savedId = (await productPriceApi.create({ id: row.id, version: row.version, itemId: row.itemId, ...patch.value }))?.data;
      } else if (!price) {
        const extra = createFields.value?.validate();
        if (!extra) return;
        savedId = (await productBarcodeApi.create({ itemId: row.itemId, itemVersion: row.itemVersion, ...patch.value, ...extra }))?.data;
      } else return;
      if (!current(token)) return;
      // 首次定价沿用所选规格的主键。新增条码只能使用创建接口返回的主键。
      try {
        if (typeof savedId !== 'string' || !savedId.trim() || (price && savedId !== row.id)) throw new Error('无法核对已保存规格');
        await loadRecord(token, savedId, row.itemId, old?.version ?? (price ? row.version : undefined));
      } catch (error) {
        if (!current(token)) return false;
        savedWithoutDetail.value = true;
        original.value = undefined;
        resetSources();
        draft.value = {};
        emit('reloadList');
        if (!isStaleSessionError(error)) errorReporter.captureError(error);
        return false;
      }
      await nextTick();
      if (!current(token)) return false;
      panel.value?.resetChanges?.();
      message.success('保存成功');
      emit('reloadList', savedId);
      await restore?.();
    } catch (error) {
      if (!current(token) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请关闭窗口并刷新核对后再操作';
      else if ([30038, 30002, 30005].includes(code)) blocked.value = '数据或权限已变化，请关闭窗口后重新查询';
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], close);
  onBeforeUnmount(close);
  defineExpose({ open, saving, showModal, requestClose });
</script>
<style scoped>
  .combination { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--di-secondary); }
  .denied { color: var(--ant-color-error, #d4380d); font-size: 13px; }
</style>
