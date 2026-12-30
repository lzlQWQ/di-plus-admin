<template>
  <section v-if="visible" data-change-field="factories" class="factory-panel">
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="detailTable"
      :table-id="TABLE_ID_CONST.EMBEDDED.ITEM_FACTORIES"
      :columns="columns"
      :pin-leading="['factoryCode']"
      :data-source="rows"
      :local-page="localPage"
      :pagination="false"
      :scroll="{ y: 'clamp(190px, 46dvh, 560px)' }"
      :row-key="rowKey"
      v-bind="list.table"
      size="small"
      bordered
      empty-hint="尚未指定加工厂"
      @query-change="queryChanged"
      @local-rows="syncRows"
    >
      <template #action>
        <div v-if="editable && rows.length < limit" class="factory-picker">
          <PartnerSelect :key="selectedIds.join(',')" kind="factory" :exclude="selectedIds" placeholder="搜索编码或名称，选择后添加" @pick="add" />
        </div>
        <a-button :disabled="!list.single" @click="list.single && list.open(list.single)">{{ editable ? '编辑所选' : '查看详情' }}</a-button>
        <a-popconfirm v-if="editable" :open="!!removing.length" :disabled="!list.targets.length"
          :title="'从本款移除所选 ' + removing.length + ' 家加工厂？'" ok-text="移除" cancel-text="取消"
          @open-change="requestRemove" @confirm="remove">
          <a-button danger :disabled="!list.targets.length">移除所选</a-button>
        </a-popconfirm>
        <RowSettings group="factories" />
        <a-button v-if="detailTable?.hasQuery" @click="detailTable.reset()">清除筛选与排序</a-button>
        <a-button v-if="source.failed.value" :loading="source.loading.value" @click="source.reload()">重新读取加工厂档案字段</a-button>
        <span v-if="editable && rows.length >= limit">已达 {{ limit }} 家上限</span>
        <span>共 {{ matched.length }} 家，已选 {{ list.selected.length }} 家</span>
      </template>
      <template #bodyCell="{ column, record }">
        <RowCell v-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="factories" :editable="editable" />
        <a-input v-else-if="column.dataIndex === 'factoryItemCode'" v-model:value="record.factoryItemCode" :disabled="!editable"
          :aria-label="(record.factoryName || record.factoryCode) + ' 工厂款号'" :maxlength="64" placeholder="选填" />
      </template>
    </RecordTable>
    <div v-if="hasPages" class="query-table-page">
      <a-pagination :total="matched.length" :current="page" :page-size="size" :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal" show-size-changer show-less-items show-quick-jumper @change="switchPage" />
    </div>
    <RecordPreview :list="list" :columns="[...base, ...detail.columns.value]" title="指定加工厂">
      <template #value="{ record, column, value }">
        <a-input v-if="column.dataIndex === 'factoryItemCode'" v-model:value="(record as Line).factoryItemCode" :disabled="!editable"
          aria-label="工厂款号" :maxlength="64" placeholder="选填" />
        <span v-else>{{ value || '—' }}</span>
      </template>
      <template #children>
        <a-button v-if="detail.failed.value" :loading="detail.loading.value" @click="detail.reload()">重新读取加工厂档案字段</a-button>
        <RowFields v-if="list.current" group="factories" :row="list.current" :editable="editable" />
      </template>
    </RecordPreview>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, shallowRef, watch } from 'vue';
  import type { ItemFactory } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useRecordList, type RecordTableHandle } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { useRowColumns, type DetailRow } from '/@/components/business/design/row-columns';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import { captureRows } from './saved-position';

  type Line = ItemFactory & DetailRow;
  const props = defineProps<{ readonly: boolean; active: boolean }>();
  const rows = defineModel<Line[]>({ required: true });
  const limit = 200;
  const user = useUserStore();
  const visible = computed(() => user.canViewField('productItem', 'factories') && canReference('factory'));
  const editable = computed(() => props.active && visible.value && !props.readonly && user.canEditField('productItem', 'factories'));
  const rowKey = (row: Line) => row.factoryId;
  const selectedIds = computed(() => rows.value.map(rowKey));
  const list = useRecordList(() => rows.value, { key: rowKey, disabled: () => !props.active || !visible.value });
  const { detailTable, localPage, page, size, matched, hasPages, syncRows, queryChanged, switchPage, reveal } = useDetailPage(rows);
  const local = useRowColumns();
  const target = { source: 'partnerFactory', label: '加工厂', slot: 'factory', id: rowKey };
  const rowAnchors = useReferenceAnchors();
  const source = useReferenceFields<Line>({
    ...target, rows: () => rows.value, enabled: () => props.active && visible.value && rowAnchors.visible('factoryCode', 'factoryName'),
  });
  const detail = useReferenceFields<Line>({
    ...target, rows: () => list.current ? [list.current] : [], view: 'detail',
    enabled: () => props.active && visible.value && list.previewOpen,
  });
  const base = [
    { dataIndex: 'factoryCode', title: '加工厂编码', width: 176, configurable: false },
    { dataIndex: 'factoryName', title: '加工厂名称', width: 240 },
    { dataIndex: 'factoryItemCode', title: '工厂款号', width: 196 },
  ];
  const columns = computed(() => [...base, ...source.columns.value, ...local.columns('factories')]);
  const removing = shallowRef<Line[]>([]);
  watch([editable, () => rows.value], () => { removing.value = []; });
  function requestRemove(open: boolean) {
    removing.value = open && editable.value ? [...list.targets] : [];
  }
  function remove() {
    const selected = new Set(removing.value);
    removing.value = [];
    if (!selected.size || !editable.value || list.targets.length !== selected.size || !list.targets.every((row) => selected.has(row))) return;
    rows.value = rows.value.filter((row) => !selected.has(row));
    list.clear();
    list.locate(undefined);
  }
  function add(factory?: { id: string; code?: string; name: string }) {
    if (!factory?.id || !editable.value || rows.value.length >= limit || selectedIds.value.includes(factory.id)) return;
    rows.value.push({ factoryId: factory.id, factoryCode: factory.code, factoryName: factory.name });
    list.clear();
    list.locate(undefined);
    reveal(rows.value.length - 1);
    void nextTick(() => (detailTable.value as RecordTableHandle | undefined)?.focusRow?.(factory.id, 'factoryItemCode', true));
  }
  function capturePosition() {
    const restore = captureRows(list, rows.value, rowKey, rowKey);
    return () => restore(rows.value);
  }
  defineExpose({ capturePosition });
</script>
<style scoped>
  .factory-panel {
    min-width: 0;
  }
  .factory-picker {
    width: min(100%, 360px);
    min-width: 0;
  }
</style>
