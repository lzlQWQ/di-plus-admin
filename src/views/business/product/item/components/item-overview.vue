<template>
  <section class="item-overview" aria-label="款号概览">
    <Teleport :to="photoHost || 'body'" :disabled="!photoHost">
    <div v-if="view('images')" class="photos" data-change-field="images">
      <div v-for="(slot, index) in slots" :key="slot.key" class="photo-entry">
        <ProductPhoto
          :label="slot.title"
          :width="photoHost ? 160 : slot.row && index === 0 ? 124 : slots.length > 3 ? 76 : 94"
          :file="slot.row?.file"
          :editable="canEditPhoto(slot.row)"
          @pending="emit('pending', $event)"
          @change="changePhoto(slot.type, slot.row, $event)"
        />
        <template v-if="slot.row?.id && showStatus">
          <a-checkbox v-if="selection && photoHost" :checked="selection.checked.has(slot.row.fileId)"
            :disabled="selection.disabled || !reviews?.has(slot.row.fileId)" :aria-label="'选择' + slot.title"
            @update:checked="selection.toggle(slot.row.fileId, $event)">
            {{ status(slot.row) }}
          </a-checkbox>
          <a-tag v-else :color="reviews?.get(slot.row.fileId)?.approvedFlag ? 'green' : undefined">{{ status(slot.row) }}</a-tag>
        </template>
      </div>
    </div>
    </Teleport>
    <div v-if="existing" class="identity">
      <div class="name-line">
        <strong v-if="view('name')" class="name" data-change-field="name">{{ draft.name || '未填写款名' }}</strong>
        <a-tag v-if="view('disabledFlag') && typeof draft.disabledFlag === 'boolean'" :color="draft.disabledFlag ? 'default' : 'green'">
          {{ draft.disabledFlag ? '停用' : '启用' }}
        </a-tag>
        <a-tag v-if="view('setFlag') && draft.setFlag" color="blue">套装</a-tag>
      </div>
      <div v-if="facts.length" class="facts">
        <span v-for="fact in facts" :key="fact">{{ fact }}</span>
      </div>
      <div v-if="!view('skus')" class="facts">
        <span v-if="view('colors')">款色 {{ colorSummary || '—' }}</span>
        <span v-if="view('sizes')">款码 {{ sizeSummary || '—' }}</span>
      </div>
      <div v-if="primary && view('materials')" class="facts" data-change-field="materials">
        <span v-if="primary.name && user.canViewField('materialItem', 'name')">主面料 {{ primary.name }}</span>
        <span v-if="purchaseLabel">含税采购价 {{ purchaseLabel }}</span>
        <span v-if="primaryMaterialText">{{ primaryMaterialText }}</span>
      </div>
      <div v-if="prices.length" class="prices">
        <label v-for="field in prices" :key="field" :data-change-field="field">
          <span>{{ fieldNames[field] }}</span>
          <a-input-number :formatter="decimalInput"
            v-if="!readonly && user.canEditField('productItem', field)"
            v-model:value="draft[field]"
            size="small"
            string-mode
            :min="0"
            :precision="4"
            :controls="false"
            :aria-label="fieldNames[field]"
            placeholder="未设定"
          >
            <template #prefix>¥</template>
          </a-input-number>
          <b v-else>{{ money(draft[field]) }}</b>
        </label>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import { computed } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import {
    canViewFileReviews, fileReviewRows, fieldNames, replacePhoto, type Draft, type Item, type FileSelection,
    type ItemBrand, type ItemColor, type ItemCustomer, type ItemImage, type ItemSize, type StyleMaterial,
  } from '/@/api/business/product/item/item-model';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { referenceText, useItemColors, useItemSizes } from './variant-reference';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { ITEM_IMAGES } from '/@/constants/business/product/item/item-const';

  const props = withDefaults(defineProps<{
    readonly: boolean; existing: boolean; photoHost?: HTMLElement; active?: boolean; original?: Item; selection?: FileSelection;
  }>(), { active: true });
  const emit = defineEmits<{ pending: [busy: boolean] }>();
  const draft = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const view = (key: string) => user.canViewField('productItem', key);
  const showOverview = computed(() => props.existing && props.active);
  const canViewBrands = computed(() => showOverview.value && view('brands') && user.hasPermission('product:brand:query'));
  const { columns: brandColumns } = useReferenceFields<ItemBrand>({
    source: 'productBrand', label: '品牌', slot: 'brand', view: 'detail',
    rows: () => draft.value.brands, id: (row) => row.brandId,
    enabled: () => canViewBrands.value && draft.value.brands.some((row) => !!row.brandId),
  });
  const primaryCustomer = computed(() =>
    showOverview.value && view('customers') && user.hasPermission('customer:archive:query') && user.canViewField('productItemCustomer', 'primaryFlag')
      ? draft.value.customers.find((row) => row.primaryFlag)
      : undefined
  );
  const { columns: customerColumns } = useReferenceFields<ItemCustomer>({
    source: 'customer', label: '主客户', slot: 'primaryCustomer', view: 'detail',
    rows: () => primaryCustomer.value ? [primaryCustomer.value] : [], id: (row) => row.customerId,
    enabled: () => !!primaryCustomer.value?.customerId && user.canViewField('productItemCustomer', 'customerId'),
  });
  const { columns: colorColumns } = useItemColors<ItemColor>({
    rows: () => draft.value.colors, id: (row) => row.colorId, view: 'detail',
    enabled: () => showOverview.value && !view('skus') && draft.value.colors.some((row) => !!row.colorId),
  });
  const { columns: sizeColumns } = useItemSizes<ItemSize>({
    rows: () => draft.value.sizes, id: (row) => row.sizeId, view: 'detail',
    enabled: () => showOverview.value && !view('skus') && draft.value.sizes.some((row) => !!row.sizeId),
  });
  const colorSummary = computed(() => draft.value.colors.map((row) =>
    [row.name || row.code, referenceText(colorColumns.value, row)].filter(Boolean).join(' · ')
  ).join('、'));
  const sizeSummary = computed(() => draft.value.sizes.map((row) =>
    [row.name || row.code, referenceText(sizeColumns.value, row)].filter(Boolean).join(' · ')
  ).join('、'));
  // 主面料只允许面料档案。来源超出数据范围时后端会清空快照，不能再用残留行号取值。
  const primaryLine = computed(() =>
    showOverview.value && view('materials') && user.hasPermission('material:item:query')
      ? draft.value.materials.find((row) => row.primaryFlag && row.snapshot && !row.snapshot.accessory)
      : undefined
  );
  const primary = computed(() => primaryLine.value?.snapshot);
  const { columns: materialColumns } = useReferenceFields<StyleMaterial>({
    source: 'materialItem', label: '主面料', slot: 'primaryMaterial', view: 'detail',
    rows: () => primaryLine.value ? [primaryLine.value] : [], id: (row) => row.materialId,
    enabled: () => !!primaryLine.value?.materialId,
  });
  const primaryMaterialText = computed(() => primaryLine.value && referenceText(materialColumns.value, primaryLine.value));
  const purchaseLabel = computed(() => {
    const source = primary.value;
    if (source?.purchasePrice == null || source.purchasePrice === '' || !user.canViewField('materialItem', 'purchasePrice')) return '';
    const price = displayDecimal(source.purchasePrice);
    return source.purchaseUnit && user.canViewField('materialItem', 'purchaseUnitId') ? price + ' / ' + source.purchaseUnit : price;
  });
  const source = computed(() => props.original ?? draft.value);
  const showStatus = computed(() => props.existing && canViewFileReviews(user, 'images'));
  const reviews = computed(() => showStatus.value ? fileReviewRows(source.value, 'images') : undefined);
  function status(row: ItemImage) {
    const saved = reviews.value?.get(row.fileId);
    return saved && saved.imageId === row.id ? (saved.approvedFlag ? '已审核' : '未审核') : '待核对';
  }
  const editable = computed(() => !props.readonly && !source.value.imagesApprovedFlag && view('images') && user.canEditField('productItem', 'images'));
  function canEditPhoto(row?: ItemImage) {
    if (!editable.value) return false;
    if (!row?.id || !showStatus.value) return true;
    const saved = reviews.value?.get(row.fileId);
    return !!saved && saved.imageId === row.id && !saved.approvedFlag;
  }
  const slots = computed(() => {
    const images = draft.value.images;
    return ITEM_IMAGES.flatMap(({ type, title, limit }) => {
      const rows = images.filter((img) => img.imageType === type);
      const slots: { key: string; title: string; type: number; row?: ItemImage }[] = rows.map((row, i) => ({
        key: row.fileId,
        title: limit === 1 ? title : '款图 ' + (i + 1),
        type,
        row,
      }));
      if (rows.length < limit && (limit === 1 || (editable.value && user.hasPermission('support:file:upload')))) {
        slots.push({ key: 'add-' + type, title: limit === 1 ? title : '添加款图', type });
      }
      return slots;
    }).sort((a, b) => Number(!!b.row) - Number(!!a.row));
  });
  function changePhoto(type: number, row?: ItemImage, file?: UploadPreviewFile) {
    if (canEditPhoto(row)) draft.value.images = replacePhoto(draft.value.images, type, row, file);
  }
  const facts = computed(() => {
    const item = draft.value;
    const brands = canViewBrands.value ? item.brands.map((row) =>
      [user.canViewField('productBrand', 'name') && row.brandName, referenceText(brandColumns.value, row)].filter(Boolean).join(' · ')
    ).filter(Boolean) : [];
    const customer = primaryCustomer.value;
    const primaryCustomerLabel =
      customer &&
      [
        user.canViewField('customer', 'name') ? customer.customerName : undefined,
        user.canViewField('customer', 'code') ? customer.customerCode : undefined,
      ].find(Boolean);
    return [
      brands.length && brands.join('、'),
      primaryCustomerLabel && '主客户 ' + primaryCustomerLabel,
      customer && referenceText(customerColumns.value, customer),
      view('productYear') && item.productYear && item.productYear + ' 年',
      view('designNo') && item.designNo && '设计款号 ' + item.designNo,
      view('setFlag') && item.setFlag === false && '普通款',
      view('splitBrandFlag') && typeof item.splitBrandFlag === 'boolean' && (item.splitBrandFlag ? '分品牌生成' : '不分品牌'),
    ].filter(Boolean) as string[];
  });
  const prices = computed(() => (['tagPrice', 'outPrice', 'costPrice'] as const).filter(view));
  const money = (value?: string) => (value == null || value === '' ? '—' : '¥' + displayDecimal(value));
</script>
<style scoped lang="less">
  .item-overview {
    display: flex;
    gap: 14px;
    padding: 0 2px 12px;
    flex-direction: column;
    align-items: stretch;
  }
  .photos {
    flex-shrink: 0;
    scrollbar-width: thin;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    max-width: 100%;
    flex-wrap: wrap;
    overflow-x: auto;
    padding: 0 6px 4px 0;
  }
  .photo-entry {
    display: grid;
    justify-items: center;
    gap: 6px;
    :deep(.ant-tag) { margin-inline-end: 0; }
  }
  .identity {
    flex: 1;
    min-width: 0;
  }
  .name-line,
  .facts,
  .prices {
    display: flex;
    gap: 5px 12px;
    align-items: center;
    flex-wrap: wrap;
    overflow-wrap: anywhere;
  }
  .name {
    font-size: 17px;
    line-height: 1.45;
  }
  .facts {
    font-size: 13px;
    margin: 4px 0;
    opacity: 0.72;
  }
  .facts span + span {
    border-left: 1px solid var(--record-border);
    padding-left: 12px;
  }
  .prices {
    margin-top: 8px;
    gap: 8px 20px;
    font-variant-numeric: tabular-nums;
    label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    label > span:first-child {
      opacity: 0.78;
      font-size: 13px;
    }
    :deep(.ant-input-number-affix-wrapper) {
      width: 108px;
    }
    :deep(input) {
      font-weight: 600;
    }
  }
  @container overview (min-width: 720px) {
    .item-overview {
      align-items: center;
      flex-direction: row;
    }
    .photos {
      max-width: 50%;
    }
  }
  @container (max-width: 680px) {
    .prices {
      gap: 6px 10px;
    }
  }
</style>
