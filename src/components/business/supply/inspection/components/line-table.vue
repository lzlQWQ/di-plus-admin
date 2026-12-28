<template>
  <RecordSection :title="names[group]" :hint="hint">
    <template #meta>
      <a-space wrap :size="8">
        <span>{{ rows.length }} / {{ limited ? 1 : 200 }}</span>
        <RowSettings :group="group" :disabled="busy || unsaved || !valid" />
        <a-button v-if="write(group)" :disabled="!mayAdd" type="primary" @click="add">
          {{ group === 'rolls' ? '新增卷匹' : group === 'tests' ? '新增理化项目' : '新增疵点' }}
        </a-button>
      </a-space>
    </template>
    <a-alert v-if="!valid" type="warning" show-icon message="明细格式异常，已保留历史记录，请联系管理员。" />
    <a-typography-text v-else-if="editable && !write(group)" type="danger">【无修改权限】请核对整组及明细列权限。</a-typography-text>
    <RecordTable
      v-if="valid && columns.length"
      :columns="columns"
      :data-source="rows"
      row-key="key"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content' }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'index'">{{ record.index + 1 }}</template>
        <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record.row]" :group="group" :editable="write(group) && !busy" />
        <a-space v-else-if="column.key === 'remove'" :size="8">
          <a-button type="link" size="small" :disabled="!mayAdd" @click="copyLine(record.row)">复制</a-button>
          <a-button type="link" size="small" :disabled="busy || !record.index" @click="moveLine(record.index, -1)">上移</a-button>
          <a-button type="link" size="small" :disabled="busy || record.index === rows.length - 1" @click="moveLine(record.index, 1)">下移</a-button>
          <a-button type="link" danger size="small" :disabled="busy" @click="remove(record.index)">移除</a-button>
        </a-space>
        <template v-else-if="column.key === 'testResult'">
          <a-tag v-if="verdict(record.row)" :color="inspectionResultColor(verdict(record.row))">{{ verdict(record.row) }}</a-tag>
          <template v-else>—</template>
        </template>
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
          :maxlength="column.key === 'flawPosition' ? 100 : column.key === 'testUnit' ? 20 : 64"
          :disabled="busy"
          :aria-label="column.title"
          @update:value="edit(record.index, column.key, $event)"
        />
        <a-typography-text v-if="column.key === 'deltaE' && exceedsTolerance(record.row.deltaE, tolerance)" type="danger">
          超出容限 {{ displayDecimal(tolerance) }}
        </a-typography-text>
      </template>
    </RecordTable>
    <a-space v-if="group === 'rolls' && rows.length" wrap :size="16">
      <span v-if="visible('dyeLot')">共 <strong>{{ lotCount }}</strong> 缸</span>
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
  import { inspectionAccess, inspectionResultColor, inspectionLabels as names, type InspectionKind, type InspectionDraft } from '/@/api/business/supply/quality-model';
  import { exceedsTolerance, inspectionLines, lineKeys, lotFields, requiredLineKeys, testVerdict, type InspectionGroup, type InspectionLine } from '/@/api/business/supply/quality-lines';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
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
    tolerance?: string;
    unsaved: boolean;
    sheetRows: InspectionLine[];
  }>();
  const emit = defineEmits<{ change: [value: InspectionLine[]] }>();
  const access = inspectionAccess(props.kind);
  const numeric = ['rollQuantity', 'rollRejected', 'flawQuantity', 'deltaE', 'testMin', 'testMax', 'testValue'];
  const exempt = computed(() => props.draft.inspectionType === 'EXEMPT');
  const dynamic = useRowColumns();
  const lines = computed(() => {
    const parsed = inspectionLines(props.draft[props.group]);
    return parsed ? props.sheetRows : undefined;
  });
  const valid = computed(() => !!lines.value);
  const rows = computed(() => lines.value?.map((row, index) => ({
    row, index, key: row.id || row.draftKey || 'legacy-' + index, rowExtensions: row.rowExtensions,
  })) || []);
  const lotCount = computed(() => new Set(rows.value.map(({ row }) => row.dyeLot?.trim()).filter(Boolean)).size);
  const verdict = (row: InspectionLine) => props.current && props.current.tests === props.draft.tests ? row.testResult : testVerdict(row);
  const visible = (key: string) => access.lineView(props.group, key);
  const allowed = computed(() =>
    new Set(props.write(props.group) ? lineKeys(props.kind, props.group).filter(key => access.lineWrite(props.group, key, props.current)) : [])
  );
  const writable = (key: string) => allowed.value.has(key) && (!['shade', 'deltaE'].includes(key) || allowed.value.has('dyeLot'));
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
    if (props.group === 'tests' && rows.value.some(({row}) => !row.id && !row.draftKey)) return '历史理化记录缺少行标识，整组仅供查看。';
    if (props.group === 'tests') return '项目名称不可重复，至少填一个限值。实测值等于限值时合格。';
    if (limited.value) return '本次仅可登记送货卷号 ' + props.rollNumber + '。填写色差或色组时须填缸号。';
    if (noRollAccess.value && props.write(props.group)) return '已登记卷匹，请先取得所属卷号填写权限。';
    if (props.group === 'rolls') return '各卷实检量与不合格数之和须与检验信息一致。填写色差或色组时须填缸号。';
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
    const extensions = dynamic.columns(props.group);
    return fields.length || extensions.length
      ? [
          { key: 'index', dataIndex: 'index', title: '序号', width: 66, headerQuery: 'resize' },
          ...fields.map((key) => ({
            key, dataIndex: key, headerQuery: 'resize',
            title: names[key] + (requiredLineKeys[props.group].includes(key) || key === 'flawRollNo' ? ' *' : ''),
            width: key === 'flawImages' ? 264 : key === 'flawPoints' ? 128 : 174,
          })),
          ...extensions,
          ...(props.write(props.group) ? [{ key: 'remove', dataIndex: 'remove', title: '操作', width: 224, fixed: 'right', headerQuery: 'resize' }] : []),
        ]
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
    const keep = (key: string, value: unknown) =>
      ['id', 'draftKey', 'rowExtensions'].includes(key) ||
      (writable(key) && (!!value || lotFields.includes(key)));
    emit('change', values.map((row) => {
      const output = { ...row };
      for (const key of Object.keys(output)) if (!keep(key, output[key])) delete output[key];
      return output;
    }));
  }
  let nextKey = 0;
  function newLine(): InspectionLine {
    const used = new Set(rows.value.map(item => item.key));
    let draftKey = 'new-' + ++nextKey;
    while (used.has(draftKey)) draftKey = 'new-' + ++nextKey;
    if (props.group === 'rolls') return { draftKey, rollNo: props.rollNumber || '', rollRejected: '0' };
    if (props.group === 'flaws') return { draftKey, flawRollNo: rolls.value.length === 1 ? rolls.value[0].value : '', flawQuantity: '1' };
    return { draftKey };
  }
  function copyLine(source: InspectionLine) {
    if (!lines.value || !mayAdd.value || !props.write(props.group)) return;
    const copy = newLine();
    const keys = {
      tests: ['testUnit', 'testMin', 'testMax'],
      rolls: ['dyeLot', 'shade'],
      flaws: ['flawRollNo', 'flawName', 'flawPoints'],
    };
    for (const key of keys[props.group]) if (writable(key) && source[key]) copy[key] = source[key];
    dynamic.copy(props.group, source, copy);
    change([...lines.value, copy]);
  }
  function moveLine(index: number, offset: number) {
    if (!lines.value?.[index + offset]) return;
    const next = [...lines.value];
    next.splice(index + offset, 0, next.splice(index, 1)[0]);
    change(next);
  }
  function add() {
    if (!lines.value || !mayAdd.value) return;
    change([...lines.value, newLine()]);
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
