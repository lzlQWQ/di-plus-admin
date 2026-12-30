<template>
  <ArchiveColumns v-if="hasBasic || hasVariants" v-show="tab === '基本信息'" class="material-columns">
    <div v-if="hasBasic" class="material-stack material-left">
      <slot name="basic" />
    </div>
    <div v-if="hasVariants" class="material-stack">
      <a-card v-if="showSection('purchaseUnitId') || showSection('processUnitId')" class="unit-card" size="small" title="计量单位">
        <slot name="units" />
      </a-card>
      <slot name="process" />
      <a-card v-if="view('specifications')" title="规格概览" size="small">
        <template #extra
          ><a-button size="small" type="link" @click="emit('switch', '规格明细')">查看规格明细 <RightOutlined /></a-button
        ></template>
        <div class="spec-preview">
          <span v-if="!specs.length" class="empty">暂无规格</span>
          <span v-for="(row, i) of specs.slice(0, 6)" :key="i">
            <strong>{{ row.name || '未命名规格' }}</strong>
            <small v-if="row.code">{{ row.code }}</small>
            <a-tag v-if="visible('defaultSpec') && row.defaultSpec" color="purple">默认</a-tag>
          </span>
          <span v-if="specs.length > 6">共 {{ specs.length }} 条</span>
        </div>
      </a-card>
    </div>
  </ArchiveColumns>
  <MaterialGrid
    v-if="view('specifications')"
    ref="specGrid"
    v-model="specs"
    group="specs"
    title="规格明细"
    add-label="添加规格"
    :table-id="tables.specs"
    :fields="specFields"
    :active="tab === '规格明细'"
    :editable="writable('specs')"
    :busy="busy"
    reorder
  >
    <template #action>
      <a-button v-if="dimensions.length" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? '收起尺寸列' : '展开尺寸列' }}
      </a-button>
      <span v-if="problem" class="spec-error" role="alert">第 {{ problem.index + 1 }} 行，{{ problem.message }}</span>
    </template>
    <template #default="{ row, column, line, label, index, patch, setDefault }">
      <a-checkbox
        v-if="column.dataIndex === 'defaultSpec'"
        :aria-label="label"
        :checked="!!row.defaultSpec"
        :disabled="locked('specs', 'defaultSpec')"
        @update:checked="!locked('specs', 'defaultSpec') && setDefault(line, 'defaultSpec', $event)"
      />
      <DecimalNumber
        v-else-if="column.numeric"
        :aria-label="label"
        :value="row[column.dataIndex]"
        :disabled="locked('specs', column.dataIndex)"
        :min="0"
        :precision="4"
        @update:value="!locked('specs', column.dataIndex) && patch(line, { [column.dataIndex]: $event })"
      />
      <span v-else-if="column.dataIndex === 'dimensions'" class="summary">{{ summary(row) || '—' }}</span>
      <a-input
        v-else
        :aria-label="label"
        :data-material-field="column.dataIndex"
        :value="row[column.dataIndex] ?? undefined"
        :status="problem?.index === index && problem?.field === column.dataIndex ? 'error' : undefined"
        :placeholder="column.title.replace(/\s*\*$/, '')"
        :maxlength="column.maxlength"
        :disabled="column.dimension ? locked('specs', column.dataIndex) : busy || !writable('specs')"
        @update:value="(!column.dimension || !locked('specs', column.dataIndex)) && patch(line, { [column.dataIndex]: $event })"
      />
    </template>
  </MaterialGrid>

  <MaterialGrid
    v-if="view('seasons')"
    ref="seasonGrid"
    v-model="seasons"
    group="seasons"
    title="年份季节"
    add-label="添加年份季节"
    :table-id="tables.seasons"
    :fields="seasonFields"
    :active="tab === '年份季节'"
    :editable="writable('seasons')"
    :busy="busy"
  >
    <template #default="{ row, column, line, label, patch }">
      <DictSelect
        use-id
        mode="default"
        width="100%"
        :aria-label="label"
        :data-material-field="column.dataIndex"
        :options="column.options"
        :dict-code="column.dictCode"
        :value="dictionaryValue(column.dictCode, row[column.dataIndex])"
        :placeholder="row[column.dataIndex] ? '原值不可用' : column.title.replace(/\s*\*$/, '')"
        :disabled="busy || !writable('seasons')"
        @update:value="patch(line, { [column.dataIndex]: $event })"
      />
    </template>
  </MaterialGrid>

  <MaterialGrid
    v-if="view('units')"
    ref="unitGrid"
    v-model="units"
    group="units"
    title="辅助单位"
    add-label="添加辅助单位"
    :new-row="() => ({ purchaseQty: '1', unitQty: '1' })"
    :table-id="tables.units"
    :fields="unitFields"
    :active="tab === '辅助单位'"
    :editable="writable('units')"
    :busy="busy"
  >
    <template #action>
      <span class="empty">按采购单位填写等量关系。采购与工艺单位之间沿用公共换算。</span>
    </template>
    <template #default="{ row, column, line, label, patch, setDefault }">
      <a-checkbox
        v-if="column.dataIndex === 'defaultUnit'"
        :aria-label="label"
        :checked="!!row.defaultUnit"
        :disabled="locked('units', 'defaultUnit')"
        @update:checked="!locked('units', 'defaultUnit') && setDefault(line, 'defaultUnit', $event)"
      />
      <DictSelect
        v-else-if="column.dataIndex === 'unitId'"
        use-id
        mode="default"
        width="100%"
        :aria-label="label"
        data-material-field="unitId"
        :dict-code="MATERIAL_UNIT"
        :options="column.options"
        :value="dictionaryValue(MATERIAL_UNIT, row.unitId)"
        :placeholder="row.unitId ? '原值不可用' : '选择辅助单位'"
        :disabled="busy || !writable('units')"
        @update:value="patch(line, { unitId: $event })"
      />
      <a-input
        v-else-if="column.dataIndex === 'remark'"
        :aria-label="label"
        :value="row.remark"
        :maxlength="300"
        :disabled="busy || !writable('units')"
        placeholder="用途说明"
        @update:value="patch(line, { remark: $event })"
      />
      <DecimalNumber
        v-else
        :aria-label="label"
        :data-material-field="column.dataIndex"
        :value="row[column.dataIndex]"
        :disabled="column.required ? busy || !writable('units') : locked('units', column.dataIndex)"
        :min="column.required ? undefined : 0"
        :precision="column.required ? 8 : 6"
        @update:value="(column.required || !locked('units', column.dataIndex)) && patch(line, { [column.dataIndex]: $event })"
      />
    </template>
  </MaterialGrid>
  <a-card
    v-show="tab === (view('units') ? '辅助单位' : '基本信息')"
    data-section="单位试算"
    v-if="id && purchase && trialOptions.length > 1"
    title="单位试算"
    size="small"
  >
    <div v-if="dirty" class="empty">保存变更后可按最新比例试算。</div>
    <div v-else class="row">
      <DecimalNumber v-model:value="amount" :precision="8" placeholder="数量" />
      <DictSelect use-id mode="default" width="125px" :options="trialOptions" v-model:value="from" placeholder="原单位" />
      <a-button data-design-button="⇄" @click="swap" :disabled="!from || !to" aria-label="交换单位">⇄</a-button>
      <DictSelect use-id mode="default" width="125px" :options="trialOptions" v-model:value="to" placeholder="目标单位" />
      <a-select v-if="modes.length" v-model:value="rollMode" allow-clear style="width: 240px" placeholder="按档案比例" :options="modes" :disabled="busy || calculating" />
      <a-button data-design-button="试算" :loading="calculating" :disabled="busy || !canCalculate" @click="calculate">试算</a-button>
      <strong v-if="answer !== undefined">{{ displayDecimal(answer) }} <DictLabel use-id :dict-code="MATERIAL_UNIT" :data-value="to" /></strong>
    </div>
  </a-card>
</template>
<script setup lang="ts">
  import { computed, inject, nextTick, ref, watch } from 'vue';
  import { RightOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { MATERIAL_YEAR, MATERIAL_SEASON, MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import { materialItemApi as fabricApi, materialAccessoryApi, type AuxiliaryMode } from '/@/api/business/material/item/item-api';
  import type { MaterialSpec, ExtraUnit, MaterialSeason } from '/@/api/business/material/item/item-model';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import ArchiveColumns from '/@/components/business/archive-columns.vue';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import MaterialGrid from '/@/views/business/material/item/components/material-grid.vue';
  import { firstSpecProblem } from '/@/views/business/material/item/components/spec-validation';
  import { auxiliaryModes } from '/@/views/business/material/conversion/auxiliary-modes';

  type Permission = 'specifications' | 'units' | 'seasons' | 'purchaseUnitId' | 'processUnitId';
  const emit = defineEmits<{ switch: [tab: string] }>();
  const props = defineProps<{
    showSection: (key: string) => boolean;
    tab: string;
    id?: string;
    version?: number;
    dirty: boolean;
    view: (key: Permission) => boolean;
    writable: (key: Permission | 'specs') => boolean;
    busy: boolean;
    purchase?: string | null;
    process?: string | null;
  }>();
  const accessory = inject('accessoryArchive', false);
  const materialItemApi = accessory ? materialAccessoryApi : fabricApi;
  const resource = accessory ? 'materialAccessory' : 'materialItem';
  const tables = accessory ? TABLE_ID_CONST.ACCESSORY_DETAILS : TABLE_ID_CONST.FABRIC_DETAILS;
  const user = useUserStore();
  const dict = useDictStore();
  const visible = (field: string) => user.canViewField(resource, field);
  const locked = (group: 'units' | 'specs', field: string) =>
    props.busy || !props.writable(group) || !visible(field) || !user.canEditField(resource, field);
  const hasBasic = computed(() => ['code', 'name', 'categoryId', 'composition', 'gramWeight', 'fabricWidth', 'colors'].some(props.showSection));
  const hasVariants = computed(
    () => ['purchaseUnitId', 'processUnitId', 'shrinkWarp', 'shrinkWeft', 'lossRate'].some(props.showSection) || (hasBasic.value && visible('specifications'))
  );
  const specs = defineModel<MaterialSpec[]>('specs', { default: () => [] });
  const units = defineModel<ExtraUnit[]>('units', { default: () => [] });
  const seasons = defineModel<MaterialSeason[]>('seasons', { default: () => [] });
  const specGrid = ref<InstanceType<typeof MaterialGrid>>();
  const seasonGrid = ref<InstanceType<typeof MaterialGrid>>();
  const unitGrid = ref<InstanceType<typeof MaterialGrid>>();
  const checked = ref(false);
  const problem = computed(() =>
    checked.value && props.view('specifications') && props.writable('specs') ? firstSpecProblem(specs.value) : undefined
  );
  async function invalid(tab: '年份季节' | '辅助单位', index: number, field: string, text: string) {
    emit('switch', tab);
    message.warning(tab + '第 ' + (index + 1) + ' 行，' + text);
    await nextTick();
    await (tab === '年份季节' ? seasonGrid : unitGrid).value?.reveal(index, field);
    return false;
  }
  async function validate() {
    checked.value = true;
    const issue = problem.value;
    if (issue) {
      emit('switch', '规格明细');
      await nextTick();
      await specGrid.value?.reveal(issue.index, issue.field);
      return false;
    }
    if (props.view('seasons') && props.writable('seasons')) {
      const seen = new Map<string, number>();
      for (const [i, row] of seasons.value.entries()) {
        if (!row.yearId || !row.seasonId) return invalid('年份季节', i, row.yearId ? 'seasonId' : 'yearId', '请选择年份和季节');
        const key = row.yearId + '/' + row.seasonId;
        if (seen.has(key)) return invalid('年份季节', i, 'seasonId', '与第 ' + seen.get(key) + ' 行的年份季节重复');
        seen.set(key, i + 1);
      }
    }
    if (props.view('units') && props.writable('units')) {
      const seen = new Map<string, number>();
      for (const [i, row] of units.value.entries()) {
        if (!row.unitId) return invalid('辅助单位', i, 'unitId', '请选择辅助单位');
        if (seen.has(row.unitId)) return invalid('辅助单位', i, 'unitId', '与第 ' + seen.get(row.unitId) + ' 行的单位重复');
        seen.set(row.unitId, i + 1);
        if (!row.purchaseQty || compareNumber(displayDecimal(row.purchaseQty), '0') !== 1) return invalid('辅助单位', i, 'purchaseQty', '采购基数须为正数');
        if (!row.unitQty || compareNumber(displayDecimal(row.unitQty), '0') !== 1) return invalid('辅助单位', i, 'unitQty', '辅助基数须为正数');
      }
    }
    return true;
  }
  defineExpose({ validate });
  const expanded = ref(false);
  const dimensions = computed(() =>
    (
      [
        ['specLength', '长'],
        ['specWidth', '宽'],
        ['specHeight', '高'],
        ['specDiameter', '直径'],
        ['specThickness', '厚度'],
        ['innerDiameter', '内径'],
        ['holeDiameter', '孔径'],
        ['webbingHole', '织带孔'],
        ['specNameJa', '规格日文名'],
      ] as const
    ).filter(([field]) => visible(field))
  );
  function summary(row: MaterialSpec) {
    return dimensions.value
      .filter(([field]) => row[field] != null && row[field] !== '')
      .map(([field, title]) => title + ' ' + row[field])
      .join(' · ');
  }
  watch(() => props.id, (id, previous) => {
    checked.value = false;
    if (previous || !id) expanded.value = false;
  });

  function amountField(dataIndex: string, title: string, required = false) {
    return {
      dataIndex, title, width: 152, align: 'right', required, numeric: true,
      ...detailHeader(true, (row: object) => Reflect.get(row, dataIndex)),
    };
  }
  // 低频尺寸可整组展开，便于跨规格比较，收起后只显示有权的非空摘要。
  const specFields = computed(() => [
    { dataIndex: 'name', title: '规格名称 *', width: 194, maxlength: 100 },
    { dataIndex: 'code', title: '规格编码', width: 166, maxlength: 80, configurable: false },
    ...(visible('defaultSpec') ? [{ dataIndex: 'defaultSpec', title: '默认规格', width: 116, align: 'center' }] : []),
    ...(visible('specPrice') ? [amountField('specPrice', '规格单价')] : []),
    ...(visible('specWeight') ? [amountField('specWeight', '规格克重')] : []),
    { dataIndex: 'remark', title: '规格说明', width: 204, maxlength: 300 },
    ...(expanded.value ? dimensions.value.map(([dataIndex, title]) => ({
      dataIndex, title, dimension: true, width: dataIndex === 'specNameJa' ? 238 : 132, maxlength: dataIndex === 'specNameJa' ? 500 : 50,
    })) : dimensions.value.length ? [{ dataIndex: 'dimensions', title: '尺寸与更多', width: 240, headerValue: summary }] : []),
  ]);
  const dictionaryLabel = (code: string, id?: string | null) => dict.getDictData(code).find((entry) => entry.id === id)?.dataLabel;
  const dictionaryValue = (code: string, id?: string) => dictionaryLabel(code, id) ? id : undefined;
  function dictionaryField(dataIndex: string, title: string, dictCode: string) {
    return {
      dataIndex, title, dictCode, width: 192,
      options: dict.getDictData(dictCode).map(entry => ({
        ...entry, disabledFlag: entry.disabledFlag || entry.dictDisabledFlag ||
          (dictCode === MATERIAL_UNIT && ((props.view('purchaseUnitId') && entry.id === props.purchase) ||
            (props.view('processUnitId') && entry.id === props.process))),
      })),
      headerValue: (row: object) => dictionaryLabel(dictCode, Reflect.get(row, dataIndex)) ?? '',
    };
  }
  const seasonFields = computed(() => [
    dictionaryField('yearId', '年份 *', MATERIAL_YEAR),
    dictionaryField('seasonId', '季节 *', MATERIAL_SEASON),
  ]);
  const unitFields = computed(() => {
    const unit = props.view('purchaseUnitId') && dictionaryLabel(MATERIAL_UNIT, props.purchase);
    return [
      dictionaryField('unitId', '辅助单位 *', MATERIAL_UNIT),
      amountField('purchaseQty', '采购基数' + (unit ? '（' + unit + '）' : '') + ' *', true),
      amountField('unitQty', '辅助基数 *', true),
      ...(visible('defaultUnit') ? [{ dataIndex: 'defaultUnit', title: '默认辅助单位', width: 144, align: 'center' }] : []),
      ...(visible('clothWeight') ? [amountField('clothWeight', '整布重量')] : []),
      ...(visible('spaceDiff') ? [amountField('spaceDiff', '空差')] : []),
      ...(visible('paperPot') ? [amountField('paperPot', '纸筒')] : []),
      { dataIndex: 'remark', title: '用途说明', width: 212 },
    ];
  });
  const trialOptions = computed(() => {
    if (!props.view('purchaseUnitId') || !props.purchase) return [];
    const ids = new Set([props.purchase]);
    if (props.view('units')) for (const unit of units.value) if (unit.unitId) ids.add(unit.unitId);
    if (props.process && props.view('processUnitId') && user.hasPermission('material:conversion:query')) ids.add(props.process);
    return dict.getDictData(MATERIAL_UNIT).filter((row: { id: string }) => ids.has(row.id));
  });
  const from = ref<string>(),
    to = ref<string>(),
    amount = ref('1'),
    answer = ref<string>(),
    calculating = ref(false);
  // 仅处理本档案采购单位和已授权的辅助单位，不把工艺单位或其他档案带入公式。
  const rollMode = ref<AuxiliaryMode>();
  const canCalculate = computed(() => !!amount.value && !props.dirty && !!from.value && !!to.value &&
    trialOptions.value.some(unit => unit.id === from.value) && trialOptions.value.some(unit => unit.id === to.value));
  const modes = computed(() => {
    if (!props.view('purchaseUnitId') || !props.view('units')) return [];
    const primary = props.purchase;
    const extra = from.value === primary ? to.value : to.value === primary ? from.value : undefined;
    if (!primary || !extra || !units.value.some((unit) => unit.unitId === extra)) return [];
    const label = (id: string) => trialOptions.value.find((unit) => unit.id === id && !unit.disabledFlag && !unit.dictDisabledFlag)
      ?.dataLabel.trim().toLowerCase() ?? '';
    return auxiliaryModes(label(primary), label(extra), visible);
  });
  watch(modes, () => {
    if (!modes.value.some((option) => option.value === rollMode.value)) rollMode.value = undefined;
  });
  let sequence = 0;
  watch(
    () => props.id,
    () => {
      // 试算仅在已有档案可见。切换档案才整体重置，有效单位仍按候选集核验。
      amount.value = '1';
      rollMode.value = undefined;
      from.value = props.purchase ?? undefined;
      const preferred = visible('defaultUnit') && props.view('units') ? units.value.find((unit) => unit.defaultUnit)?.unitId : undefined;
      to.value =
        trialOptions.value.find((o: { id: string }) => o.id === preferred)?.id ??
        trialOptions.value.find((o: { id: string }) => o.id !== from.value)?.id;
    },
    { immediate: true }
  );
  watch(trialOptions, (available) => {
    if (!available.some(unit => unit.id === from.value)) from.value = undefined;
    if (!available.some(unit => unit.id === to.value)) to.value = undefined;
  });
  watch(
    () => [props.id, props.version, props.dirty, from.value, to.value, amount.value, rollMode.value],
    () => {
      sequence++;
      answer.value = undefined;
    }
  );
  function swap() {
    [from.value, to.value] = [to.value, from.value];
  }
  async function calculate() {
    if (!props.id || props.version === undefined || props.busy || !canCalculate.value || !from.value || !to.value || calculating.value) return;
    const session = captureSession(),
      seq = ++sequence;
    calculating.value = true;
    try {
      const { data } = await materialItemApi.calculate({
        id: props.id,
        version: props.version,
        fromUnitId: from.value,
        toUnitId: to.value,
        quantity: amount.value,
        ...(rollMode.value ? { rollMode: rollMode.value } : {}),
      });
      if (seq === sequence && canCalculate.value && isCurrentSession(session)) answer.value = data;
    } catch (e) {
      if (seq === sequence && isCurrentSession(session)) errorReporter.captureError(e);
    } finally {
      calculating.value = false;
    }
  }
</script>
<style scoped>
  .material-stack {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: 12px;
    min-width: 0;
  }
  .spec-error {
    color: var(--di-danger);
    overflow-wrap: anywhere;
  }
  .spec-preview {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 24px;
    overflow-wrap: anywhere;
    > span {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }
    small {
      color: var(--di-secondary);
      font-size: 13px;
    }
  }
  .unit-card :deep(.ant-card-body > .ant-row) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr));
  }
  .unit-card :deep(.ant-col) {
    max-width: 100%;
  }
  .summary {
    color: var(--di-secondary);
    font-size: 13px;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }
  .row > .ant-input,
  .row > .ant-input-number {
    min-width: 100px;
    flex: 1;
  }
  .empty {
    color: var(--ant-color-text-secondary, var(--di-secondary));
    font-size: 13px;
  }
</style>
