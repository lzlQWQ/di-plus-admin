<template>
  <RecordTable
    ref="detailTable"
    :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_DEVELOPMENT_COLORS"
    :columns="columns"
    :data-source="rows"
    :local-page="localPage"
    :pagination="false"
    :scroll="{ x: 'max-content' }"
    row-key="index"
    size="small"
    bordered
    :empty-hint="editable ? '可添加多组颜色和色号' : '暂无颜色'"
    @query-change="queryChanged"
    @local-rows="syncRows"
  >
    <template #action>
      <strong>颜色及色号（{{ rows.length }}）</strong>
      <a-button v-if="editable" :disabled="disabled || rows.length >= maxColors" @click="append">添加颜色</a-button>
      <a-button v-if="detailTable?.hasQuery" :disabled="disabled" @click="reveal(0)">清除筛选与排序</a-button>
      <span v-if="editable" class="hint">{{
        detailTable?.hasQuery ? '清除筛选和排序后可调整顺序' : '每行至少填写色号或颜色名称，可添加 ' + maxColors + ' 行'
      }}</span>
    </template>
    <template #bodyCell="{ column, record }">
      <template v-if="column.dataIndex === 'index'">{{ record.index + 1 }}</template>
      <a-space v-else-if="column.dataIndex === 'actions'" :size="0">
        <a-button
          type="link"
          size="small"
          :disabled="disabled || !!detailTable?.hasQuery || !record.index"
          :aria-label="'上移第' + (record.index + 1) + '色'"
          @click="move(record.index, -1)"
          >上移</a-button
        >
        <a-button
          type="link"
          size="small"
          :disabled="disabled || !!detailTable?.hasQuery || record.index === rows.length - 1"
          :aria-label="'下移第' + (record.index + 1) + '色'"
          @click="move(record.index, 1)"
          >下移</a-button
        >
        <a-button
          type="link"
          size="small"
          danger
          :disabled="disabled"
          :aria-label="'移除第' + (record.index + 1) + '色'"
          @click="remove(record.index)"
          >移除</a-button
        >
      </a-space>
      <a-input
        v-else-if="editable"
        :value="record[column.dataIndex]"
        :maxlength="100"
        :disabled="disabled"
        allow-clear
        :aria-label="'第' + (record.index + 1) + '行' + column.title"
        @update:value="update(record.index, column.dataIndex, $event)"
      />
      <template v-else>{{ record[column.dataIndex] || '—' }}</template>
    </template>
  </RecordTable>
  <div v-if="hasPages" class="query-table-page">
    <a-pagination
      :current="page"
      :page-size="size"
      :total="matched.length"
      :disabled="disabled"
      :show-total="showTableTotal"
      :page-size-options="PAGE_SIZE_OPTIONS"
      show-size-changer
      show-less-items
      show-quick-jumper
      @change="switchPage"
    />
  </div>
</template>
<script setup lang="ts">
  import { computed, nextTick } from 'vue';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { maxColors } from '/@/constants/business/material/development/development-const';
  import type { DevelopmentColor } from '/@/api/business/material/development/development-model';

  const props = withDefaults(defineProps<{ value?: DevelopmentColor[]; editable?: boolean; disabled?: boolean }>(), { value: () => [] });
  const emit = defineEmits<{ 'update:value': [value: DevelopmentColor[]]; edit: [index: number, key: 'code' | 'name', value: string] }>();
  // 修改单元格时保留原行对象。表头过滤依据失焦前的原值，录入过程中不能让当前行消失。
  const rows = computed(() =>
    props.value.map((color, index) => ({
      index,
      get code() {
        return color.code;
      },
      get name() {
        return color.name;
      },
    }))
  );
  const columns = computed(() => [
    { title: '序号', dataIndex: 'index', width: 68, headerQuery: 'resize', configurable: false },
    { title: '色号', dataIndex: 'code', width: 192, configurable: !props.editable },
    { title: '颜色名称', dataIndex: 'name', width: 218, configurable: !props.editable },
    ...(props.editable ? [{ title: '操作', dataIndex: 'actions', width: 150, headerQuery: false }] : []),
  ]);
  const { detailTable, localPage, queryChanged, syncRows, reveal, matched, page, size, hasPages, switchPage } = useDetailPage(rows);
  function focus(index: number) {
    reveal(index);
    void nextTick(() => (detailTable.value as Partial<RecordTableHandle> | undefined)?.focusRow?.(index));
  }
  function append() {
    if (!props.editable || props.disabled || rows.value.length >= maxColors) return;
    const index = rows.value.length;
    emit('update:value', [...props.value, { code: '', name: '' }]);
    focus(index);
  }
  function move(index: number, delta: number) {
    const next = index + delta;
    if (!props.editable || props.disabled || detailTable.value?.hasQuery || !props.value[index] || !props.value[next]) return;
    const items = [...props.value];
    [items[index], items[next]] = [items[next], items[index]];
    emit('update:value', items);
    focus(next);
  }
  function remove(index: number) {
    if (!props.editable || props.disabled || !props.value[index]) return;
    emit(
      'update:value',
      props.value.filter((_, i) => i !== index)
    );
  }
  function update(index: number, key: 'code' | 'name', value?: string) {
    if (!props.editable || props.disabled || !props.value[index] || !['code', 'name'].includes(key)) return;
    emit('edit', index, key, value ?? '');
  }
  defineExpose({ reveal: focus });
</script>
<style scoped>
  .hint {
    color: var(--di-secondary);
  }
</style>
