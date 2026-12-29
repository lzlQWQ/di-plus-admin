<template>
  <a-button v-if="allowed" size="small" :data-design-button="title" data-design-trigger="saved" @click="show">{{ title }}</a-button>
  <a-modal
    v-model:open="visible"
    :width="780"
    :title="title"
    :ok-text="'追加所选（' + picked.length + '）'"
    :ok-button-props="{ disabled: loading || !picked.length || !allowed }"
    @ok="apply"
    @cancel="close"
  >
    <div class="picker">
      <template v-if="measurement">
        <a-select
          v-model:value="category"
          show-search
          option-filter-prop="label"
          :options="categories"
          :placeholder="categories.length ? '选择同一尺码组的尺寸部位分类' : '当前尺码组没有可用的尺寸分类'"
          @change="load"
        />
        <span>只追加已关联款码的厘米尺寸，跳过停用、重复、超出精度或单位不明的行。原尺寸及公差不变。</span>
      </template>
      <template v-else>
        <a-input-search v-model:value="keyword" allow-clear placeholder="按工艺名称查询" @search="search" />
        <span>将名称作为部位，描述作为制作要求。跳过重复、空白和超长内容，可在带入后调整。</span>
      </template>
      <a-spin :spinning="loading">
        <a-empty v-if="!rows.length" :description="measurement ? '暂无可追加尺寸，请检查分类、尺码组和款码关联' : '本页没有可追加的工艺说明'" />
        <template v-else>
          <a-checkbox
            :checked="picked.length === rows.length"
            :indeterminate="!!picked.length && picked.length < rows.length"
            @change="picked = $event.target.checked ? rows : []"
            >全选本页 · 可追加 {{ rows.length }} 行</a-checkbox
          >
          <div class="options">
            <label v-for="(row, i) in rows" :key="i">
              <a-checkbox
                :checked="picked.includes(row)"
                @change="picked = $event.target.checked ? [...picked, row] : picked.filter((x) => x !== row)"
              />
              <strong>{{ row.position }}</strong>
              <span v-if="measurement">{{ row.sizeCode }} · {{ row.length }} cm</span>
              <span>{{ row.instruction || row.remark }}</span>
            </label>
          </div>
        </template>
      </a-spin>
      <div v-if="!measurement && total > limit" class="query-table-page">
        <a-pagination
          v-model:current="page"
          size="small"
          :total="total"
          :page-size="limit"
          :show-size-changer="false"
          show-less-items
          @change="load"
        />
      </div>
    </div>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { Draft } from '/@/api/business/product/item/item-model';
  import { productSizePartApi, productSizePartCategoryApi } from '/@/api/business/product/size-part/size-part-api';
  import type { ProductSizePartCategoryVO } from '/@/api/business/product/size-part/size-part-model';
  import { productCraftApi } from '/@/api/business/product/craft/craft-api';
  import { missingCrafts, missingSizes, type Suggestion } from './technical-snapshot';
  const props = defineProps<{ draft: Draft; measurement?: boolean }>();
  const emit = defineEmits<{ append: [items: Suggestion[]] }>();
  const title = computed(() => (props.measurement ? '带入尺寸矩阵' : '带入工艺说明'));
  const user = useUserStore();
  const can = (mod: string, key: string) => user.canViewField(mod, key);
  const allowed = computed(
    () =>
      user.permissionsReady &&
      (props.measurement
        ? ['sizePart', 'sizePartCategory', 'sizeGroup'].every((k) => user.hasPermission('product:' + k + ':query')) &&
          ['sizeGroupId', 'sizes'].every((k) => can('productItem', k)) &&
          ['name', 'sizeGroupId'].every((k) => can('productSizePartCategory', k)) &&
          ['name', 'unit', 'status', 'sizeValues'].every((k) => can('productSizePart', k))
        : user.hasPermission('product:craft:query') && can('productCraft', 'name') && can('productCraft', 'description'))
  );
  const visible = ref(false),
    loading = ref(false),
    keyword = ref(''),
    category = ref<string>(),
    page = ref(1),
    total = ref(0),
    limit = PAGE_SIZE;
  const categories = ref<{ value: string; label: string }[]>([]);
  const rows = ref<Suggestion[]>([]),
    picked = ref<Suggestion[]>([]);
  let seq = 0,
    session = captureSession(),
    term = '';
  function close() {
    ++seq;
    visible.value = false;
    loading.value = false;
    rows.value = [];
    picked.value = [];
    categories.value = [];
  }
  watch(() => [props.draft, props.draft.sizeGroupId, allowed.value], close);
  onBeforeUnmount(close);
  function search() {
    term = keyword.value.trim();
    page.value = 1;
    void load();
  }
  function flatten(list: ProductSizePartCategoryVO[], path = '') {
    for (const item of list) {
      const label = path + (item.name || '');
      if (item.name && item.sizeGroupId === props.draft.sizeGroupId) categories.value.push({ value: item.id, label });
      flatten(item.children ?? [], label + ' / ');
    }
  }
  async function show() {
    if (!allowed.value) return;
    if (props.measurement && (!props.draft.sizeGroupId || !props.draft.sizes.some((s) => s.sizeId && !s.disabledFlag)))
      return message.info('请先选择尺码组并带入组内尺码');
    close();
    session = captureSession();
    visible.value = true;
    page.value = 1;
    total.value = 0;
    term = keyword.value = '';
    category.value = undefined;
    if (props.measurement) {
      const token = ++seq;
      loading.value = true;
      try {
        const { data } = await productSizePartCategoryApi.queryTree();
        if (token !== seq || !isCurrentSession(session)) return;
        flatten(data);
        category.value = categories.value[0]?.value;
      } finally {
        if (token === seq) loading.value = false;
      }
    }
    await load();
  }
  async function load() {
    const token = ++seq;
    rows.value = [];
    picked.value = [];
    loading.value = true;
    try {
      if (props.measurement) {
        if (!category.value) return;
        const { data } = await productSizePartApi.queryMatrix({ categoryId: category.value, status: 1 });
        if (token === seq && isCurrentSession(session) && data.category.id === category.value)
          rows.value = missingSizes(props.draft, data, can('productSizePart', 'measureMethod'));
      } else {
        const { data } = await productCraftApi.queryPage({ name: term || undefined, pageNum: page.value, pageSize: limit });
        if (token !== seq || !isCurrentSession(session)) return;
        rows.value = missingCrafts(props.draft, data.list ?? []);
        total.value = Number(data.total);
      }
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  function apply() {
    if (!allowed.value || !isCurrentSession(session) || !picked.value.length || loading.value) return;
    if (props.draft[props.measurement ? 'measurements' : 'crafts'].length + picked.value.length > 500)
      return message.warning('每组最多 500 行，请减少选择');
    emit(
      'append',
      rows.value.filter((row) => picked.value.includes(row))
    );
    close();
  }
</script>
<style scoped>
  .picker,
  .options {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .options {
    gap: 0;
    margin-top: 8px;
    max-height: 45dvh;
    overflow: auto;
  }
  .options label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    padding: 10px;
    border-bottom: 1px solid var(--ant-color-border-secondary);
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .options strong {
    min-width: 120px;
  }
  .options label:hover {
    background: var(--ant-color-fill-tertiary);
  }
</style>
