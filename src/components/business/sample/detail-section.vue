<template>
  <div class="tools">
    <a-button v-if="write(section.key)" type="primary" :disabled="busy || rows.length >= 500 || !section.required.every(write)" @click="emit('replace', [...rows, {}])">
      <PlusOutlined />添加{{ section.title }}
    </a-button>
    <span v-if="section.key === 'schemes'">每单位外币折合人民币元，例如 USD 填 7.1，CNY 填 1。保存后显示方案金额。</span>
    <template v-if="kind === 'quote' && section.key === 'crafts'">
      <strong v-if="showCost && craftCost != null">工费合计 {{ craftCost }} 元</strong>
      <span>工费按单件用量 × 工价计算，工时仅供参考。保存后，有重算权限的经办人可在列表确认覆盖单头工费。</span>
    </template>
    <RowSettings :group="section.key" :disabled="busy || dirty" />
    <a-button v-if="table?.hasQuery" @click="table.reset()">清除明细筛选和排序</a-button>
    <span v-if="section.key === 'measurements'">尺码须与样单所选款号一致</span>
    <span v-if="section.key === 'experiments'">颜色取样品订单明细中的颜色名称</span>
  </div>
  <RecordTable
    @column-visibility="rowAnchors.changed"
    ref="table"
    :table-id="section.tableId"
    :columns="[...columns, ...materialFields]"
    :data-source="rows"
    :row-key="identity"
    :local-value="display"
    bordered
    :pagination="false"
    size="small"
    :scroll="{ x: 'max-content', y: 'max(240px, calc(100dvh - 480px))' }"
  >
    <template #bodyCell="{ column, record }">
      <span v-if="column.dataIndex === 'idx'">{{ rows.indexOf(record) + 1 }}</span>
      <span v-else-if="column.dataIndex === 'lineAmount'">{{ display(record, 'lineAmount') || '—' }}</span>
      <RowCell v-else-if="column.dynamic" :rows="[record]" :item="column.dynamic" :group="section.key" :editable="write(section.key) && !busy" />
      <ProductPhoto v-else-if="column.dataIndex === 'photoId'" :file="record.photo" :editable="editable('photoId')" :width="70"
        @change="(file?: UploadPreviewFile) => setPhoto(record, file)" @pending="(pending: boolean) => emit('upload', record, pending)" />
      <a-button v-else-if="column.dataIndex === 'remove'" type="link" danger :disabled="busy || !removable(record)" @click="remove(record)">移除</a-button>
      <span v-else-if="column.dataIndex === 'schemePrice' || column.dataIndex === 'schemeTotal'">{{ dirty ? '保存后重算' : record[column.dataIndex] ?? '—' }}</span>
      <SampleField v-else :kind="kind" :field="column.dataIndex" :row="record" :label="labelFor(column.dataIndex)"
        :readonly="!editable(column.dataIndex)" @change="(v?: string, label?: string) => update(record, column.dataIndex, v, label)" />
    </template>
  </RecordTable>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, ref } from 'vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import ProductPhoto from '../product/product-photo.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import RowSettings from '../design/row-settings.vue';
  import RowCell from '../design/row-cell.vue';
  import { useRowColumns, compareNumber } from '../design/row-columns';
  import { type Kind, type Line, labelKey } from '/@/api/business/sample/sample-api';
  import { sectionLabels, sectionNumbers, type Section } from '/@/api/business/sample/sample-sections';
  import { previewCraftCost } from './quote-actions';
  import SampleField from './field.vue';
  import { materialLinks } from './references';
  const props = defineProps<{
    active?: boolean;
    section: Section; rows: Line[]; kind: Kind; view: (key: string) => boolean; write: (key: string) => boolean; busy: boolean; dirty: boolean;
  }>();
  const emit = defineEmits<{ replace: [rows: Line[]]; upload: [row: Line, pending: boolean] }>();
  const table = ref<{ hasQuery: boolean; reset(): void }>();
  const columnsApi = useRowColumns();
  const keys = new WeakMap<Line, number>();
  let count = 0;
  function identity(row: Line) {
    if (!keys.has(row)) keys.set(row, ++count);
    return keys.get(row);
  }
  const editable = (key: string) => !props.busy && props.write(props.section.key) && props.write(key);
  const quoteCrafts = computed(() => props.kind === 'quote' && props.section.key === 'crafts');
  const showCost = computed(() => quoteCrafts.value && ['crafts', 'quantity', 'price', 'lineAmount'].every(props.view));
  const craftCost = computed(() => (showCost.value ? previewCraftCost(props.rows) : undefined));
  const labelFor = (key: string) => (quoteCrafts.value && key === 'quantity' ? '单件用量' : sectionLabels[key]);
  const display = (row: Line, key: string) => {
    if (key === 'lineAmount') return showCost.value ? previewCraftCost([row]) ?? '' : '';
    return String(row[labelKey(key)] ?? '');
  };
  const removable = (row: Line) => !row.id || props.section.keys.every((key) => row[key] == null || props.write(key));
  const columns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 56, headerQuery: false },
    ...props.section.keys.filter(props.view).map((key) => ({
      dataIndex: key,
      title: labelFor(key) + (props.section.required.includes(key) ? ' *' : ''),
      width: key.endsWith('Id') || key === 'lineRemark' ? 214 : 152,
      headerQuery: key !== 'photoId',
      headerCompare: sectionNumbers.has(key) ? compareNumber : undefined,
    })),
    ...(showCost.value ? [{ dataIndex: 'lineAmount', title: '工费（元）', width: 152, headerCompare: compareNumber }] : []),
    ...(props.section.key === 'schemes' && ['amount', 'exchangeRate', 'currency'].every(props.view)
      ? ['schemePrice', 'schemeTotal'].filter((key) => props.view(key) && (key !== 'schemeTotal' || props.view('projectQty'))).map((key) => ({
          dataIndex: key, title: sectionLabels[key], width: 168, headerCompare: compareNumber, headerQuery: !props.dirty,
        }))
      : []),
    ...columnsApi.columns(props.section.key),
    ...(props.write(props.section.key) ? [{ dataIndex: 'remove', title: '操作', width: 86, headerQuery: false }] : []),
  ]);
  function update(row: Line, key: string, value?: string, label?: string) {
    if (!editable(key) || !props.rows.includes(row)) return;
    row[key] = value;
    if (key.endsWith('Id')) row[labelKey(key)] = label;
  }
  function setPhoto(row: Line, file?: UploadPreviewFile) {
    if (!editable('photoId') || !props.rows.includes(row)) return;
    Object.assign(row, { photo: file, photoId: file?.id, photoName: file?.fileName });
  }
  function remove(row: Line) {
    if (!props.write(props.section.key) || props.busy || !removable(row)) return;
    emit('replace', props.rows.filter((item) => item !== row));
    emit('upload', row, false);
  }

  const rowAnchors = useReferenceAnchors();
  const materialFields = useSourceColumns<Line>(() => props.rows,
    () => !!props.active && props.section.keys.includes('materialId') && props.view(props.section.key),
    materialLinks<Line>((row) => row.materialId, () => props.view('materialId') && rowAnchors.visible('materialId')), 'detail');
</script>
<style scoped>
  .tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
</style>
