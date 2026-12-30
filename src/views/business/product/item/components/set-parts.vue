<template>
  <a-card data-change-field="parts" title="套装组成" size="small" :bordered="false">
    <template #extra><span style="display:inline-flex;margin-inline-end:8px"><RowSettings group="parts" /></span>
      <a-space v-if="editable" wrap>
        <a-button data-design-button="新建内建子款" v-if="canCreateChild" @click="add()">新建内建子款</a-button>
        <a-button v-if="canReference" data-design-button="引用独立款" type="primary" @click="choose">引用独立款</a-button>
        <a-button data-design-button="套装组成·移除所选" danger :disabled="!checked.some(Boolean)" @click="remove">移除所选</a-button>
      </a-space>
    </template>
    <p v-if="!readonly && !editable" class="denied">【无修改权限】</p>
    <a-alert v-if="!readonly" message="每套只选一个主件。保存后可并排对比或打开子款，再到货品规格维护套装对照。" type="info" show-icon />
    <a-empty v-if="!draft.parts.length" description="暂无组成" />
    <a-row v-for="(part, i) in draft.parts" :key="part.id || part.childItemId || i" :gutter="[12, 8]" class="part" align="middle">
      <a-col :xs="24" :lg="11">
        <a-space v-if="part.childItemId" wrap>
          <a-tag>{{ part.ownerSetId ? '内建子款' : '独立款' }}</a-tag>
          <span>{{ [user.canViewField('productItem', 'code') && part.childCode, user.canViewField('productItem', 'name') && part.childName].filter(Boolean).join(' · ') || '子款' }}</span>
        </a-space>
        <a-space v-else>
          <a-input
            v-if="user.canViewField('productItem', 'code')"
            v-model:value="part.childCode"
            placeholder="留空自动生成子款号"
            :disabled="!canCreateChild || !user.canEditField('productItem', 'code')"
          />
          <a-input v-model:value="part.childName" placeholder="子款名称" :disabled="!canCreateChild" />
        </a-space>
      </a-col>
      <a-col><a-input-number v-model:value="part.quantity" addon-before="用量" :precision="0" :min="1" :disabled="!editable" /></a-col>
      <a-col><a-input-number v-model:value="part.sortOrder" addon-before="排序" :precision="0" :min="0" :disabled="!editable" /></a-col>
      <a-col><a-radio :checked="part.primaryFlag" :disabled="!editable" @change="primary(i)">主件</a-radio></a-col>
      <a-col v-if="editable"><a-checkbox v-model:checked="checked[i]" /></a-col>
      <RowFields group="parts" :row="part" :editable="editable" />
    </a-row>
  </a-card>
  <RecordPanel :open="open" title="选择独立普通款" :dirty="false" :dialog-width="860" @close="close">
    <a-form v-if="!reviewing" class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键词" class="query-form-item">
          <a-input v-model:value.trim="keyword" :placeholder="keywordHint" allow-clear />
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
        <a-button :disabled="busy || !list.current" @click="list.open()">详情</a-button>
        <a-button :disabled="busy || !count" @click="review">{{ reviewing ? '返回候选' : '查看已选（' + count + '）' }}</a-button>
        <a-button :disabled="busy || !count" @click="clear">清空选择</a-button>
      </div>
      <div class="table-setting-block" :style="{ display: reviewing ? 'none' : undefined }">
        <TableOperator v-model="columns" :show-fullscreen="false" :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_SET_PICKER" :refresh="fetchItems" />
      </div>
    </div>
    <a-alert v-if="failure" :message="failure" type="error" show-icon />
    <RecordTable
      :key="reviewing ? 'review' : 'candidates'"
      :data-source="rows"
      :query="reviewing ? undefined : query"
      @query-change="pageChange(1, query.pageSize)"
      :loading="busy"
      :columns="reviewing ? reviewColumns : columns"
      v-bind="tableBinding"
      row-key="id"
      size="small"
      bordered
      :scroll="{ x: 'max-content', y: 'min(44dvh,440px)' }"
      :pagination="false"
    >
      <template #bodyCell="{ record, column }">
        <ProductPhoto v-if="column.dataIndex === 'images'" :file="record.images?.[0]?.file" />
        <template v-else-if="column.dataIndex === (view('code') ? 'code' : 'name')">
          {{ record[column.dataIndex] }} <a-tag v-if="included.has(record.id)">已引用</a-tag>
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="reviewing ? reviewColumns : columns" title="独立款详情">
      <template #value="{ column, record, value }">
        <ProductPhoto v-if="column.dataIndex === 'images'" :file="(record as Item).images?.[0]?.file" :width="140" />
        <span v-else>{{ value ?? '—' }}</span>
      </template>
    </RecordPreview>
    <div class="query-table-page">
      <span class="record-count" aria-live="polite">已选 {{ count }} 款</span>
      <a-pagination
        v-if="!reviewing"
        :disabled="busy"
        :current="query.pageNum"
        :page-size="query.pageSize"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :total="total"
        :show-total="showTableTotal"
        show-size-changer
        show-quick-jumper
        show-less-items
        @change="pageChange"
      />
    </div>
    <template #footer="{ close: leave }">
      <a-space wrap style="margin-right: auto">
        <a-button @click="leave()">取消</a-button>
        <a-button type="primary" :loading="appending" :disabled="busy || !canReference || !targets.length" @click="pick">
          {{ needsReview ? '核对已选（' + count + '）' : count ? '选用（' + count + '）' : '选用当前行' }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';

  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useSourceSelection } from '/@/components/business/source-selection';
  import { computed, reactive, ref, watch } from 'vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import type { Draft, Item, ItemQuery } from '/@/api/business/product/item/item-model';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import { savedRows } from '/@/views/business/product/item/components/saved-position';

  const props = defineProps<{ readonly: boolean }>();
  const draft = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const view = (key: string) => user.canViewField('productItem', key);
  const editable = computed(() => !props.readonly && view('parts') && user.canEditField('productItem', 'parts'));
  const canReference = computed(() => editable.value && user.hasPermission('product:item:query') && (view('code') || view('name')));
  const keywordHint = computed(() => [view('code') && '款号', view('name') && '款名'].filter(Boolean).join(' / '));
  const canCreateChild = computed(() => editable.value && user.hasPermission('product:item:add') && user.canEditField('productItem', 'name'));
  const open = ref(false);
  const keyword = ref<string>();
  const query = reactive<ItemQuery>({ pageNum: 1, pageSize: PAGE_SIZE, setFlag: false, disabledFlag: false });
  function primary(index: number) {
    if (!editable.value) return;
    draft.value.parts.forEach((p, i) => {
      p.primaryFlag = i === index;
    });
  }
  const checked = ref<boolean[]>([]);
  function capturePosition() {
    const before = draft.value.parts;
    const selected = before.filter((_, index) => checked.value[index]);
    return () => {
      if (!editable.value || !selected.length) return;
      const after = draft.value.parts;
      const lookup = savedRows(before, after, (part) =>
        part.childItemId && !part.ownerSetId ? part.childItemId : JSON.stringify([part.childName?.trim(), part.quantity, part.primaryFlag])
      );
      const matches = new Set(selected.map(lookup));
      checked.value = after.map((row) => matches.has(row));
    };
  }
  defineExpose({ capturePosition });
  function remove() {
    if (!editable.value) return;
    draft.value.parts = draft.value.parts.filter((_, i) => !checked.value[i]);
    checked.value = [];
    if (!draft.value.parts.some((p) => p.primaryFlag)) primary(0);
  }
  const included = computed(() => new Set(draft.value.parts.map((part) => part.childItemId)));
  const selection = useSourceSelection<Item, ItemQuery>({
    title: '独立款',
    preview: true,
    allowed: () => open.value && canReference.value,
    key: (row) => row.id,
    version: (row) => [row.version, view('code') && row.code, view('name') && row.name],
    eligible: (row) => !!row.id && !included.value.has(row.id) && !row.ownerSetId && row.id !== draft.value.id &&
      !row.setFlag && !row.disabledFlag && !!((view('code') && row.code) || (view('name') && row.name)),
    fetch: async (params) => {
      const { data } = await itemApi.page({ ...params, setFlag: false, disabledFlag: false });
      return { total: data.total, list: data.list.filter((row) => row.id !== draft.value.id && !row.ownerSetId && !row.setFlag && !row.disabledFlag) };
    },
    report: (error) => errorReporter.captureError(error),
  });
  const { busy, appending, failure, rows, tableBinding, targets, total, count, reviewing, needsReview, review, clear, list } = selection;
  const available = computed(() =>
    [
      { title: '款图', dataIndex: 'images', width: 86 },
      { title: '款号', dataIndex: 'code', width: 182 },
      { title: '款名', dataIndex: 'name', width: 220 },
    ].filter((c) => user.canViewField('productItem', c.dataIndex))
  );
  const saved = ref<typeof available.value>();
  const columns = computed({
    get: () => (saved.value ?? available.value).filter((column) => user.canViewField('productItem', column.dataIndex)),
    set: (value) => { saved.value = value; },
  });
  const reviewColumns = computed(() => available.value.map((col) => ({ ...col, headerQuery: 'resize' })));
  function pick() {
    return selection.confirm((items) => {
      items.forEach((row) => add(row));
      close();
    });
  }
  function add(item?: Item) {
    if (!editable.value || (!item && !canCreateChild.value)) return;
    draft.value.parts.push({
      childItemId: item?.id,
      childCode: view('code') ? item?.code : undefined,
      childName: view('name') ? item?.name : undefined,
      primaryFlag: !draft.value.parts.length,
      quantity: 1,
      sortOrder: draft.value.parts.length + 1,
    });
  }
  function choose() {
    if (!canReference.value) return;
    selection.reset();
    open.value = true;
    void reset();
  }
  const fetchItems = () => selection.load(query, (page) => { query.pageNum = page; });
  function pageChange(page: number, size: number) {
    if (reviewing.value || appending.value) return;
    query.pageNum = query.pageSize === size ? page : 1;
    query.pageSize = size;
    return fetchItems();
  }
  function search() {
    query.keyword = keyword.value || undefined;
    return pageChange(1, query.pageSize);
  }
  function reset() {
    keyword.value = undefined;
    Object.assign(query, { headerSort: undefined, headerFilters: [] });
    return search();
  }
  function close() {
    open.value = false;
    selection.reset();
  }
  watch([canReference, draft, () => draft.value.id, () => user.permissionVersion, () => user.loginStamp], () => {
    checked.value = [];
    close();
  });
</script>
<style scoped>
  .part {
    padding: 12px 0;
    border-bottom: 1px solid var(--ant-color-border-secondary, var(--di-line));
  }
  .part :deep(.ant-input-number-group-wrapper) {
    width: 132px;
  }
</style>
