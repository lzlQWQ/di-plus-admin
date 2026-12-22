<template>
  <section class="item-overview" aria-label="款号概览">
    <FilePreview v-if="cover" :file-list="[cover]" :width="78" type="image" class="cover" />
    <div class="identity">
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
        <span v-if="view('colors')">款色 {{ draft.colors.map((row) => row.name || row.code).join('、') || '—' }}</span>
        <span v-if="view('sizes')">款码 {{ draft.sizes.map((row) => row.name || row.code).join('、') || '—' }}</span>
      </div>
      <div v-if="prices.length" class="prices">
        <label v-for="field in prices" :key="field" :data-change-field="field">
          <span>{{ fieldNames[field] }}</span>
          <a-input-number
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
  import { computed } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { fieldNames, type Draft } from '/@/api/business/product/item/item-model';
  import FilePreview from '/@/components/support/file-preview/index.vue';

  defineProps<{ readonly: boolean }>();
  const draft = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const view = (key: string) => user.canViewField('productItem', key);
  const cover = computed(() => {
    if (!view('images')) return;
    const images = draft.value.images;
    return (images.find((row) => row.imageType === 1 && row.file) || images.find((row) => row.file))?.file;
  });
  const facts = computed(() => {
    const item = draft.value;
    const brands = view('brands') && user.canViewField('productBrand', 'name') ? item.brands.map((row) => row.brandName).filter(Boolean) : [];
    return [
      brands.length && brands.join('、'),
      view('productYear') && item.productYear && item.productYear + ' 年',
      view('designNo') && item.designNo && '设计款号 ' + item.designNo,
      view('setFlag') && item.setFlag === false && '普通款',
      view('splitBrandFlag') && typeof item.splitBrandFlag === 'boolean' && (item.splitBrandFlag ? '分品牌生成' : '不分品牌'),
    ].filter(Boolean) as string[];
  });
  const prices = computed(() => (['tagPrice', 'outPrice', 'costPrice'] as const).filter(view));
  const money = (value?: string) => (value == null || value === '' ? '—' : '¥' + value);
</script>
<style scoped lang="less">
  .item-overview {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 0 2px 12px;
    border-bottom: 1px solid var(--record-border);
  }
  .identity {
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
  @container (max-width: 510px) {
    .item-overview {
      align-items: start;
    }
    .prices {
      gap: 6px 10px;
    }
  }
</style>
