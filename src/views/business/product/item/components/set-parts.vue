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
  <RecordPanel v-model:open="open" title="选择独立普通款" :dirty="false">
    <a-input-search v-model:value.trim="query.keyword" placeholder="输入款号或款名" enter-button="查询" @search="choose" />
    <div class="table-btn-block margin-top10">
      <div class="table-operate-block">
        <a-button type="primary" :disabled="!canPick" @click="pick">选用</a-button>
        <a-button :disabled="!list.current" @click="list.open()">详情</a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :show-fullscreen="false" :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_SET_PICKER" :refresh="fetchItems" />
      </div>
    </div>
    <RecordTable
      :data-source="candidates"
      :query="query"
      @query-change="choose"
      :loading="loading"
      :columns="columns"
      v-bind="list.table"
      row-key="id"
      size="small"
      bordered
      :scroll="{ x: 'max-content' }"
      :pagination="false"
    >
      <template #bodyCell="{ record, column }">
        <ProductPhoto v-if="column.dataIndex === 'images'" :file="record.images?.[0]?.file" />
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="独立款详情">
      <template #value="{ column, record, value }">
        <ProductPhoto v-if="column.dataIndex === 'images'" :file="(record as Item).images?.[0]?.file" :width="140" />
        <span v-else>{{ value ?? '—' }}</span>
      </template>
    </RecordPreview>
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-model:current="query.pageNum"
        v-model:page-size="query.pageSize"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :total="total"
        :show-total="showTableTotal"
        show-size-changer
        show-quick-jumper
        @change="fetchItems"
      /></div
  ></RecordPanel>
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
  import { useRecordList } from '/@/components/framework/record-list';
  import { computed, ref } from 'vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import type { Draft, Item, ItemQuery } from '/@/api/business/product/item/item-model';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ readonly: boolean }>();
  const draft = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const editable = computed(() => !props.readonly && user.canEditField('productItem', 'parts'));
  const canReference = computed(() => editable.value && user.hasPermission('product:item:query'));
  const canCreateChild = computed(() => editable.value && user.hasPermission('product:item:add') && user.canEditField('productItem', 'name'));
  const open = ref(false);
  const loading = ref(false);
  const query = ref<ItemQuery>({ pageNum: 1, pageSize: PAGE_SIZE, setFlag: false, disabledFlag: false });
  const total = ref(0);
  const candidates = ref<Item[]>([]);
  let sequence = 0;
  function primary(index: number) {
    draft.value.parts.forEach((p, i) => {
      p.primaryFlag = i === index;
    });
  }
  const checked = ref<boolean[]>([]);
  function remove() {
    draft.value.parts = draft.value.parts.filter((_, i) => !checked.value[i]);
    checked.value = [];
    if (!draft.value.parts.some((p) => p.primaryFlag)) primary(0);
  }
  const list = useRecordList(() => candidates.value, { disabled: () => loading.value });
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
  const canPick = computed(
    () => canReference.value && !loading.value && list.targets.length && list.targets.every((row) => !draft.value.parts.some((part) => part.childItemId === row.id))
  );
  function pick() {
    if (canPick.value) list.targets.forEach((row) => add(row));
  }
  function add(item?: Item) {
    if (!editable.value || (!item && !canCreateChild.value)) return;
    draft.value.parts.push({
      childItemId: item?.id,
      childCode: item?.code,
      childName: item?.name,
      primaryFlag: !draft.value.parts.length,
      quantity: 1,
      sortOrder: draft.value.parts.length + 1,
    });
    open.value = false;
  }
  function choose() {
    if (!canReference.value) return;
    open.value = true;
    query.value.pageNum = 1;
    void fetchItems();
  }
  async function fetchItems() {
    if (!editable.value || !user.hasPermission('product:item:query')) return;
    const session = captureSession();
    const seq = ++sequence;
    loading.value = true;
    candidates.value = [];
    try {
      const { data } = await itemApi.page({ ...query.value });
      if (seq !== sequence || !isCurrentSession(session)) return;
      candidates.value = data.list.filter((item) => item.id !== draft.value.id);
      total.value = data.total;
    } catch (e) {
      if (isCurrentSession(session) && !isStaleSessionError(e)) errorReporter.captureError(e);
    } finally {
      if (seq === sequence) loading.value = false;
    }
  }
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
