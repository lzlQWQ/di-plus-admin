<template>
  <a-card v-if="view('brands')" data-change-field="brands" title="品牌" size="small" :bordered="false">
    <template #extra>
      <a-space wrap>
        <a-button
          v-if="edit('brands') && user.hasPermission('product:brand:query')"
          type="primary"
          @click="draft.brands.push({ primaryFlag: !draft.brands.length })"
          >添加品牌</a-button
        >
        <a-button v-if="edit('brands')" danger :disabled="!checked.some(Boolean)" @click="remove">移除所选</a-button>
      </a-space>
    </template>
    <p v-if="!readonly && !edit('brands')" class="denied">【无修改权限】</p>
    <a-empty v-if="!draft.brands.length" description="暂无关联品牌" />
    <a-row v-for="(row, i) in draft.brands" :key="row.id || i" :gutter="[12, 8]" align="middle" class="line">
      <a-col :xs="24" :sm="12">
        <CommonSelect
          v-if="!row.id && edit('brands') && user.hasPermission('product:brand:query')"
          v-model:value="row.brandId"
          type="productBrand"
          :exclude-values="draft.brands.flatMap((b) => (b !== row && b.brandId ? [b.brandId] : []))"
        />
        <span v-else>{{ row.brandName || row.brandId }}</span>
      </a-col>
      <a-col>
        <a-radio :checked="row.primaryFlag" :disabled="!edit('brands')" @change="primary(draft.brands, i)">主品牌</a-radio>
        <a-checkbox v-if="edit('brands')" v-model:checked="checked[i]" :disabled="!!row.id && draft.skus?.some((s) => s.itemBrandId === row.id)" />
      </a-col>
    </a-row>
  </a-card>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import type { Draft } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  const props = defineProps<{ readonly: boolean }>();
  const draft = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const view = (field: string) => user.canViewField('productItem', field);
  const edit = (field: string) => !props.readonly && user.canEditField('productItem', field);
  function primary(rows: Draft['brands'], index: number) {
    rows.forEach((row, i) => {
      row.primaryFlag = i === index;
    });
  }
  const checked = ref<boolean[]>([]);
  function remove() {
    draft.value.brands = draft.value.brands.filter(
      (row, i) => !checked.value[i] || (row.id && draft.value.skus?.some((s) => s.itemBrandId === row.id))
    );
    checked.value = [];
    if (!draft.value.brands.some((row) => row.primaryFlag)) primary(draft.value.brands, 0);
  }
</script>
<style scoped>
  .line + .line {
    margin-top: 10px;
  }
</style>
