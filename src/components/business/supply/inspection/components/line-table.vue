<template>
  <RecordSection :title="names[group]" :hint="hint">
    <template #meta>
      <a-space wrap :size="8">
        <span>{{ rows.length }} / {{ limited ? 1 : 200 }}</span>
        <a-button v-if="write(group)" :disabled="!mayAdd" type="primary" @click="add">
          {{ group === 'rolls' ? '新增卷匹' : '新增疵点' }}
        </a-button>
      </a-space>
    </template>
    <a-alert v-if="!valid" type="warning" show-icon message="明细格式异常，已保留历史记录，请联系管理员。" />
    <a-typography-text v-else-if="editable && !write(group)" type="danger">【无修改权限】请核对整组及明细列权限。</a-typography-text>
    <RecordTable
      v-if="valid && columns.length"
      :columns="columns"
      :data-source="rows"
      row-key="index"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content' }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'index'">{{ record.index + 1 }}</template>
        <a-button v-else-if="column.key === 'remove'" type="link" danger size="small" :disabled="busy" @click="remove(record.index)">移除</a-button>
        <template v-else-if="!writable(column.key)">
          {{ cellText(record.row, column.key) }}
          <a-typography-text v-if="write(group)" type="danger">【无修改权限】</a-typography-text>
        </template>
        <EnumSelect
          v-else-if="column.key === 'flawRollNo' || column.key === 'flawPoints'"
          :value="record.row[column.key]"
          :disabled="busy"
          :options="column.key === 'flawPoints' ? points : rolls"
          :placeholder="column.key === 'flawPoints' ? '请选择' : '选择卷号'"
          @change="edit(record.index, column.key, $event)"
        />
        <template v-else-if="column.key === 'flawImages'">
          <a-checkbox-group
            :value="imageIds(record.row)"
            :options="images"
            :disabled="busy"
            @change="edit(record.index, column.key, $event.join(','))"
          />
          <a-button
            v-if="hasLostImage(record.row)"
            :disabled="busy"
            type="link"
            danger
            size="small"
            @click="edit(record.index, column.key, remainingIds(record.row).join(','))"
            >解除失效图片关联</a-button
          >
        </template>
        <DecimalNumber
          v-else-if="numeric.includes(column.key)"
          :value="record.row[column.key]"
          :controls="false"
          :disabled="busy"
          :aria-label="column.title"
          @update:value="edit(record.index, column.key, $event)"
        />
        <a-input
          v-else
          :value="record.row[column.key]"
          :maxlength="column.key === 'flawPosition' ? 100 : 64"
          :disabled="busy"
          :aria-label="column.title"
          @update:value="edit(record.index, column.key, $event)"
        />
      </template>
    </RecordTable>
    <a-space v-if="group === 'rolls' && rows.length" wrap :size="16">
      <span v-for="key in ['rollQuantity', 'rollRejected'].filter(visible)" :key="key">
        {{ names[key] }}合计 <strong>{{ total(key) }}</strong>
      </span>
    </a-space>
  </RecordSection>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { displayDecimal } from '/@/lib/decimal';
  import Decimal from 'decimal.js';
  import { inspectionAccess, inspectionLabels as names, type InspectionKind, type InspectionDraft } from '/@/api/business/supply/quality-model';
  import { inspectionLines, lineKeys, requiredLineKeys, type InspectionGroup, type InspectionLine } from '/@/api/business/supply/quality-lines';
  import type { SupplyRow } from '/@/api/business/supply/supply-api';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';

  const props = defineProps<{
    kind: InspectionKind;
    group: InspectionGroup;
    draft: InspectionDraft;
    current?: SupplyRow;
    files: UploadPreviewFile[];
    busy: boolean;
    editable: boolean;
    write: (key: string) => boolean;
    rollNumber?: string;
  }>();
  const emit = defineEmits<{ change: [value: string] }>();
  const access = inspectionAccess(props.kind);
  const numeric = ['rollQuantity', 'rollRejected', 'flawQuantity'];
  const exempt = computed(() => props.draft.inspectionType === 'EXEMPT');
  const lines = computed(() => inspectionLines(props.draft[props.group]));
  const valid = computed(() => !!lines.value);
  const rows = computed(() => lines.value?.map((row, index) => ({ row, index })) || []);
  const visible = (key: string) => access.lineView(props.group, key);
  const allowed = computed(() =>
    new Set(props.write(props.group) ? lineKeys(props.kind, props.group).filter(key => access.lineWrite(props.group, key, props.current)) : [])
  );
  const writable = (key: string) => allowed.value.has(key);
  const points = ['0', '1', '2', '3', '4'].map((value) => ({ value, desc: value + ' 分' }));
  const rolls = computed(() =>
    access.lineView('rolls', 'rollNo')
      ? [
          ...new Set(
            inspectionLines(props.draft.rolls)
              ?.map((row) => row.rollNo?.trim())
              .filter(Boolean)
          ),
        ].map((value) => ({ value, desc: value }))
      : []
  );
  const images = computed(() =>
    props.files.flatMap((file, index) =>
      file.id ? [{ value: file.id, label: '图 ' + (index + 1) + ' · ' + (file.name || file.fileName || '缺陷图片') }] : []
    )
  );
  const imageIds = (row: InspectionLine) => row.flawImages?.split(',').filter(Boolean) || [];
  const remainingIds = (row: InspectionLine) => imageIds(row).filter((id) => props.draft.defectImages?.split(',').includes(id));
  const hasLostImage = (row: InspectionLine) => remainingIds(row).length !== imageIds(row).length;
  const limited = computed(() => props.group === 'rolls' && visible('rollNo') && !!props.rollNumber);
  const noRollAccess = computed(() => props.group === 'flaws' && rolls.value.length > 0 && !writable('flawRollNo'));
  const mayAdd = computed(() => !props.busy && valid.value && !exempt.value && !noRollAccess.value && rows.value.length < (limited.value ? 1 : 200));
  const hint = computed(() => {
    if (exempt.value) return '免检无需登记明细。';
    if (limited.value) return '本次仅可登记送货卷号 ' + props.rollNumber + '。';
    if (noRollAccess.value && props.write(props.group)) return '已登记卷匹，请先取得所属卷号填写权限。';
    if (props.group === 'rolls') return '各卷实检量与不合格数分别汇总，须与检验信息一致。';
    return visible('flawImages') ? '在检验信息中上传缺陷图片后，可按疵点关联多张。' : '每个疵点单独登记位置与扣分。';
  });
  const columns = computed(() => {
    const fields = lineKeys(props.kind, props.group)
      .filter(visible)
      .filter(
        (key) =>
          (key !== 'flawRollNo' || rolls.value.length || rows.value.some((item) => item.row.flawRollNo)) &&
          (key !== 'flawImages' || images.value.length || rows.value.some((item) => item.row.flawImages))
      );
    return fields.length
      ? [
          { key: 'index', title: '序号', width: 66 },
          ...fields.map((key) => ({
            key,
            title: names[key] + (requiredLineKeys[props.group].includes(key) || key === 'flawRollNo' ? ' *' : ''),
            width: key === 'flawImages' ? 264 : key === 'flawPoints' ? 128 : 174,
          })),
          ...(props.write(props.group) ? [{ key: 'remove', title: '操作', width: 86, fixed: 'right' }] : []),
        ].map((col) => ({ ...col, dataIndex: col.key, headerQuery: 'resize' }))
      : [];
  });
  const Amount = Decimal.clone({ precision: 32 });
  function total(key: string) {
    return rows.value.reduce((sum, { row }) => (/^\d+(\.\d+)?$/.test(row[key]) ? sum.plus(row[key]) : sum), new Amount(0)).toFixed();
  }
  function cellText(row: InspectionLine, key: string) {
    if (key === 'flawImages')
      return (
        imageIds(row)
          .map((id) => images.value.find((item) => item.value === id)?.label || '图片不可访问')
          .join('、') || '—'
      );
    return numeric.includes(key) ? displayDecimal(row[key]) : row[key] || '—';
  }
  function change(values: InspectionLine[]) {
    if (props.busy || !valid.value || !props.write(props.group)) return;
    emit('change', JSON.stringify(values.map((row) => Object.fromEntries(Object.entries(row).filter(([key, value]) => writable(key) && value)))));
  }
  function add() {
    if (!lines.value || !mayAdd.value) return;
    const row: InspectionLine =
      props.group === 'rolls'
        ? { rollNo: props.rollNumber || '', rollRejected: '0' }
        : { flawRollNo: rolls.value.length === 1 ? rolls.value[0].value : '', flawQuantity: '1' };
    change([...lines.value, row]);
  }
  function remove(index: number) {
    if (lines.value) change(lines.value.filter((_, i) => i !== index));
  }
  function edit(index: number, key: string, value?: string | number | null) {
    if (!lines.value || !writable(key)) return;
    change(lines.value.map((row, i) => (i === index ? { ...row, [key]: String(value ?? '') } : row)));
  }
</script>
<style scoped>
  .ant-input-number {
    width: 100%;
  }
  .ant-checkbox-group {
    display: grid;
    gap: 8px;
    overflow-wrap: anywhere;
  }
</style>
