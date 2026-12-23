<template>
  <ArchiveColumns
    v-if="
      [
        'code',
        'name',
        'categoryId',
        'composition',
        'gramWeight',
        'fabricWidth',
        'colors',
        'specifications',
        'units',
        'purchaseUnitId',
        'processUnitId',
      ].some(visible)
    "
    class="material-columns"
    data-section="基本信息"
  >
    <slot name="basic" />
    <a-card v-if="view('specifications')" size="small" title="规格明细">
      <template #extra
        ><a-button v-if="writable('specs')" size="small" :disabled="busy || specs.length >= 100" @click="specs = [...specs, {}]"
          >添加规格</a-button
        ></template
      >
      <div v-if="!specs.length" class="empty">暂无规格</div>
      <div v-for="(s, index) in specs" :key="index" class="variant-line">
        <div class="row">
          <span>{{ index + 1 }}</span>
          <a-input
            :value="s.name"
            placeholder="规格名称（必填）"
            :maxlength="100"
            :disabled="busy || !writable('specs')"
            @update:value="patch('specs', index, 'name', $event)"
          />
          <a-input
            :value="s.code"
            placeholder="规格编码"
            :maxlength="80"
            :disabled="busy || !writable('specs')"
            @update:value="patch('specs', index, 'code', $event)"
          />
          <a-input
            :value="s.remark"
            placeholder="规格说明"
            :maxlength="300"
            :disabled="busy || !writable('specs')"
            @update:value="patch('specs', index, 'remark', $event)"
          />
          <a-space v-if="writable('specs')">
            <a-button size="small" :disabled="busy || !index" @click="move('specs', index, true)">上移</a-button>
            <a-button size="small" :disabled="busy" danger @click="move('specs', index)">移除</a-button>
          </a-space>
        </div>
        <div class="options">
          <label v-if="visible('defaultSpec')" class="default-choice">
            <a-checkbox :checked="!!s.defaultSpec" :disabled="locked('specs', 'defaultSpec')" @update:checked="setDefault('specs', index, $event)" />
            默认规格
          </label>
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
      </div>
    </a-card>
    <slot name="colors" />
    <a-card v-if="view('units') || view('purchaseUnitId') || view('processUnitId')" title="工艺单位" size="small">
      <template #extra
        ><a-button
          v-if="view('units') && writable('units')"
          size="small"
          :disabled="busy || units.length >= 100"
          @click="units = [...units, { purchaseQty: '1', unitQty: '1' }]"
          >添加辅助单位</a-button
        ></template
      >
      <slot name="units" />
      <template v-if="view('units')">
        <div class="empty">按采购单位填写等量关系。采购与工艺单位之间沿用公共换算。</div>
        <div v-for="(u, index) in units" :key="index" class="variant-line">
          <div class="row">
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
            <a-button v-if="view('units') && writable('units')" size="small" :disabled="busy" danger @click="move('units', index)">移除</a-button>
          </div>
          <div class="options">
            <label v-if="visible('defaultUnit')" class="default-choice">
              <a-checkbox
                :checked="!!u.defaultUnit"
                :disabled="locked('units', 'defaultUnit')"
                @update:checked="setDefault('units', index, $event)"
              />
              默认辅助单位
            </label>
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
        </div>
      </template>
    </a-card>
  </ArchiveColumns>
  <a-card v-if="view('seasons')" data-section="年份季节" title="年份季节" size="small">
    <template #extra
      ><a-button size="small" v-if="writable('seasons')" :disabled="busy || seasons.length >= 100" @click="seasons = [...seasons, {}]"
        >添加年份季节</a-button
      ></template
    >
    <div v-if="!seasons.length" class="empty">未指定年份季节</div>
    <div v-for="(s, index) in seasons" :key="index" class="row">
      <DictSelect
        use-id
        mode="default"
        :dict-code="MATERIAL_YEAR"
        :value="s.yearId"
        placeholder="年份"
        :disabled="busy || !writable('seasons')"
        @update:value="patch('seasons', index, 'yearId', $event)"
      />
      <DictSelect
        use-id
        mode="default"
        :dict-code="MATERIAL_SEASON"
        :value="s.seasonId"
        placeholder="季节"
        :disabled="busy || !writable('seasons')"
        @update:value="patch('seasons', index, 'seasonId', $event)"
      />
      <a-button v-if="writable('seasons')" size="small" :disabled="busy" danger @click="move('seasons', index)">移除</a-button>
    </div>
  </a-card>
  <a-card data-section="单位试算" v-if="id && purchase && trialOptions.length > 1" title="单位试算" size="small">
    <div v-if="dirty" class="empty">保存变更后可按最新比例试算。</div>
    <div v-else class="row">
      <DecimalNumber v-model:value="amount" :precision="8" placeholder="数量" />
      <DictSelect use-id mode="default" width="125px" :options="trialOptions" v-model:value="from" placeholder="原单位" />
      <a-button @click="swap" :disabled="!from || !to" aria-label="交换单位">⇄</a-button>
      <DictSelect use-id mode="default" width="125px" :options="trialOptions" v-model:value="to" placeholder="目标单位" />
      <a-button :loading="calculating" :disabled="busy || !from || !to || !amount" @click="calculate">试算</a-button>
      <strong v-if="answer !== undefined">{{ displayDecimal(answer) }} <DictLabel use-id :dict-code="MATERIAL_UNIT" :data-value="to" /></strong>
    </div>
  </a-card>
</template>
<script setup lang="ts">
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import { MATERIAL_YEAR, MATERIAL_SEASON, MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import type { MaterialSpec, ExtraUnit, MaterialSeason } from '/@/api/business/material/item/item-model';
  type Permission = 'specifications' | 'units' | 'seasons' | 'purchaseUnitId' | 'processUnitId';
  import { ref, computed, watch } from 'vue';
  import ArchiveColumns from '/@/components/business/archive-columns.vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import { materialItemApi as fabricApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import { inject } from 'vue';
  const accessory = inject('accessoryArchive', false);
  const materialItemApi = accessory ? materialAccessoryApi : fabricApi;
  const resource = accessory ? 'materialAccessory' : 'materialItem';
  const visible = (field: string) => user.canViewField(resource, field);
  const locked = (group: 'units' | 'specs', field: string) => props.busy || !props.writable(group) || !user.canEditField(resource, field);
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  const props = defineProps<{
    id?: string;
    version?: number;
    dirty: boolean;
    view: (key: Permission) => boolean;
    writable: (key: Permission | 'specs') => boolean;
    busy: boolean;
    purchase?: string | null;
    process?: string | null;
  }>();
  const specs = defineModel<MaterialSpec[]>('specs', { default: () => [] });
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
  let sequence = 0;
  watch(
    () => [props.id, props.version],
    () => {
      amount.value = '1';
      from.value = props.purchase ?? undefined;
      const preferred = units.value.find((unit) => unit.defaultUnit)?.unitId;
      to.value =
        trialOptions.value.find((o: { id: string }) => o.id === preferred)?.id ??
        trialOptions.value.find((o: { id: string }) => o.id !== from.value)?.id;
    },
    { immediate: true }
  );
  watch(
    () => [props.id, props.version, props.dirty, from.value, to.value, amount.value],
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
  .options .default-choice {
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
