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
  <a-card class="seasons" v-show="tab === '年份季节'" v-if="view('seasons')" data-section="年份季节" title="年份季节" size="small">
    <template #extra
      ><a-space wrap :size="8"><RowSettings group="seasons" /><a-button data-design-button="添加年份季节" size="small" v-if="writable('seasons')" :disabled="busy || seasons.length >= 100" @click="seasons = [...seasons, {}]"
        >添加年份季节</a-button
      ></a-space></template
    >
    <div v-if="!seasons.length" class="empty">未指定年份季节</div>
    <div v-for="(s, index) in seasons" :key="index" class="row season">
      <DictSelect
        use-id
        mode="default"
        width="100%"
        :dict-code="MATERIAL_YEAR"
        :value="s.yearId"
        placeholder="年份"
        :disabled="busy || !writable('seasons')"
        @update:value="patch('seasons', index, 'yearId', $event)"
      />
      <DictSelect
        use-id
        mode="default"
        width="100%"
        :dict-code="MATERIAL_SEASON"
        :value="s.seasonId"
        placeholder="季节"
        :disabled="busy || !writable('seasons')"
        @update:value="patch('seasons', index, 'seasonId', $event)"
      />
      <a-button data-design-button="年份季节·移除" v-if="writable('seasons')" size="small" :disabled="busy" danger @click="move('seasons', index)">移除</a-button>
      <RowFields group="seasons" :row="s" :editable="!busy && writable('seasons')" />
    </div>
  </a-card>
  <a-card
    v-show="tab === '规格明细'"
    v-if="view('specifications')"
    ref="specCard"
    class="spec-card"
    size="small"
    data-section="规格明细"
    data-change-field="specs"
  >
    <template #title
      >规格明细 <span class="count">{{ specs.length }}</span></template
    >
    <template #extra><a-space wrap :size="8"><RowSettings group="specs" />
      <a-button data-design-button="添加规格" v-if="writable('specs')" size="small" :disabled="busy || specs.length >= 100" @click="addSpec">添加规格</a-button>
    </a-space></template>
    <div v-if="!specs.length" class="empty blank">暂无规格</div>
    <section v-for="(s, index) in specs" :key="index" :data-spec-index="index" class="spec-row" :aria-label="'规格 ' + (index + 1)">
      <div class="spec-bar">
        <strong>规格 {{ index + 1 }}</strong>
        <a-checkbox
          v-if="visible('defaultSpec')"
          :checked="!!s.defaultSpec"
          :disabled="locked('specs', 'defaultSpec')"
          @update:checked="setDefault('specs', index, $event)"
          >默认规格</a-checkbox
        >
        <div class="actions">
          <a-button v-if="dimensions.length" size="small" type="link" :aria-expanded="expanded.has(index)" @click="toggle(index)">
            {{ expanded.has(index) ? '收起明细' : '尺寸与更多' }}<UpOutlined v-if="expanded.has(index)" /><DownOutlined v-else />
          </a-button>
          <template v-if="writable('specs')">
            <a-button data-design-button="规格·上移" v-if="specs.length > 1" size="small" :disabled="busy || !index" @click="shiftSpec(index)">上移</a-button>
            <a-button data-design-button="规格·移除" size="small" danger :disabled="busy" @click="removeSpec(index)">移除</a-button>
          </template>
        </div>
      </div>
      <div class="spec-fields">
        <label
          ><span>规格名称 <em>*</em></span
          ><a-input
            :value="s.name"
            :status="problem?.index === index && problem.field === 'name' ? 'error' : undefined"
            placeholder="规格名称（必填）"
            :maxlength="100"
            :disabled="busy || !writable('specs')"
            @update:value="patch('specs', index, 'name', $event)" /></label
        ><label
          ><span>规格编码</span
          ><a-input
            :value="s.code"
            :status="problem?.index === index && problem.field === 'code' ? 'error' : undefined"
            placeholder="规格编码"
            :maxlength="80"
            :disabled="busy || !writable('specs')"
            @update:value="patch('specs', index, 'code', $event)"
        /></label>
        <label v-if="visible('specPrice')"
          >规格单价
          <a-input-number
            :value="s.specPrice ?? undefined"
            :disabled="locked('specs', 'specPrice')"
            @update:value="patch('specs', index, 'specPrice', $event ?? null)"
            string-mode
            :min="0"
            :precision="4"
            :formatter="decimalInput"
          />
        </label>
        <label v-if="visible('specWeight')"
          >规格克重
          <a-input-number
            :value="s.specWeight ?? undefined"
            :disabled="locked('specs', 'specWeight')"
            @update:value="patch('specs', index, 'specWeight', $event ?? null)"
            string-mode
            :min="0"
            :precision="4"
            :formatter="decimalInput"
          />
        </label>
        <label
          ><span>规格说明</span
          ><a-input
            :value="s.remark"
            placeholder="规格说明"
            :maxlength="300"
            :disabled="busy || !writable('specs')"
            @update:value="patch('specs', index, 'remark', $event)"
        /></label>
      </div>
      <p v-if="problem?.index === index" class="spec-error" role="alert">{{ problem.message }}</p>
      <div v-if="expanded.has(index)" class="options spec-details">
        <label v-if="visible('specLength')"
          >长
          <a-input
            :value="s.specLength ?? undefined"
            :disabled="locked('specs', 'specLength')"
            @update:value="patch('specs', index, 'specLength', $event ?? null)"
            :maxlength="50"
            allow-clear
          />
        </label>
        <label v-if="visible('specWidth')"
          >宽
          <a-input
            :value="s.specWidth ?? undefined"
            :disabled="locked('specs', 'specWidth')"
            @update:value="patch('specs', index, 'specWidth', $event ?? null)"
            :maxlength="50"
            allow-clear
          />
        </label>
        <label v-if="visible('specHeight')"
          >高
          <a-input
            :value="s.specHeight ?? undefined"
            :disabled="locked('specs', 'specHeight')"
            @update:value="patch('specs', index, 'specHeight', $event ?? null)"
            :maxlength="50"
            allow-clear
          />
        </label>
        <label v-if="visible('specDiameter')"
          >直径
          <a-input
            :value="s.specDiameter ?? undefined"
            :disabled="locked('specs', 'specDiameter')"
            @update:value="patch('specs', index, 'specDiameter', $event ?? null)"
            :maxlength="50"
            allow-clear
          />
        </label>
        <label v-if="visible('specThickness')"
          >厚度
          <a-input
            :value="s.specThickness ?? undefined"
            :disabled="locked('specs', 'specThickness')"
            @update:value="patch('specs', index, 'specThickness', $event ?? null)"
            :maxlength="50"
            allow-clear
          />
        </label>
        <label v-if="visible('innerDiameter')"
          >内径
          <a-input
            :value="s.innerDiameter ?? undefined"
            :disabled="locked('specs', 'innerDiameter')"
            @update:value="patch('specs', index, 'innerDiameter', $event ?? null)"
            :maxlength="50"
            allow-clear
          />
        </label>
        <label v-if="visible('holeDiameter')"
          >孔径
          <a-input
            :value="s.holeDiameter ?? undefined"
            :disabled="locked('specs', 'holeDiameter')"
            @update:value="patch('specs', index, 'holeDiameter', $event ?? null)"
            :maxlength="50"
            allow-clear
          />
        </label>
        <label v-if="visible('webbingHole')"
          >织带孔
          <a-input
            :value="s.webbingHole ?? undefined"
            :disabled="locked('specs', 'webbingHole')"
            @update:value="patch('specs', index, 'webbingHole', $event ?? null)"
            :maxlength="50"
            allow-clear
          />
        </label>
        <label v-if="visible('specNameJa')"
          >规格日文名
          <a-input
            :value="s.specNameJa ?? undefined"
            :disabled="locked('specs', 'specNameJa')"
            @update:value="patch('specs', index, 'specNameJa', $event ?? null)"
            :maxlength="500"
            allow-clear
          />
        </label>
      </div>
      <div v-else-if="summary(s)" class="summary">{{ summary(s) }}</div>
      <RowFields group="specs" :row="s" :editable="!busy && writable('specs')" />
    </section>
  </a-card>

  <a-card v-if="view('units')" v-show="tab === '辅助单位'" title="辅助单位" data-section="工艺单位" class="unit-card" size="small">
    <template #extra
      ><a-space wrap :size="8"><RowSettings group="units" /><a-button data-design-button="添加辅助单位"
        v-if="view('units') && writable('units')"
        size="small"
        :disabled="busy || units.length >= 100"
        @click="units = [...units, { purchaseQty: '1', unitQty: '1' }]"
        >添加辅助单位</a-button
      ></a-space></template
    >

    <template v-if="view('units')">
      <div class="empty">按采购单位填写等量关系。采购与工艺单位之间沿用公共换算。</div>
      <div v-for="(u, index) in units" :key="index" class="variant-line">
        <div class="row equation">
          <DecimalNumber
            :precision="8"
            :value="u.purchaseQty"
            :disabled="busy || !writable('units')"
            placeholder="采购基数"
            @update:value="patch('units', index, 'purchaseQty', $event)"
          />
          <DictLabel v-if="purchase" use-id :dict-code="MATERIAL_UNIT" :data-value="purchase" /><span v-else>采购单位</span><b>=</b>
          <DecimalNumber
            :precision="8"
            :value="u.unitQty"
            :disabled="busy || !writable('units')"
            placeholder="辅助基数"
            @update:value="patch('units', index, 'unitQty', $event)"
          />
          <DictSelect
            use-id
            mode="default"
            width="125px"
            :dict-code="MATERIAL_UNIT"
            :value="u.unitId"
            placeholder="辅助单位"
            :disabled-option="[purchase, process].filter(Boolean)"
            :disabled="busy || !writable('units')"
            @update:value="patch('units', index, 'unitId', $event)"
          />
          <a-input
            :value="u.remark"
            :maxlength="300"
            :disabled="busy || !writable('units')"
            placeholder="用途说明"
            @update:value="patch('units', index, 'remark', $event)"
          />
          <a-button data-design-button="辅助单位·移除" v-if="view('units') && writable('units')" size="small" :disabled="busy" danger @click="move('units', index)">移除</a-button>
        </div>
        <div class="options">
          <a-checkbox
            v-if="visible('defaultUnit')"
            class="default-choice"
            :checked="!!u.defaultUnit"
            :disabled="locked('units', 'defaultUnit')"
            @update:checked="setDefault('units', index, $event)"
            >默认辅助单位</a-checkbox
          >
          <label v-if="visible('clothWeight')"
            >整布重量
            <a-input-number
              :value="u.clothWeight ?? undefined"
              :disabled="locked('units', 'clothWeight')"
              @update:value="patch('units', index, 'clothWeight', $event ?? null)"
              string-mode
              :min="0"
              :precision="6"
              :formatter="decimalInput"
            />
          </label>
          <label v-if="visible('spaceDiff')"
            >空差
            <a-input-number
              :value="u.spaceDiff ?? undefined"
              :disabled="locked('units', 'spaceDiff')"
              @update:value="patch('units', index, 'spaceDiff', $event ?? null)"
              string-mode
              :min="0"
              :precision="6"
              :formatter="decimalInput"
            />
          </label>
          <label v-if="visible('paperPot')"
            >纸筒
            <a-input-number
              :value="u.paperPot ?? undefined"
              :disabled="locked('units', 'paperPot')"
              @update:value="patch('units', index, 'paperPot', $event ?? null)"
              string-mode
              :min="0"
              :precision="6"
              :formatter="decimalInput"
            />
          </label>
        </div>
      <RowFields group="units" :row="u" :editable="!busy && writable('units')" />
      </div>
    </template>
  </a-card>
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
      <a-button data-design-button="试算" :loading="calculating" :disabled="busy || !from || !to || !amount" @click="calculate">试算</a-button>
      <strong v-if="answer !== undefined">{{ displayDecimal(answer) }} <DictLabel use-id :dict-code="MATERIAL_UNIT" :data-value="to" /></strong>
    </div>
  </a-card>
</template>
<script setup lang="ts">
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';

  import { RightOutlined } from '@ant-design/icons-vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import { MATERIAL_YEAR, MATERIAL_SEASON, MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import type { MaterialSpec, ExtraUnit, MaterialSeason } from '/@/api/business/material/item/item-model';
  type Permission = 'specifications' | 'units' | 'seasons' | 'purchaseUnitId' | 'processUnitId';
  import { UpOutlined, DownOutlined } from '@ant-design/icons-vue';
  import { firstSpecProblem } from './spec-validation';
  import { ref, computed, watch, nextTick } from 'vue';
  import ArchiveColumns from '/@/components/business/archive-columns.vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import { materialItemApi as fabricApi, materialAccessoryApi, type AuxiliaryMode } from '/@/api/business/material/item/item-api';
  import { auxiliaryModes } from '../../conversion/auxiliary-modes';
  import { inject } from 'vue';
  const accessory = inject('accessoryArchive', false);
  const materialItemApi = accessory ? materialAccessoryApi : fabricApi;
  const resource = accessory ? 'materialAccessory' : 'materialItem';
  const visible = (field: string) => user.canViewField(resource, field);
  const locked = (group: 'units' | 'specs', field: string) => props.busy || !props.writable(group) || !user.canEditField(resource, field);
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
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
  const hasBasic = computed(() => ['code', 'name', 'categoryId', 'composition', 'gramWeight', 'fabricWidth', 'colors'].some(props.showSection));
  const hasVariants = computed(
    () => ['purchaseUnitId', 'processUnitId', 'shrinkWarp', 'shrinkWeft', 'lossRate'].some(props.showSection) || (hasBasic.value && visible('specifications'))
  );
  const specs = defineModel<MaterialSpec[]>('specs', { default: () => [] });
  const specCard = ref<{ $el: HTMLElement }>();
  const checked = ref(false);
  const problem = computed(() =>
    checked.value && props.view('specifications') && props.writable('specs') ? firstSpecProblem(specs.value) : undefined
  );
  async function validate() {
    checked.value = true;
    const issue = problem.value;
    if (!issue) return true;
    emit('switch', '规格明细');
    await nextTick();
    const row = specCard.value?.$el.querySelector<HTMLElement>('[data-spec-index="' + issue.index + '"]');
    row?.scrollIntoView({ block: 'center' });
    row?.querySelector<HTMLInputElement>('input.ant-input-status-error')?.focus({ preventScroll: true });
    return false;
  }
  defineExpose({ validate });
  const expanded = ref(new Set<number>());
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
  watch(
    () => props.id,
    () => {
      checked.value = false;
      expanded.value.clear();
    }
  );
  function toggle(index: number) {
    if (expanded.value.has(index)) expanded.value.delete(index);
    else expanded.value.add(index);
  }
  async function addSpec(event: MouseEvent) {
    const card = (event.currentTarget as HTMLElement)?.closest('.ant-card');
    const index = specs.value.length;
    specs.value = [...specs.value, {}];
    await nextTick();
    card?.querySelector<HTMLInputElement>('[data-spec-index="' + index + '"] input.ant-input')?.focus();
  }
  function shiftSpec(index: number) {
    if (expanded.value.has(index) !== expanded.value.has(index - 1)) {
      toggle(index);
      toggle(index - 1);
    }
    move('specs', index, true);
  }
  function removeSpec(index: number) {
    expanded.value = new Set([...expanded.value].filter((i) => i !== index).map((i) => (i > index ? i - 1 : i)));
    move('specs', index);
  }
  const units = defineModel<ExtraUnit[]>('units', { default: () => [] });
  const seasons = defineModel<MaterialSeason[]>('seasons', { default: () => [] });
  const groups: Record<'specs' | 'units' | 'seasons', { value: (MaterialSpec | ExtraUnit | MaterialSeason)[] }> = { specs, units, seasons };
  function setDefault(group: 'specs' | 'units', index: number, checked: boolean) {
    const field = group === 'specs' ? 'defaultSpec' : 'defaultUnit';
    if (locked(group, field)) return;
    groups[group].value = groups[group].value.map((row, i) => ({ ...row, [field]: i === index && checked }));
  }
  function patch(group: keyof typeof groups, index: number, field: string, value: unknown) {
    const current = groups[group];
    current.value = current.value.map((row, i) => (i === index ? { ...row, [field]: value } : row));
  }
  function move(group: keyof typeof groups, index: number, up = false) {
    const rows = [...groups[group].value];
    const [row] = rows.splice(index, 1);
    if (up) rows.splice(index - 1, 0, row);
    groups[group].value = rows;
  }
  const user = useUserStore(),
    dict = useDictStore();
  const trialOptions = computed(() => {
    const ids = new Set([props.purchase, ...units.value.map((row) => row.unitId)]);
    if (user.hasPermission('material:conversion:query')) ids.add(props.process);
    return dict.getDictData(MATERIAL_UNIT).filter((row: { id: string }) => ids.has(row.id));
  });
  const from = ref<string>(),
    to = ref<string>(),
    amount = ref('1'),
    answer = ref<string>(),
    calculating = ref(false);
  // 仅处理本档案采购单位和已授权的辅助单位，不把工艺单位或其他档案带入公式。
  const rollMode = ref<AuxiliaryMode>();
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
    () => [props.id, props.version],
    () => {
      amount.value = '1';
      rollMode.value = undefined;
      from.value = props.purchase ?? undefined;
      const preferred = units.value.find((unit) => unit.defaultUnit)?.unitId;
      to.value =
        trialOptions.value.find((o: { id: string }) => o.id === preferred)?.id ??
        trialOptions.value.find((o: { id: string }) => o.id !== from.value)?.id;
    },
    { immediate: true }
  );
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
    if (!props.id || props.version === undefined || props.dirty || !from.value || !to.value || calculating.value) return;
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
      if (seq === sequence && isCurrentSession(session)) answer.value = data;
    } catch (e) {
      errorReporter.captureError(e);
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
  .row.season {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
    > * {
      min-width: 0;
    }
  }
  .spec-error {
    margin: 8px 0 0;
    color: var(--di-danger);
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
  .seasons .season {
    max-width: 600px;
  }
  .spec-card :deep(> .ant-card-head) {
    position: sticky;
    top: -16px;
    z-index: 3;
    background: var(--record-panel-bg);
    @media (max-width: 540px) {
      top: -8px;
    }
  }
  .spec-row {
    scroll-margin-top: 56px;
  }

  .unit-card :deep(.ant-card-body > .ant-row) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr));
  }
  .unit-card :deep(.ant-col) {
    max-width: 100%;
  }
  .unit-card .row > .ant-input-number {
    flex: 0 1 130px;
  }
  .unit-card .row > .ant-input {
    flex: 1 1 155px;
  }
  .count {
    font-size: 12px;
    margin-left: 6px;
    color: var(--record-primary);
    font-variant-numeric: tabular-nums;
  }
  .spec-card {
    container: spec / inline-size;
  }
  .spec-row + .spec-row {
    margin-top: 16px;
    border-top: 1px solid var(--record-border);
    padding-top: 14px;
  }
  .spec-bar,
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
  }
  .spec-bar {
    margin-bottom: 12px;
  }
  .actions {
    margin-inline-start: auto;
    gap: 8px;
  }
  .spec-bar strong {
    color: var(--record-primary);
  }
  .actions .ant-btn-link {
    padding-inline: 2px;
  }
  .spec-fields {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(min(130px, 100%), 1fr));
  }
  .spec-fields label,
  .spec-details label {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 6px;
  }
  .spec-fields label:last-child {
    grid-column: 1/-1;
  }
  .spec-fields em {
    font-style: normal;
    color: var(--di-danger);
  }
  .spec-fields .ant-input-number {
    width: 100%;
  }
  @container spec (min-width:760px) {
    .spec-fields {
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    }
    .spec-fields label:last-child {
      grid-column: auto;
    }
  }
  .summary {
    font-size: 13px;
    margin-top: 10px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .spec-details {
    background: var(--di-muted);
    border-radius: 6px;
    padding: 12px;
  }
  .blank {
    padding: 24px 8px;
    text-align: center;
  }
  .variant-line + .variant-line {
    margin-top: 16px;
    padding-top: 8px;
    border-top: 1px solid var(--di-border);
  }
  .options {
    display: grid;
    gap: 12px 16px;
    grid-template-columns: repeat(auto-fit, minmax(min(145px, 100%), 1fr));
  }
  .options:has(label) {
    margin-top: 12px;
  }
  .options label {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .options .ant-input-number {
    width: 100%;
  }
  .options label.default-choice {
    display: flex;
    align-items: center;
    gap: 8px;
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
