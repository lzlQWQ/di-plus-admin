<template>
  <RecordSection ref="section" :title="names[group]" :hint="hint">
    <template #meta>
      <a-space wrap :size="8">
        <span>{{ rows.length }} / {{ limited ? 1 : 200 }}</span>
        <a-button v-if="detailTable?.hasQuery" :disabled="busy" @click="detailTable.reset()">清除筛选与排序</a-button>
        <RowSettings :group="group" :disabled="busy || unsaved || !valid" />
        <a-button v-if="canGenerate" :disabled="!mayAdd" @click="generating = !generating">
          {{ generating ? '取消生成' : '生成卷匹' }}
        </a-button>
        <CriterionPicker
          v-if="canPick"
          :kind="group === 'tests' ? 'ITEM' : 'BAD'"
          with-levels
          :target="draft"
          :disabled="!mayAdd"
          :remaining="200 - rows.length"
          :unique-names="group === 'tests'"
          :existing="existingCriterion"
          :apply-batch="pickCriteria"
        />
        <a-button v-if="write(group)" :disabled="!mayAdd" type="primary" @click="add">
          {{ group === 'rolls' ? '新增卷匹' : group === 'tests' ? '新增理化项目' : '新增疵点' }}
        </a-button>
      </a-space>
    </template>
    <a-space v-if="generating && canGenerate" wrap>
      <template v-if="!rollNumber">
        <label>卷号前缀 <a-input v-model:value="rollPrefix" :maxlength="61" :disabled="busy" /></label>
        <label>卷数 <a-input v-model:value="rollCount" inputmode="numeric" :maxlength="3" :disabled="busy" /></label>
      </template>
      <span>实检量按卷均分，末卷补尾差。请按实测调整每卷数量和不良数。</span>
      <a-button type="primary" :disabled="!mayAdd" @click="createRolls">确认生成</a-button>
    </a-space>
    <a-alert v-if="!valid" type="warning" show-icon message="明细格式异常，已保留历史记录，请联系管理员。" />
    <a-typography-text v-else-if="editable && !write(group)" type="danger">【无修改权限】请核对整组及明细列权限。</a-typography-text>
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="detailTable"
      :table-id="kind === 'FabricQuality' ? TABLE_ID_CONST.FABRIC_INSPECTION[group] : TABLE_ID_CONST.ACCESSORY_INSPECTION[group]"
      v-if="valid && columns.length"
      :columns="[...columns, ...criterionReferences]"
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
          <a-button type="link" size="small" :disabled="busy || detailTable?.hasQuery || !record.index" @click="moveLine(record.index, -1)">上移</a-button>
          <a-button type="link" size="small" :disabled="busy || detailTable?.hasQuery || record.index === rows.length - 1" @click="moveLine(record.index, 1)">下移</a-button>
          <a-button type="link" danger size="small" :disabled="busy" @click="remove(record.index)">移除</a-button>
        </a-space>
        <template v-else-if="column.key === 'testResult'">
          <a-tag v-if="verdict(record.row)" :color="inspectionResultColor(verdict(record.row))">{{ verdict(record.row) }}</a-tag>
          <template v-else>—</template>
        </template>
        <template v-else-if="group === 'tests' && fixedCriterionCell(record.row, column.key)">
          {{ cellText(record.row, column.key) }}
          <a-tag v-if="column.key === 'testName'">档案版本 {{ record.row.criterionVersion }}</a-tag>
        </template>
        <template v-else-if="!writable(column.key)">
          {{ cellText(record.row, column.key) }}
          <a-typography-text v-if="write(group)" type="danger">【无修改权限】</a-typography-text>
        </template>
        <template v-else-if="convertedKey(record.row) === column.key">
          {{ displayDecimal(record.row[column.key]) || '—' }}
        </template>
        <EnumSelect
          v-else-if="column.key === 'inputUnit' || column.key === 'rateMode' || column.key === 'levelActual'"
          :value="record.row[column.key] || undefined"
          :options="choices(record.row, column.key)"
          :placeholder="column.key === 'levelActual' ? '先填值域' : '请选择'"
          :disabled="busy"
          @change="edit(record.index, column.key, $event)"
        />
        <EnumSelect
          v-else-if="column.key === 'flawRollNo' || column.key === 'flawPoints'"
          :value="record.row[column.key]"
          :disabled="busy"
          :options="column.key === 'flawPoints' ? points : rolls"
          :placeholder="column.key === 'flawPoints' ? '请选择' : '选择卷号'"
          @change="edit(record.index, column.key, $event)"
        />
        <template v-else-if="column.key === 'flawImages'">
          <label v-if="canCapture" class="flaw-camera">
            拍照或添加图片
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment"
              :disabled="busy" @change="takePhoto(record.row, $event)" />
          </label>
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
          :maxlength="column.key === 'flawPosition' ? 100 : ['testUnit', 'supplierUnit'].includes(column.key) ? 20 : levelFields.includes(column.key) ? 300 : 64"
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
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSupplyColumns } from '../../references';
  import { computed, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { convertedRoll, criterionKeys, fixedCriterionCell, generateRolls, levelChoices, levelFields, unitFields } from '/@/api/business/supply/quality-lines';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import Decimal from 'decimal.js';
  import { inspectionAccess, inspectionResultColor, inspectionLabels as names, type InspectionKind, type InspectionDraft } from '/@/api/business/supply/quality-model';
  import { exceedsTolerance, inspectionLines, lineKeys, lotFields, requiredLineKeys, testVerdict, type InspectionGroup, type InspectionLine } from '/@/api/business/supply/quality-lines';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import type { SupplyRow } from '/@/api/business/supply/supply-api';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import CriterionPicker from '/@/views/business/quality/criterion/components/criterion-picker.vue';
  import { levelText } from '/@/constants/business/quality/criterion/criterion-const';
  import type { QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';

  const props = defineProps<{
    kind: InspectionKind;
    group: InspectionGroup;
    active?: boolean;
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
    canCapture?: boolean;
  }>();
  const emit = defineEmits<{ change: [value: InspectionLine[]]; photo: [row: InspectionLine, image: File] }>();
  function takePhoto(row: InspectionLine, event: Event) {
    const input = event.target as HTMLInputElement;
    const image = input.files?.[0];
    input.value = '';
    if (image && props.canCapture && !props.busy && writable('flawImages')) emit('photo', row, image);
  }
  const access = inspectionAccess(props.kind);
  const numeric = ['rollQuantity', 'rollRejected', 'rollRate', 'supplierMeasured', 'flawQuantity', 'deltaE', 'testMin', 'testMax', 'testValue'];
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
  const detailTable = shallowRef<{ hasQuery: boolean; reset: () => void }>();
  const section = shallowRef<InstanceType<typeof RecordSection>>();
  const wide = ref(false);
  watch(section, (instance, _, cleanup) => {
    if (!instance?.$el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => (wide.value = entry.contentRect.width >= 640));
    observer.observe(instance.$el);
    cleanup(() => observer.disconnect());
  }, { flush: 'post' });
  const lotCount = computed(() => new Set(rows.value.map(({ row }) => row.dyeLot?.trim()).filter(Boolean)).size);
  const verdict = (row: InspectionLine) => {
    const keys = levelFields.some(key => row[key]) ? levelFields : ['testMin', 'testMax', 'testValue'];
    if (!keys.every(visible)) return;
    return props.current && props.current.tests === props.draft.tests ? row.testResult : testVerdict(row);
  };
  const visible = (key: string) => access.lineView(props.group, key);
  const rowAnchors = useReferenceAnchors();
  const criterionReferences = useSupplyColumns(() => rows.value, [{
    source: 'qualityCriterion', label: '检验项目', slot: 'criterionId',
    enabled: () => props.active !== false && props.group === 'tests' && visible('testName') && rowAnchors.visible('testName'),
    id: record => record.row.criterionId,
  }]);
  const allowed = computed(() =>
    new Set(props.write(props.group) ? lineKeys(props.kind, props.group).filter(key => access.lineWrite(props.group, key, props.current)) : [])
  );
  const writable = (key: string) => allowed.value.has(key) && (!['shade', 'deltaE'].includes(key) || allowed.value.has('dyeLot'));
  function choices(row: InspectionLine, key: string) {
    if (key === 'inputUnit') return [{ value: 'MATERIAL', desc: '物料单位' }, { value: 'SUPPLIER', desc: '供应商单位' }];
    if (key === 'rateMode') return [{ value: '0', desc: '乘换算率' }, { value: '1', desc: '除换算率' }];
    return levelChoices(row.levelValues).map(value => ({ value, desc: value }));
  }
  function convertedKey(row: InspectionLine) {
    if (props.group !== 'rolls' || !unitFields.every(writable)) return;
    return row.inputUnit === 'MATERIAL' ? 'supplierMeasured' : row.inputUnit === 'SUPPLIER' ? 'rollQuantity' : undefined;
  }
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
  const generating = ref(false);
  const rollPrefix = ref('R');
  const rollCount = ref('1');
  const canGenerate = computed(() => props.group === 'rolls' && !rows.value.length && props.write('rolls')
    && requiredLineKeys.rolls.every(writable) && access.view('inspectionType')
    && access.view(props.draft.inspectionType === 'SAMPLE' ? 'sampleQuantity' : 'quantity'));
  function createRolls() {
    if (!canGenerate.value || !mayAdd.value) return;
    const result = generateRolls(props.draft, rollPrefix.value, props.rollNumber ? '1' : rollCount.value, props.rollNumber);
    if (!result.rows) return message.warning(result.error);
    append(result.rows.map(row => Object.assign(newLine(), row)));
    generating.value = false;
  }
  const hint = computed(() => {
    if (exempt.value) return '免检无需登记明细。';
    if (props.group === 'tests' && rows.value.some(({row}) => !row.id && !row.draftKey)) return '部分检验项目不可见或缺少行标识，整组仅供查看。';
    if (props.group === 'tests' && rows.value.some(({row}) => row.criterionId))
      return '带档案版本的项目沿用选定名称和级别。若档案已变更，请移除该行并重新选用。';
    if (props.group === 'tests') return levelFields.every(visible)
      ? '数值项目至少填一个限值。级别项目留空数值列，用逗号分隔值域和合格级别，例如值域 A,B,C，合格级别 A,B。'
      : '项目名称不可重复，至少填一个限值。实测值等于限值时合格。';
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
          (key !== 'flawImages' || props.canCapture || images.value.length || rows.value.some((item) => item.row.flawImages))
      );
    const extensions = dynamic.columns(props.group);
    return fields.length || extensions.length
      ? [
          { key: 'index', dataIndex: 'index', title: '序号', width: 66, headerQuery: 'resize' },
          ...fields.map((key) => ({
            key, dataIndex: key,
            headerValue: (record: { row: InspectionLine }) => cellText(record.row, key),
            headerCompare: numeric.includes(key) ? compareNumber : undefined,
            title: names[key] + (requiredLineKeys[props.group].includes(key) || key === 'flawRollNo' ? ' *' : ''),
            width: key === 'flawImages' ? 264 : key === 'flawPoints' ? 128 : 174,
          })),
          ...extensions,
          ...(props.write(props.group) ? [{ key: 'remove', dataIndex: 'remove', title: '操作', width: 224, fixed: wide.value ? 'right' : undefined, headerQuery: 'resize' }] : []),
        ]
      : [];
  });
  const Amount = Decimal.clone({ precision: 32 });
  function total(key: string) {
    return rows.value.reduce((sum, { row }) => (/^\d+(\.\d+)?$/.test(row[key]) ? sum.plus(row[key]) : sum), new Amount(0)).toFixed();
  }
  function cellText(row: InspectionLine, key: string) {
    if (key === 'testResult') return verdict(row) || '—';
    if (key === 'rateMode' || key === 'inputUnit') return choices(row, key).find(item => item.value === row[key])?.desc || '—';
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
      (props.group === 'tests' && criterionKeys.includes(key) && writable('testName')) ||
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
      tests: ['testUnit', 'testMin', 'testMax', 'levelValues', 'levelAccepted'],
      rolls: ['dyeLot', 'shade', 'supplierUnit', 'rollRate', 'rateMode', 'inputUnit'],
      flaws: ['flawRollNo', 'flawName', 'flawPoints'],
    };
    for (const key of keys[props.group]) {
      if (source.criterionId && fixedCriterionCell(source, key)) continue;
      if (writable(key) && source[key]) copy[key] = source[key];
    }
    dynamic.copy(props.group, source, copy);
    append([copy]);
  }
  function moveLine(index: number, offset: number) {
    if (detailTable.value?.hasQuery || !lines.value?.[index + offset]) return;
    const next = [...lines.value];
    next.splice(index + offset, 0, next.splice(index, 1)[0]);
    change(next);
  }
  const canPick = computed(() => props.group !== 'rolls' && props.write(props.group) && requiredLineKeys[props.group].every(writable));
  function existingCriterion(item: QualityCriterionVO) {
    if (props.group !== 'tests') return;
    if (lines.value?.some((line) => line.criterionId === item.id)) return '已带入';
    if (lines.value?.some((line) => line.testName?.trim() === item.name?.trim())) return '已有同名项目';
  }
  function pickCriteria(choices: { item: QualityCriterionVO; levels: QualityCriterionVO[] }[]) {
    if (!choices.length || !canPick.value || !mayAdd.value || !lines.value) return '当前检验单不可添加项目。';
    if (lines.value.length + choices.length > 200) return '本组明细不能超过 200 行。';
    const ids = new Set<string>();
    const names = new Set<string>();
    const additions: InspectionLine[] = [];
    for (const { item, levels } of choices) {
      if (!item.id || !item.name?.trim() || item.version == null || item.disabledFlag !== false) return '来源已变化，请重新选择。';
      if (ids.has(item.id)) return '本次带入不可重复选择同一项。';
      ids.add(item.id);
      const row = newLine();
      if (props.group === 'tests' && item.kind === 'ITEM') {
        if (existingCriterion(item) || names.has(item.name.trim())) return '本次检验已有该项目或同名项目。';
        names.add(item.name.trim());
        if (!levels.length && (!writable('testValue') || !(writable('testMin') || writable('testMax'))))
          return '请先取得数值项目的实测值和限值填写权限。';
        if (levels.length && !levelFields.every(writable)) return '请先取得级别值域、合格级别和实测值的填写权限。';
        const text = levelText(levels);
        if (!text) return '请先核对“' + item.name + '”的值域并指定合格级别。';
        Object.assign(row, { testName: item.name, criterionId: item.id, criterionVersion: String(item.version) }, text);
      } else if (props.group === 'flaws' && item.kind === 'BAD') {
        // 同一不良定义可能在不同卷匹、部位再次出现。疵点只带入本次名称，不对历史行强制去重。
        row.flawName = item.name;
      } else return '来源类型已变化，请重新选择。';
      additions.push(row);
    }
    append(additions);
  }
  function append(additions: InspectionLine[]) {
    if (!lines.value || !mayAdd.value || !props.write(props.group)) return;
    if (detailTable.value?.hasQuery) detailTable.value.reset();
    change([...lines.value, ...additions]);
  }
  function add() {
    if (!lines.value || !mayAdd.value) return;
    append([newLine()]);
  }
  function remove(index: number) {
    if (lines.value) change(lines.value.filter((_, i) => i !== index));
  }
  function edit(index: number, key: string, value?: string | number | null) {
    if (!lines.value || !writable(key)) return;
    change(lines.value.map((row, i) => {
      if (i !== index || convertedKey(row) === key || fixedCriterionCell(row, key)) return row;
      const next: InspectionLine = Object.assign({}, row, { [key]: String(value ?? '') });
      if (props.group === 'rolls' && unitFields.every(writable) && writable('rollQuantity')
        && [...unitFields, 'rollQuantity'].includes(key)) {
        const converted = convertedRoll(next);
        if (converted) next[converted.key] = converted.value;
        else if (convertedKey(next)) next[convertedKey(next)!] = '';
      }
      if (key === 'levelValues' && writable('levelActual') && !levelChoices(next.levelValues).includes(next.levelActual))
        next.levelActual = '';
      return next;
    }));
  }
</script>
<style scoped>
  .flaw-camera {
    display: inline-flex;
    position: relative;
    align-items: center;
    min-height: 40px;
    color: var(--ant-color-primary);
    cursor: pointer;
  }
  .flaw-camera input {
    position: absolute;
    inset: 0;
    opacity: 0;
    width: 100%;
    cursor: pointer;
  }
  .flaw-camera:focus-within { outline: 2px solid currentColor; }
  .ant-input-number {
    width: 100%;
  }
  .ant-checkbox-group {
    display: grid;
    gap: 8px;
    overflow-wrap: anywhere;
  }
</style>
